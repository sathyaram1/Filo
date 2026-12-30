// La fiducia del terminale (#1313): gli autori a cui l'utente ha detto sì e ciò che è arrivato da fuori (cloni, scaricati).
// Non decide il costo: lo dà costoDettaglio (src/shared/cmdClassify.js) coi dati che questo modulo mette nel perimetro.
// Prima di lanciare sposta nel cestino i file che il comando sostituirebbe: se non ci riesce, il comando non parte.

const fs = require('node:fs');
const path = require('node:path');

// Abbondante: un clone o uno scaricamento al giorno per anni. Oltre, i più vecchi tornano a valere come progetti tuoi.
const ARRIVATI_MAX = 2000;
const FIDATI_MAX = 2000;
// Un file più grande si guarda solo nel suo primo pezzo: un segreto sta quasi sempre in cima (chiavi, .env).
const SEGRETO_LETTI_MAX = 1024 * 1024;

const chiave = () => (globalThis.SN_CONST && globalThis.SN_CONST.STORAGE_KEYS.FILO_TERMINALE_FIDUCIA) || 'filo_terminale_fiducia';
const Storage = () => globalThis.SN_STORAGE;

function pulisci(v) {
  const x = v && typeof v === 'object' ? v : {};
  // «ignoto» non è un autore: una versione vecchia lo ricordava, e valeva per ogni programma senza provenienza (#1908.2).
  const fidati = Array.isArray(x.fidati)
    ? [...new Set(x.fidati.filter((a) => typeof a === 'string' && a.trim()).map((a) => a.trim().toLowerCase()))].filter((a) => a !== 'ignoto') : [];
  const arrivati = Array.isArray(x.arrivati)
    ? x.arrivati.filter((a) => a && typeof a.percorso === 'string' && a.percorso && typeof a.autore === 'string' && a.autore)
      .map((a) => ({ percorso: a.percorso, autore: a.autore.toLowerCase(), cartella: a.cartella === true, quando: Number(a.quando) || 0 }))
    : [];
  return { fidati, arrivati };
}

async function leggi() {
  try { return pulisci(await Storage().getRaw(chiave(), {})); } catch (_) { return pulisci(null); }
}
async function scrivi(dati) {
  await Storage().setRaw(chiave(), { fidati: dati.fidati.slice(-FIDATI_MAX), arrivati: dati.arrivati.slice(-ARRIVATI_MAX) });
}

function inizioDi(percorso) {
  let fd = null;
  try {
    // Solo un file vero: una coda con nome (FIFO) o un dispositivo bloccherebbero il main all'apertura.
    if (!fs.statSync(percorso).isFile()) return '';
    fd = fs.openSync(percorso, 'r');
    const buf = Buffer.alloc(SEGRETO_LETTI_MAX);
    const n = fs.readSync(fd, buf, 0, SEGRETO_LETTI_MAX, 0);
    return buf.subarray(0, n).toString('utf8');
  } catch (_) {
    return '';
  } finally {
    if (fd != null) { try { fs.closeSync(fd); } catch (_) {} }
  }
}

// Il segreto in un file che il comando spedirebbe: la regola è quella delle uscite (SN_AUTONOMIA.segreto).
const conSegreto = (testo, letti = null) => {
  try { return !!globalThis.SN_AUTONOMIA.segreto(testo, { letti }); } catch (_) { return false; }
};
const segretoIn = (percorso) => conSegreto(inizioDi(percorso));

// La sonda per un comando: un primo conto del costo dice quali file spedirebbe, e il thread li legge prima del conto vero,
// che chiede qui più volte. Un file da 1 MB nel processo principale lo fermerebbe per secondi (#2926).
async function sondaPer(comando, perimetro) {
  const spediti = new Set();
  Object.defineProperty(perimetro, 'segretoIn', { value: (p) => { spediti.add(p); return false; }, configurable: true });
  try { globalThis.SN_CMD_CLASSIFY.costoDettaglio(comando, perimetro); } catch (_) {}
  const letti = new Map();
  for (const p of spediti) {
    const testo = inizioDi(p);
    if (testo) try { letti.set(p, conSegreto(testo, await require('./pavimentoIsolato').leggi('uscita', testo))); } catch (_) {}
  }
  return (p) => (letti.has(p) ? letti.get(p) : segretoIn(p));
}

// I pacchetti noti della configurazione remota (config/models, pacchettiNoti): si rileggono quando cambiano.
let notiUsati;
function aggiornaPacchettiNoti() {
  let remoto = null;
  try { remoto = require('./defaultsStore').get().pacchettiNoti || null; } catch (_) { remoto = null; }
  if (remoto === notiUsati) return;
  notiUsati = remoto;
  try { globalThis.SN_CMD_CLASSIFY.usaPacchettiNoti(remoto); } catch (_) { /* resta l'elenco di serie */ }
}

// Il perimetro del comando con quello che serve al costo: chi è fidato, cosa è arrivato, la sonda dei segreti.
async function nelPerimetro(perimetro, comando = '') {
  if (!perimetro || typeof perimetro !== 'object') return perimetro;
  aggiornaPacchettiNoti();
  const d = await leggi();
  perimetro.fidati = d.fidati;
  perimetro.arrivati = d.arrivati.map(({ percorso, autore, cartella }) => ({ percorso, autore, cartella }));
  Object.defineProperty(perimetro, 'segretoIn', { value: comando ? await sondaPer(comando, perimetro) : segretoIn, configurable: true });
  return perimetro;
}

// Prima di lanciare: i file che il comando sostituirebbe vanno nel cestino del sistema. `trashItem` si passa nei test.
async function primaDiLanciare(comando, perimetro, { trashItem = null } = {}) {
  const C = globalThis.SN_CMD_CLASSIFY;
  let d = null;
  try { d = C.costoDettaglio(String(comando || ''), perimetro); } catch (_) { d = null; }
  if (!d) return { ok: true, dettaglio: null, cestinati: [] };
  const Cestino = require('./cestino');
  const lotto = Cestino.nuovoLotto();
  const cestinati = [];
  for (const f of d.cestino) {
    try {
      // Fra la domanda e il lancio il file può essere sparito: non c'è niente da salvare.
      if (!fs.existsSync(f)) continue;
      // Senza una delle sue sorgenti (un nome sbagliato) la copia fallisce: il file resta dov'è, non va nel cestino.
      const servono = (d.servono && d.servono[f]) || [];
      if (servono.some((s) => !fs.existsSync(s))) continue;
      await Cestino.cestina(f, { lotto, trashItem });
      cestinati.push(f);
    } catch (_) {
      return { ok: false, dettaglio: d, cestinati, errore: `Non sono riuscito a spostare nel cestino «${path.basename(f)}», che il comando avrebbe sostituito: il comando non è partito. Puoi spostarlo tu e riprovare.` };
    }
  }
  return { ok: true, dettaglio: d, cestinati };
}

// Dopo il lancio: un costo 4 con un autore lo ha confermato l'utente con la parola, e da lì l'autore è fidato;
// ciò che il comando ha portato dentro si ricorda se è andato a buon fine.
async function dopoIlLancio(dettaglio, { riuscito = false } = {}) {
  if (!dettaglio) return;
  const nuoviFidati = dettaglio.costo >= 4 ? dettaglio.fiducia.map((f) => f.autore) : [];
  const nuoviArrivati = riuscito ? dettaglio.arrivati : [];
  if (!nuoviFidati.length && !nuoviArrivati.length) return;
  const d = await leggi();
  for (const a of nuoviFidati) if (!d.fidati.includes(a)) d.fidati.push(a);
  const ora = Date.now();
  // I vecchi se ne vanno prima, tutti insieme: un file nuovo può avere più autori, e restano tutti.
  const rifatti = new Set(nuoviArrivati.map((a) => a.percorso));
  d.arrivati = d.arrivati.filter((x) => !rifatti.has(x.percorso));
  for (const a of nuoviArrivati) d.arrivati.push({ percorso: a.percorso, autore: String(a.autore).toLowerCase(), cartella: a.cartella === true, quando: ora });
  await scrivi(d);
}

// Per Preferenze: gli autori fidati, da vedere e da togliere. Un file scaricato si mostra col suo percorso.
async function elenco() {
  const d = await leggi();
  return d.fidati.map((a) => (a.startsWith('file:') ? { autore: a, file: a.slice(5) } : { autore: a }));
}
async function togli(autore) {
  const a = String(autore || '').toLowerCase();
  const d = await leggi();
  const prima = d.fidati.length;
  d.fidati = d.fidati.filter((x) => x !== a);
  if (d.fidati.length !== prima) await scrivi(d);
  return d.fidati.length !== prima;
}

module.exports = { nelPerimetro, primaDiLanciare, dopoIlLancio, elenco, togli, segretoIn, leggi };
