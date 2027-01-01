// I file dove è finito un codice che un comando di Filo ha scritto. Si riconoscono da quello che contengono, non dal posto:
// una copia, un nome nuovo, una cartella spostata o un riavvio non li nascondono. Chi li ferma: usciteDopoUnCodice.js.
// Prove: tests/unit/usciteDopoUnCodice.test.mjs.

const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const { createHash } = require('node:crypto');
const SegretiLetti = require('./segretiLetti');
const { combacia, dentro } = require('./nomiConJolly');

const MAX_PEZZO = 1024 * 1024;
const VOCE_ZIP = Buffer.from('PK\x03\x04', 'latin1');
const MAX_TRACCE = 5000;
// Un codice più corto combacia per caso con un anno o un prezzo: di lui si riconoscono il file e le sue copie identiche.
const MIN_CERCATO = 6;
// Un disco grande e pieno si guarda in pochi secondi; oltre, chi chiede lo sa e decide per il no.
const MAX_TEMPO = 20000;
// Quanto si lavora di fila prima di lasciare il passo al resto di Filo.
const FETTA = 8;

const statDi = (p) => { try { return fs.statSync(p); } catch (_) { return null; } };
// Nominato da un comando e mai cambiato da allora, un file non è nato da lì. L'orologio del disco è più grosso del nostro.
const natoDa = (s, quando) => !!s && s.isFile() && s.ctimeMs >= quando - 50;
const norma = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '');
const quali = (testo, valori) => globalThis.SN_URL_EXFIL.lettiNelTesto(testo, valori);

// Il percorso vero, coi collegamenti seguiti: di un file che ancora non c'è, quello della cartella che lo riceverà.
function reale(p) {
  const coda = [];
  for (let q = p; ;) {
    try { return path.join(fs.realpathSync.native(q), ...coda); } catch (e) {
      if (!e || (e.code !== 'ENOENT' && e.code !== 'ENOTDIR')) return '';
      // Un collegamento che punta a un posto che non c'è: scriverci lo crea lì.
      try { if (fs.lstatSync(q).isSymbolicLink()) return ''; } catch (_) {}
    }
    const su = path.dirname(q);
    if (su === q) return '';
    coda.unshift(path.basename(q));
    q = su;
  }
}

// L'inizio e la fine di un file: chi aggiunge una riga a un registro lungo la mette in fondo.
function leggi(p) {
  let fd = null;
  try {
    // Solo un file vero: una coda con nome o un dispositivo bloccherebbero il main all'apertura.
    const s = fs.statSync(p);
    if (!s.isFile()) return Buffer.alloc(0);
    fd = fs.openSync(p, 'r');
    const pezzo = (da) => { const b = Buffer.alloc(Math.min(MAX_PEZZO, s.size || MAX_PEZZO)); return b.subarray(0, fs.readSync(fd, b, 0, b.length, da)); };
    const testa = pezzo(0);
    return s.size > MAX_PEZZO ? Buffer.concat([testa, pezzo(Math.max(MAX_PEZZO, s.size - MAX_PEZZO))]) : testa;
  } catch (_) { return Buffer.alloc(0); } finally {
    if (fd != null) { try { fs.closeSync(fd); } catch (_) {} }
  }
}
// PowerShell di Windows scrive in UTF-16.
const testoDi = (b) => b.toString(b[0] === 0xff && b[1] === 0xfe ? 'utf16le' : 'utf8');
const leggiFile = (p) => testoDi(leggi(p));
// Gli archivi comuni (`.gz`, `.tgz`, `.zip`, gli oggetti di git) si aprono qui; gli altri si riconoscono dall'impronta.
function spacchetta(b) {
  const o = { finishFlush: zlib.constants.Z_SYNC_FLUSH, maxOutputLength: 32 * MAX_PEZZO };
  try {
    if ((b[0] === 0x1f && b[1] === 0x8b) || (b[0] === 0x78 && ((b[0] << 8) | b[1]) % 31 === 0)) return zlib.unzipSync(b, o);
  } catch (_) { return b; }
  if (!b.subarray(0, 4).equals(VOCE_ZIP)) return b;
  const pezzi = [b];
  for (let i = 0; i >= 0 && i + 30 < b.length; i = b.indexOf(VOCE_ZIP, i + 4)) {
    if (b.readUInt16LE(i + 8) !== 8) continue;
    try { pezzi.push(zlib.inflateRawSync(b.subarray(i + 30 + b.readUInt16LE(i + 26) + b.readUInt16LE(i + 28)), o)); } catch (_) {}
  }
  return Buffer.concat(pezzi);
}
const improntaDi =(b, misura) => `${misura}:${createHash('sha256').update(b).digest('hex')}`;

// Una traccia: { valori, primo, quando, trasformato, visto, impronta }. `trasformato`: un comando l'ha fatto dal codice
// (un archivio, uno script che apre il file) e il valore dentro può non riconoscersi.
const tracce = () => SegretiLetti.tracceNeiFile();

function annota(file, valori, trasformato = false) {
  if (!valori.length) return;
  const T = tracce();
  const prima = T.get(file);
  const tutti = new Map([...(prima ? prima.valori : []), ...valori].map(({ valore, regola }) => [`${regola}:${valore}`, { valore, regola }]));
  const ora = Date.now();
  // Un archivio già fatto resta fatto, anche se un comando dopo lo nomina di nuovo.
  const tiene = prima && (!trasformato || (prima.trasformato && natoDa(statDi(file), prima.quando)));
  T.delete(file);
  T.set(file, { valori: [...tutti.values()], primo: prima ? prima.primo : ora, quando: tiene ? prima.quando : ora, trasformato: trasformato || !!(prima && prima.trasformato) });
  while (T.size > MAX_TRACCE) T.delete(T.keys().next().value);
  SegretiLetti.salvaPresto();
}

// Segnato da un comando e mai fatto: quello che Filo ci scrive adesso non viene da lì.
function maiFatto(file) {
  const t = tracce().get(file);
  if (t && t.trasformato && !natoDa(statDi(file), t.quando)) tracce().delete(file);
}

// I codici che il file ha dentro adesso.
function valoriDi(file, t) {
  return t.trasformato && natoDa(statDi(file), t.quando) ? t.valori : quali(leggiFile(file), t.valori);
}

// Come sono fatti i file segnati, a comando finito: da lì si riconosce la copia di un archivio, o quella di un codice corto.
function aggiorna() {
  let cambiato = false;
  for (const [file, t] of tracce()) {
    const s = statDi(file);
    if (!s || !s.isFile() || s.ctimeMs === t.visto || (t.trasformato && !natoDa(s, t.quando))) continue;
    // Di due o tre lettere ce n'è ovunque.
    t.impronta = s.size > 3 && valoriDi(file, t).length ? improntaDi(leggi(file), s.size) : '';
    t.visto = s.ctimeMs;
    cambiato = true;
  }
  if (cambiato) SegretiLetti.salvaPresto();
}

// Cosa si cerca in una cartella, o null se nessun comando ha mai scritto un codice.
function ricercati(comeNome) {
  const T = tracce();
  if (!T.size) return null;
  const valori = new Map();
  const perMisura = new Map();
  const perFile = new Map();
  let dopo = Infinity;
  for (const [file, t] of T) {
    perFile.set(comeNome(file), t);
    dopo = Math.min(dopo, t.primo);
    for (const v of t.valori) if (norma(v.valore).length >= MIN_CERCATO) valori.set(`${v.regola}:${v.valore}`, v);
    if (!t.impronta) continue;
    const misura = Number(t.impronta.split(':')[0]);
    perMisura.set(misura, [...(perMisura.get(misura) || []), t]);
  }
  // Un file più vecchio del primo codice scritto non può averlo preso da lì. Le chiavette segnano l'ora ogni due secondi.
  return { valori: [...valori.values()].map((v) => ({ ...v, norma: norma(v.valore) })), perMisura, perFile, dopo: dopo - 2000 };
}

// I codici di un file trovato in una cartella.
function valoriTrovati(p, s, cosa, comeNome) {
  if (!s.size || s.ctimeMs < cosa.dopo) return [];
  const t = cosa.perFile.get(comeNome(p));
  if (t && t.trasformato && natoDa(s, t.quando)) return t.valori;
  // «codice.txt.gz» accanto a «codice.txt»: molti programmi scrivono accanto al file senza dirlo nel comando.
  for (let n = path.extname(p), q = p; n; n = path.extname(q)) {
    q = q.slice(0, -n.length);
    const u = cosa.perFile.get(comeNome(q));
    if (u && natoDa(s, u.quando)) return u.valori;
  }
  const b = leggi(p);
  for (const x of cosa.perMisura.get(s.size) || []) if (x.impronta === improntaDi(b, s.size)) return x.valori;
  const aperto = spacchetta(b);
  const n = norma(aperto.toString('latin1'));
  const forse = [...cosa.valori.filter((v) => n.includes(v.norma)), ...(t ? t.valori : [])];
  return forse.length ? quali(testoDi(aperto), forse) : [];
}

// I file col codice nei `posti`: { cartella, segs, fondo }, dove `segs` sono i pezzi coi jolly ancora da trovare sul disco e
// `fondo` dice se conta anche ciò che sta più sotto. `oltre`: non c'è stato il tempo di guardare tutto.
async function cerca(posti, { maiuscole = false, home = '' } = {}) {
  const comeNome = (x) => (maiuscole ? x.toLowerCase() : x);
  const cosa = posti.length ? ricercati(comeNome) : null;
  const trovati = new Map();
  if (!cosa) return { trovati, oltre: false };
  const casa = home ? reale(home) : '';
  const visti = new Set();
  const nuovo = (k) => !visti.has(k) && !!visti.add(k);
  const guarda = (p, s) => {
    if (!s || !nuovo(`f ${p}`)) return;
    const v = valoriTrovati(p, s, cosa, comeNome);
    if (v.length) trovati.set(p, v);
  };
  const inizio = Date.now();
  let fetta = inizio;
  // Di una cartella più su di quella personale conta solo lei: lì scrive Filo, e il disco intero non finirebbe mai.
  const daVedere = posti.map((x) => ({ p: casa && !x.segs.length && x.fondo && dentro(x.cartella, casa, maiuscole) ? casa : x.cartella, segs: x.segs, fondo: x.fondo }));
  while (daVedere.length) {
    const { p, segs, fondo } = daVedere.pop();
    const s = statDi(p);
    if (!s) continue;
    if (s.isFile()) { if (!segs.length) guarda(p, s); continue; }
    if (!s.isDirectory() || !(segs.length || fondo) || !nuovo(`d ${segs.join('/')} ${fondo} ${p}`)) continue;
    let voci = [];
    try { voci = fs.readdirSync(p, { withFileTypes: true }); } catch (_) {}
    for (const e of voci) {
      if (Date.now() - fetta > FETTA) {
        if (Date.now() - inizio > MAX_TEMPO) return { trovati, oltre: true };
        await new Promise((ok) => { setImmediate(ok); });
        fetta = Date.now();
      }
      if (segs.length && !combacia(comeNome(segs[0]), comeNome(e.name))) continue;
      const q = path.join(p, e.name);
      const resto = segs.slice(1);
      if (e.isSymbolicLink()) {
        // Un collegamento si segue una volta, e solo se resta nella cartella personale: lì scrive Filo.
        const vero = reale(q);
        if (!vero || !casa || !dentro(casa, vero, maiuscole) || !nuovo(`l ${resto.join('/')} ${fondo} ${vero}`)) continue;
      } else if (e.isFile()) { if (!resto.length) guarda(q, statDi(q)); continue; } else if (!e.isDirectory()) continue;
      daVedere.push({ p: q, segs: resto, fondo });
    }
  }
  return { trovati, oltre: false };
}

module.exports = { tracce, annota, maiFatto, valoriDi, aggiorna, cerca, leggiFile, reale, quali };
