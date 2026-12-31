// Il testo di un documento per l'indice dei documenti: PDF, Word e LibreOffice, testo semplice. Solo Node, niente
// Electron: gira nel processo a parte (documentiLettoreFiglio.js) e negli unit test. Non scrive niente.
// Chi lo chiama e con quali file: documentiIndice.js.

'use strict';

const fsp = require('node:fs/promises');
const path = require('node:path');
require('../../shared/lettoreAudio.js');

// Per ritrovare un documento basta l'inizio: una bolletta dice cos'è nella prima pagina, un contratto nelle prime
// dieci. Il tetto tiene fermo il costo di un libro di trecento pagine, non quello di una bolletta.
const MAX_CARATTERI = 20000;
const MAX_PAGINE = 40;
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
  const s = String(t || '').replace(/[ \t]+/g, ' ').replace(/\n\s*\n+/g, '\n').trim();
  if (s.length <= max) return { testo: s, tagliato: false };
  let n = max;
  const c = s.charCodeAt(n - 1);
  if (c >= 0xD800 && c <= 0xDBFF) n -= 1;
  return { testo: s.slice(0, n), tagliato: true };
}

async function testoPdf(buf, max, pagineMax) {
  const { getDocumentProxy } = require('unpdf');
  const pdf = await getDocumentProxy(new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength));
  try {
    let t = '';
    const pagine = Number(pdf.numPages) || 0;
    let n = 1;
    for (; n <= Math.min(pagine, pagineMax) && t.length < max; n++) {
      const page = await pdf.getPage(n);
      const c = await page.getTextContent();
      t += `${c.items.map((it) => (it.str || '') + (it.hasEOL ? '\n' : '')).join('')}\n`;
      try { page.cleanup(); } catch (_) {}
    }
    const x = taglia(t, max);
    return { ...x, tagliato: x.tagliato || n <= pagine, pagine };
  } finally {
    try { await pdf.loadingTask.destroy(); } catch (_) {}
  }
}

/**
 * → { testo, pagine, vuoto, errore, tagliato } — `vuoto`: un PDF senza testo (una scansione); `errore`: perché il testo
 * manca ('grande' | 'illeggibile' | 'tipo' | 'non_trovato'), con `codice` quando a dire no è il disco; `tagliato`: ne è
 * uscita solo una parte, e `parziale` se manca perché il documento, aperto, supera il tetto. `caratteri`, `paginePdf` e
 * `byte`: di più, per chi ci cerca dentro (gli archivi) o lo legge intero (la chat).
 */
async function estrai(percorso, { caratteri = MAX_CARATTERI, paginePdf = MAX_PAGINE, byte = MAX_BYTE } = {}) {
  const tipo = tipoDi(percorso);
  if (!tipo) return { testo: '', pagine: 0, vuoto: false, errore: 'tipo' };
  if (tipo === 'nome') return { testo: '', pagine: 0, vuoto: false, errore: 'tipo' };
  let st;
  try { st = await fsp.stat(percorso); } catch (_) { return { testo: '', pagine: 0, vuoto: false, errore: 'non_trovato' }; }
  if (tipo !== 'testo' && st.size > byte) return { testo: '', pagine: 0, vuoto: false, errore: 'grande' };
  try {
    if (tipo === 'testo') {
      const DR = require('./documentRead');
      const fh = await fsp.open(percorso, 'r');
      let buf;
      try {
        buf = Buffer.alloc(Math.min(st.size, TESTA_TESTO));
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
      const { testo, parziale } = await require('./testoOffice').testoDocumento(percorso, { intero: caratteri > MAX_CARATTERI });
      if (parziale && !testo) return { testo: '', pagine: 0, vuoto: false, errore: 'grande', parziale };
      const x = taglia(testo, caratteri);
      return { testo: x.testo, pagine: 0, vuoto: !testo, errore: '', tagliato: x.tagliato || parziale, parziale };
    }
    const buf = await fsp.readFile(percorso);
    const r = await testoPdf(buf, caratteri, paginePdf);
    return { testo: r.testo, pagine: r.pagine, vuoto: !r.testo.trim(), errore: '', tagliato: r.tagliato };
  } catch (e) {
    return { testo: '', pagine: 0, vuoto: false, errore: 'illeggibile', codice: String((e && e.code) || '') };
  }
}

module.exports = { estrai, tipoDi, apribileColProgramma, MAX_CARATTERI, MAX_PAGINE, MAX_BYTE };
