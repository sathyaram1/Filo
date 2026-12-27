// I moduli del processo principale in un file solo, con una sola copia compilata: aprirli e cercarli uno per uno era
// metà della partenza. Li porta il pacchetto; dai sorgenti si usa solo se qualcuno l'ha composto nella cartella dati
// (il banco). Quello che manca o è cambiato si carica come sempre. Prova: tests/unit/codiceInsieme.test.mjs.

'use strict';

const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const zlib = require('node:zlib');
const Module = require('node:module');

const RADICE = path.join(__dirname, '..', '..');
const CARTELLA = 'codice-insieme';
const NEL_PACCHETTO = path.join(RADICE, 'generato', CARTELLA);
const CODICE = 'moduli.js';
const INDICE = 'moduli.json';
const CARTELLE = ['src/main', 'src/shared', 'src/preload'];
const DA_SOLI = ['src/content/safebrowseHints.js', 'src/vendor/public-suffix-list/privata.js'];
// main.js è già in corso quando si arriva qui; un import() cercherebbe i pacchetti accanto al file unito.
// In String.raw un carattere scritto col suo numero resterebbe il numero.
const RESTA_FUORI = (rel, codice) => rel === 'src/main/main.js' || /(^|[^.\w'"`])import\(/m.test(codice)
  || /String\.raw`[^`]*[^\x00-\xff]/.test(codice);
const TESTATA = 8;

// Un solo carattere fuori misura fa tenere a V8 il doppio della memoria per tutto il testo: 14 MB in più nel file unito.
// Scritto col suo numero vale lo stesso in stringhe, espressioni e nomi. Lo usa anche preloadPacchetto.js, che vuole ASCII.
const OLTRE_LATIN1 = /(\\*)([^\x00-\xff])/g;
const colNumero = (testo, oltre) => testo.replace(oltre, (_, barre, c) => (barre.length % 2 ? barre.slice(1) : barre)
  + `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`);

function elenco(radice) {
  const out = [...DA_SOLI];
  for (const c of CARTELLE) {
    for (const f of fs.readdirSync(path.join(radice, c), { recursive: true })) {
      if (String(f).endsWith('.js')) out.push(`${c}/${String(f).split(path.sep).join('/')}`);
    }
  }
  return out.sort();
}

/** Il file unito e il suo indice: `file` è [percorso, prima riga nel file unito], e coi timbri anche [mtime, byte]. */
function componi({ radice = RADICE, timbri = false } = {}) {
  const file = [];
  const parti = ['({'];
  let riga = 2;
  for (const rel of elenco(radice)) {
    const intero = path.join(radice, rel);
    let codice;
    try { codice = fs.readFileSync(intero, 'utf8').replace(/^\uFEFF/, ''); } catch (_) { continue; }
    if (RESTA_FUORI(rel, codice)) continue;
    const pezzo = `${JSON.stringify(rel)}:function(exports,require,module,__filename,__dirname){${colNumero(codice, OLTRE_LATIN1)}\n},`;
    // Uno che non si legge cade da solo, al suo require, com'è sempre stato.
    try { new vm.Script(`({${pezzo}})`); } catch (_) { continue; }
    const s = timbri ? fs.statSync(intero) : null;
    file.push(s ? [rel, riga, s.mtimeMs, s.size] : [rel, riga]);
    parti.push(pezzo);
    riga += pezzo.split('\n').length;
  }
  parti.push('})');
  const codice = parti.join('\n');
  // V8 confronta solo la lunghezza del sorgente: l'impronta impedisce che la copia compilata di una versione valga per un'altra.
  return { codice, indice: { impronta: require('node:crypto').createHash('sha256').update(codice).digest('hex').slice(0, 16), file } };
}

function scriviIntero(dest, dati, codifica) {
  const prov = `${dest}.${process.pid}.tmp`;
  fs.writeFileSync(prov, dati, codifica);
  try { fs.renameSync(prov, dest); } catch (e) { try { fs.unlinkSync(prov); } catch (_) {} throw e; }
}

function perIlPacchetto({ cartella = NEL_PACCHETTO, radice = RADICE, timbri = false } = {}) {
  const { codice, indice } = componi({ radice, timbri });
  fs.mkdirSync(cartella, { recursive: true });
  scriviIntero(path.join(cartella, CODICE), codice, 'latin1');
  scriviIntero(path.join(cartella, INDICE), JSON.stringify(indice));
  return indice.file.length;
}

function leggiCompilata(file) {
  try {
    const b = fs.readFileSync(file);
    return b.length > TESTATA && b.readUInt32LE(0) === zlib.crc32(b.subarray(TESTATA)) ? b.subarray(TESTATA) : null;
  } catch (_) { return null; }
}

// Una traccia d'errore nomina il file unito: chi la legge (segnalazioni, console) vuole il modulo vero e la sua riga.
function traduci(testo, unito, file, radice) {
  if (!testo.includes(unito)) return testo;
  return testo.split(unito).map((pezzo, i) => {
    const m = i && /^:(\d+)/.exec(pezzo);
    if (!m) return i ? unito + pezzo : pezzo;
    const n = Number(m[1]);
    let da = 0;
    for (let a = file.length - 1; da < a;) { const mezzo = (da + a + 1) >> 1; if (file[mezzo][1] <= n) da = mezzo; else a = mezzo - 1; }
    return `${path.join(radice, file[da][0])}:${n - file[da][1] + 1}${pezzo.slice(m[0].length)}`;
  }).join('');
}

let stato = null;

/** Da qui in poi i moduli che stanno nel file unito si caricano da lì. Vero se lo fa. */
function accendi(app, { env = process.env, radice = RADICE } = {}) {
  if (env.NODE_DISABLE_COMPILE_CACHE) return false;
  try {
    const dati = path.join(app.getPath('userData'), CARTELLA);
    const cartella = app.isPackaged ? NEL_PACCHETTO : dati;
    let indice;
    try { indice = JSON.parse(fs.readFileSync(path.join(cartella, INDICE), 'utf8')); } catch (_) { return false; }
    const unito = path.join(cartella, CODICE);
    const codice = fs.readFileSync(unito, 'latin1');
    const nome = `${indice.impronta}.bin`;
    const compilata = path.join(dati, nome);
    // Prima la sua: quella del pacchetto un altro processore può rifiutarla, e si riproverebbe a ogni avvio.
    let script = null;
    for (const f of new Set([compilata, path.join(cartella, nome)])) {
      const cachedData = leggiCompilata(f);
      if (!cachedData) continue;
      const s = new vm.Script(codice, { filename: unito, cachedData });
      if (!s.cachedDataRejected) { script = s; break; }
    }
    const buona = !!script;
    script ||= new vm.Script(codice, { filename: unito });
    const funzioni = script.runInThisContext();
    installa({ funzioni, indice, unito, radice });
    stato = { script: buona ? null : script, compilata, dati, moduli: indice.file.length, buona };
    return true;
  } catch (e) {
    console.warn('[Filo] codice insieme:', e?.message || e);
    return false;
  }
}

function installa({ funzioni, indice, unito, radice }) {
  const voci = new Map(indice.file.map((v) => [path.join(radice, v[0]), v]));
  const valida = (f) => {
    const v = voci.get(f);
    if (!v) return null;
    if (v.length > 2) {
      try { const s = fs.statSync(f); if (s.mtimeMs !== v[2] || s.size !== v[3]) return null; } catch (_) { return null; }
    }
    return funzioni[v[0]];
  };
  const risolviDiPrima = Module._resolveFilename;
  Module._resolveFilename = function risolvi(chiesto, genitore, principale, opzioni) {
    if (genitore?.filename && !opzioni && (chiesto.startsWith('./') || chiesto.startsWith('../'))) {
      const f = path.join(path.dirname(genitore.filename), chiesto);
      if (voci.has(f)) return f;
      if (voci.has(`${f}.js`)) return `${f}.js`;
    }
    return risolviDiPrima.call(this, chiesto, genitore, principale, opzioni);
  };
  const caricaDiPrima = Module._extensions['.js'];
  Module._extensions['.js'] = function carica(modulo, f) {
    const fn = valida(f);
    if (!fn) return caricaDiPrima(modulo, f);
    const chiedi = (id) => modulo.require(id);
    chiedi.resolve = (id, opzioni) => Module._resolveFilename(id, modulo, false, opzioni);
    chiedi.main = process.mainModule;
    chiedi.extensions = Module._extensions;
    chiedi.cache = Module._cache;
    return fn.call(modulo.exports, modulo.exports, chiedi, modulo, f, path.dirname(f));
  };
  const primaDi = Error.prepareStackTrace;
  Error.prepareStackTrace = (errore, passi) => {
    const testo = primaDi ? primaDi(errore, passi) : [Error.prototype.toString.call(errore), ...passi.map((p) => `    at ${p}`)].join('\n');
    return typeof testo === 'string' ? traduci(testo, unito, indice.file, radice) : testo;
  };
}

/** Ad avvio finito: la copia compilata per la volta dopo, con dentro anche le funzioni già usate. */
function scrivi() {
  const s = stato;
  if (!s) return;
  const { script } = s;
  s.script = null;
  try {
    if (script) {
      const dati = script.createCachedData();
      const testata = Buffer.alloc(TESTATA);
      testata.writeUInt32LE(zlib.crc32(dati), 0);
      fs.mkdirSync(s.dati, { recursive: true });
      scriviIntero(s.compilata, Buffer.concat([testata, dati]));
    }
    // Anche quando basta quella del pacchetto: le copie delle versioni di prima sono una decina di MB l'una.
    for (const nome of fs.readdirSync(s.dati)) {
      if (nome.endsWith('.bin') && nome !== path.basename(s.compilata)) fs.rmSync(path.join(s.dati, nome), { force: true });
    }
  } catch (_) {}
}

module.exports = { accendi, scrivi, componi, perIlPacchetto, traduci, colNumero, stato: () => stato && { moduli: stato.moduli, buona: stato.buona }, CARTELLA, NEL_PACCHETTO };
