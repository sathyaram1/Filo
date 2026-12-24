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
  const nuove = lista(dopo).slice(0, costanti().CLIPBOARD_HISTORY_MAX);
  if (incognito) dellIncognito = nuove;
  else { voci = nuove; programma(); }
  return nuove.map(copia);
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

// Il backup e «svuota tutto» rimettono la lista intera: la fusione col backup l'ha già fatta chi importa.
const importa = (nuove) => cambia(() => lista(nuove));
const svuota = () => cambia(() => []);

function resetIncognito() { dellIncognito = []; }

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

module.exports = { leggi, cambia, inVista, chiaveDi, nascondi, togli, importa, svuota,prepara, resetIncognito, scritto, riapri, scriviSubito, file, NOME_FILE };
if (process.env.NODE_ENV === 'test') globalThis.__filoAppunti = module.exports;
