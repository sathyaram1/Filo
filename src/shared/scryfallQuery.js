// Logica PURA del client Scryfall (docs/DECK-BUILDER-SPEC.md §13.2): query, semplificazione
// delle carte, costi di mana, freschezza cache. La parte I/O vive in
// src/main/services/scryfall.js.

(function (global) {
  'use strict';

  const WUBRG = ['W', 'U', 'B', 'R', 'G'];

  // Identity per la sintassi Scryfall: ['U','R'] → 'UR' (ordine WUBRG), [] → 'C' (incolore).
  // Colori ignoti scartati.
  function identityCode(colors) {
    const set = new Set((Array.isArray(colors) ? colors : []).map((c) => String(c).toUpperCase()));
    const code = WUBRG.filter((c) => set.has(c)).join('');
    return code || 'C';
  }

  // Ogni ricerca dentro un mazzo è filtrata con `id<=…` (§4), ma se l'utente ha già scritto un
  // vincolo di identity a mano la sua query passa invariata: l'esplicito vince.
  function buildSearchQuery(userQuery, identity) {
    const q = String(userQuery || '').trim();
    if (!Array.isArray(identity)) return q;
    if (/(^|\s)(id|identity)\s*[:<>=]/i.test(q)) return q;
    return `${q} id<=${identityCode(identity)}`.trim();
  }

  // Messaggio scritto TUTTO in sintassi Scryfall: la query è già la richiesta esatta, e il giudice dei risultati
  // (§4.1) non ha niente da aggiungere. Basta una parola libera e la richiesta torna «a parole» (#382).
  const SYNTAX_TERM = /^-?[a-z]+(?::|<=|>=|!=|<|>|=)\S+$/i;
  function isPureSyntax(text) {
    const tokens = String(text || '').replace(/"[^"]*"/g, 'Q').replace(/[()]/g, ' ').split(/\s+/).filter(Boolean);
    const terms = tokens.filter((t) => !/^(or|and)$/i.test(t));
    return terms.length > 0 && terms.every((t) => SYNTAX_TERM.test(t));
  }

  // Le parti di una query che decidono QUALI carte tornano, senza badare a maiuscole e spazi: l'ordine chiesto non ne
  // cambia nessuna, e senza OR né parentesi nemmeno la posizione dei termini.
  function queryKey(q) {
    const s = String(q || '').toLowerCase().replace(/([()])/g, ' $1 ');
    const parts = (s.match(/(?:"[^"]*"|[^\s"])+/g) || []).filter((t) => !/^(?:order|direction|dir)[:=]/.test(t));
    return (parts.some((t) => /^(?:or|[()])$/.test(t)) ? parts : parts.filter((t) => t !== 'and').sort()).join(' ');
  }
  // Il vincolo che `buildSearchQuery` aggiunge in coda: nelle query già partite non è una scelta di chi ha scritto.
  const senzaIdentity = (q) => String(q || '').replace(/\s+id<=[WUBRGC]+$/, '');

  // La richiesta che ha prodotto l'ultima ricerca della chat, coi restringimenti in sintassi venuti dopo: si risale di
  // ricerca in ricerca finché un messaggio non la regge da solo (parole, o una query partita com'era scritta).
  function requestBefore(history) {
    const list = Array.isArray(history) ? history : [];
    const poi = [];
    for (let i = list.length - 1; i > 0; i -= 1) {
      const m = list[i];
      const ask = list[i - 1];
      if (!m || m.role !== 'assistant' || !m.query || !ask || ask.role !== 'user') continue;
      const text = String(ask.content || '').trim();
      if (!text) continue;
      const daSola = !isPureSyntax(text) || [m.query, senzaIdentity(m.query)].some((q) => queryKey(q) === queryKey(text));
      if (daSola) return [text, ...poi];
      poi.unshift(text);
    }
    return poi;
  }

  // Il giudice si salta solo se parte ESATTAMENTE la ricerca scritta dall'utente (#1269): se il modello ci ha aggiunto
  // qualcosa, le carte si controllano con la richiesta di prima. `criterio` '' = salta.
  function judgePlan({ testo, query, criterio = '', storico = [] } = {}) {
    const text = String(testo || '').trim();
    const own = String(criterio || '').trim();
    if (!isPureSyntax(text)) return { criterio: own || text, conPrecedenti: !own };
    if (queryKey(query) === queryKey(text)) return { criterio: '', conPrecedenti: false };
    const [prima, ...poi] = requestBefore(storico);
    return { criterio: prima ? `${prima}, e in più: ${[...poi, text].join(' ')}` : text, conPrecedenti: true };
  }

  // La pagina di Scryfall con la stessa ricerca e lo stesso ordine: una sola per il tasto destro e per la chat.
  const SCRYFALL_ORDER = { cmc: 'cmc', name: 'name', price: 'eur' };
  function searchUrl(query, sort) {
    return `https://scryfall.com/search?q=${encodeURIComponent(String(query || ''))}&order=${SCRYFALL_ORDER[sort] || 'cmc'}&dir=asc`;
  }

  // Titolo della lista che il modello scrive per la riga di sintesi (#788): una riga di italiano, mai la query.
  // Con anche un solo termine di sintassi Scryfall dentro non dice niente a chi legge: vale il ripiego.
  function listTitle(raw) {
    const t = String(typeof raw === 'string' ? raw : '').replace(/\s+/g, ' ').trim()
      .replace(/^["'«“]+|["'»”]+$/g, '').trim();
    if (!t) return '';
    const tokens = t.replace(/[()"«»“”,;.!?]/g, ' ').split(/\s+/).filter(Boolean);
    if (tokens.some((x) => SYNTAX_TERM.test(x))) return '';
    return t.length > 200 ? `${t.slice(0, 199)}…` : t;
  }

  // Ordine della lista chiesto a parole (#788): il campo del modello, o l'order: che ha messo nella query.
  const SORT_OF = { cmc: 'cmc', mana: 'cmc', name: 'name', nome: 'name', price: 'price', prezzo: 'price', eur: 'price', usd: 'price', tix: 'price' };
  function listSort(raw, query) {
    const own = SORT_OF[String(typeof raw === 'string' ? raw : '').trim().toLowerCase()];
    if (own) return own;
    const m = /(?:^|[\s(])order[:=](\w+)/i.exec(String(query || ''));
    return (m && SORT_OF[m[1].toLowerCase()]) || '';
  }

  // Una carta è DENTRO l'identità di colore del commander se OGNI colore della
  // sua color identity è tra i colori del commander (regola Commander §8.4, la
  // stessa del check di legalità). Le incolori (identity vuota) sono sempre
  // ammesse. `commanderColors` null/non-array = nessun commander → nessun
  // vincolo, tutto ammesso. È il filtro DURO sui DATI reali della carta: a
  // differenza di `buildSearchQuery` (che agisce sulla stringa di query e cede
  // a un vincolo `id` esplicito) qui nessuna sintassi può far passare una carta
  // fuori identità — è la rete di sicurezza sui risultati proposti dall'agente.
  function withinIdentity(cardColorIdentity, commanderColors) {
    if (!Array.isArray(commanderColors)) return true;
    const allowed = new Set(commanderColors.map((c) => String(c).toUpperCase()));
    const ci = Array.isArray(cardColorIdentity) ? cardColorIdentity : [];
    return ci.every((c) => allowed.has(String(c).toUpperCase()));
  }

  function parseManaCost(cost) {
    if (!cost) return [];
    const out = [];
    const re = /\{([^}]+)\}/g;
    let m;
    while ((m = re.exec(String(cost)))) out.push(m[1]);
    return out;
  }

  // Carte a due facce: image_uris e mana_cost stanno sulle card_faces, non sulla radice.
  function simplifyCard(api) {
    if (!api || typeof api !== 'object' || !api.id) return null;
    const faces = Array.isArray(api.card_faces) ? api.card_faces : [];
    const front = faces[0] || {};
    const img = api.image_uris || front.image_uris || {};
    // La faccia 2 ha una sua immagine SOLO quando la radice non ha `image_uris`: le
    // split/adventure hanno un'immagine unica e non vanno «girate».
    const backFace = faces[1] || null;
    const backImg = (!api.image_uris && backFace && backFace.image_uris) ? backFace.image_uris : null;
    const manaCost = api.mana_cost != null && api.mana_cost !== ''
      ? api.mana_cost
      : faces.map((f) => f.mana_cost).filter(Boolean).join(' // ');
    const oracleText = api.oracle_text != null && api.oracle_text !== ''
      ? api.oracle_text
      : faces.map((f) => f.oracle_text).filter(Boolean).join(' // ');
    const priceRaw = api.prices && api.prices.eur;
    const price = priceRaw == null ? null : Number(priceRaw);
    return {
      id: String(api.id),
      name: String(api.name || front.name || ''),
      manaCost: String(manaCost || ''),
      cmc: Number.isFinite(Number(api.cmc)) ? Number(api.cmc) : 0,
      typeLine: String(api.type_line || front.type_line || ''),
      colors: Array.isArray(api.colors) ? api.colors : (Array.isArray(front.colors) ? front.colors : []),
      colorIdentity: Array.isArray(api.color_identity) ? api.color_identity : [],
      image: String(img.normal || img.large || ''),
      backImage: backImg ? String(backImg.normal || backImg.large || '') : '',
      backName: backFace ? String(backFace.name || '') : '',
      artCrop: String(img.art_crop || ''),
      priceEur: Number.isFinite(price) ? price : null,
      // Mana prodotto (terre, rock, dork) per le statistiche §9.1. Sempre array (vuoto = non
      // produce): `undefined` marca le entry di cache vecchio schema da rifare.
      producedMana: Array.isArray(api.produced_mana) ? api.produced_mana.map(String) : [],
      // Testo Oracle per i giudizi LLM (§7, §6). Sempre stringa; `undefined` = cache vecchia.
      oracleText: String(oracleText || ''),
      // Forza e costituzione ('' se non è una creatura): il giudice della ricerca (§4.1) le deve vedere per
      // criteri come «creature con forza 4 o più».
      power: String(api.power != null ? api.power : (front.power != null ? front.power : '')),
      toughness: String(api.toughness != null ? api.toughness : (front.toughness != null ? front.toughness : '')),
      legalCommander: !!(api.legalities && api.legalities.commander === 'legal'),
      scryfallUri: String(api.scryfall_uri || ''),
    };
  }

  // `fetchedAt` ISO o epoch ms.
  function isFresh(fetchedAt, ttlMs, now = Date.now()) {
    const t = typeof fetchedAt === 'string' ? Date.parse(fetchedAt) : Number(fetchedAt);
    if (!Number.isFinite(t)) return false;
    return now - t < ttlMs;
  }

  // La richiesta al calcolatore di probabilità (§9.3) dagli argomenti del modello: { turn: int ≥ 1, needs: [{ tag, n }],
  // game, mulligans, keep: [{ tag, n }], extraDraws } oppure null. `game` resta grezzo: lo valida SN_DECK_STATS.gameOf.
  function normalizeNeeds(raw) {
    const needs = [];
    if (Array.isArray(raw)) {
      for (const it of raw) {
        const tag = String((it && it.tag) || '').trim().toLowerCase();
        const n = Math.floor(Number(it && it.n));
        if (tag && Number.isFinite(n) && n > 0) needs.push({ tag, n });
      }
    } else if (raw && typeof raw === 'object') {
      for (const [tag, v] of Object.entries(raw)) {
        const t = String(tag).trim().toLowerCase();
        const n = Math.floor(Number(v));
        if (t && Number.isFinite(n) && n > 0) needs.push({ tag: t, n });
      }
    }
    return needs;
  }

  function normalizeProb(p) {
    if (!p || typeof p !== 'object' || Array.isArray(p)) return null;
    const turn = Math.floor(Number(p.turn));
    if (!Number.isFinite(turn) || turn < 1) return null;
    const needs = normalizeNeeds(p.needs);
    if (!needs.length) return null;
    const count = (v) => {
      const n = Math.floor(Number(v));
      return Number.isFinite(n) && n > 0 ? n : 0;
    };
    return {
      turn,
      needs,
      game: typeof p.game === 'string' ? p.game.trim().toLowerCase() : '',
      mulligans: count(p.mulligans),
      keep: normalizeNeeds(p.keep),
      extraDraws: count(p.extraDraws),
    };
  }

  // Prosa coi nomi marcati [[Nome Carta]] (§3.5) → segmenti tipizzati; il renderer rende i
  // segmenti 'card' span hoverable risolti via fuzzy. Marcatori vuoti restano testo.
  function proseSegments(text) {
    const s = String(text || '');
    const out = [];
    const re = /\[\[([^[\]]+)\]\]/g;
    let last = 0;
    let m;
    while ((m = re.exec(s))) {
      if (m.index > last) out.push({ type: 'text', text: s.slice(last, m.index) });
      const name = m[1].trim();
      if (name) out.push({ type: 'card', name });
      else out.push({ type: 'text', text: m[0] });
      last = m.index + m[0].length;
    }
    if (last < s.length) out.push({ type: 'text', text: s.slice(last) });
    return out;
  }

  global.SN_SCRYFALL_Q = {
    WUBRG, identityCode, buildSearchQuery, isPureSyntax, judgePlan, searchUrl, listTitle, listSort, withinIdentity, parseManaCost, simplifyCard, isFresh,
    normalizeProb, proseSegments,
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
