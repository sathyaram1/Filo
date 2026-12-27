// Gli script di una pagina di Filo in un file solo: chiesti uno per uno, la pagina passava più tempo a riceverli che a
// eseguirli. Li porta il pacchetto; dai sorgenti si compongono alla prima apertura. L'ordine resta quello dell'HTML.
// Quello che non si può unire si chiede da solo, come sempre. Prova: tests/unit/scriptInsieme.test.mjs.

'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');

const RADICE = path.join(__dirname, '..', '..');
const HOST = 'insieme';
const CARTELLA = 'pagine-insieme';
const NEL_PACCHETTO = path.join(RADICE, 'generato', CARTELLA);
const INDICE = 'indice.json';
const FILA = /(?:<script src="[\w-]+:\/\/[^"]+\.js"><\/script>\s*(?:<!--(?:(?!-->)[\s\S])*-->\s*)*){2,}/g;
const UNO = /<script src="([^"]+)"><\/script>/g;
const REGOLA = /(<meta\b[^>]*http-equiv="Content-Security-Policy"[^>]*\bscript-src)([^;"]*)/i;
// Un nome dichiarato fuori da una funzione lo vedono i file dopo: avvolto, sparirebbe.
const DICHIARA = /^(?:const|let|var|class|function|async function)\b/m;

// Un file che si rompe non ferma quelli dopo, e l'errore arriva a chi ascolta `error`, come con un tag per file. Dentro
// la funzione il suo 'use strict' resta suo. Il nome davanti: una traccia d'errore dà la riga del file unito.
const avvolto = (nome, src) => `/* ${nome} */try{(function(){${src}\n}).call(window)}catch(e){reportError(e)}\n`;
const relativo = (file) => path.relative(RADICE, file).split(path.sep).join('/');
const impronta = (testo) => createHash('sha256').update(testo).digest('hex').slice(0, 24);
const leggi = (file) => fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '');

const fatti = new Map();
function timbro(file) { const s = fs.statSync(file); return `${s.mtimeMs}:${s.size}`; }
function unibile(file) {
  const ora = timbro(file);
  const gia = fatti.get(file);
  if (gia && gia.ora === ora) return gia.si;
  const si = !DICHIARA.test(leggi(file));
  fatti.set(file, { ora, si });
  return si;
}

/** Compone in `cartella` il file di questa fila, se non c'è già, e ne dà il nome. */
function componi(file, cartella) {
  const chiave = [cartella, ...file].join('\n');
  const ora = file.map(timbro).join();
  const gia = fatti.get(chiave);
  // Il Mac universale prepara il pacchetto due volte nello stesso processo, e la cartella intanto è stata svuotata.
  if (gia && gia.ora === ora && fs.existsSync(path.join(cartella, gia.nome))) return gia.nome;
  const testo = file.map((f) => avvolto(relativo(f), leggi(f))).join('');
  const nome = `${impronta(testo)}.js`;
  const dest = path.join(cartella, nome);
  if (!fs.existsSync(dest)) {
    fs.mkdirSync(cartella, { recursive: true });
    const prov = `${dest}.${process.pid}.tmp`;
    fs.writeFileSync(prov, testo);
    fs.renameSync(prov, dest);
  }
  fatti.set(chiave, { ora, nome });
  return nome;
}

/** Scrive i file uniti e l'indice: `perOgniPagina` passa ogni pagina a `unisci` con le due funzioni che riceve. */
function perIlPacchetto(perOgniPagina, cartella = NEL_PACCHETTO) {
  fs.rmSync(cartella, { recursive: true, force: true });
  fs.mkdirSync(cartella, { recursive: true });
  const fatto = { file: {}, soli: [] };
  perOgniPagina({
    trova: (file) => (fatto.file[chiaveDi(file)] = componi(file, cartella)),
    siUnisce: (f) => { const si = unibile(f); if (!si && !fatto.soli.includes(relativo(f))) fatto.soli.push(relativo(f)); return si; },
  });
  fs.writeFileSync(path.join(cartella, INDICE), JSON.stringify(fatto));
  return Object.keys(fatto.file).length;
}

const chiaveDi = (file) => impronta(file.map(relativo).join('\n'));

/** Le file di script che si seguono in `html` diventano un tag solo. `trova(file)` dà il nome del file unito, o null. */
function unisci(html, { fileDi, schema, trova, siUnisce = unibile }) {
  const messi = [];
  const nuovo = html.replace(FILA, (fila) => {
    const out = [];
    let gruppo = [];
    const chiudi = () => {
      let nome = null;
      if (gruppo.length > 1) { try { nome = trova(gruppo.map((g) => g.file)); } catch (e) { console.warn('[Filo] script insieme:', e?.message || e); } }
      if (nome) messi.push(`${schema}://${HOST}/${nome}`);
      out.push(nome ? `<script src="${messi.at(-1)}"></script>` : gruppo.map((g) => g.tag).join('\n'));
      gruppo = [];
    };
    for (const [tag, dove] of fila.matchAll(UNO)) {
      const file = dove.startsWith(`${schema}:`) ? fileDi(new URL(dove.replace(`${schema}:`, 'filo:'))) : null;
      if (file && siUnisce(file)) { gruppo.push({ tag, file }); continue; }
      if (gruppo.length) chiudi();
      out.push(tag);
    }
    if (gruppo.length) chiudi();
    return `${out.join('\n')}\n`;
  });
  // Una pagina con una regola sua, più stretta, ammette quei file e nessun altro.
  return messi.length ? nuovo.replace(REGOLA, (_t, prima, fonti) => `${prima}${fonti} ${messi.join(' ')}`) : nuovo;
}

let indice;
/** Dove stanno i file uniti e come si trovano: nel pacchetto sono già pronti, e niente si compone dove l'utente scrive. */
function fonte(app) {
  if (!app || !app.getPath) return { cartella: null, trova: () => null };
  if (!app.isPackaged) {
    const cartella = path.join(app.getPath('userData'), CARTELLA);
    return { cartella, trova: (file) => componi(file, cartella) };
  }
  if (indice === undefined) {
    try { indice = JSON.parse(fs.readFileSync(path.join(NEL_PACCHETTO, INDICE), 'utf8')); } catch (_) { indice = null; }
  }
  return { cartella: NEL_PACCHETTO, trova: (file) => indice.file[chiaveDi(file)] || null, siUnisce: (f) => !!indice && !indice.soli.includes(relativo(f)) };
}

module.exports = { unisci, perIlPacchetto, componi, fonte, unibile, chiaveDi, avvolto, HOST, CARTELLA, NEL_PACCHETTO, INDICE };
