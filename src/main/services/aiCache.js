// Cache persistente delle risposte dei modelli: chiave = SHA-256 di {provider, model, messages}, ogni voce sa di che funzione è.
// File suo a righe (cache-risposte.jsonl, #1258), non storage.json; un tetto per funzione (#1097.4) e uno in byte sopra
// tutti, che tolgono le meno usate. Quali funzioni non ci entrano lo dice solo `esclusa`; prove in tests/unit/aiCache.test.mjs.

(function (global) {
  'use strict';

  const path = require('node:path');
  const MappaSuDisco = require('./mappaSuDisco');
  const Storage = require('../shim/storage');
  const { STORAGE_KEYS, AI_CACHE_MAX_PER_FUNZIONE, AI_CACHE_MAX_BYTES, ACTIONS } = global.SN_CONST;

  // Chiavi mai uguali due volte: l'Aiuto ha lo screenshot nella richiesta, il correttore la frase di quel momento.
  // Il giudice delle carte ha la sua cache per carta e criterio, e fa fino a venti chiamate a ricerca (#382).
  // La chat pura (#1381) rifà la stessa domanda per avere un'altra risposta: ridare la vecchia sarebbe un confronto finto.
  // Scacchissimi (#1378): dopo un «indietro» l'avversario ripensa la mossa, non ripete la stessa.
  // Chi scrive la memoria la ripete nell'uscita (#1541): una riga dimenticata non deve restare qui. filo_lesson e
  // filo_compact sono le due di prima della compattazione, ancora in cache sui computer che le hanno usate.
  const SCRIVONO_MEMORIA = new Set([ACTIONS.FILO_COMPATTAZIONE, 'filo_lesson', 'filo_compact']);
  const scriveMemoria = (action) => SCRIVONO_MEMORIA.has(action);
  const ESCLUSE = new Set([ACTIONS.HELP, ACTIONS.SPELLCHECK_SEMANTIC, ACTIONS.DECKS_SEARCH_FILTER, ACTIONS.CHAT_PURA, ACTIONS.SCACCHISSIMI, ACTIONS.PHOTO_EDIT, ...SCRIVONO_MEMORIA]);
  const esclusa = (action) => ESCLUSE.has(action);

  // Le voci scritte prima che la cache sapesse la funzione: restano finché servono, poi scadono.
  const SENZA_FUNZIONE_MS = 30 * 24 * 60 * 60 * 1000;
  // Le voci vive restano sotto i tre quarti del tetto: il resto lascia accodare righe prima di riscrivere il file.
  const VIVE_MAX = Math.floor(AI_CACHE_MAX_BYTES * 0.75);
  const NOME_FILE = 'cache-risposte.jsonl';
  const CHIAVE_VALIDA = /^[0-9a-f]{64}$/;

  async function hashKey({ provider, model, messages }) {
    const payload = JSON.stringify({ provider, model, messages });
    const enc = new TextEncoder().encode(payload);
    const buf = await crypto.subtle.digest('SHA-256', enc);
    const bytes = new Uint8Array(buf);
    let hex = '';
    for (let i = 0; i < bytes.length; i++) {
      hex += bytes[i].toString(16).padStart(2, '0');
    }
    return hex;
  }

  const ultimoUso = (e) => (e && (e.lastUsed || e.ts)) || 0;
  const voceValida = (e) => !!e && typeof e === 'object' && !Array.isArray(e) && typeof e.text === 'string';

  function file() {
    const root = require('../variabiliDiProva').variabileDiProva('FILO_USER_DATA') || require('electron').app.getPath('userData');
    return path.join(root, NOME_FILE);
  }

  // Come l'overlay di storage.json per le altre chiavi: l'incognito ha la sua cache in RAM, che sparisce con lui.
  let dellIncognito = MappaSuDisco.crea();
  let apertura = null;
  let aperta = null;

  // Si apre fuori dall'incognito anche se a chiederlo è una sua finestra: lì la vista di storage.json è vuota.
  function apri() {
    if (!apertura) {
      apertura = (async () => {
        const m = MappaSuDisco.crea({ file: file(), tetto: AI_CACHE_MAX_BYTES });
        await m.carica();
        try { await Storage.fuoriDaIncognito(() => migra(m)); } catch (e) {
          console.warn('[ai cache] migrazione da storage.json:', e?.message || e);
        }
        sfoltisci(m, Date.now());
        aperta = m;
        return m;
      })();
      apertura.catch(() => { apertura = null; });
    }
    return apertura;
  }

  // La chiave vecchia se ne va solo dopo che il file nuovo è scritto: un arresto a metà rifà la migrazione.
  async function migra(m) {
    const K = STORAGE_KEYS.AI_CACHE;
    const vecchia = (await chrome.storage.local.get(K))[K];
    if (vecchia === undefined) return;
    const metti = [];
    if (vecchia && typeof vecchia === 'object') {
      for (const [k, e] of Object.entries(vecchia)) if (voceValida(e) && !m.get(k)) metti.push([k, e]);
    }
    m.cambia({ metti });
    sfoltisci(m, Date.now());
    if (!(await m.riscrivi())) return;
    await chrome.storage.local.remove(K);
  }

  const mappa = () => (Storage.inIncognito() ? Promise.resolve(dellIncognito) : apri());

  function sfoltisci(m, now) {
    const via = [];
    const perFunzione = new Map();
    for (const [k, e] of m.voci()) {
      if (!voceValida(e) || (!e.action && now - ultimoUso(e) > SENZA_FUNZIONE_MS)) { via.push(k); continue; }
      const f = e.action || '';
      if (!perFunzione.has(f)) perFunzione.set(f, []);
      perFunzione.get(f).push(k);
    }
    const restano = [];
    const piuVecchiaPrima = (a, b) => ultimoUso(m.get(a)) - ultimoUso(m.get(b));
    for (const chiavi of perFunzione.values()) {
      if (chiavi.length > AI_CACHE_MAX_PER_FUNZIONE) {
        chiavi.sort(piuVecchiaPrima);
        via.push(...chiavi.splice(0, chiavi.length - AI_CACHE_MAX_PER_FUNZIONE));
      }
      restano.push(...chiavi);
    }
    let peso = m.pesoVivo() - via.reduce((s, k) => s + m.peso(k), 0);
    if (peso > VIVE_MAX) {
      restano.sort(piuVecchiaPrima);
      for (const k of restano) {
        if (peso <= VIVE_MAX) break;
        via.push(k);
        peso -= m.peso(k);
      }
    }
    if (via.length) m.cambia({ togli: via });
  }

  async function get({ provider, model, messages, action = '' }) {
    if (esclusa(action)) return null;
    try {
      const m = await mappa();
      const key = await hashKey({ provider, model, messages });
      const entry = m.get(key);
      if (!entry) return null;
      // L'ultimo uso (e la funzione, per le voci vecchie) va sul disco col prossimo cambio: leggere non scrive.
      m.tocca(key, { lastUsed: Date.now(), ...(!entry.action && action ? { action } : {}) });
      return { ...entry };
    } catch (_) {
      return null;
    }
  }

  async function set({ provider, model, messages, text, usage, action = '' }) {
    if (esclusa(action)) return;
    try {
      const m = await mappa();
      const key = await hashKey({ provider, model, messages });
      const now = Date.now();
      m.cambia({ metti: [[key, { text, usage: usage || {}, provider, model, action: action || '', ts: now, lastUsed: now }]] });
      sfoltisci(m, now);
    } catch (_) {
      // cache best-effort: ignora errori (disco pieno, ecc.)
    }
  }

  async function clear() {
    if (Storage.inIncognito()) { dellIncognito = MappaSuDisco.crea(); return; }
    await (await apri()).svuota();
  }

  // Toglie le risposte che `pred` riconosce (quelle di una chat cancellata, #866): il file si riscrive, così il testo
  // sparisce davvero dal disco.
  async function togli(pred) {
    const m = await mappa();
    const via = [];
    for (const [k, e] of m.voci()) if (e && pred(e)) via.push(k);
    if (!via.length) return 0;
    m.cambia({ togli: via });
    await m.riscrivi();
    return via.length;
  }

  // Il backup la porta sotto la chiave di sempre, come una mappa: chiave → voce.
  async function esporta() {
    const out = {};
    for (const [k, e] of (await mappa()).voci()) out[k] = { ...e };
    return out;
  }

  // Dal backup, già fuso con quella di qui: entra ciò che cambia, poi valgono i tetti.
  async function importa(dalBackup) {
    if (!dalBackup || typeof dalBackup !== 'object' || Array.isArray(dalBackup)) return;
    const m = await mappa();
    const metti = [];
    for (const [k, e] of Object.entries(dalBackup)) {
      if (!CHIAVE_VALIDA.test(k) || !voceValida(e) || esclusa(e.action)) continue;
      const qui = m.get(k);
      if (qui && JSON.stringify(qui) === JSON.stringify(e)) continue;
      metti.push([k, { ...e }]);
    }
    if (!metti.length) return;
    m.cambia({ metti });
    sfoltisci(m, Date.now());
  }

  function resetIncognito() { dellIncognito = MappaSuDisco.crea(); }

  // All'avvio: la migrazione da storage.json, e le voci di una funzione esclusa dopo che ci era entrata (la memoria,
  // #1541) non aspettano di scadere.
  const prepara = () => (Storage.inIncognito() ? Promise.resolve(0)
    : apri().then(() => togli((e) => esclusa(e.action))).catch(() => 0));

  // Per le prove: quando il file è allineato; e come un riavvio, che rilegge il file (e storage.json) alla richiesta dopo.
  const scritto = async () => (await apri()).scritto();
  async function riapri() {
    if (apertura) { try { await (await apertura).scritto(); } catch (_) {} }
    apertura = null;
    aperta = null;
  }

  try {
    const { app } = require('electron');
    if (app && typeof app.on === 'function') app.on('before-quit', () => { if (aperta) aperta.chiudiSync(); });
  } catch (_) {}

  global.SN_AI_CACHE = {
    get, set, clear, togli, prepara, esporta, importa, resetIncognito, scritto, riapri, hashKey, esclusa, scriveMemoria, file,
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
