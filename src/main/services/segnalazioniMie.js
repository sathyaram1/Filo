// Copia locale delle segnalazioni mandate da questo computer (#986): testo, nomi degli allegati, data, numero e stato, in file propri (userData/segnalazioni-mie).
// Non spedisce e non legge niente dal server: «risolta» arriva dal controllo delle proprie schede all'avvio della home. L'incognito non scrive e non legge.
// Regole: patterns/un-archivio-che-cresce-sta-in-file-suoi-a-sole-aggiunte.md; prove: tests/unit/segnalazioniMie.test.mjs, tests/segnalazioni-mie.spec.mjs.

(function (global) {
  'use strict';

  const path = require('node:path');
  const { creaDeposito } = require('./depositoAggiunte');
  const Disco = require('../shim/storage');

  // Sotto questa chiave l'elenco entra nel backup di «Esporta dati» e ne riesce.
  const CHIAVE_BACKUP = 'sn_segnalazioni_mie';
  const STATI = ['in_partenza', 'inviata', 'non_partita', 'risolta', 'chiusa', 'ritirata'];
  // Da questi non si torna: la segnalazione è finita, e l'avvio non la va più a guardare.
  const FINITA = ['risolta', 'chiusa', 'ritirata'];

  function cartella() {
    const root = require('../variabiliDiProva').variabileDiProva('FILO_USER_DATA') ||require('electron').app.getPath('userData');
    return path.join(root, 'segnalazioni-mie');
  }

  function meseDi(v) {
    const d = new Date(v && v.creataIl);
    return Number.isNaN(d.getTime()) ? null : d.toISOString().slice(0, 7);
  }

  /** I nomi degli allegati, nell'ordine e coi nomi che usa l'invio quando un allegato non parte. PURA. */
  function nomiAllegati(payload) {
    const p = payload && typeof payload === 'object' ? payload : {};
    const out = [];
    (Array.isArray(p.images) ? p.images : []).forEach((img, i) => {
      if (img && img.dataUrl) out.push(String(img.name || `immagine ${i + 1}`));
    });
    for (const f of Array.isArray(p.files) ? p.files : []) {
      if (f) out.push(String(f.name || 'allegato'));
    }
    return out;
  }

  /** La voce da scrivere, qualunque cosa arrivi. PURA. */
  // `daFilo`: l'ha scritta Filo in chat per l'utente. `versione`: quella in cui la risolta è uscita. `motivo`: perché una
  // «non partita» non è partita, già in parole per l'utente.
  function voce({ id, testo, allegati, creataIl, stato, num, titolo, feedbackId, daFilo, versione, mittente, motivo } = {}) {
    const quando = new Date(creataIl || Date.now());
    return {
      id: String(id || ''),
      testo: String(testo || ''),
      allegati: Array.isArray(allegati) ? allegati.map(String) : [],
      creataIl: (Number.isNaN(quando.getTime()) ? new Date() : quando).toISOString(),
      stato: STATI.includes(stato) ? stato : 'in_partenza',
      num: String(num || ''),
      titolo: String(titolo || ''),
      feedbackId: String(feedbackId || ''),
      // Il segno di chi l'ha mandata (feedbackIngresso.mittente); viaggia nel backup, così un altro computer sa che non è sua.
      mittente: String(mittente || ''),
      risposta: '',
      ...(daFilo === true ? { daFilo: true } : {}),
      ...(versione ? { versione: String(versione) } : {}),
      ...(motivo ? { motivo: String(motivo) } : {}),
    };
  }

  /**
   * Cosa cambia un evento su una voce, o null se non cambia niente. PURA.
   * Una chiusura annunciata non torna indietro, e «non partita» vale solo per
   * ciò che era ancora in partenza.
   */
  function applica(attuale, evento, dati = {}) {
    if (!attuale) return null;
    const patch = {};
    if (evento === 'inviata') {
      if (!FINITA.includes(attuale.stato)) patch.stato = 'inviata';
      if (dati.feedbackId) patch.feedbackId = String(dati.feedbackId);
      if (dati.mittente) patch.mittente = String(dati.mittente);
    } else if (evento === 'non_partita') {
      if (attuale.stato !== 'in_partenza') return null;
      patch.stato = 'non_partita';
      if (dati.motivo) patch.motivo = String(dati.motivo);
    } else if (evento === 'ritirata') {
      if (FINITA.includes(attuale.stato)) return null;
      patch.stato = 'ritirata';
    } else if (evento === 'chiusa' && attuale.stato === 'ritirata') {
      return null; // l'ha chiusa chi l'ha mandata: «chiusa senza modifiche» sarebbe una risposta che nessuno ha dato
    } else if (evento === 'risolta' || evento === 'chiusa') {
      patch.stato = evento;
      if (dati.risposta) patch.risposta = String(dati.risposta);
      if (dati.versione) patch.versione = String(dati.versione);
    } else if (evento !== 'numero') {
      return null;
    }
    if (dati.num) patch.num = String(dati.num);
    if (dati.titolo) patch.titolo = String(dati.titolo);
    for (const k of Object.keys(patch)) if (attuale[k] === patch[k]) delete patch[k];
    return Object.keys(patch).length ? patch : null;
  }

  // Chi entra nell'elenco solo all'annuncio (vedi `chiusa`) non deve essere una voce tolta dall'utente: di quelle resta
  // l'identificativo, mai il testo. La data di nascita esclude anche ciò che l'incognito non ha scritto.
  // Scritti col temporaneo (#1087.2): un arresto a metà non lascia un elenco tronco. Un file che c'è ma non si legge non
  // si copre: la data resta quella di adesso solo per questo avvio, le tolte si rileggono prima di scrivere.
  const Atomica = require('./scritturaAtomica');
  const FILE_NASCITA = 'nato-il.txt';
  const FILE_TOLTE = 'tolte.json';
  let nataIl = 0;
  let tolte = new Set();
  let tolteIlleggibili = false;
  function leggiNascita() {
    const file = path.join(cartella(), FILE_NASCITA);
    let raw;
    try { raw = Atomica.leggiSync(file); } catch (_) { return Date.now(); }
    const t = raw ? Date.parse(Atomica.togliBom(raw.toString('utf8')).trim()) : NaN;
    if (Number.isFinite(t)) return t;
    const ora = Date.now();
    try { Atomica.scriviSync(file, new Date(ora).toISOString() + '\n'); } catch (_) {}
    return ora;
  }
  function leggiTolte() {
    let raw;
    try { raw = Atomica.leggiSync(path.join(cartella(), FILE_TOLTE)); } catch (_) { tolteIlleggibili = true; return new Set(); }
    tolteIlleggibili = false;
    try {
      const a = raw ? JSON.parse(Atomica.togliBom(raw.toString('utf8'))) : [];
      return new Set(Array.isArray(a) ? a.map(String) : []);
    } catch (_) { return new Set(); }
  }
  function scriviTolte() {
    if (tolteIlleggibili) {
      const prima = leggiTolte();
      if (tolteIlleggibili) return;
      for (const id of prima) tolte.add(id);
    }
    try { Atomica.scriviSync(path.join(cartella(), FILE_TOLTE), JSON.stringify([...tolte]) + '\n'); } catch (_) {}
  }

  let apertura = null;
  function apri() {
    if (!apertura) {
      apertura = (async () => {
        const d = creaDeposito({ cartella: cartella(), meseDi });
        await d.carica();
        nataIl = leggiNascita();
        tolte = leggiTolte();
        return d;
      })();
      apertura.catch(() => { apertura = null; });
    }
    return apertura;
  }

  // Le pagine aperte rileggono da sole; il segnale non porta dati e non va alle finestre incognito.
  function annuncia() {
    const tipo = (global.SN_MSG && global.SN_MSG.MSG.SEGNALAZIONI_MIE_CAMBIATE) || 'segnalazioni_mie_cambiate';
    try { global.SN_BROADCAST_FILO && global.SN_BROADCAST_FILO((ambito) => (ambito ? null : { type: tipo })); } catch (_) {}
  }

  /** Le voci che una segnalazione nuova rimanda: le «non partita» con lo stesso testo. PURA. */
  function rimandate(voci, nuova) {
    const testo = String((nuova && nuova.testo) || '').trim();
    if (!testo) return [];
    return (Array.isArray(voci) ? voci : [])
      .filter((x) => x && x.id !== nuova.id && x.stato === 'non_partita' && String(x.testo || '').trim() === testo)
      .map((x) => x.id);
  }

  /** Scrive una segnalazione appena mandata. Dall'incognito non scrive niente. */
  async function registra(dati) {
    if (Disco.inIncognito()) return null;
    const v = voce(dati);
    if (!v.id) return null;
    const d = await apri();
    const r = d.aggiungi(v);
    // Una «non partita» rimandata, da «Rimanda» o riscritta a mano, lascia il posto a quella partita (#986).
    if (r) d.togli(rimandate(d.tutti(), v));
    if (r) annuncia();
    return r;
  }

  // Gli aggiornamenti non guardano l'incognito: arrivano dalla coda d'invio o dall'annuncio, che girano per tutte
  // le finestre, e una voce esiste solo se è nata fuori dall'incognito.
  async function aggiorna(trova, evento, dati) {
    const d = await apri();
    const attuale = trova(d);
    const patch = applica(attuale, evento, dati);
    if (!patch) return attuale;
    const r = d.aggiorna(attuale.id, patch);
    annuncia();
    return r;
  }

  const perId = (id) => (d) => d.prendi(String(id || ''));
  const perFeedback = (fid) => (d) => {
    const key = String(fid || '');
    return key ? d.tutti().find((v) => v.feedbackId === key || v.id === key) || null : null;
  };

  const inviata = (id, dati) => aggiorna(perId(id), 'inviata', dati);
  const nonPartita = (id, motivo) => aggiorna(perId(id), 'non_partita', { motivo });
  const ritirata = (id) => aggiorna(perId(id), 'ritirata');
  /**
   * L'annuncio all'avvio: `stato` è 'risolta' o 'chiusa' (archiviata o doppia, senza modifiche).
   * Una segnalazione mandata prima che l'elenco esistesse entra qui, coi dati dell'annuncio; una più recente che
   * manca l'ha tolta l'utente, e non torna.
   */
  async function chiusa(feedbackId, { stato, creataIl, ...dati } = {}) {
    const evento = stato === 'chiusa' ? 'chiusa' : 'risolta';
    const d = await apri();
    const fid = String(feedbackId || '');
    if (!fid || perFeedback(fid)(d) || Disco.inIncognito()) return aggiorna(perFeedback(fid), evento, dati);
    // Una scheda può non avere la data (le più vecchie la scrivono vuota): senza, la segnalazione è di prima.
    const quando = Date.parse(creataIl || '');
    if (tolte.has(fid) || (Number.isFinite(quando) && quando >= nataIl)) return null;
    const v = voce({ id: fid, feedbackId: fid, creataIl, stato: 'inviata', num: dati.num, titolo: dati.titolo });
    const patch = applica(v, evento, dati) || {};
    const r = d.aggiungi({ ...v, ...patch }, { inCoda: true });
    if (r) annuncia();
    return r;
  }

  /** Questo computer aveva già mandato segnalazioni (il registro dei numeri le conosce)? */
  async function haPrecedenti() {
    try {
      const reg = await global.SN_FEEDBACK_MINE?.leggi?.();
      return !!(reg && ((Array.isArray(reg.ids) && reg.ids.length) || reg.ereditaFinoA));
    } catch (_) { return false; }
  }

  /** L'elenco, o null dall'incognito (che non lo vede). */
  async function elenco() {
    if (Disco.inIncognito()) return null;
    return (await apri()).tutti();
  }

  /**
   * Gli identificativi delle segnalazioni dell'elenco (`tutti`) e di quelle non ancora chiuse (`aperti`): sono proprie
   * qualunque strada le abbia mandate (riquadro, chat, «Ancora rotto?»), anche senza l'impronta dell'installazione
   * (#1338). Le tolte non ci sono più.
   */
  async function numeri() {
    if (Disco.inIncognito()) return { tutti: [], aperti: [] };
    const conNumero = (await apri()).tutti().filter((v) => v.feedbackId);
    const aperte = conNumero.filter((v) => !FINITA.includes(v.stato));
    return {
      tutti: [...new Set(conNumero.map((v) => v.feedbackId))],
      aperti: [...new Set(aperte.map((v) => v.feedbackId))],
    };
  }

  /**
   * Il numero di una segnalazione dell'owner lo dà il server dopo che è partita (#4489): qui si completa. `leggi(ids)` →
   * [{ _id, num }], solo quando manca a qualcuna.
   */
  async function completaNumeri(leggi) {
    if (Disco.inIncognito()) return;
    const senza = (await apri()).tutti().filter((v) => v.feedbackId && !v.num).map((v) => v.feedbackId);
    if (!senza.length) return;
    // Le più recenti: stanno in cima, e una richiesta sola non ne regge quante se ne vuole.
    for (const f of await leggi([...new Set(senza)].slice(0, 100))) if (f && f.num) await aggiorna(perFeedback(f._id), 'numero', { num: f.num });
  }

  async function togli(id) {
    if (Disco.inIncognito()) return [];
    const d = await apri();
    const v = d.prendi(String(id || ''));
    if (v) {
      for (const k of [v.id, v.feedbackId]) if (k) tolte.add(String(k));
      scriviTolte();
    }
    if (d.togli([String(id || '')])) annuncia();
    return d.tutti();
  }

  async function svuota() {
    if (Disco.inIncognito()) return;
    (await apri()).svuota();
    tolte = new Set();
    tolteIlleggibili = false;
    try { require('node:fs').unlinkSync(path.join(cartella(), FILE_TOLTE)); } catch (_) {}
    annuncia();
  }

  // Un backup rimette le voci che mancano, dietro alle presenti.
  async function importa(voci) {
    if (Disco.inIncognito() || !Array.isArray(voci)) return 0;
    const pronte = voci
      .filter((v) => v && typeof v === 'object' && typeof v.id === 'string' && v.id)
      .map((v) => ({ ...voce(v), risposta: String(v.risposta || '') }));
    const n = (await apri()).aggiungiMolti(pronte, { inCoda: true }).length;
    if (n) annuncia();
    return n;
  }

  global.SN_SEGNALAZIONI_MIE = {
    CHIAVE_BACKUP, STATI,
    nomiAllegati, voce, applica, rimandate,
    registra, inviata, nonPartita, ritirata, chiusa, elenco, numeri, completaNumeri, togli, svuota, importa, cartella, haPrecedenti,
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);

if (typeof module !== 'undefined' && module.exports) {
  module.exports = globalThis.SN_SEGNALAZIONI_MIE;
}
