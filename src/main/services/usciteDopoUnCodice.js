// Quello che la porta delle uscite deve sapere del disco e delle letture di prima, per lasciare qui un codice letto senza
// farlo uscire al passo dopo (D-24). Le regole stanno in src/shared/comandiLocali.js e linkDelMittente.js.
// Prove: tests/unit/usciteDopoUnCodice.test.mjs.

const fs = require('node:fs');
const { cosaNomina } = require('./cosaNomina');
const C = require('./codiciNeiFile');

const MAX_FILE_LETTI = 100;
const MAX_COLLEGAMENTI = 5000;
const TROPPO_GRANDE = 'usava una cartella troppo grande per controllare che non ci sia';

function completaPerimetro(perimetro, shell) {
  perimetro.shell = shell;
  perimetro.sincronizzate = [process.env.OneDrive, process.env.OneDriveConsumer, process.env.OneDriveCommercial].filter(Boolean);
  Object.defineProperty(perimetro, 'reale', { value: C.reale });
  return perimetro;
}

const eCartella = (p) => { try { return fs.statSync(p).isDirectory(); } catch (_) { return false; } };
const tuttiI = (liste) => [...new Map(liste.flat().map((v) => [`${v.regola}:${v.valore}`, v])).values()];

// I codici che un comando prende dai file in cui Filo li ha scritti: nei posti che può mandare fuori (`escono`), e in
// quelli che mette in un altro file (`toccati`), a comando non ancora eseguito.
async function guardaIFile(n, perimetro) {
  const noti = new Map();
  for (const [f, t] of C.tracce()) if (n.diretto(f) || n.esce(f) || n.tocca(f)) noti.set(f, C.valoriDi(f, t));
  const fuori = await C.cerca(n.escono, perimetro);
  // Un comando già fermo non farà nessun file.
  const fermo = fuori.oltre || [...fuori.trovati.keys()].some((f) => n.diretto(f) || n.esce(f));
  const nasceQualcosa = !fermo && (n.arrivi.length > 0 || n.percorsi.some((p) => !eCartella(p)));
  const dentro = nasceQualcosa ? await C.cerca(n.toccati, perimetro) : { trovati: new Map(), oltre: false };
  const codici = new Map([...noti, ...dentro.trovati, ...fuori.trovati].filter(([, v]) => v.length));
  return { codici, oltre: fuori.oltre, nonSo: fuori.oltre || dentro.oltre };
}

// Il testo che un comando porterebbe fuori oltre a quello che scrive. Chi nomina un file con un codice dentro e non è di
// quelli che restano qui lo fa uscire, qualunque programma usi; una cartella conta solo se arriva alla rete.
async function allegatiDi(n, { codici, oltre }, appunti) {
  const out = [];
  const metti = (testo, scritto) => { if (testo && out.length < MAX_FILE_LETTI) out.push({ testo, scritto }); };
  const visti = new Set();
  let nominati = false;
  for (const [f, valori] of codici) {
    const diretto = n.diretto(f);
    nominati = nominati || diretto;
    if (diretto || n.esce(f)) { visti.add(f); metti(valori.map((v) => v.valore).join('\n'), true); }
  }
  if (n.rete || nominati) for (const p of n.percorsi) if (!visti.has(p) && out.length < MAX_FILE_LETTI) metti(C.leggiFile(p), false);
  if (oltre) out.push({ testo: tuttiI([...C.tracce().values()].map((t) => t.valori)).map((v) => v.valore).join('\n'), scritto: true, come: TROPPO_GRANDE });
  if (n.appunti) metti(await appunti(), true);
  return out;
}

// I file che questo comando farà dal codice: all'invio vale solo chi da allora è cambiato.
function segnaDerivati(n, { codici, nonSo }, negliAppunti) {
  const tocca = [...codici].filter(([f]) => n.diretto(f) || n.tocca(f));
  for (const [f, valori] of tocca) if (!C.tracce().has(f)) C.annota(f, valori);
  const altrove = nonSo ? tuttiI([...C.tracce().values()].map((t) => t.valori)) : negliAppunti;
  for (const p of new Set([...n.percorsi, ...n.arrivi])) {
    const valori = tuttiI([altrove, ...tocca.filter(([f]) => f !== p).map(([, v]) => v)]);
    if (valori.length && !eCartella(p)) C.annota(p, valori, true);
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
  const letti = require('./segretiLetti').tutti();
  const allegati = [];
  C.aggiorna();
  for (const comando of L.comandoDi(action)) {
    const resta = locale ? [] : L.restaQui(comando, perimetro);
    // Copiare, spostare e rinominare non lasciano niente da segnare: il file nuovo si riconosce da quello che contiene.
    if (resta && !resta.length) continue;
    const n = cosaNomina(comando, perimetro);
    const copiati = n.appunti ? C.quali(await negliAppunti(), letti) : [];
    if (resta) {
      const valori = tuttiI([copiati, ...[...C.tracce()].filter(([f]) => n.diretto(f) || n.tocca(f)).map(([f, t]) => C.valoriDi(f, t))]);
      for (const a of resta) C.annota(a, valori);
      continue;
    }
    const file = await guardaIFile(n, perimetro);
    allegati.push(...await allegatiDi(n, file, negliAppunti));
    segnaDerivati(n, file, copiati);
  }
  if (locale && locale.file) {
    C.maiFatto(locale.file);
    C.annota(locale.file, C.quali(locale.testo, letti));
    // Uno script che nomina un file col codice lo manderà quando parte, e dentro il codice non c'è.
    const n = cosaNomina(locale.testo, perimetro);
    const { codici, nonSo } = await guardaIFile(n, perimetro);
    const nominati = nonSo ? [...C.tracce().values()].map((t) => t.valori) : [...codici].filter(([f]) => f !== locale.file && (n.diretto(f) || n.esce(f))).map(([, v]) => v);
    C.annota(locale.file, tuttiI(nominati), true);
  }
  return { perimetro, allegati };
}

// A comando finito: i file che ha fatto si riconoscono poi anche con un altro nome.
const comandoFinito = () => { try { C.aggiorna(); } catch (e) { console.warn('[Filo] codici nei file non segnati', e?.message || e); } };

module.exports = { completaPerimetro, delComando, comandoFinito, delleLetture, ricordaDalleAzioni, ricordaCollegamenti };
