// La cronologia di «Incolla» (immagini intere comprese) in un file suo, appunti.json: storage.json si riscrive per intero
// a ogni impostazione cambiata, e con dentro qualche immagine copiata pesava MB (#1258). L'incognito la tiene in RAM.
// Prove: tests/unit/cronologiaAppunti.test.mjs, tests/appunti-e-cache-fuori-dai-dati.spec.mjs.
'use strict';

const path = require('node:path');
const Disco = require('./scritturaAtomica');
const Storage = require('../shim/storage');

const NOME_FILE = 'appunti.json';
// Dentro ci sono anche le password copiate.
const MODO = 0o600;

function costanti() {
  if (!globalThis.SN_CONST) require('../../shared/constants.js');
  return globalThis.SN_CONST;
}
// Dove stava in storage.json: serve alla migrazione, e il backup la porta sotto questa chiave.
const chiave = () => costanti().STORAGE_KEYS.CLIPBOARD_HISTORY;

function file() {
  const root = require('../variabiliDiProva').variabileDiProva('FILO_USER_DATA') || require('electron').app.getPath('userData');
  return path.join(root, NOME_FILE);
}

const lista = (v) => (Array.isArray(v) ? v.filter((x) => x && typeof x === 'object' && !Array.isArray(x)) : []);
const copia = (x) => ({ ...x });

let voci = null;
let apertura = null;
// Un file che c'è ma non si lascia leggere non si sovrascrive: questa sessione ricorda in memoria.
let scrivibile = true;
let generazione = 0;
let suDisco = 0;
let coda = Promise.resolve(true);
let dellIncognito = [];

function testo() {
  return JSON.stringify({ v: 1, voci });
}

async function scriviOra() {
  const mia = generazione;
  if (mia <= suDisco) return true;
  try {
    // Una scrittura sincrona di chiusura arrivata nel frattempo è più nuova: questa non la copre.
    const ok = await Disco.scrivi(file(), testo(), { mode: MODO, primaDiRinominare: () => mia >= suDisco });
    if (ok) suDisco = Math.max(suDisco, mia);
    return ok;
  } catch (e) {
    console.warn('[appunti] cronologia non salvata:', e?.message || e);
    return false;
  }
}

// In fila: ogni scrittura parte dallo stato di quel momento, e l'ultima arriva per ultima.
function programma() {
  generazione++;
  if (!scrivibile) return Promise.resolve(false);
  coda = coda.then(scriviOra, scriviOra);
  return coda;
}

function scriviSubito() {
  if (!voci || !scrivibile || suDisco >= generazione) return;
  try {
    Disco.scriviSync(file(), testo(), { mode: MODO });
    suDisco = generazione;
  } catch (e) { console.warn('[appunti] cronologia non salvata alla chiusura:', e?.message || e); }
}
try {
  const { app } = require('electron');
  if (app && typeof app.on === 'function') for (const ev of ['before-quit', 'will-quit']) app.on(ev, scriviSubito);
} catch (_) {}

async function leggiFile() {
  Disco.togliTemporaneiUnaVolta(file());
  let buf;
  try { buf = await Disco.leggi(file()); } catch (e) {
    scrivibile = false;
    console.warn('[appunti] cronologia non letta:', e?.message || e);
    return null;
  }
  if (!buf) return null;
  try {
    const j = JSON.parse(Disco.togliBom(buf.toString('utf8')));
    return lista(j && j.voci);
  } catch (_) {
    try { await Disco.mettiDaParte(file()); } catch (_) { scrivibile = false; }
    return null;
  }
}

// La chiave vecchia se ne va solo dopo che il file nuovo è scritto: un arresto a metà rifà la migrazione, e le voci che
// stanno già nel file non si raddoppiano.
async function migra(dalFile) {
  const K = chiave();
  const vecchia = (await Storage.get(K))[K];
  if (vecchia === undefined) return;
  voci = dalFile
    ? require('./exportData').unisciAppunti(voci, lista(vecchia), costanti().CLIPBOARD_HISTORY_MAX).lista
    : lista(vecchia);
  if (!scrivibile || !(await programma())) return;
  await Storage.remove(K);
}

// Si apre fuori dall'incognito anche se a chiederlo è una sua finestra: lì la vista di storage.json è vuota.
function apri() {
  if (!apertura) {
    apertura = (async () => {
      const dalFile = await leggiFile();
      voci = dalFile || [];
      try { await Storage.fuoriDaIncognito(() => migra(dalFile !== null)); } catch (e) {
        console.warn('[appunti] migrazione da storage.json:', e?.message || e);
      }
    })();
    apertura.catch((e) => { console.warn('[appunti] apertura:', e?.message || e); apertura = null; });
  }
  return apertura;
}

async function leggi() {
  if (Storage.inIncognito()) return dellIncognito.map(copia);
  await apri();
  return voci.map(copia);
}

/**
 * Leggere, cambiare e scrivere senza un'attesa in mezzo: due copie arrivate insieme non si cancellano a vicenda.
 * `fn(voci)` riceve copie e torna la lista nuova, o null se non cambia niente. Torna la lista scritta, o null.
 */
async function cambia(fn) {
  const incognito = Storage.inIncognito();
  if (!incognito) await apri();
  const dopo = fn((incognito ? dellIncognito : voci).map(copia));
  if (!Array.isArray(dopo)) return null;
  const C = costanti();
  const nuove = regole().entroITetti(lista(dopo), { max: C.CLIPBOARD_HISTORY_MAX, byte: C.CLIPBOARD_HISTORY_MAX_BYTE });
  if (incognito) dellIncognito = nuove;
  else { voci = nuove; programma(); }
  return nuove.map(copia);
}

<<<<<<< ORIG_HEAD
const regole = () => { if (!globalThis.SN_CLIPBOARD) require('../../shared/clipboardHistory.js'); return globalThis.SN_CLIPBOARD; };

// Una voce porta solo i campi che la lista conosce, e la formattazione solo se dice più del testo: chi la manda può
// essere la pagina di un sito.
function normale(e) {
  if (!e || (e.type !== 'text' && e.type !== 'image')) return null;
  if (!globalThis.SN_FORME) require('../../shared/formeAppunti.js');
  const pulito = typeof e.html === 'string' && e.html ? globalThis.SN_FORME.pulisci(e.html) : '';
  const html = /<(?!\/?(?:div|p|br)\b)| style="/.test(pulito) ? { html: pulito } : {};
  if (e.type === 'text') return typeof e.text === 'string' && e.text ? { type: 'text', text: e.text, ...html } : null;
  if (typeof e.dataUrl !== 'string' || !/^data:image\//i.test(e.dataUrl)) return null;
  return { type: 'image', dataUrl: e.dataUrl, description: typeof e.description === 'string' ? e.description : '', ...html };
}

// La stessa immagine passata dagli appunti torna in un PNG diverso: si guardano i pixel, e solo se le misure scritte
// nei primi byte coincidono. Decodificarne una in 4K costa decine di millisecondi: l'impronta si ricorda (in RAM) finché
// la voce è in lista, e `scaldaImpronte` le prepara una alla volta prima del confronto.
const impronte = new Map();
function improntaDi(dataUrl) {
  if (!impronte.has(dataUrl)) {
    let i = '';
    try { i = require('./improntaPixel').impronta(dataUrl); } catch (_) {}
    impronte.set(dataUrl, i);
  }
  return impronte.get(dataUrl);
}
const forseUguali = (a, b) => a.type === 'image' && b.type === 'image' && a.dataUrl !== b.dataUrl && a.dataUrl.slice(0, 54) === b.dataUrl.slice(0, 54);
function stessaImmagine(a, b) {
  return forseUguali(a, b) && !!improntaDi(a.dataUrl) && improntaDi(a.dataUrl) === improntaDi(b.dataUrl);
}
async function scaldaImpronte(voce, qui) {
  if (voce.type !== 'image' || qui.some((x) => x.dataUrl === voce.dataUrl)) return;
  for (const x of qui.filter((v) => forseUguali(v, voce))) {
    if (improntaDi(x.dataUrl) === improntaDi(voce.dataUrl)) return;
    await new Promise((ok) => setImmediate(ok));
  }
}
function dimenticaImpronte() {
  if (!impronte.size) return;
  const vive = new Set([...(voci || []), ...dellIncognito].map((v) => v.dataUrl));
  for (const k of impronte.keys()) if (!vive.has(k)) impronte.delete(k);
}

// Ricopiato con spazi o a capo diversi è un testo nuovo (gli a capo di Windows no), e così lo stesso testo con un'altra
// formattazione: la guardia li tiene al posto della voce di prima.
const comeScritto = (s) => String(s || '').replace(/\r\n?/g, '\n');
const diversa = (prima, voce) => voce.type === 'text'
  && (comeScritto(prima.text) !== comeScritto(voce.text) || (!!voce.html && voce.html !== prima.html));

// Le etichette che tengono il posto di una descrizione: non la coprono se c'è già, e non contano come una.
const SEGNAPOSTI = ['clipboard_image_pending', 'clipboard_image_no_model', 'clipboard_image_delicata', 'clipboard_image_senza_descrizione', 'clipboard_image_non_descritta'];
const descrizioneVera = (x) => {
  const s = (x && x.description) || '';
  return s && !(globalThis.SN_I18N && SEGNAPOSTI.some((k) => globalThis.SN_I18N.t(k) === s)) ? s : '';
};

async function scelta() {
  const K = costanti().STORAGE_KEYS.SETTINGS;
  const s = (await Storage.get(K))[K];
  return costanti().sceltaAppunti(s && s.cronologiaAppunti);
}

function avvisaTroppoGrande(byte) {
  const N = globalThis.SN_NUMERI;
  const I18n = globalThis.SN_I18N;
  if (!N || !I18n) return;
  const testo = I18n.t('clipboard_troppo_grande').replace('%s', N.byte(byte, { perEccesso: true })).replace('%m', N.byte(costanti().CLIPBOARD_VOCE_MAX_BYTE));
  require('./avvisoFinestra').avvisoNellaFinestra(testo, { chiave: 'appunti-troppo-grande', tipo: 'copia_troppo_grande', durataSec: 12, incognito: Storage.inIncognito() });
}

const annuncia = () => {
  try {
    if (!globalThis.SN_MSG) return;
    require('./broadcast').broadcastToFiloPages({ type: globalThis.SN_MSG.MSG.CLIPBOARD_HISTORY_UPDATED });
  } catch (_) {}
};

/**
 * Una copia entra nella cronologia: l'unica porta. `via`: '' una copia fatta in Filo, 'paste' un incolla (può portare
 * qualcosa che l'utente ha appena tolto), 'cronologia' una voce rimessa in uso, 'guardia' una copia vista negli appunti.
 * `da`: vedi SN_CLIPBOARD.origine. `tenuta: false` se non è entrata.
 */
async function aggiungi(e, { via = '', da = '' } = {}) {
  const voce = normale(e);
  if (!voce) return { ok: true, tenuta: false };
  const quale = await scelta();
  const { APPUNTI_DA, CLIPBOARD_VOCE_MAX_BYTE } = costanti();
  if (quale === APPUNTI_DA.SPENTA) return { ok: true, tenuta: false };
  const byte = regole().peso(voce);
  if (byte > CLIPBOARD_VOCE_MAX_BYTE) {
    if (via !== 'paste') avvisaTroppoGrande(byte);
    return { ok: true, tenuta: false, troppoGrande: true };
  }
  if (via === 'paste' && (await require('./guardiaAppunti').riservati().catch(() => false))) return { ok: true, tenuta: false };
  if (!(await require('./appuntiTolti').perFilo().daTenere(voce, via))) return { ok: true, tenuta: false };
  const chiaveDi = regole().chiave;
  const nuova = chiaveDi(voce);
  let entrata = true;
  let descritta = false;
  await scaldaImpronte(voce, await leggi());
  const scritta = await cambia((qui) => {
    const prima = qui.find((x) => chiaveDi(x) === nuova) || qui.find((x) => stessaImmagine(x, voce));
    if (via === 'guardia' && prima && prima === qui[0] && !diversa(prima, voce)) return null;
    // La formattazione di prima era del testo di prima.
    if (prima && voce.type === 'text' && comeScritto(prima.text) !== comeScritto(voce.text)) delete prima.html;
    // Incollata senza che nessuno l'abbia vista copiare: viene da un altro programma, e chi vuole solo Filo non la tiene.
    if (via === 'paste' && !prima && quale === APPUNTI_DA.FILO) { entrata = false; return null; }
    const rimessa = prima && (via === 'paste' || via === 'cronologia' || da === 'filo');
    descritta = !!descrizioneVera(prima);
    const viste = new Set([nuova]);
    const resto = qui.filter((x) => { const k = chiaveDi(x); if (x === prima || viste.has(k)) return false; viste.add(k); return true; });
    return [{
      ...(rimessa ? prima : {}), ...voce,
      ...(voce.type === 'image' && !descrizioneVera(voce) && descritta ? { description: prima.description } : {}),
      da: (rimessa && prima.da) || da || (via === 'paste' ? 'programma' : ''), ts: Date.now(),
    }, ...resto];
  });
  dimenticaImpronte();
  if (scritta) annuncia();
  return { ok: true, ...(entrata ? {} : { tenuta: false }), ...(descritta ? { descritta: true } : {}) };
}

// Una voce tolta chiedendolo a Filo resta qui con `nascosta` (l'istante), finché qualcuno la rimette o la toglie davvero
// (#1257): chi mostra la cronologia passa da `inVista`, il backup no.
const inVista = (lista) => lista.filter((x) => !x.nascosta);
const chiaveDi = (x) => {
  if (!globalThis.SN_CLIPBOARD) require('../../shared/clipboardHistory.js');
  return globalThis.SN_CLIPBOARD.chiave(x);
};
/** `chiavi`: quali voci. `quando`: l'istante in cui si nascondono, 0 per rimetterle. Torna la lista scritta, o null. */
const nascondi = (chiavi, quando) => cambia((tutte) => {
  const scelte = new Set(chiavi);
  let toccate = 0;
  for (const x of tutte) {
    if (!scelte.has(chiaveDi(x)) || !!x.nascosta === !!quando) continue;
    if (quando) x.nascosta = quando; else delete x.nascosta;
    toccate++;
  }
  return toccate ? tutte : null;
});
const togli = (chiavi) => cambia((tutte) => {
  const scelte = new Set(chiavi);
  const resto = tutte.filter((x) => !scelte.has(chiaveDi(x)));
  return resto.length !== tutte.length ? resto : null;
});
>>>>>>> origin/main

// Il backup e «svuota tutto» rimettono la lista intera: la fusione col backup l'ha già fatta chi importa.
const importa = (nuove) => cambia(() => lista(nuove));
const svuota = () => cambia(() => []);

function resetIncognito() { dellIncognito = []; dimenticaImpronte(); }

// All'avvio, in sottofondo: la migrazione non aspetta la prima copia.
function prepara() {
  return Storage.inIncognito() ? Promise.resolve() : apri();
}

// Per le prove: quando il disco è allineato; e come un riavvio, che rilegge il file (e storage.json) alla richiesta dopo.
const scritto = () => coda;
async function riapri() {
  try { await apertura; } catch (_) {}
  await coda;
  voci = null;
  apertura = null;
  scrivibile = true;
}

<<<<<<< ORIG_HEAD
module.exports = { leggi, cambia, aggiungi, annuncia, importa, svuota, prepara, resetIncognito, scritto, riapri, scriviSubito, file, NOME_FILE };
=======
module.exports = { leggi, cambia, inVista, chiaveDi, nascondi, togli, importa, svuota,prepara, resetIncognito, scritto, riapri, scriviSubito, file, NOME_FILE };
>>>>>>> origin/main
if (process.env.NODE_ENV === 'test') globalThis.__filoAppunti = module.exports;
