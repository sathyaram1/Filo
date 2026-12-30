// Modello dati dei mazzi Commander (logica pura), persistenza in services/deckStore.js.
// Invariante: `versione` incrementa a OGNI modifica ed è la chiave che invalida i pareri.

(function (global) {
  'use strict';

  const RAGGRUPPAMENTI = ['tipo', 'tag', 'cmc', 'colore'];

  // Nomi segnaposto: un mazzo che ne porta uno può essere rinominato dal commander
  // senza calpestare una scelta reale dell'utente.
  const NOME_DEFAULT = 'Nuovo mazzo';
  const NOMI_SEGNAPOSTO = [NOME_DEFAULT, 'Mazzo senza nome'];

  function isNomeSegnaposto(nome) {
    return NOMI_SEGNAPOSTO.includes(String(nome || '').trim());
  }

  // L'override di gruppo è PER-VISTA: uno spostamento fatto «per tipo» vale solo lì (#316).
  // Il formato vecchio a stringa unica finisce nella vista corrente del mazzo.
  function normalizeOverride(raw, defaultView) {
    if (!raw) return null;
    if (typeof raw === 'string') {
      const g = raw.trim();
      return g ? { [defaultView]: g } : null;
    }
    if (typeof raw === 'object') {
      const out = {};
      for (const v of RAGGRUPPAMENTI) {
        const g = raw[v];
        if (g && String(g).trim()) out[v] = String(g).trim();
      }
      return Object.keys(out).length ? out : null;
    }
    return null;
  }

  // Ritorna una nuova mappa, o undefined se resta vuota, così il campo sparisce dall'entry.
  function overrideWithoutView(ov, view) {
    if (!ov || typeof ov !== 'object') return undefined;
    if (!(view in ov)) return ov;
    const next = { ...ov };
    delete next[view];
    return Object.keys(next).length ? next : undefined;
  }

  function uuid() {
    if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID();
    return Date.now().toString(36) + Math.random().toString(36).slice(2);
  }

  function nowIso() { return new Date().toISOString(); }

  // Il commander è un PARAMETRO del mazzo, non una carta dell'elenco.
  // `commanderMeta` è cache di presentazione: la libreria non rifà un lookup a ogni render.
  function newDeck({ nome } = {}) {
    const t = nowIso();
    const nomeScelto = String(nome || '').trim();
    return {
      id: uuid(),
      nome: nomeScelto || NOME_DEFAULT,
      // `nomeAuto`: il nome non è scelto dall'utente, quindi un commander nuovo lo rinomina.
      // Una rinomina manuale lo azzera: una scelta esplicita non si calpesta.
      nomeAuto: !nomeScelto,
      commander: '',
      commanderMeta: null,
      carte: [],
      raggruppamento: 'tipo',
      budget: null,
      versione: 1,
      created_at: t,
      updated_at: t,
    };
  }

  // Null se manca l'id: senza, il mazzo non è recuperabile.
  function sanitizeDeck(raw) {
    if (!raw || typeof raw !== 'object' || !raw.id) return null;
    const carte = Array.isArray(raw.carte) ? raw.carte : [];
    const nome = String(raw.nome || '').trim() || 'Mazzo senza nome';
    const view = RAGGRUPPAMENTI.includes(raw.raggruppamento) ? raw.raggruppamento : 'tipo';
    return {
      id: String(raw.id),
      nome,
      // Senza il flag lo si deduce dal nome: un segnaposto è auto-nominabile, un nome vero no.
      nomeAuto: typeof raw.nomeAuto === 'boolean' ? raw.nomeAuto : isNomeSegnaposto(nome),
      commander: String(raw.commander || ''),
      commanderMeta: (raw.commanderMeta && typeof raw.commanderMeta === 'object') ? raw.commanderMeta : null,
      carte: carte
        .filter((c) => c && c.scryfall_id)
        .map((c) => {
          const ov = normalizeOverride(c.gruppo_override, view);
          return {
            scryfall_id: String(c.scryfall_id),
            qty: Math.max(1, Number(c.qty) || 1),
            tags: Array.isArray(c.tags) ? c.tags.map(String) : [],
            ...(ov ? { gruppo_override: ov } : {}),
          };
        }),
      raggruppamento: view,
      budget: (raw.budget === null || raw.budget === undefined || raw.budget === '') ? null : Math.max(0, Number(raw.budget) || 0),
      versione: Math.max(1, Number(raw.versione) || 1),
      created_at: raw.created_at || nowIso(),
      updated_at: raw.updated_at || nowIso(),
    };
  }

  // Ogni edit passa da qui: nuova copia con versione+1 e updated_at fresco.
  function touch(deck) {
    return { ...deck, versione: (Number(deck.versione) || 1) + 1, updated_at: nowIso() };
  }

  // Se la carta c'è già NON si duplica: mazzo invariato e versione ferma,
  // perché non c'è stato nessun edit reale.
  function addCard(deck, scryfallId, { qty = 1, tags = [] } = {}) {
    const id = String(scryfallId || '').trim();
    if (!id) return { deck, added: false };
    if (deck.carte.some((c) => c.scryfall_id === id)) return { deck, added: false };
    const next = touch({
      ...deck,
      carte: [...deck.carte, { scryfall_id: id, qty: Math.max(1, Number(qty) || 1), tags: tags.map(String) }],
    });
    return { deck: next, added: true };
  }

  // Se la carta c'è già le quantità si SOMMANO e i tag si uniscono: un no-op qui
  // farebbe sparire copie, perché chi «sposta» rimuove dall'origine dopo il merge.
  function mergeCard(deck, scryfallId, { qty = 1, tags = [] } = {}) {
    const id = String(scryfallId || '').trim();
    if (!id) return { deck, added: false, merged: false };
    const existing = deck.carte.find((c) => c.scryfall_id === id);
    if (!existing) {
      const { deck: next, added } = addCard(deck, id, { qty, tags });
      return { deck: next, added, merged: false };
    }
    const addQty = Math.max(1, Number(qty) || 1);
    const mergedTags = [...existing.tags];
    for (const t of (tags || []).map(String)) {
      if (!mergedTags.includes(t)) mergedTags.push(t);
    }
    const carte = deck.carte.map((c) => (c === existing
      ? { ...c, qty: c.qty + addQty, tags: mergedTags }
      : c));
    return { deck: touch({ ...deck, carte }), added: false, merged: true };
  }

  function removeCard(deck, scryfallId) {
    const id = String(scryfallId || '').trim();
    const carte = deck.carte.filter((c) => c.scryfall_id !== id);
    if (carte.length === deck.carte.length) return { deck, removed: false };
    return { deck: touch({ ...deck, carte }), removed: true };
  }

  // Toglie `n` copie; quando finiscono la carta esce dal mazzo.
  function removeCopies(deck, scryfallId, n) {
    const entry = deck.carte.find((c) => c.scryfall_id === scryfallId);
    const via = Math.floor(Number(n));
    if (!entry || !(via > 0)) return { deck, removed: 0 };
    if (via >= entry.qty) return { deck: removeCard(deck, scryfallId).deck, removed: entry.qty };
    const carte = deck.carte.map((c) => (c === entry ? { ...c, qty: c.qty - via } : c));
    return { deck: touch({ ...deck, carte }), removed: via };
  }

  // Rimette una carta tolta con le sue copie, tag e gruppo; rientrata nel frattempo da un'altra strada, resta quella.
  function restoreCard(deck, voce, posto) {
    const id = String((voce && voce.scryfall_id) || '').trim();
    if (!id || id === deck.commander || deck.carte.some((c) => c.scryfall_id === id)) return { deck, restored: false };
    const i = Math.max(0, Math.min(deck.carte.length, Number(posto) || 0));
    return { deck: touch({ ...deck, carte: [...deck.carte.slice(0, i), voce, ...deck.carte.slice(i)] }), restored: true };
  }

  // Le carte già presenti aggiornano la qty e TENGONO i loro tag: reimportare non li perde.
  // UN solo touch, e solo se c'è almeno una modifica reale.
  function importCards(deck, entries) {
    const list = Array.isArray(entries) ? entries : [];
    const byId = new Map(deck.carte.map((c) => [c.scryfall_id, c]));
    let addedCount = 0;
    let updatedCount = 0;
    for (const e of list) {
      const id = String((e && e.scryfall_id) || '').trim();
      if (!id) continue;
      const qty = Math.max(1, Number(e.qty) || 1);
      const existing = byId.get(id);
      if (existing) {
        if (existing.qty !== qty) { byId.set(id, { ...existing, qty }); updatedCount++; }
      } else {
        byId.set(id, { scryfall_id: id, qty, tags: [] });
        addedCount++;
      }
    }
    if (!addedCount && !updatedCount) return { deck, addedCount: 0, updatedCount: 0 };
    return { deck: touch({ ...deck, carte: [...byId.values()] }), addedCount, updatedCount };
  }

  // Marca `nomeAuto:false`: un commander cambiato dopo non sovrascrive più il nome.
  function renameDeck(deck, nome) {
    const n = String(nome || '').trim();
    if (!n || (n === deck.nome && deck.nomeAuto === false)) return deck;
    return touch({ ...deck, nome: n, nomeAuto: false });
  }

  // Col nome ancora automatico prende quello del commander e resta `nomeAuto:true`,
  // così segue anche un cambio di commander. Un nome scelto a mano non si tocca mai.
  function setCommander(deck, scryfallId, meta = null) {
    const id = String(scryfallId || '').trim();
    const m = meta || null;
    const next = { ...deck, commander: id, commanderMeta: m };
    const autoName = deck.nomeAuto && id && m && String(m.name || '').trim();
    if (autoName) { next.nome = String(m.name).trim(); next.nomeAuto = true; }
    return touch(next);
  }

  // Cambia il commander (id vuoto = lo toglie) per tutte le strade: il nuovo esce dall'elenco, quello di prima ci
  // rientra come carta normale, così non si perde mai in silenzio (#302, #789). Stesso commander = mazzo invariato.
  function replaceCommander(deck, scryfallId, meta = null) {
    const id = String(scryfallId || '').trim();
    const prev = String(deck.commander || '').trim();
    if (id === prev) return { deck, previousId: '', previousName: '' };
    let carte = id ? deck.carte.filter((c) => c.scryfall_id !== id) : deck.carte;
    if (prev && !carte.some((c) => c.scryfall_id === prev)) carte = [...carte, { scryfall_id: prev, qty: 1, tags: [] }];
    return {
      deck: setCommander({ ...deck, carte }, id, meta),
      previousId: prev,
      previousName: prev ? String((deck.commanderMeta && deck.commanderMeta.name) || '').trim() : '',
    };
  }

  // Parsa il testo del campo budget come lo scrive l'utente. L'app mostra
  // TUTTI i prezzi in formato italiano («12,50 €»), quindi il tetto scritto
  // con la virgola decimale è l'input più naturale: qui la virgola è un
  // separatore decimale valido, insieme al punto. Tollerati anche il simbolo
  // €, gli spazi e il separatore delle migliaia («1.234,56» / «1,234.56»).
  // Ritorna { ok:true, value:<number|null> } (null = nessun tetto) oppure
  // { ok:false } se il testo NON è un numero: in quel caso il chiamante non
  // deve salvare nulla (mai stravolgere o cancellare il tetto in silenzio).
  function parseBudgetInput(text) {
    if (text === null || text === undefined) return { ok: true, value: null };
    let s = String(text).replace(/€/g, '').replace(/\s+/g, '');
    if (s === '') return { ok: true, value: null };
    const lastDot = s.lastIndexOf('.');
    const lastComma = s.lastIndexOf(',');
    if (lastDot !== -1 && lastComma !== -1) {
      // Con entrambi i separatori, il più a destra è il decimale e l'altro le migliaia.
      const dec = lastDot > lastComma ? '.' : ',';
      const thou = dec === '.' ? ',' : '.';
      s = s.split(thou).join('');
      if (dec === ',') s = s.replace(',', '.');
    } else if (lastComma !== -1) {
      // Solo virgole: una sola è il decimale italiano, più d'una non è un numero.
      if (s.indexOf(',') !== lastComma) return { ok: false };
      s = s.replace(',', '.');
    } else if (Number.isFinite(numeri().migliaia(s))) {
      // Solo punti a gruppi di tre: sono le migliaia, come le scrive l'intestazione («Budget: 1.500 €»).
      s = String(numeri().migliaia(s));
    }
    if (!/^\d+(\.\d+)?$/.test(s)) return { ok: false };
    const n = Number(s);
    if (!Number.isFinite(n)) return { ok: false };
    return { ok: true, value: n };
  }

  // Il tetto come lo legge l'utente, nell'intestazione e in chat: «1.500» se tondo, «40,50» se no.
  function budgetTesto(n) {
    return numeri().cifra(n, Number.isInteger(n) ? 0 : 2);
  }

  function numeri() {
    if (!global.SN_NUMERI && typeof require === 'function') { try { require('./numeri.js'); } catch (_) {} }
    return global.SN_NUMERI;
  }

  function setBudget(deck, budget) {
    let b;
    if (typeof budget === 'string') {
      // Anche la stringa grezza passa dal parser: testo non numerico → mazzo INVARIATO.
      // Mai un Number()||0, che azzererebbe il tetto in silenzio.
      const p = parseBudgetInput(budget);
      if (!p.ok) return deck;
      b = p.value;
    } else {
      b = (budget === null || budget === undefined) ? null : Math.max(0, Number(budget) || 0);
    }
    return touch({ ...deck, budget: b });
  }

  // Somma delle qty: è il conteggio /100 della libreria e delle statistiche.
  function deckCount(deck) {
    return deck.carte.reduce((n, c) => n + (Number(c.qty) || 1), 0);
  }

  // Le carte col commander, che non sta nell'elenco: il numero da confrontare con 100.
  function totale(deck) {
    return deckCount(deck) + (deck.commander ? 1 : 0);
  }

  // Porta una carta in un altro mazzo coi suoi tag e le sue copie; con `sposta` esce da questo.
  function portaCarta(da, a, scryfallId, { sposta = false } = {}) {
    const entry = da.carte.find((c) => c.scryfall_id === scryfallId);
    const r = mergeCard(a, scryfallId, entry ? { qty: entry.qty, tags: entry.tags } : {});
    return { da: sposta ? removeCard(da, scryfallId).deck : da, a: r.deck, merged: r.merged };
  }

  // Nuovo id e versione da 1: i pareri cacheati dell'originale non valgono per la copia.
  function duplicateDeck(deck) {
    const t = nowIso();
    return {
      ...deck,
      id: uuid(),
      nome: `${deck.nome} (copia)`,
      // Il nome della copia è fissato apposta: non deve inseguire il commander della copia.
      nomeAuto: false,
      carte: deck.carte.map((c) => ({ ...c, tags: [...c.tags] })),
      versione: 1,
      created_at: t,
      updated_at: t,
    };
  }

  function sortForLibrary(decks) {
    return [...decks].sort((a, b) => String(b.updated_at).localeCompare(String(a.updated_at)));
  }

  // Il raggruppamento è VISUALIZZAZIONE: il mazzo resta piatto e i gruppi si fanno al volo.

  const TIPO_ORDINE = ['Comandante', 'Creature', 'Istantanei', 'Stregonerie', 'Artefatti', 'Incantesimi', 'Planeswalker', 'Battaglie', 'Terre', 'Altro'];
  const COLORE_ORDINE = ['Bianco', 'Blu', 'Nero', 'Rosso', 'Verde', 'Multicolore', 'Incolore'];
  const CMC_ORDINE = ['0', '1', '2', '3', '4', '5', '6', '7+'];
  const COLORE_NOME = { W: 'Bianco', U: 'Blu', B: 'Nero', R: 'Rosso', G: 'Verde' };

  // I gruppi di ogni vista, nel loro ordine. Quelli della vista per tag sono i tag del mazzo.
  const GRUPPI = { tipo: TIPO_ORDINE, colore: COLORE_ORDINE, cmc: CMC_ORDINE };

  function tipoOf(card) {
    const t = String((card && card.typeLine) || '');
    // La parte davanti al «—» e PRIMA dello slash delle bifronte.
    const front = t.split('//')[0];
    if (/\bLand\b/i.test(front)) return 'Terre';
    if (/\bCreature\b/i.test(front)) return 'Creature';
    if (/\bPlaneswalker\b/i.test(front)) return 'Planeswalker';
    if (/\bBattle\b/i.test(front)) return 'Battaglie';
    if (/\bInstant\b/i.test(front)) return 'Istantanei';
    if (/\bSorcery\b/i.test(front)) return 'Stregonerie';
    if (/\bArtifact\b/i.test(front)) return 'Artefatti';
    if (/\bEnchantment\b/i.test(front)) return 'Incantesimi';
    return 'Altro';
  }

  function coloreOf(card) {
    const c = (card && (card.colors && card.colors.length ? card.colors : card.colorIdentity)) || [];
    if (!c.length) return 'Incolore';
    if (c.length > 1) return 'Multicolore';
    return COLORE_NOME[c[0]] || 'Incolore';
  }

  function cmcBucket(card) {
    const n = Math.floor(Number(card && card.cmc) || 0);
    return n >= 7 ? '7+' : String(n);
  }

  // Regola «primo gruppo che matcha», nell'ordine di `tagOrder`.
  // L'override dell'utente vince, ma SOLO nella vista in cui è stato fatto (#316).
  function groupOf(entry, card, raggruppamento, tagOrder = []) {
    const ov = entry && entry.gruppo_override;
    if (ov && typeof ov === 'object' && ov[raggruppamento]) return ov[raggruppamento];
    if (raggruppamento === 'tag') {
      const tags = (entry && entry.tags) || [];
      for (const t of tagOrder) if (tags.includes(t)) return t;
      return 'Senza tag';
    }
    if (raggruppamento === 'cmc') return cmcBucket(card);
    if (raggruppamento === 'colore') return coloreOf(card);
    return tipoOf(card);
  }

  // Ordine dei gruppi-tag: prima apparizione nel mazzo, stabile e prevedibile.
  function tagOrderOf(deck) {
    const seen = [];
    for (const c of deck.carte) {
      for (const t of c.tags || []) if (!seen.includes(t)) seen.push(t);
    }
    return seen;
  }

  // Ogni carta appare UNA sola volta; dentro il gruppo, CMC crescente e poi nome.
  // I gruppi extra (override o tag ignoti) vanno in coda, in ordine alfabetico.
  function groupDeck(deck, cardsById) {
    const view = deck.raggruppamento || 'tipo';
    const tagOrder = view === 'tag' ? tagOrderOf(deck) : [];
    const buckets = new Map();
    for (const entry of deck.carte) {
      const card = cardsById[entry.scryfall_id] || null;
      const g = groupOf(entry, card, view, tagOrder);
      if (!buckets.has(g)) buckets.set(g, []);
      buckets.get(g).push({ entry, card });
    }
    for (const arr of buckets.values()) {
      arr.sort((a, b) => {
        const ca = Number(a.card && a.card.cmc) || 0;
        const cb = Number(b.card && b.card.cmc) || 0;
        if (ca !== cb) return ca - cb;
        return String(a.card && a.card.name || '').localeCompare(String(b.card && b.card.name || ''));
      });
    }
    const canon = GRUPPI[view] || [...tagOrder, 'Senza tag'];
    const names = [...buckets.keys()].sort((a, b) => {
      const ia = canon.indexOf(a); const ib = canon.indexOf(b);
      if (ia >= 0 && ib >= 0) return ia - ib;
      if (ia >= 0) return -1;
      if (ib >= 0) return 1;
      return a.localeCompare(b);
    });
    return names.map((name) => ({ name, entries: buckets.get(name) }));
  }

  // Singleton salvo basics, color identity rispetto al commander, banned list.
  // `violations` sono nomi carta, pronti da mostrare.
  function legalityChecks(deck, cardsById) {
    const nameOf = (id) => (cardsById[id] && cardsById[id].name) || id;
    const isBasic = (id) => /\bBasic\b.*\bLand\b/i.test(String(cardsById[id] && cardsById[id].typeLine || ''));

    const seen = new Set();
    const singletonViolations = [];
    for (const c of deck.carte) {
      if (isBasic(c.scryfall_id)) continue;
      if (c.qty > 1 || seen.has(c.scryfall_id)) singletonViolations.push(nameOf(c.scryfall_id));
      seen.add(c.scryfall_id);
    }

    const identityViolations = [];
    const commanderColors = deck.commanderMeta && Array.isArray(deck.commanderMeta.colors)
      ? deck.commanderMeta.colors : null;
    if (commanderColors) {
      const allowed = new Set(commanderColors);
      for (const c of deck.carte) {
        const card = cardsById[c.scryfall_id];
        if (!card) continue;
        if ((card.colorIdentity || []).some((col) => !allowed.has(col))) {
          identityViolations.push(card.name);
        }
      }
    }

    const bannedViolations = [];
    for (const c of deck.carte) {
      const card = cardsById[c.scryfall_id];
      if (card && card.legalCommander === false) bannedViolations.push(card.name);
    }

    return {
      count: totale(deck),
      singleton: { ok: !singletonViolations.length, violations: singletonViolations },
      identity: { ok: !identityViolations.length, violations: identityViolations },
      banned: { ok: !bannedViolations.length, violations: bannedViolations },
    };
  }

  // Tocca solo la vista `view` (#316); gruppo vuoto o null lo rimuove da QUELLA vista.
  // Rimettere lo stesso override è un no-op: stesso riferimento, versione ferma.
  function setGroupOverride(deck, scryfallId, gruppo, view) {
    const id = String(scryfallId || '');
    const v = RAGGRUPPAMENTI.includes(view) ? view : (deck.raggruppamento || 'tipo');
    const g = gruppo ? String(gruppo) : null;
    let changed = false;
    const carte = deck.carte.map((c) => {
      if (c.scryfall_id !== id) return c;
      const cur = (c.gruppo_override && typeof c.gruppo_override === 'object') ? c.gruppo_override : null;
      const before = cur ? cur[v] : undefined;
      if ((before || undefined) === (g || undefined)) return c;
      changed = true;
      const nextOv = g
        ? { ...(cur || {}), [v]: g }
        : overrideWithoutView(cur, v);
      const next = { ...c, tags: [...c.tags] };
      if (nextOv && Object.keys(nextOv).length) next.gruppo_override = nextOv;
      else delete next.gruppo_override;
      return next;
    });
    return changed ? touch({ ...deck, carte }) : deck;
  }

  function setRaggruppamento(deck, view) {
    if (!RAGGRUPPAMENTI.includes(view) || view === deck.raggruppamento) return deck;
    return touch({ ...deck, raggruppamento: view });
  }

  // Aggiunge UN tag a UNA carta (#344); tag già presente = no-op.
  // Toglie l'override della sola vista tag: il trascinamento è esplicito e deve vincere.
  function addTagToCard(deck, scryfallId, tag) {
    const id = String(scryfallId || '');
    const t = String(tag || '').trim();
    if (!t) return deck;
    let changed = false;
    const carte = deck.carte.map((c) => {
      if (c.scryfall_id !== id) return c;
      const has = c.tags.includes(t);
      const strippedOv = overrideWithoutView(c.gruppo_override, 'tag');
      if (has && strippedOv === c.gruppo_override) return c;
      changed = true;
      const next = { ...c, tags: has ? [...c.tags] : [...c.tags, t] };
      if (strippedOv) next.gruppo_override = strippedOv;
      else delete next.gruppo_override;
      return next;
    });
    return changed ? touch({ ...deck, carte }) : deck;
  }

  // Sostituisce TUTTI i tag ([] li toglie); invariato se l'insieme è già quello attuale.
  // Toglie l'override della vista tag come addTagToCard.
  function replaceCardTags(deck, scryfallId, tags) {
    const id = String(scryfallId || '');
    const uniq = [];
    for (const raw of (Array.isArray(tags) ? tags : [])) {
      const t = String(raw).trim();
      if (t && !uniq.includes(t)) uniq.push(t);
    }
    let changed = false;
    const carte = deck.carte.map((c) => {
      if (c.scryfall_id !== id) return c;
      const same = c.tags.length === uniq.length && c.tags.every((t, i) => t === uniq[i]);
      const strippedOv = overrideWithoutView(c.gruppo_override, 'tag');
      if (same && strippedOv === c.gruppo_override) return c;
      changed = true;
      const next = { ...c, tags: [...uniq] };
      if (strippedOv) next.gruppo_override = strippedOv;
      else delete next.gruppo_override;
      return next;
    });
    return changed ? touch({ ...deck, carte }) : deck;
  }

  global.SN_DECKS = {
    RAGGRUPPAMENTI,
    TIPO_ORDINE,
    GRUPPI,
    newDeck,
    sanitizeDeck,
    touch,
    addCard,
    mergeCard,
    removeCard,
    removeCopies,
    restoreCard,
    importCards,
    renameDeck,
    setCommander,
    replaceCommander,
    parseBudgetInput,
    budgetTesto,
    setBudget,
    deckCount,
    totale,
    portaCarta,
    duplicateDeck,
    sortForLibrary,
    tipoOf,
    coloreOf,
    cmcBucket,
    groupOf,
    tagOrderOf,
    groupDeck,
    legalityChecks,
    setGroupOverride,
    setRaggruppamento,
    addTagToCard,
    replaceCardTags,
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
