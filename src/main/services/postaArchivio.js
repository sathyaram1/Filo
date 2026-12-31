// Dove vive la memoria della posta (#535): una voce per mail letta, in file propri (userData/posta), e uno stato piccolo
// (casella conosciuta, classi di avvisi, da dove riprendere le più vecchie). Come si cerca lo dice src/shared/postaMemoria.js.
// Chi legge le mail è postaGiro.js. L'incognito non legge e non scrive. Prove: tests/posta-giro.spec.mjs.

'use strict';

const path = require('node:path');
const { createHash } = require('node:crypto');
const { creaDeposito } = require('./depositoAggiunte');
const Disco = require('../shim/storage');

const M = () => globalThis.SN_POSTA_MEMORIA;
const Storage = () => globalThis.SN_STORAGE;
const STATO = () => globalThis.SN_CONST.STORAGE_KEYS.FILO_POSTA;
// Sotto questa chiave la memoria entra nel backup di «Esporta dati» e ne riesce.
const CHIAVE_BACKUP = 'sn_posta_memoria';

function cartella() {
  const root = require('../variabiliDiProva').variabileDiProva('FILO_USER_DATA') || require('electron').app.getPath('userData');
  return path.join(root, 'posta');
}

const impronta = (s) => createHash('sha256').update(String(s)).digest('hex').slice(0, 32);
const norma = (s) => String(s == null ? '' : s).normalize('NFKC').replace(/\s+/g, ' ').trim().toLowerCase();
// `codice` è quello che Gmail dà al messaggio; senza, mittente, data e oggetto. Le parentesi della data («(3 ore fa)»)
// cambiano a ogni lettura: la stessa mail avrebbe ogni volta un id nuovo.
const idMail = ({ codice, indirizzo, data, oggetto }) => `m:${impronta(codice || [indirizzo, String(data || '').replace(/\(.*?\)/g, ''), oggetto].map(norma).join('|'))}`;
const idRiga = (firma) => `r:${impronta(norma(firma))}`;

const eMail = (r) => !!r && !r.tolta && !r.nonLetta && !r.vista && !!r.da;

function meseDi(r) {
  const t = Date.parse((eMail(r) && r.data) || r.quando || '');
  return Number.isNaN(t) ? null : new Date(t).toISOString().slice(0, 7);
}

let apertura = null;
function apri() {
  if (!apertura) {
    apertura = (async () => { const d = creaDeposito({ cartella: cartella(), meseDi }); await d.carica(); return d; })();
    apertura.catch(() => { apertura = null; });
  }
  return apertura;
}

let ordinate = null;
function cambiata() {
  ordinate = null;
  annuncia();
}
function annuncia() {
  try { globalThis.SN_BROADCAST_FILO((ambito) => (ambito ? null : { type: globalThis.SN_MSG.MSG.POSTA_CAMBIATA })); } catch (_) {}
}

// Le mail lette, dalle più recenti: per data della mail, non per quando Filo le ha lette.
async function voci() {
  if (Disco.inIncognito()) return [];
  if (!ordinate) ordinate = (await apri()).tutti().filter(eMail).sort(M().piuRecenti);
  return ordinate;
}
async function nonLette() {
  if (Disco.inIncognito()) return [];
  return (await apri()).tutti().filter((r) => r.nonLetta);
}
async function conosce(id) {
  return !!(await apri()).prendi(id);
}
async function prendi(id) {
  if (Disco.inIncognito()) return null;
  const r = (await apri()).prendi(String(id || ''));
  return eMail(r) || (r && r.nonLetta) ? r : null;
}

async function registra(voce) {
  if (Disco.inIncognito()) return null;
  const r = (await apri()).aggiungi(voce);
  if (r) cambiata();
  return r;
}
async function aggiorna(id, patch) {
  const r = (await apri()).aggiorna(id, patch);
  if (r) cambiata();
  return r;
}

const adesso = () => new Date().toISOString();
// La riga dell'elenco è stata letta: del suo testo non resta niente. `parziale`: i messaggi più vecchi no.
async function segnaVista(idDellaRiga, { parziale = false } = {}) {
  const d = await apri();
  const c = d.prendi(idDellaRiga);
  if (c) d.togli([idDellaRiga]);
  d.aggiungi({ id: idDellaRiga, vista: true, quando: adesso(), ...(parziale ? { parziale: true } : {}) });
  if (c && c.nonLetta) cambiata();
}
// Una riga già passata di qui non si riapre; le più vecchie riaprono quelle lette in parte.
async function rigaConosciuta(idDellaRiga, { vecchie = false } = {}) {
  const r = (await apri()).prendi(idDellaRiga);
  return !!r && !(vecchie && r.parziale);
}
async function segnaNonLetta(idDellaRiga, riga, errore) {
  const r = (await apri()).aggiungi({
    id: idDellaRiga, nonLetta: true, quando: adesso(), errore: String(errore || ''),
    // Serve a «Riprova» anche dopo un riavvio.
    riga: { firma: riga.firma, indirizzi: riga.indirizzi || [], mittente: riga.mittente, oggetto: riga.oggetto, data: riga.data },
    da: M().mittente({ indirizzo: (riga.indirizzi || [])[0], nome: riga.mittente }), data: M().dataGmail(riga.data), oggetto: String(riga.oggetto || ''),
  });
  if (r) cambiata();
}
async function dimenticaNonLetta(id) {
  const d = await apri();
  const r = d.prendi(id);
  if (!r || !r.nonLetta) return null;
  d.togli([id]);
  cambiata();
  return r;
}

// Cancellata dall'utente: dal disco sparisce il testo, resta l'impronta, o il giro dopo la rileggerebbe.
async function togli(ids) {
  if (Disco.inIncognito()) return 0;
  const d = await apri();
  const via = (Array.isArray(ids) ? ids : [ids]).map(String).filter((id) => { const r = d.prendi(id); return eMail(r) || (r && r.nonLetta); });
  if (!via.length) return 0;
  d.togli(via);
  d.aggiungiMolti(via.map((id) => ({ id, ...(id.startsWith('r:') ? { vista: true } : { tolta: true }), quando: adesso() })));
  cambiata();
  return via.length;
}
async function svuota() {
  const d = await apri();
  return togli(d.tutti().filter((r) => eMail(r) || r.nonLetta).map((r) => r.id));
}

// «Cancella tutti i dati»: vanno via anche le impronte.
async function azzera() {
  if (Disco.inIncognito()) return;
  (await apri()).svuota();
  cambiata();
}

// ── Lo stato piccolo ────────────────────────────────────────────────────────
let codaStato = Promise.resolve();
async function stato() {
  const s = await Storage().getRaw(STATO(), null);
  return s && typeof s === 'object' ? s : {};
}
function cambiaStato(fn) {
  const giro = codaStato.then(async () => {
    const prima = await stato();
    const dopo = { ...prima, ...(fn(prima) || {}) };
    if (JSON.stringify(dopo) !== JSON.stringify(prima)) await Storage().setRaw(STATO(), dopo);
    return dopo;
  });
  codaStato = giro.catch(() => {});
  return giro;
}

// ── Backup ──────────────────────────────────────────────────────────────────
async function perBackup() {
  return (await voci()).map(({ avviso: _a, proposte: _p, ...r }) => r);
}
// Rimette le mail che mancano. Una proposta o un avviso scritti in un file non si riprendono: potrebbe averli scritti chiunque.
async function importa(lista) {
  if (Disco.inIncognito() || !Array.isArray(lista)) return 0;
  const buone = lista.filter((r) => r && typeof r === 'object' && /^m:[0-9a-f]{32}$/.test(String(r.id)) && r.da)
    .map((r) => ({ ...M().voce(r, r, Date.parse(r.letta) || Date.now()), id: r.id }));
  const n = (await apri()).aggiungiMolti(buone, { inCoda: true }).length;
  if (n) cambiata();
  return n;
}

module.exports = {
  CHIAVE_BACKUP, idMail, idRiga, voci, nonLette, conosce, prendi, registra, aggiorna, segnaVista, rigaConosciuta, segnaNonLetta,
  dimenticaNonLetta, togli, svuota, azzera, stato, cambiaStato, perBackup, importa, annuncia,
};
