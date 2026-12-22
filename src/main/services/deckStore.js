// Persistenza dei mazzi Commander (docs/DECK-BUILDER-SPEC.md §13.1), storage solo locale.
// Qui SOLO lettura/scrittura: creazione, invarianti e versione in src/shared/decks.js.

(function (global) {
  'use strict';

  const { STORAGE_KEYS } = global.SN_CONST;
  const Decks = global.SN_DECKS;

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

  // Il chiamante ha già applicato le funzioni di modello, versione compresa. Con `base` (la versione da cui è partita
  // la modifica) un mazzo salvato andato avanti nel frattempo non si sovrascrive: torna `{ conflict: <il salvato> }`.
  async function put(deck, { base } = {}) {
    const clean = Decks.sanitizeDeck(deck);
    if (!clean) return null;
    const esito = await inFila(async () => {
      const decks = await list();
      const i = decks.findIndex((d) => d.id === clean.id);
      if (i < 0) return null;
      if (base !== undefined && decks[i].versione !== base) return { conflict: decks[i] };
      const prima = decks[i].nome;
      decks[i] = clean;
      await saveAll(decks);
      return { prima };
    });
    if (!esito || esito.conflict) return esito;
    await rinominaNelFilo(clean, esito.prima);
    return clean;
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
    const esito = await inFila(async () => {
      const decks = await list();
      const i = decks.findIndex((d) => d.id === id);
      if (i < 0) return null;
      const next = fn(decks[i]);
      if (!next || next === decks[i]) return { deck: decks[i], prima: decks[i].nome };
      const clean = Decks.sanitizeDeck(next);
      if (!clean || clean.id !== id) return null;
      const prima = decks[i].nome;
      decks[i] = clean;
      await saveAll(decks);
      return { deck: clean, prima };
    });
    if (!esito) return null;
    await rinominaNelFilo(esito.deck, esito.prima);
    return esito.deck;
  }

  function remove(id) {
    return inFila(async () => {
      const decks = await list();
      const next = decks.filter((d) => d.id !== id);
      if (next.length === decks.length) return false;
      await saveAll(next);
      return true;
    });
  }

  function duplicate(id) {
    return inFila(async () => {
      const decks = await list();
      const src = decks.find((d) => d.id === id);
      if (!src) return null;
      const copy = Decks.duplicateDeck(src);
      decks.push(copy);
      await saveAll(decks);
      return copy;
    });
  }

  global.SN_DECK_STORE = { list, get, create, put, edit, remove, duplicate };
})(typeof globalThis !== 'undefined' ? globalThis : self);
