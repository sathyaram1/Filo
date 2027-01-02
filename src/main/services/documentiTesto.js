// Il testo di un documento per l'indice dei documenti: PDF, Word e LibreOffice, testo semplice. Solo Node, niente
// Electron: gira nel processo a parte (documentiLettoreFiglio.js) e negli unit test. Non scrive niente.
// Chi lo chiama e con quali file: documentiIndice.js.

'use strict';

const fsp = require('node:fs/promises');
const path = require('node:path');
require('../../shared/lettoreAudio.js');
const { TESTA, piano } = require('./documentiRicerca');

// Cinquecento pagine fitte: ci sta ogni contratto e quasi ogni libro. Il tetto ferma solo un file fuori misura, che
// occuperebbe il lettore e il disco; chi ne esce tagliato lo dice (`tagliato`).
const MAX_CARATTERI = 2_000_000;
const MAX_PAGINE = 500;
// Sotto il tempo del lettore (documentiLettore.js): di un PDF lento si tiene ciò che si è letto, invece di niente.
const TEMPO_PDF_MS = 30_000;
// Oltre questo peso un file non si apre per l'indice (un PDF da mezzo giga terrebbe occupato il lettore per minuti):
// resta cercabile per nome, e l'esito lo dice.
const MAX_BYTE = 64 * 1024 * 1024;
const TESTA_TESTO = 1024 * 1024;

require('../../shared/nomiFile.js');
const PDF = new Set(['.pdf']);
const OFFICE = globalThis.SN_NOMI_FILE.DOCUMENTI;
const TESTO = new Set(['.txt', '.md', '.markdown', '.csv', '.tsv']);
// Documenti che Filo non sa ancora leggere dentro: si trovano per nome, e l'esito dice perché il testo manca.
const SOLO_NOME = new Set(['.doc', '.xls', '.ppt', '.rtf', '.pages', '.numbers', '.key']);
// Un vocale si ritrova per nome e data (#3492).
for (const e of [...globalThis.SN_LETTORE_AUDIO.ESTENSIONI, ...globalThis.SN_LETTORE_AUDIO.SENZA_SUONO]) SOLO_NOME.add(`.${e}`);

function tipoDi(percorso) {
  const ext = path.extname(String(percorso || '')).toLowerCase();
  if (PDF.has(ext)) return 'pdf';
  if (OFFICE.has(ext)) return 'office';
  if (TESTO.has(ext)) return 'testo';
  if (SOLO_NOME.has(ext)) return 'nome';
  return '';
}

// Quello che Filo apre col programma del sistema (bottone in chat, avviso di un file aperto): un documento o
// un'immagine, mai un programma. Il percorso può averlo scritto un modello o una pagina.
const IMMAGINI = new Set(['.jpg', '.jpeg', '.png', '.gif', '.webp', '.bmp', '.heic', '.tif', '.tiff']);
function apribileColProgramma(percorso) {
  return !!tipoDi(percorso) || IMMAGINI.has(path.extname(String(percorso || '')).toLowerCase());
}

// { testo, tagliato }: chi cerca una parola deve sapere se il testo è intero.
function taglia(t, max) {
  const s = String(t || '').replace(/[ \t]+/g, ' ').replace(/\n[^\S\f]*\n+/g, '\n').trim();
  if (s.length <= max) return { testo: s, tagliato: false };
  let n = max;
  const c = s.charCodeAt(n - 1);
  if (c >= 0xD800 && c <= 0xDBFF) n -= 1;
  return { testo: s.slice(0, n), tagliato: true };
}

async function testoPdf(buf, max, pagineMax, segnaPagine) {
  const fine = Date.now() + TEMPO_PDF_MS;
  const { getDocumentProxy } = require('unpdf');
  const pdf = await getDocumentProxy(new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength));
  try {
    let t = '';
    const pagine = Number(pdf.numPages) || 0;
    let n = 1;
    for (; n <= Math.min(pagine, pagineMax) && t.length < max && (n === 1 || Date.now() < fine); n++) {
      const page = await pdf.getPage(n);
      const c = await page.getTextContent();
      if (segnaPagine && n > 1) t += '\f';
      t += `${c.items.map((it) => (it.str || '') + (it.hasEOL ? '\n' : '')).join('')}\n`;
      try { page.cleanup(); } catch (_) {}
    }
    // Le pagine senza testo in testa (una copertina) contano: il taglio degli spazi si porterebbe via i loro segni.
    const davanti = segnaPagine ? (/^\s*/.exec(t)[0].match(/\f/g) || []).join('') : '';
    const x = taglia(t, max);
    const testo = x.testo ? davanti + x.testo : '';
    const lette = x.tagliato && segnaPagine ? testo.split('\f').length : n - 1;
    return { testo, tagliato: x.tagliato || n <= pagine, pagine, lette };
  } finally {
    try { await pdf.loadingTask.destroy(); } catch (_) {}
  }
}

/**
 * → { testo, pagine, vuoto, errore, tagliato } — `vuoto`: un PDF senza testo (una scansione); `errore`: perché il testo
 * manca ('grande' | 'illeggibile' | 'tipo' | 'non_trovato'); `tagliato`: ne è uscita solo una parte. `caratteri` e
 * `paginePdf`: di meno, per gli archivi. Senza misure è la lettura dell'indice: le pagine di un PDF separate da «\f»,
 * `lette` le pagine lette, e di un testo oltre TESTA anche il `piano` su cui si cerca (fatto qui, fuori dal processo
 * principale: su un libro costa decimi di secondo).
 */
async function estrai(percorso, misure = null) {
  const r = await leggi(percorso, misure || {}, !misure);
  if (!misure && r.testo.length > TESTA) r.piano = piano(r.testo);
  return r;
}

async function leggi(percorso, { caratteri = MAX_CARATTERI, paginePdf = MAX_PAGINE }, segnaPagine) {
  const tipo = tipoDi(percorso);
  if (!tipo) return { testo: '', pagine: 0, vuoto: false, errore: 'tipo' };
  if (tipo === 'nome') return { testo: '', pagine: 0, vuoto: false, errore: 'tipo' };
  let st;
  try { st = await fsp.stat(percorso); } catch (_) { return { testo: '', pagine: 0, vuoto: false, errore: 'non_trovato' }; }
  if (tipo !== 'testo' && st.size > MAX_BYTE) return { testo: '', pagine: 0, vuoto: false, errore: 'grande' };
  try {
    if (tipo === 'testo') {
      const DR = require('./documentRead');
      const fh = await fsp.open(percorso, 'r');
      let buf;
      try {
        buf = Buffer.alloc(Math.min(st.size, Math.max(TESTA_TESTO, caratteri * 2)));
        const { bytesRead } = await fh.read(buf, 0, buf.length, 0);
        buf = buf.subarray(0, bytesRead);
      } finally { await fh.close(); }
      // La regola di chi legge il documento, una sola: l'indice non segna illeggibile un file che la lettura apre (#1317).
      const letto = DR.testoDiUnFile(buf);
      if (!letto.ok) return { testo: '', pagine: 0, vuoto: false, errore: 'illeggibile' };
      const x = taglia(letto.text, caratteri);
      return { testo: x.testo, pagine: 0, vuoto: false, errore: '', tagliato: x.tagliato || st.size > buf.length };
    }
    if (tipo === 'office') {
      const t = await require('./nomiFile').testoDocumento(percorso, { intero: caratteri > TESTA });
      return { ...taglia(t, caratteri), pagine: 0, vuoto: !String(t || '').trim(), errore: '' };
    }
    const buf = await fsp.readFile(percorso);
    const r = await testoPdf(buf, caratteri, paginePdf, segnaPagine);
    return { testo: r.testo, pagine: r.pagine, vuoto: !r.testo.trim(), errore: '', tagliato: r.tagliato, lette: r.lette };
  } catch (_) {
    return { testo: '', pagine: 0, vuoto: false, errore: 'illeggibile' };
  }
}

module.exports = { estrai, tipoDi, apribileColProgramma, MAX_CARATTERI, MAX_PAGINE, MAX_BYTE };
