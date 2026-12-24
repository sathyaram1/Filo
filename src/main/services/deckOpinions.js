// Pareri LLM e auto-tag del deck builder (docs/DECK-BUILDER-SPEC.md §6-§7), parte I/O.
// La logica pura (staleness, parsing, piano di tagging) sta in SN_DECK_OPINIONS.
// Economia §6.3: mai chiamate spontanee, e un batch è UNA sola chiamata LLM.

(function (global) {
  'use strict';

  const crypto = require('node:crypto');
  require('../../shared/numeri.js');

  const { STORAGE_KEYS, ACTIONS, PROMPTS } = global.SN_CONST;
  const P = global.SN_DECK_OPINIONS;
  const Q = global.SN_SCRYFALL_Q;

  // Un mazzo Commander è ≤100 carte: oltre il tetto è un errore del chiamante.
  const MAX_BATCH = 120;
  // Candidati per chiamata del giudice: i lotti partono insieme, e uno corto risponde prima e sbaglia meno.
  const FILTER_BATCH = 50;
  const FILTER_PARALLEL = 8;
  // Errori che riprovare non cura: configurazione, e un lotto tagliato, o rifiutato dal router per il tetto o un parametro.
  const CONFIG_ERRORS = new Set(['NO_MODEL_FOR_ACTION', 'NO_ALLOWED_HOST', 'NO_API_KEY', 'LIMIT_REACHED', 'RISPOSTA_TAGLIATA', 'TETTO_RISPOSTA', 'PARAMETRI_HOST']);
  // Un «troppe richieste» o un servizio sovraccarico si aspetta, con meno lotti insieme. Quando un lotto finisce
  // queste attese (15 s in tutto, contando anche quelle che ogni chiamata fa già da sé) il servizio è giù davvero,
  // e gli altri non aspettano più.
  const BUSY_WAITS_MS = [1000, 2000, 4000, 8000];
  const BUSY_TOTAL_MS = BUSY_WAITS_MS.reduce((a, b) => a + b, 0);
  // Un'attesa che finisce prima se la ricerca ha già deciso che il servizio è giù.
  const sleepFinoA = (ms, signal) => new Promise((r) => {
    if (signal && signal.aborted) { r(); return; }
    const t = setTimeout(r, ms);
    if (signal) signal.addEventListener('abort', () => { clearTimeout(t); r(); }, { once: true });
  });

  // Giudizi salvati: circa venti ricerche larghe. Oltre si perdono i più vecchi, e rifarne uno costa una chiamata
  // economica; senza tetto ogni ricerca lasciava decine di KB nel file di Filo, per sempre.
  const SEARCH_CACHE_MAX_PAIRS = 20000;
  const SEARCH_CACHE_PER_CARD = 30;

  const digest = (s) => crypto.createHash('sha1').update(String(s)).digest('hex').slice(0, 16);
  // I giudizi salvati valgono per le istruzioni, la forma della riga carta e il modello che li hanno prodotti:
  // cambiato uno dei tre, la cache scade da sé (patterns/una-cache-scade-con-la-richiesta-non-solo-con-l-orologio.md).
  const JUDGE_SAMPLE = { name: 'n', manaCost: '{1}', typeLine: 't', power: '1', toughness: '1', priceEur: 1, oracleText: 'o' };
  function judgeFingerprint(model) {
    return digest(`${PROMPTS.decksSearchFilter({ criterion: '', cards: '' })}\n${judgeCardBody(JUDGE_SAMPLE)}\n${model || ''}`).slice(0, 10);
  }
  // Il giudizio salvato è per la carta COM'ERA quando il giudice l'ha vista: cambiato il prezzo o il testo, si rifà.
  function judgedAs(card) {
    return `${card.id}@${digest(judgeCardBody(card)).slice(0, 8)}`;
  }
  function isBusy(e) {
    const m = /^(?:OpenRouter|Gemini)(?:\s+\S+)?\s+(\d{3})\b/.exec(String((e && e.message) || ''));
    const status = Number(e && e.status) || (m ? Number(m[1]) : 0);
    if (status === 429 || status >= 500) return true;
    const CE = global.SN_CHAT_ERRORS;
    return !!(CE && CE.isTransientNetwork(e));
  }

  async function readOpinions() {
    const r = await chrome.storage.local.get(STORAGE_KEYS.DECK_OPINIONS);
    const map = r[STORAGE_KEYS.DECK_OPINIONS];
    return map && typeof map === 'object' ? map : {};
  }

  async function readTagCache() {
    const r = await chrome.storage.local.get(STORAGE_KEYS.DECK_TAG_CACHE);
    const map = r[STORAGE_KEYS.DECK_TAG_CACHE];
    return map && typeof map === 'object' ? map : {};
  }

  async function readSearchCache() {
    const r = await chrome.storage.local.get(STORAGE_KEYS.DECK_SEARCH_CACHE);
    const map = r[STORAGE_KEYS.DECK_SEARCH_CACHE];
    return map && typeof map === 'object' ? map : {};
  }

  function withStale(entry, deck) {
    return { text: entry.text, versione: entry.versione, stale: P.isStale(entry, deck) };
  }

  // Solo cache, mai LLM.
  async function getOpinions(deck, cardIds) {
    const all = await readOpinions();
    const byDeck = all[deck.id] || {};
    const out = {};
    for (const id of cardIds) if (byDeck[id]) out[id] = withStale(byDeck[id], deck);
    return out;
  }

  // Riga di contesto per il prompt: la carta come la vede l'LLM.
  function cardPromptBody(card) {
    return [
      card.name,
      card.manaCost ? `costo ${card.manaCost}` : '',
      card.typeLine,
      card.oracleText ? `— ${card.oracleText.replace(/\n/g, ' ')}` : '',
    ].filter(Boolean).join(' · ');
  }
  // La carta come la vede il giudice della ricerca (§4.1): anche i dati che un criterio può citare, forza e prezzo.
  function judgeCardBody(card) {
    const pt = card.power || card.toughness ? `forza/costituzione ${card.power || '?'}/${card.toughness || '?'}` : '';
    const price = Number.isFinite(card.priceEur) ? `prezzo ${globalThis.SN_NUMERI.euro(card.priceEur)}` : 'prezzo sconosciuto';
    return [
      card.name,
      card.manaCost ? `costo ${card.manaCost}` : '',
      card.typeLine,
      pt,
      price,
      card.oracleText ? `— ${card.oracleText.replace(/\n/g, ' ')}` : '',
    ].filter(Boolean).join(' · ');
  }
  function cardPromptLine(card) {
    return `- [id: ${card.id}] ${cardPromptBody(card)}`;
  }

  function deckListForPrompt(deck, cards) {
    return deck.carte.map((c) => {
      const name = (cards[c.scryfall_id] && cards[c.scryfall_id].name) || c.scryfall_id;
      const tags = c.tags && c.tags.length ? ` — tag: ${c.tags.join(', ')}` : '';
      return `  - ${name}${tags}`;
    }).join('\n');
  }

  // mode: 'missing' solo i pareri assenti (uno stantio resta com'è, §6.2: il refresh non è mai
  // automatico); 'stale' assenti e stantii; 'force' tutti, refresh esplicito di una carta.
  async function computeOpinions({ deck, cards, cardIds, mode = 'missing', wantSintesi = false, handleAIRequest }) {
    const ids = [...new Set((cardIds || []).map(String).filter((id) => cards[id]))].slice(0, MAX_BATCH);
    const all = await readOpinions();
    const byDeck = all[deck.id] || {};
    const need = ids.filter((id) => {
      const e = byDeck[id];
      if (!e) return true;
      if (mode === 'force') return true;
      if (mode === 'stale') return P.isStale(e, deck);
      return false;
    });
    let sintesi = '';
    if (need.length) {
      const identity = deck.commanderMeta && Array.isArray(deck.commanderMeta.colors)
        ? Q.identityCode(deck.commanderMeta.colors) : '';
      const sys = PROMPTS.decksOpinion({
        deckName: deck.nome,
        commanderName: deck.commanderMeta && deck.commanderMeta.name,
        identity,
        deckList: deckListForPrompt(deck, cards),
        cards: need.map((id) => cardPromptLine(cards[id])).join('\n'),
        wantSintesi,
      });
      const r = await handleAIRequest({
        action: ACTIONS.DECKS_OPINION,
        payload: { messages: [{ role: 'user', content: sys }] },
        origin: 'filo://decks',
        intera: true,
        // «Aggiorna» e «Riprova» chiedono un parere nuovo: la risposta di prima, magari senza la carta, tornerebbe uguale.
        noCache: mode === 'force',
      });
      const parsed = P.parseOpinionBatch(r.text);
      sintesi = parsed.sintesi;
      const t = Date.now();
      for (const [id, text] of Object.entries(parsed.opinions)) {
        if (!need.includes(id)) continue; // mai id inventati dall'LLM
        byDeck[id] = { text, versione: deck.versione, at: t };
      }
      all[deck.id] = byDeck;
      await chrome.storage.local.set({ [STORAGE_KEYS.DECK_OPINIONS]: all });
    }
    const out = {};
    for (const id of ids) if (byDeck[id]) out[id] = withStale(byDeck[id], deck);
    return { opinions: out, sintesi, computed: need.length };
  }

  // Mazzo eliminato: via anche i suoi pareri. La cache tag resta, è per carta e cross-mazzo.
  async function dropDeck(deckId) {
    const all = await readOpinions();
    if (!all[deckId]) return;
    delete all[deckId];
    await chrome.storage.local.set({ [STORAGE_KEYS.DECK_OPINIONS]: all });
  }

  // Auto-tag (§7): ritorna il mazzo coi tag applicati ma NON salvato, persiste il chiamante.
  async function autoTag({ deck, cards, tags, handleAIRequest }) {
    const norm = (tags || []).map(P.normTag).filter(Boolean);
    if (!norm.length || !deck.carte.length) {
      return { deck, changed: false, taggedCount: 0, judgedCount: 0, fromCacheCount: 0 };
    }
    const cardIds = deck.carte.map((c) => c.scryfall_id).filter((id) => cards[id]);
    const tagCache = await readTagCache();
    const plan = P.planTagJudgments({ cardIds, tags: norm, tagCache });

    let judged = {};
    if (plan.judgeIds.length) {
      const sys = PROMPTS.decksAutoTag({
        deckName: deck.nome,
        commanderName: deck.commanderMeta && deck.commanderMeta.name,
        tags: norm.join(', '),
        cards: plan.judgeIds.map((id) => cardPromptLine(cards[id])).join('\n'),
      });
      const r = await handleAIRequest({
        action: ACTIONS.DECKS_AUTOTAG,
        payload: { messages: [{ role: 'user', content: sys }] },
        origin: 'filo://decks',
        intera: true,
      });
      const raw = P.parseTagBatch(r.text);
      for (const [id, ts] of Object.entries(raw)) {
        if (!plan.judgeIds.includes(id)) continue;
        judged[id] = ts.filter((t) => norm.includes(t));
      }
      await chrome.storage.local.set({
        [STORAGE_KEYS.DECK_TAG_CACHE]: P.updateTagCache(tagCache, norm, judged),
      });
    }

    const membership = { ...plan.membershipFromCache, ...judged };
    const applied = P.applyTagMembership(deck, norm, membership);
    return {
      deck: applied.deck,
      // Per riapplicare gli stessi giudizi a un mazzo riletto più tardi (la chat scrive il mazzo solo a fine turno).
      tags: norm,
      membership,
      changed: applied.changed,
      taggedCount: applied.taggedCount,
      judgedCount: plan.judgeIds.length,
      fromCacheCount: Object.keys(plan.membershipFromCache).length,
    };
  }

  // Filtro semantico dei risultati (§4.1): OGNI candidato passa dal giudice, a lotti in parallelo, mai un taglio
  // silenzioso; chi non ha potuto guardare torna in `unverifiedIds`, visibile, con `error` per dire perché.
  // `context` (commander, messaggi di prima) cambia il giudizio, quindi entra nella chiave come il criterio;
  // `judgeModel` è il modello che giudicherà, e un altro modello non eredita i giudizi di questo.
  // I candidati arrivano pagina per pagina (`add`) e si giudicano intanto che arrivano le altre; `end` dice che sono
  // finiti e dà l'esito. `onKept` riceve le tenute SEMPRE nell'ordine dei candidati: un lotto finito prima di uno che lo
  // precede aspetta, così chi le mostra aggiunge righe solo in fondo (#1269).
  function filterStream({ criterion, context = '', judgeModel = '', handleAIRequest, onProgress = null, onKept = null }) {
    const ids = [];
    const cards = {};
    const verdetti = new Map(); // id → 'tenuta' | 'scartata' | 'ignota'
    const judged = {};
    let error = null;
    let done = 0;
    let mostrate = 0;
    const chiama = (f, v) => { if (f) { try { f(v); } catch (_) {} } };
    const avanza = () => {
      const kept = [];
      while (mostrate < ids.length && verdetti.has(ids[mostrate])) {
        const id = ids[mostrate++];
        if (verdetti.get(id) !== 'scartata') kept.push(id);
      }
      if (kept.length) chiama(onKept, { ids: kept, unverifiedIds: kept.filter((id) => verdetti.get(id) === 'ignota') });
      chiama(onProgress, { done, total: ids.length });
    };

    const pronto = (async () => {
      const ctx = await context;
      const fp = judgeFingerprint(await judgeModel);
      return {
        ctx, fp, cache: await readSearchCache(),
        key: `${fp}|${digest(`${P.normCriterion(criterion)}\n${P.normCriterion(ctx)}`)}`,
      };
    })();
    pronto.catch(() => {}); // lo riceve chi chiama `end`

    // Più pagine di risultati fanno decine di lotti: al più `limit` chiamate insieme, che si dimezza a ogni «troppe
    // richieste». Un lotto rifiutato così resta di chi l'ha preso e si rimanda dopo l'attesa comune.
    const daGiudicare = [];
    let finiti = false;
    let inVolo = 0;
    let limit = FILTER_PARALLEL;
    let pauseUntil = 0;
    let serviceDown = null;
    let chiudi = null;
    // Deciso che il servizio è giù, i lotti rimasti non chiamano più e quelli in volo smettono di aspettare (#1302):
    // le loro carte restano «non controllate», con lo stesso errore.
    const giu = new AbortController();
    const chiedi = (args) => handleAIRequest({ ...args, signal: giu.signal });
    const judgeWithWaits = async (lotto, ctx) => {
      const inizio = Date.now();
      for (let wait = 0; ; wait += 1) {
        const pause = pauseUntil - Date.now();
        if (pause > 0 && !serviceDown) await sleepFinoA(pause, giu.signal);
        if (serviceDown) return serviceDown;
        const r = await judgeBatch({ criterion, context: ctx, ids: lotto, cards, handleAIRequest: chiedi, signal: giu.signal });
        if (serviceDown) return r.keep ? r : serviceDown;
        if (!r.busy) return r;
        const finite = wait >= BUSY_WAITS_MS.length || Date.now() - inizio + BUSY_WAITS_MS[wait] > BUSY_TOTAL_MS;
        if (finite) { serviceDown = r; giu.abort(); return r; }
        limit = Math.max(1, Math.ceil(Math.min(limit, inVolo) / 2));
        pauseUntil = Math.max(pauseUntil, Date.now() + BUSY_WAITS_MS[wait]);
      }
    };
    // Un lotto parte pieno; quello corto solo quando non arriva più niente: a metà ricerca costerebbe una chiamata in più.
    const avvia = (ctx) => {
      while (inVolo < limit && (daGiudicare.length >= FILTER_BATCH || (finiti && daGiudicare.length))) {
        const lotto = daGiudicare.splice(0, FILTER_BATCH);
        inVolo += 1;
        judgeWithWaits(lotto, ctx).catch((e) => ({ error: e })).then((r) => {
          inVolo -= 1;
          done += lotto.length;
          if (!r.keep) error = error || r.error;
          for (const id of lotto) {
            if (r.keep) judged[id] = r.keep.has(id);
            verdetti.set(id, !r.keep ? 'ignota' : (judged[id] ? 'tenuta' : 'scartata'));
          }
          avanza();
          avvia(ctx);
        });
      }
      if (finiti && !inVolo && !daGiudicare.length && chiudi) chiudi();
    };

    function add(list) {
      const nuove = [];
      for (const c of list || []) {
        if (!c || !c.id || cards[c.id]) continue;
        cards[c.id] = c;
        ids.push(c.id);
        nuove.push(c.id);
      }
      pronto.then(({ ctx, key, cache }) => {
        const asSeen = new Map(nuove.map((id) => [judgedAs(cards[id]), id]));
        const plan = P.planSearchFilter({ cardIds: [...asSeen.keys()], criterion: key, searchCache: cache });
        const daVedere = new Set(plan.judgeIds.map((s) => asSeen.get(s)));
        const tenute = new Set(plan.keepFromCache.map((s) => asSeen.get(s)));
        for (const id of nuove) {
          if (daVedere.has(id)) daGiudicare.push(id);
          else { verdetti.set(id, tenute.has(id) ? 'tenuta' : 'scartata'); done += 1; }
        }
        avanza();
        avvia(ctx);
      }, () => {});
    }

    async function end() {
      const { ctx, fp, key } = await pronto;
      await new Promise((r) => { chiudi = r; finiti = true; avvia(ctx); });
      if (Object.keys(judged).length) {
        const judgedSeen = Object.fromEntries(Object.entries(judged).map(([id, v]) => [judgedAs(cards[id]), v]));
        // Riletta prima di scrivere: due ricerche in parallelo non si cancellano i giudizi a vicenda.
        await chrome.storage.local.set({
          [STORAGE_KEYS.DECK_SEARCH_CACHE]: P.updateSearchCache(await readSearchCache(), key, judgedSeen, {
            keepPrefix: `${fp}|`, maxPairs: SEARCH_CACHE_MAX_PAIRS, maxPerCard: SEARCH_CACHE_PER_CARD,
          }),
        });
      }
      const con = (...v) => ids.filter((id) => v.includes(verdetti.get(id)));
      return {
        keepIds: con('tenuta', 'ignota'), unverifiedIds: con('ignota'), discardedIds: con('scartata'),
        judgedCount: Object.keys(judged).length, error,
      };
    }

    return { add, end };
  }

  // Un lotto al giudice. Una risposta illeggibile si richiede una volta (le risposte del giudice non passano dalla
  // cache delle risposte); un errore di configurazione (niente modello, chiave, tetto) non migliora riprovando, e un
  // servizio occupato torna `busy` a chi sa aspettare.
  async function judgeBatch({ criterion, context, ids, cards, handleAIRequest, signal = null }) {
    const sys = PROMPTS.decksSearchFilter({
      criterion,
      context,
      cards: ids.map((id, i) => `${i + 1}. ${judgeCardBody(cards[id])}`).join('\n'),
    });
    let error = null;
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        const r = await handleAIRequest({
          action: ACTIONS.DECKS_SEARCH_FILTER,
          payload: { messages: [{ role: 'user', content: sys }] },
          origin: 'filo://decks',
          intera: true,
        });
        const keep = P.parseSearchKeep(r && r.text, ids);
        if (keep) return { keep };
        error = Object.assign(new Error('risposta del filtro illeggibile'), {
          userText: `il modello del filtro ha risposto in un formato che non so leggere. Riprova, o scegli un altro modello per «Mazzi — filtro dei risultati di ricerca» ${globalThis.SN_CHAT_ERRORS.DOVE_ALTRO_MODELLO}.`,
          code: 'ALTRO_MODELLO',
        });
      } catch (e) {
        if (isBusy(e)) return { error: e, busy: true };
        if (signal && signal.aborted) return { error: e, busy: true };
        error = e;
        if (e && CONFIG_ERRORS.has(e.code)) break;
      }
    }
    return { error };
  }

  global.SN_DECK_OPINIONS_SVC = { getOpinions, computeOpinions, autoTag, dropDeck, filterStream };
})(typeof globalThis !== 'undefined' ? globalThis : self);
