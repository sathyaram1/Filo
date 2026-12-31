// Persistenza dei mazzi Commander, storage solo locale, e il registro di ciò che si può ancora annullare (#977).
// Qui SOLO lettura/scrittura: creazione, invarianti e versione in src/shared/decks.js, le differenze in deckModifiche.js.

(function (global) {
  'use strict';

  const { STORAGE_KEYS } = global.SN_CONST;
  const Decks = global.SN_DECKS;
  if (!global.SN_DECK_MODIFICHE && typeof require === 'function') require('../../shared/deckModifiche.js');
  const Mod = global.SN_DECK_MODIFICHE;

  async function list() {
    const res = await chrome.storage.local.get(STORAGE_KEYS.DECKS);
    const arr = res[STORAGE_KEYS.DECKS];
    if (!Array.isArray(arr)) return [];
    return arr.map((d) => Decks.sanitizeDeck(d)).filter(Boolean);
  }

  async function saveAll(decks) {
    await chrome.storage.local.set({ [STORAGE_KEYS.DECKS]: decks });
  }

  // I mazzi stanno in una lista sola: due scritture che si accavallano leggono la stessa lista, e la seconda salvata
  // cancella la prima (#1859.2). Ogni lettura-e-scrittura aspetta la precedente.
  let fila = Promise.resolve();
  function inFila(op) {
    const run = fila.then(op);
    fila = run.catch(() => {});
    return run;
  }

  // Le ultime modifiche di ogni mazzo, da qualunque strada (mouse o chat). In memoria: dopo un riavvio restano quelle
  // che la chat tiene nelle sue risposte.
  const MAX_REGISTRO = 100;
  const registro = new Map(); // mazzo → [modifica], dalla più vecchia
  let passo = 0;
  function annota(parti) {
    const m = { id: `m${Date.now().toString(36)}${(++passo).toString(36)}`, parti, annullata: false, nata: ++passo, tolta: 0 };
    for (const p of parti) {
      const l = registro.get(p.deckId) || [];
      l.push(m);
      if (l.length > MAX_REGISTRO) l.shift();
      registro.set(p.deckId, l);
    }
    return m;
  }
  const modifiche = (deckId) => [...(registro.get(deckId) || [])];
  function segna(m, annullata) {
    m.annullata = annullata;
    m.tolta = annullata ? ++passo : 0;
  }

  let ascolta = () => {};
  /** Chi vuole sapere quale mazzo è cambiato: `fn(mazzo)` dopo ogni scrittura. */
  function suCambio(fn) { ascolta = fn; }

  async function get(id) {
    const decks = await list();
    return decks.find((d) => d.id === id) || null;
  }

  function create({ nome } = {}) {
    return inFila(async () => {
      const decks = await list();
      const deck = Decks.newDeck({ nome });
      decks.push(deck);
      await saveAll(decks);
      return deck;
    });
  }

  // Ogni modifica passa da qui, anche su più mazzi: una lettura e una scrittura sole. `fn(mondo)` cambia la mappa
  // id → mazzo; torna i mazzi com'erano e come sono, e la modifica annotata.
  async function cambia(fn, { registra = true } = {}) {
    const esito = await inFila(async () => {
      const decks = await list();
      const prima = new Map(decks.map((d) => [d.id, d]));
      const mondo = new Map(prima);
      fn(mondo);
      const cambiati = [];
      const parti = [];
      for (const [id, d] of mondo) {
        const era = prima.get(id);
        if (d === era) continue;
        const clean = Decks.sanitizeDeck(d);
        if (!clean || clean.id !== id) throw new Error('mazzo non valido');
        mondo.set(id, clean);
        cambiati.push({ deck: clean, prima: era || null });
        const diff = era ? Mod.differenza(era, clean) : null;
        if (!era) parti.push({ deckId: id, creato: clean });
        else if (diff) parti.push({ deckId: id, diff });
      }
      const spariti = [...prima.keys()].filter((id) => !mondo.has(id));
      if (cambiati.length || spariti.length) await saveAll([...mondo.values()]);
      return { prima, mondo, cambiati, spariti, modifica: registra && parti.length ? annota(parti) : null };
    });
    for (const c of esito.cambiati) {
      if (c.prima) await rinominaNelFilo(c.deck, c.prima.nome);
      try { ascolta(c.deck); } catch (e) { console.warn('[Filo] avviso del mazzo cambiato:', e?.message || e); }
    }
    return esito;
  }

  // Il chiamante ha già applicato le funzioni di modello, versione compresa. Con `base` (la versione da cui è partita
  // la modifica) un mazzo salvato andato avanti nel frattempo non si sovrascrive: torna `{ conflict: <il salvato> }`.
  async function put(deck, { base } = {}) {
    const clean = Decks.sanitizeDeck(deck);
    if (!clean) return null;
    let esito = null;
    await cambia((mondo) => {
      const era = mondo.get(clean.id);
      if (!era) return;
      if (base !== undefined && era.versione !== base) { esito = { conflict: era }; return; }
      esito = clean;
      mondo.set(clean.id, clean);
    });
    return esito;
  }

  // Rinominato (a mano o dal commander): la riga della sua chat nel filo dice il nome nuovo (#974).
  async function rinominaNelFilo(deck, prima) {
    if (deck.nome === prima) return;
    try { await global.SN_CONVERSAZIONI_APP?.rinomina({ app: 'mazzi', rif: deck.id, soggetto: deck.nome }); }
    catch (e) { console.warn('[Filo] nome del mazzo nel filo:', e?.message || e); }
  }

  // Lettura e scrittura di un mazzo in un passo solo, per chi nel main lo modifica: `fn(mazzo salvato) → mazzo nuovo`,
  // lo stesso riferimento se non cambia niente. Torna il mazzo salvato (o quello invariato), null se non c'è.
  async function edit(id, fn) {
    const { mondo } = await cambia((m) => {
      const era = m.get(id);
      const next = era && fn(era);
      if (next) m.set(id, next);
    });
    return mondo.get(id) || null;
  }

  function remove(id) {
    return inFila(async () => {
      const decks = await list();
      const next = decks.filter((d) => d.id !== id);
      if (next.length === decks.length) return false;
      await saveAll(next);
      registro.delete(id);
      return true;
    });
  }

  async function duplicate(id) {
    let copy = null;
    const { mondo } = await cambia((m) => {
      const src = m.get(id);
      if (!src) return;
      copy = Decks.duplicateDeck(src);
      m.set(copy.id, copy);
    }, { registra: false });
    return copy && mondo.get(copy.id);
  }

  global.SN_DECK_STORE = { list, get, create, put, edit, cambia, remove, duplicate, modifiche, segna, suCambio };
})(typeof globalThis !== 'undefined' ? globalThis : self);
