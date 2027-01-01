// Quello che la porta delle uscite deve sapere del disco e delle letture di prima, per lasciare qui un codice letto senza
// farlo uscire al passo dopo (D-24). Le regole stanno in src/shared/comandiLocali.js e linkDelMittente.js.
// Prove: tests/unit/usciteDopoUnCodice.test.mjs.

const fs = require('node:fs');
const path = require('node:path');
const { cosaNomina, dentro } = require('./cosaNomina');

const MAX_FILE= 1024 * 1024;
const MAX_FILE_LETTI = 100;
const MAX_SCRITTI = 5000;
const MAX_COLLEGAMENTI = 5000;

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

function completaPerimetro(perimetro, shell) {
  perimetro.shell = shell;
  perimetro.sincronizzate = [process.env.OneDrive, process.env.OneDriveConsumer, process.env.OneDriveCommercial].filter(Boolean);
  Object.defineProperty(perimetro, 'reale', { value: reale });
  return perimetro;
}

// I file in cui un comando di Filo ha messo un dato letto: da lì in poi mandarli è un'uscita. `derivati`: quelli che un
// comando ha fatto da loro (una copia, un archivio, uno script che li apre), dove il dato può non riconoscersi. Per tutti e
// due file → { testo, quando }. In memoria: dopo un riavvio resta la lettura dei file che un comando di rete nomina.
const scritti = new Map();
const derivati = new Map();
function annota(mappa, file, testo) {
  mappa.delete(file);
  mappa.set(file, { testo, quando: Date.now() });
  while (mappa.size > MAX_SCRITTI) mappa.delete(mappa.keys().next().value);
}

const statDi = (p) => { try { return fs.statSync(p); } catch (_) { return null; } };
// Nominato da un comando e mai cambiato da allora, un file non è nato da lì. L'orologio del disco è più grosso del nostro.
const natoDa = (p, quando) => { const s = statDi(p); return !!s && s.isFile() && s.ctimeMs >= quando - 50; };

function leggiFile(p) {
  let fd = null;
  try {
    // Solo un file vero: una coda con nome o un dispositivo bloccherebbero il main all'apertura.
    if (!fs.statSync(p).isFile()) return '';
    fd = fs.openSync(p, 'r');
    const buf = Buffer.alloc(MAX_FILE);
    const n = fs.readSync(fd, buf, 0, MAX_FILE, 0);
    // PowerShell di Windows scrive in UTF-16.
    return buf.subarray(0, n).toString(buf[0] === 0xff && buf[1] === 0xfe ? 'utf16le' : 'utf8');
  } catch (_) { return ''; } finally {
    if (fd != null) { try { fs.closeSync(fd); } catch (_) {} }
  }
}

const chiave = (s, perimetro) => (perimetro.maiuscole ? s.toLowerCase() : s);

// Il dato che c'è nei file segnati per cui `vale` dice sì, a comando non ancora eseguito: `[file, testo]`.
function dentroIFile(n, perimetro, vale) {
  const testi = [];
  for (const [f] of scritti) if (vale(f)) testi.push([f, leggiFile(f)]);
  for (const [f, d] of derivati) if (natoDa(f, d.quando) && vale(f)) testi.push([f, d.testo]);
  // «codice.txt.gz» accanto a «codice.txt»: molti programmi scrivono accanto al file senza dirlo nel comando.
  for (const [f, d] of [...scritti, ...derivati]) {
    for (const p of n.percorsi) if (chiave(p, perimetro).startsWith(`${chiave(f, perimetro)}.`) && natoDa(p, d.quando)) testi.push([p, d.testo]);
  }
  return testi.filter(([, t]) => t);
}

// Il testo che un comando porterebbe fuori oltre a quello che scrive. Chi nomina un file con un codice dentro e non è di
// quelli che restano qui lo fa uscire, qualunque programma usi; una cartella conta solo se arriva alla rete.
async function allegatiDi(n, perimetro, appunti) {
  const out = [];
  const metti = (testo, scritto) => { if (testo && out.length < MAX_FILE_LETTI) out.push({ testo, scritto }); };
  const nominati = new Set([...scritti.keys(), ...derivati.keys()].filter((f) => n.diretto(f)));
  const visti = new Set();
  for (const [f, testo] of dentroIFile(n, perimetro, (f) => nominati.has(f) || n.esce(f))) { visti.add(f); metti(testo, true); }
  if (n.rete || nominati.size) for (const p of n.percorsi) if (!visti.has(p) && out.length < MAX_FILE_LETTI) metti(leggiFile(p), false);
  if (n.appunti) metti(await appunti(), true);
  return out;
}

// I file che questo comando farà dal dato letto: all'invio vale solo chi da allora è cambiato.
async function segnaDerivati(n, resta, perimetro, appunti) {
  const testi = dentroIFile(n, perimetro, (f) => n.diretto(f) || n.tocca(f));
  if (n.appunti) testi.push(['', await appunti()]);
  const segna = (p, da) => {
    const altri = da.filter(([f, t]) => t && f !== p).map(([, t]) => t);
    if (altri.length && !statDi(p)?.isDirectory()) annota(derivati, p, altri.join('\n').slice(0, MAX_FILE));
  };
  if (!resta) for (const p of [...n.percorsi, ...n.arrivi]) segna(p, testi);
  for (const { da, a } of resta || []) {
    if (!da) { segna(a, testi); continue; }
    for (const x of testi) {
      if (!dentro(da, x[0], perimetro.maiuscole)) continue;
      const dopo = x[0].slice(da.length);
      for (const p of [a + dopo, path.join(a, path.basename(da)) + dopo]) segna(p, [x]);
    }
  }
}

// I link dei mittenti già letti, con i valori che riportano: la conversazione dopo non ha più il messaggio davanti.
const collegamenti = new Map();
function ricordaCollegamenti(testi) {
  const X = globalThis.SN_URL_EXFIL;
  if (!X || !X.collegamentiDaRicordare) return;
  for (const t of testi) {
    for (const { url, valori } of X.collegamentiDaRicordare(t)) {
      const prima = collegamenti.get(url) || [];
      collegamenti.delete(url);
      collegamenti.set(url, [...new Set([...prima, ...valori])]);
    }
  }
  while (collegamenti.size > MAX_COLLEGAMENTI) collegamenti.delete(collegamenti.keys().next().value);
}

// Un comando o un gesto di Filo può aver preparato un file o una finestra: da lì quello che vi si legge non prova più chi
// ha scritto un link. Le letture di prima sono già ricordate.
let preparabile = false;
function ricordaDalleAzioni(azioni) {
  const M = globalThis.SN_LINK_DEL_MITTENTE;
  if (!M) return;
  ricordaCollegamenti(M.messaggiLetti(azioni, preparabile));
  if ((Array.isArray(azioni) ? azioni : []).some((a) => a && (M.prepara(a) || (a._output && a._output.fatto)))) preparabile = true;
}
const delleLetture = () => ({ collegamenti, preparabile });

// Per la porta: la cartella e la shell del comando, e cosa porterebbe fuori dai file e dagli appunti.
async function delComando(action, base, shell, { appunti = async () => await require('electron').clipboard.readText() } = {}) {
  const L = globalThis.SN_COMANDI_LOCALI;
  const perimetro = completaPerimetro(base, shell);
  if (globalThis.SN_LINK_DEL_MITTENTE.prepara(action)) preparabile = true;
  const locale = L.azioneLocale(action, perimetro);
  const negliAppunti = async () => { try { return String((await appunti()) || ''); } catch (_) { return ''; } };
  const allegati = [];
  // Segnato e mai fatto: quello che Filo ci scrive adesso non viene da lì.
  if (locale && derivati.has(locale.file) && !natoDa(locale.file, derivati.get(locale.file).quando)) derivati.delete(locale.file);
  for (const comando of L.comandoDi(action)) {
    const n = cosaNomina(comando, perimetro);
    const resta = locale ? (locale.file ? [{ da: '', a: locale.file }] : []) : L.restaQui(comando, perimetro);
    if (!resta) allegati.push(...await allegatiDi(n, perimetro, negliAppunti));
    await segnaDerivati(n, resta, perimetro, negliAppunti);
  }
  if (locale && locale.file) annota(scritti, locale.file, `${leggiFile(locale.file)}\n${locale.testo}`);
  return { perimetro, allegati };
}

module.exports = { completaPerimetro, delComando, delleLetture, ricordaDalleAzioni, ricordaCollegamenti };
