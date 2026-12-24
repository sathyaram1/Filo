// Client Scryfall (docs/DECK-BUILDER-SPEC.md §13.2-§13.3) — parte I/O, main process.
// La logica pura (query, semplificazione carte, TTL) è in SN_SCRYFALL_Q
// (src/shared/scryfallQuery.js).
//
// Cache (§13.3):
//   - dati carta: permanenti per i campi statici, il PREZZO si considera
//     stantio dopo PRICE_TTL_MS → chi vuole prezzi freschi passa maxAgeMs
//   - simboli di mana (symbology): permanente (symbol → svg_uri; l'SVG lo
//     carica il renderer via <img>, la CSP filo:// consente https:)
//   - immagini carta: URL diretti https://cards.scryfall.io — le cachea il
//     browser (HTTP cache di Chromium), non duplichiamo su disco
//
// Rate limit di cortesia (~10 req/s): le PARTENZE si distanziano, le risposte no, e ogni richiesta ha un tempo
// limite: una richiesta appesa non tiene in coda le altre (#792). Tutte le chiamate passano da qui.

(function (global) {
  'use strict';

  const { STORAGE_KEYS } = global.SN_CONST;
  const Q = global.SN_SCRYFALL_Q;

  const BASE = require('../variabiliDiProva').variabileDiProva('FILO_SCRYFALL_BASE') ||'https://api.scryfall.com';
  const MIN_GAP_MS = 110;               // ~9 req/s, sotto il tetto di cortesia
  // Di norma Scryfall risponde in meno di un secondo: trenta sono il caso peggiore realistico con molto margine, e
  // oltre la chat lo dice invece di aspettare per sempre (#792).
  const REQUEST_TIMEOUT_MS = 30_000;
  const PRICE_TTL_MS = 6 * 60 * 60 * 1000; // prezzi: stantii dopo 6 ore

  // Senza una User-Agent identificativa l'API risponde 400 `generic_user_agent`: con quella
  // di default di Node/Electron fallisce ogni chiamata.
  let USER_AGENT = 'Filo/0.0.0 (https://singolarita.com)';
  try {
    USER_AGENT = `Filo/${require('../../../package.json').version} (https://singolarita.com)`;
  } catch (_) { /* fallback senza versione */ }

  // Fetch sostituibile nei TEST (niente rete): SN_SCRYFALL._setFetch(fake).
  let _fetch = (...args) => fetch(...args);
  function _setFetch(fn) { _fetch = fn || ((...args) => fetch(...args)); }

  let timeoutMs = REQUEST_TIMEOUT_MS;
  function _setTimeoutMs(ms) { timeoutMs = Number(ms) > 0 ? Number(ms) : REQUEST_TIMEOUT_MS; }

  // ── Rate limit: ogni richiesta prenota la sua partenza ──────────────────
  let nextAt = 0;
  function throttled(fn) {
    const now = Date.now();
    const at = Math.max(now, nextAt);
    nextAt = at + MIN_GAP_MS;
    return (at > now ? new Promise((r) => setTimeout(r, at - now)) : Promise.resolve()).then(fn);
  }

  function stoppedError() {
    const e = new Error('richiesta a Scryfall fermata');
    e.name = 'AbortError';
    e.code = 'ABORT_ERR';
    return e;
  }

  function timeoutError(ms) {
    const sec = Math.max(1, Math.round(ms / 1000));
    const e = new Error(`Scryfall non ha risposto entro ${ms} ms`);
    e.code = 'SCRYFALL_TIMEOUT';
    e.userText = `Scryfall, l'archivio delle carte, non ha risposto entro ${sec} second${sec === 1 ? 'o' : 'i'}`;
    return e;
  }
  function isTimeout(e) { return !!(e && e.code === 'SCRYFALL_TIMEOUT'); }

  // La corsa col tempo limite non si fida del fetch: anche uno che ignora il segnale lascia andare chi aspetta.
  function withLimit(work, signal) {
    const ms = timeoutMs;
    return new Promise((resolve, reject) => {
      const ac = new AbortController();
      let settled = false;
      let timer = 0;
      const onStop = () => { ac.abort(); finish(reject, stoppedError()); };
      function finish(fn, v) {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (signal) signal.removeEventListener('abort', onStop);
        fn(v);
      }
      if (signal && signal.aborted) { onStop(); return; }
      timer = setTimeout(() => { ac.abort(); finish(reject, timeoutError(ms)); }, ms);
      if (signal) signal.addEventListener('abort', onStop, { once: true });
      Promise.resolve().then(() => work(ac.signal)).then((v) => finish(resolve, v), (e) => finish(reject, e));
    });
  }

  // `signal`: chi ha chiesto non aspetta più (la chat fermata dall'utente), la richiesta si chiude subito.
  async function apiGet(path, { signal = null } = {}) {
    return throttled(() => withLimit(async (limitSignal) => {
      const res = await _fetch(BASE + path, {
        headers: { Accept: 'application/json', 'User-Agent': USER_AGENT },
        signal: limitSignal,
      });
      if (res.status === 404) return null; // "nessun risultato" per Scryfall
      if (!res.ok) {
        // Scryfall spiega l'errore nel body (`details`): recuperarlo permette di correggere la
        // query invece di mostrare un codice HTTP nudo.
        let details = '';
        try {
          const body = await res.json();
          if (body && body.details) details = String(body.details);
        } catch (_) { /* body non-JSON: pazienza */ }
        const err = new Error(`Scryfall ${res.status} su ${path}${details ? ` — ${details}` : ''}`);
        err.status = res.status;
        err.details = details;
        throw err;
      }
      return res.json();
    }, signal));
  }

  // Un guasto passeggero (rete, 429, 5xx) si riprova prima di arrendersi; una query rifiutata (4xx) tornerebbe uguale,
  // e un tempo limite scaduto ha già fatto aspettare abbastanza: riprovarlo triplicherebbe l'attesa.
  const PAGE_RETRY_MS = [700, 2000];
  async function searchPage(path, signal) {
    for (let i = 0; ; i += 1) {
      try {
        return await apiGet(path, { signal });
      } catch (e) {
        const status = Number(e && e.status);
        if (i >= PAGE_RETRY_MS.length || isTimeout(e) || (e && e.code === 'ABORT_ERR')
          || (status && status !== 429 && status < 500)) throw e;
        await new Promise((r) => setTimeout(r, PAGE_RETRY_MS[i]));
      }
    }
  }

  // ── Ricerca (§4): il vincolo di identity lo aggiunge il chiamante via
  //    buildSearchQuery; qui si esegue e si semplifica. ─────────────────────
  //    `maxCards` oltre la pagina (175) segue le pagine successive; `hasMore` + `total` dicono a chi mostra quante
  //    ne restano fuori (mai un taglio muto, #382). Una pagina successiva che non risponde nemmeno riprovata chiude
  //    lì con `broken`: le altre non le ha tagliate un tetto, e chi mostra lo dice.
  //    `remember: false`: chi filtra i risultati mette in cache solo quelli che tiene (`remember()`).
  async function search(userQuery, { identity, maxCards = 0, remember = true, onPage = null, signal = null } = {}) {
    const q = Q.buildSearchQuery(userQuery, identity);
    if (!q) return { cards: [], hasMore: false, total: 0, query: q, broken: false };
    const cards = [];
    let hasMore = false;
    let broken = false;
    let total = 0;
    for (let page = 1; ; page += 1) {
      let data;
      try {
        data = await searchPage(`/cards/search?q=${encodeURIComponent(q)}&order=cmc${page > 1 ? `&page=${page}` : ''}`, signal);
      } catch (e) {
        if (page === 1 || (e && e.code === 'ABORT_ERR')) throw e;
        hasMore = true;
        broken = true;
        break;
      }
      if (!data) break;
      const nuove = (data.data || []).map(Q.simplifyCard).filter(Boolean);
      for (const c of nuove) cards.push(c);
      hasMore = !!data.has_more;
      total = Math.max(Number(data.total_cards) || 0, cards.length);
      if (onPage) { try { onPage({ found: cards.length, total, cards: nuove, query: q }); } catch (_) {} }
      if (!hasMore || cards.length >= maxCards) break;
    }
    if (remember) cacheCards(cards).catch(() => {});
    return { cards, hasMore, total: Math.max(total, cards.length), query: q, broken };
  }

  // Risoluzione nome fuzzy (§3.5): null se Scryfall non riconosce il nome.
  async function named(name, { signal = null } = {}) {
    const n = String(name || '').trim();
    if (!n) return null;
    const data = await apiGet(`/cards/named?fuzzy=${encodeURIComponent(n)}`, { signal });
    const card = data ? Q.simplifyCard(data) : null;
    if (card) cacheCards([card]).catch(() => {});
    return card;
  }

  async function readCardCache() {
    const res = await chrome.storage.local.get(STORAGE_KEYS.SCRYFALL_CARDS);
    const map = res[STORAGE_KEYS.SCRYFALL_CARDS];
    return map && typeof map === 'object' ? map : {};
  }

  async function cacheCards(cards) {
    if (!cards.length) return;
    const map = await readCardCache();
    const t = Date.now();
    for (const c of cards) map[c.id] = { card: c, fetchedAt: t };
    await chrome.storage.local.set({ [STORAGE_KEYS.SCRYFALL_CARDS]: map });
  }

  // Carte per id, dalla cache quando abbastanza fresche (default: i campi
  // statici non scadono → Infinity). Chi vuole PREZZI freschi passa
  // maxAgeMs = PRICE_TTL_MS. Le mancanti/stantie si scaricano una a una
  // (la coda rate-limited le serializza). Ritorna una mappa id → card
  // (id introvabili semplicemente assenti). `cacheOnly`: niente rete, quello che c'è anche se vecchio (la chat
  // riaperta si disegna subito; le mancanti le chiede dopo).
  async function cards(ids, { maxAgeMs = Infinity, cacheOnly = false, signal = null } = {}) {
    const wanted = [...new Set((ids || []).map(String).filter(Boolean))];
    const map = await readCardCache();
    const out = {};
    if (cacheOnly) {
      for (const id of wanted) if (map[id] && map[id].card) out[id] = map[id].card;
      return out;
    }
    const missing = [];
    for (const id of wanted) {
      const e = map[id];
      // Campo `undefined` = entry scritta prima che il campo esistesse: si rifetcha.
      if (e && Q.isFresh(e.fetchedAt, maxAgeMs) && e.card
          && e.card.producedMana !== undefined && e.card.oracleText !== undefined) out[id] = e.card;
      else missing.push(id);
    }
    const fetched = [];
    // Scaduto il tempo limite una volta, le altre carte non si chiedono: aspetterebbero lo stesso servizio fermo.
    let down = false;
    for (const id of missing) {
      try {
        if (down) throw timeoutError(timeoutMs);
        const data = await apiGet(`/cards/${encodeURIComponent(id)}`, { signal });
        const card = data ? Q.simplifyCard(data) : null;
        if (card) { out[id] = card; fetched.push(card); }
        else if (map[id]) out[id] = map[id].card; // irraggiungibile: meglio stantio che niente
      } catch (e) {
        if (isTimeout(e) || (e && e.code === 'ABORT_ERR')) down = true;
        if (map[id]) out[id] = map[id].card;
      }
    }
    if (fetched.length) await cacheCards(fetched);
    return out;
  }

  // Le carte di una ricerca già fatta, per id: rifare la ricerca costa poche pagine, chiederle una a una (sono anche
  // centinaia) minuti. Quelle che la ricerca non ridà si chiedono da sole. Non entrano in cache: si guardano di rado.
  async function cardsOfSearch(ids, query, { maxCards = 0 } = {}) {
    const wanted = [...new Set((ids || []).map(String).filter(Boolean))];
    const out = await cards(wanted, { cacheOnly: true });
    if (wanted.some((id) => !out[id])) {
      const r = await search(query, { maxCards, remember: false });
      const trovate = new Map(r.cards.map((c) => [c.id, c]));
      for (const id of wanted) if (!out[id] && trovate.has(id)) out[id] = trovate.get(id);
    }
    const mancano = wanted.filter((id) => !out[id]);
    return mancano.length ? { ...out, ...await cards(mancano) } : out;
  }

  async function card(id) {
    const map = await cards([id]);
    return map[String(id)] || null;
  }

  // Il numero di ristampe cambia solo quando esce un set nuovo: cache permanente.
  async function prints(name) {
    const n = String(name || '').trim();
    if (!n) return null;
    const key = n.toLowerCase();
    const res = await chrome.storage.local.get(STORAGE_KEYS.SCRYFALL_PRINTS);
    const map = (res[STORAGE_KEYS.SCRYFALL_PRINTS] && typeof res[STORAGE_KEYS.SCRYFALL_PRINTS] === 'object')
      ? res[STORAGE_KEYS.SCRYFALL_PRINTS] : {};
    if (map[key] && Number.isFinite(Number(map[key].n))) return Number(map[key].n);
    const data = await apiGet(`/cards/search?q=${encodeURIComponent(`!"${n}"`)}&unique=prints`);
    const count = data ? (Number(data.total_cards) || (data.data || []).length) : 0;
    map[key] = { n: count, fetchedAt: Date.now() };
    await chrome.storage.local.set({ [STORAGE_KEYS.SCRYFALL_PRINTS]: map });
    return count;
  }

  // Simboli di mana (symbology): symbol → svg_uri, cache permanente.
  async function symbols() {
    const res = await chrome.storage.local.get(STORAGE_KEYS.SCRYFALL_SYMBOLS);
    const cached = res[STORAGE_KEYS.SCRYFALL_SYMBOLS];
    if (cached && typeof cached === 'object' && Object.keys(cached).length) return cached;
    const data = await apiGet('/symbology');
    const map = {};
    for (const s of (data && data.data) || []) {
      if (s && s.symbol && s.svg_uri) map[s.symbol] = s.svg_uri;
    }
    if (Object.keys(map).length) {
      await chrome.storage.local.set({ [STORAGE_KEYS.SCRYFALL_SYMBOLS]: map });
    }
    return map;
  }

  global.SN_SCRYFALL = {
    search, named, card, cards, cardsOfSearch, symbols, prints, remember: cacheCards, isTimeout,
    PRICE_TTL_MS, REQUEST_TIMEOUT_MS, _setFetch, _setTimeoutMs,
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
