// I modelli dentro Filo: listino dei crediti, registro e catene di serie, la politica dei fornitori e dei pesi aperti
// applicata alle scelte, riferimenti e tentativi. La regola pura sta in politicaModelli.js; constants.js chiama `crea`
// e riespone tutto su SN_CONST. Sentinella: tests/unit/constantsDiviso.test.mjs.

(function (global) {
  'use strict';

  function crea({ ACTIONS, POLITICA }) {
  // Crediti: 1 credito = €0,0008, saldo iniziale 1000, +100 ogni mezzanotte locale.
  // Il costo € reale resta dietro le quinte: all'utente si mostrano solo i crediti.
  const CREDIT = {
    INITIAL: 1000,
    DAILY_REFILL: 100,
    EUR_PER_CREDIT: 0.0008,
    // Tetto ai giorni di refill accumulabili in una volta (anti-abuso orologio).
    MAX_REFILL_DAYS: 30,
    FEEDBACK_SEND: 5,
    // Ricompensa alla RISOLUZIONE di un feedback, per priorità (0-3).
    FEEDBACK_RESOLVE_BY_PRIORITY: { 0: 50, 1: 100, 2: 200, 3: 300 },
    // Voto in bacheca (DC2): una volta per feedback per utente, niente timeout né penalità.
    BOARD_VOTE: 10,
    // Riapertura dalla bacheca (DC4): solo anti-spam, non un prezzo — la valuta non si scambia
    // con denaro. Bassa apposta: chi riapre segnala un problema vero e non va disincentivato.
    BOARD_REOPEN: 5,
  };

  // Prezzo NOZIONALE, solo per i crediti: separato da `settings.pricing`, che governa la
  // spesa reale. I crediti devono calare anche con chiamate gratis, o il saldo non si muove.
  const NOTIONAL_PRICING = {
    // Anthropic, via il router.
    'anthropic/claude-haiku-4.5': { input: 1.00, output: 5.00 },
    // Modelli a pesi aperti dei default, da fornitori indipendenti.
    // Voce, dettatura e indicizzazione non si contano a token: il costo arriva già dal router.
    'deepseek/deepseek-v4-flash': { input: 0.09, output: 0.18 },
    'moonshotai/kimi-k2.6': { input: 0.95, output: 4.00 },
    'z-ai/glm-5.3-flash': { input: 0.075, output: 0.25 },
    // Sostituti a pesi aperti: costano meno dei proprietari che sostituiscono, quindi
    // accendere l'interruttore non fa mai salire la spesa.
    'google/gemma-4-31b-it': { input: 0.10, output: 0.30 },
    'google/gemma-4-26b-a4b-it': { input: 0.04, output: 0.12 },
    'deepseek/deepseek-v4-pro': { input: 0.40, output: 0.80 },
  };
  // Ripiego quando il modello concreto non è in tabella: un «flash» medio, così una chiamata
  // AI reale non costa MAI 0 crediti pur senza un listino noto.
  const NOTIONAL_PRICING_FALLBACK = { input: 0.10, output: 0.40 };

  // Null se il modello non è in tabella, così il chiamante sceglie il ripiego. PURA.
  function notionalPricingFor(model) {
    if (!model) return null;
    return NOTIONAL_PRICING[model] || null;
  }

  // Azione → «tipo d'uso» del grafico dei crediti: per UTILIZZO, non per modello.
  // Le azioni non mappate ricadono in «Altro».
  const CREDIT_USAGE_GROUPS = {
    // La correzione di una parola al tasto destro, ritirata con #1446: le voci vecchie del diario restano del correttore.
    spellcheck_word: 'Correttore ortografico',
    [ACTIONS.SPELLCHECK_SEMANTIC]: 'Correttore ortografico',
    [ACTIONS.SPELLCHECK_CONTEXT]: 'Correttore ortografico',
    [ACTIONS.EDIT_TEXT]: 'Riscrittura testo',
    [ACTIONS.TRANSLATE_SELECTION]: 'Traduzione',
    [ACTIONS.TRANSLATE_PAGE]: 'Traduzione',
    [ACTIONS.EXPLAIN]: 'Spiegazioni',
    [ACTIONS.EXPLAIN_DEEP]: 'Spiegazioni',
    [ACTIONS.EXPLAIN_LINK]: 'Spiegazioni',
    [ACTIONS.DESCRIBE_IMAGE]: 'Immagini',
    [ACTIONS.TRANSCRIBE_IMAGE]: 'Immagini',
    [ACTIONS.TRANSCRIBE_AUDIO]: 'Dettatura',
    [ACTIONS.DICTATION_CLEANUP]: 'Dettatura',
    [ACTIONS.TTS]: 'Lettura ad alta voce',
    [ACTIONS.HELP]: 'Aiuto',
    [ACTIONS.HELP_INTENT_GUESS]: 'Aiuto',
    [ACTIONS.HELP_INTENT_JUDGE]: 'Aiuto',
    [ACTIONS.FILO_CHAT]: 'Chat con Filo',
    [ACTIONS.FILO_DASHBOARD]: 'Chat con Filo',
    [ACTIONS.FILO_COMPATTAZIONE]: 'Chat con Filo',
    [ACTIONS.FILO_TAB_TRIAGE]: 'Gestione schede',
    [ACTIONS.FILO_TAB_SUMMARY]: 'Gestione schede',
    [ACTIONS.FILO_TAB_SEARCH]: 'Gestione schede',
    [ACTIONS.FILO_CHAT_TRIAGE]: 'Chat con Filo',
    [ACTIONS.FILO_CHAT_CORSIA]: 'Chat con Filo',
    [ACTIONS.FILE_NAME]: 'Nomi dei file',
    [ACTIONS.BT_DISPOSITIVO]: 'Dispositivi Bluetooth',
    [ACTIONS.WIFI_RETE]: 'Reti Wi-Fi',
    [ACTIONS.EMBED_COOKIE_CHECK]: 'Contenuti incorporati',
    [ACTIONS.IMAGE_GEN]: 'Chat con Filo',
  };

  function creditUsageGroup(action) {
    return CREDIT_USAGE_GROUPS[action] || 'Altro';
  }

  // Etichetta leggibile per azione, UNICA sorgente: senza una voce qui la Cronologia AI
  // mostra il codice interno grezzo. Testo breve, coerente coi nomi dei menu e delle Opzioni.
  const ACTION_LABELS = {
    [ACTIONS.EXPLAIN]: 'Spiega',
    [ACTIONS.EXPLAIN_DEEP]: 'Approfondisci',
    [ACTIONS.TRANSLATE_SELECTION]: 'Traduci selezione',
    [ACTIONS.TRANSLATE_PAGE]: 'Traduci pagina',
    [ACTIONS.HELP]: 'Aiuto',
    [ACTIONS.DESCRIBE_IMAGE]: 'Descrivi immagine',
    [ACTIONS.TRANSCRIBE_IMAGE]: 'Trascrivi immagine (OCR)',
    [ACTIONS.TRANSCRIBE_AUDIO]: 'Dettatura',
    [ACTIONS.DICTATION_CLEANUP]: 'Dettatura ripulita',
    [ACTIONS.TTS]: 'Lettura ad alta voce',
    // Un nome solo per il correttore, anche per le voci vecchie della correzione di una parola (#481, #1446).
    [ACTIONS.SPELLCHECK_SEMANTIC]: 'Correttore ortografico',
    spellcheck_word: 'Correttore ortografico',
    [ACTIONS.SPELLCHECK_CONTEXT]: 'Correttore ortografico',
    [ACTIONS.EDIT_TEXT]: 'Modifica testo',
    [ACTIONS.EXPLAIN_LINK]: 'Spiega link',
    [ACTIONS.HELP_INTENT_GUESS]: 'Aiuto',
    [ACTIONS.HELP_INTENT_JUDGE]: 'Aiuto',
    [ACTIONS.FILO_CHAT]: 'Chat con Filo',
    [ACTIONS.FILO_DASHBOARD]: 'Dashboard Filo',
    [ACTIONS.FILO_COMPATTAZIONE]: 'Compattazione della chat',
    [ACTIONS.FILO_TAB_TRIAGE]: 'Gestione schede',
    [ACTIONS.FILO_TAB_SUMMARY]: 'Riassunto scheda',
    [ACTIONS.FILO_TAB_SEARCH]: 'Ricerca schede',
    [ACTIONS.FILO_CHAT_TRIAGE]: 'Titolo e tipo di una chat',
    [ACTIONS.FILO_CHAT_CORSIA]: 'Corsia veloce della chat',
    [ACTIONS.DECKS_CHAT]: 'Mazzi — ricerca carte',
    [ACTIONS.CHAT_PURA]: 'Chat pura',
    [ACTIONS.SCACCHISSIMI]: 'Scacchissimi — modello del gioco',
    [ACTIONS.DECKS_OPINION]: 'Mazzi — parere carta',
    [ACTIONS.DECKS_AUTOTAG]: 'Mazzi — etichette',
    [ACTIONS.DECKS_SEARCH_FILTER]: 'Mazzi — filtro ricerca',
    [ACTIONS.SAFEBROWSE_JUDGE]: 'Siti pericolosi — giudizio',
    [ACTIONS.SAFEBROWSE_LINK_BRAND]: 'Link — marchio imitato',
    [ACTIONS.GEOBLOCK_CLASSIFY]: 'Blocco geografico — riconoscimento',
    [ACTIONS.CATEGORIA_SITI]: 'Categorie bloccate — elenco della categoria',
    [ACTIONS.CATEGORIA_PAGINA]: 'Categorie bloccate — riconoscimento delle pagine',
    [ACTIONS.FEEDBACK_TITLE]: 'Titolo del feedback',
    [ACTIONS.FEEDBACK_L0]: 'Rilettura del feedback — testo',
    [ACTIONS.FEEDBACK_L0_IMMAGINI]: 'Rilettura del feedback — immagini',
    [ACTIONS.EDITOR_TITLE]: 'Editor — titolo del documento',
    [ACTIONS.EDITOR_SUMMARY]: 'Editor — riassunto del documento',
    [ACTIONS.MANAGE_SEARCH]: 'Gestione — ricerca fra i feedback',
    [ACTIONS.MANAGE_SEARCH_CLASSIFY]: 'Gestione — classificatore della ricerca',
    [ACTIONS.ARCHIVE_EMBED]: 'Archivio schede — indicizzazione',
    [ACTIONS.PROVIDER_TEST]: 'Prova di un fornitore',
    [ACTIONS.FILE_NAME]: 'Nome sensato a un file',
    [ACTIONS.BT_DISPOSITIVO]: 'Icona e nome dei dispositivi Bluetooth',
    [ACTIONS.WIFI_RETE]: 'Icona e nome delle reti Wi-Fi',
    [ACTIONS.EMBED_COOKIE_CHECK]: 'Contenuti incorporati — cookie mancanti',
    [ACTIONS.IMAGE_GEN]: 'Immagini create in chat',
  };

  function actionLabel(action) {
    return ACTION_LABELS[action] || action;
  }

  // Ogni modello ha UN SOLO provider e il nome concreto: per un ripiego si crea un secondo
  // modello. VUOTO apposta: i modelli veri stanno nella config condivisa o nelle Opzioni.
  const DEFAULT_MODEL_REGISTRY = {};

  // Modello di default per azione: nickname separati da virgola, il primo primario. Tutte
  // VUOTE: le chiavi restano perché modelUsage.js le confronta con le funzioni.
  const DEFAULT_MODELS = {
    [ACTIONS.EXPLAIN]: '',
    [ACTIONS.EXPLAIN_DEEP]: '',
    [ACTIONS.TRANSLATE_SELECTION]: '',
    [ACTIONS.TRANSLATE_PAGE]: '',
    [ACTIONS.HELP]: '',
    [ACTIONS.DESCRIBE_IMAGE]: '',
    [ACTIONS.TRANSCRIBE_IMAGE]: '',
    [ACTIONS.TRANSCRIBE_AUDIO]: '',
    [ACTIONS.DICTATION_CLEANUP]: '',
    [ACTIONS.SPELLCHECK_SEMANTIC]: '',
    [ACTIONS.SPELLCHECK_CONTEXT]: '',
    [ACTIONS.EDIT_TEXT]: '',
    [ACTIONS.EXPLAIN_LINK]: '',
    [ACTIONS.HELP_INTENT_GUESS]: '',
    [ACTIONS.HELP_INTENT_JUDGE]: '',
    [ACTIONS.FILO_CHAT]: '',
    [ACTIONS.FILO_DASHBOARD]: '',
    // Vuoti, quello della chat: CON_RIPIEGO_CHAT (per la compattazione anche nel riordino delle memorie).
    [ACTIONS.FILO_COMPATTAZIONE]: '',
    [ACTIONS.DECKS_CHAT]: '',
    [ACTIONS.CHAT_PURA]: '',
    [ACTIONS.SCACCHISSIMI]: '',
    [ACTIONS.DECKS_OPINION]: '',
    [ACTIONS.DECKS_AUTOTAG]: '',
    [ACTIONS.DECKS_SEARCH_FILTER]: '',
    [ACTIONS.FILO_TAB_TRIAGE]: '',
    [ACTIONS.FILO_TAB_SUMMARY]: '',
    [ACTIONS.FILO_TAB_SEARCH]: '',
    [ACTIONS.FILO_CHAT_TRIAGE]: '',
    [ACTIONS.FILO_CHAT_CORSIA]: '',
    [ACTIONS.TTS]: '',
    [ACTIONS.SAFEBROWSE_JUDGE]: '',
    [ACTIONS.SAFEBROWSE_LINK_BRAND]: '',
    [ACTIONS.GEOBLOCK_CLASSIFY]: '',
    [ACTIONS.CATEGORIA_SITI]: '',
    [ACTIONS.CATEGORIA_PAGINA]: '',
    [ACTIONS.FEEDBACK_TITLE]: '',
    [ACTIONS.FEEDBACK_L0]: '',
    [ACTIONS.FEEDBACK_L0_IMMAGINI]: '',
    [ACTIONS.EDITOR_TITLE]: '',
    [ACTIONS.EDITOR_SUMMARY]: '',
    [ACTIONS.MANAGE_SEARCH]: '',
    [ACTIONS.MANAGE_SEARCH_CLASSIFY]: '',
    [ACTIONS.ARCHIVE_EMBED]: '',
    [ACTIONS.PROVIDER_TEST]: '',
    [ACTIONS.FILE_NAME]: '',
    [ACTIONS.BT_DISPOSITIVO]: '',
    [ACTIONS.WIFI_RETE]: '',
    [ACTIONS.EMBED_COOKIE_CHECK]: '',
    [ACTIONS.IMAGE_GEN]: '',
  };

  // ── Politica sui fornitori (host upstream) ───────────────────────────────────
  // La politica sui modelli (fornitori esclusi, pesi aperti, regola dei crediti) vive in politicaModelli.js, che il
  // server incorpora: qui si riprende col suo nome, per il resto del file e per chi la legge da SN_CONST.
  const {
    DEFAULT_EXCLUDED_PROVIDERS, normalizeProviderName, isProviderExcluded, matchesProviderBase, PRODUCER_ONLY_MODELS,
    producerOnlyRule, servedPolicyViolation, NARROW_MODEL_PRODUCERS, PRODUCER_DIRECT_PROVIDERS, OPEN_WEIGHT_MODEL_FAMILIES,
    idDiCatalogo, registraCatalogoPesi, registraCaricatoreCatalogo, aggiornaCatalogoPesi, isOpenWeightsModelId,
    isOpenWeightsEntry, creditsAllowModel, creditsAllowModelLetto,
  } = POLITICA;

  // Perché ogni voce di serie è nella lista: la pagina «Modelli predefiniti» lo
  // mostra accanto al nome, così fra mesi si sa se un'esclusione ha ancora senso.
  // `kind`: 'producer' (produce i modelli) | 'unreliable' (serve male).
  const EXCLUDED_PROVIDER_KINDS = ['producer', 'unreliable'];
  const UNRELIABLE_PROVIDER_NOTES = {
    Novita: 'Banco di prova del 30/08/2026: ha risposto con la risposta di un\'altra richiesta.',
  };
  const DEFAULT_EXCLUDED_PROVIDER_REASONS = DEFAULT_EXCLUDED_PROVIDERS.map((name) => (
    UNRELIABLE_PROVIDER_NOTES[name]
      ? { name, kind: 'unreliable', note: UNRELIABLE_PROVIDER_NOTES[name] }
      : { name, kind: 'producer', note: '' }));

  // Lo stesso giudizio su un host che il router DICHIARA per un modello, prima di
  // chiamarlo: `host` = { name, tag }; basta il nome o lo slug per escluderlo. PURA.
  function hostPolicyViolation(host, modelId, excluded) {
    const h = host || {};
    const names = [h.name, h.tag].filter((x) => normalizeProviderName(x));
    if (!names.length) return '';
    if (names.some((n) => isProviderExcluded(n, excluded))) return 'excluded';
    const rule = producerOnlyRule(modelId);
    if (rule && !names.some((n) => matchesProviderBase(n, [...rule.hosts, ...rule.only]))) return 'not-producer';
    return '';
  }

  // Il nome di fornitore di chi pubblica col prefisso di un id OpenRouter. Serve dove il prefisso, tolti spazi e
  // segni, non è il nome ('meta-llama' è Meta) e per scrivere il nome giusto in un avviso; il resto si confronta da sé.
  const MODEL_AUTHOR_PROVIDERS = {
    'meta-llama': 'Meta', mistralai: 'Mistral', 'z-ai': 'Z.AI', moonshotai: 'Moonshot AI', 'x-ai': 'xAI',
    xiaomi: 'Xiaomi', nvidia: 'NVIDIA', hexgrad: 'Hexgrad', deepseek: 'DeepSeek', minimax: 'MiniMax',
    qwen: 'Qwen', google: 'Google', openai: 'OpenAI', cohere: 'Cohere', anthropic: 'Anthropic',
  };

  function compactProviderName(x) {
    return normalizeProviderName(x).replace(/[^a-z0-9]/g, '');
  }

  // Chi ha prodotto un modello, dal prefisso dell'id: { slug, nome } o null se l'id non lo dice. Il router
  // (openrouter/auto) non è un produttore. PURA.
  function modelProducer(modelId) {
    const id = String(modelId == null ? '' : modelId).trim().toLowerCase().replace(/^~/, '');
    const cut = id.indexOf('/');
    if (cut <= 0) return null;
    const slug = id.slice(0, cut);
    if (slug === 'openrouter') return null;
    return { slug, nome: MODEL_AUTHOR_PROVIDERS[slug] || slug };
  }

  // Il produttore di un modello che `excluded` lascia fra gli host, col nome da mostrare; '' se è escluso, se la
  // politica lo compra proprio da lui (Anthropic, modelli stretti) o se l'id non dice chi è. Con `catalog`
  // ([{ name, slug }] dello smistatore) un produttore che non ospita niente non ha niente da escludere. PURA.
  function unexcludedProducer(modelId, excluded, catalog) {
    const p = modelProducer(modelId);
    if (!p || producerOnlyRule(modelId)) return '';
    if (NARROW_MODEL_PRODUCERS.some((r) => r.prefix === p.slug + '/')) return '';
    const list = Array.isArray(excluded) ? excluded : [];
    const compatti = [compactProviderName(p.slug), compactProviderName(p.nome)];
    const escluso = (nome) => !!normalizeProviderName(nome) && (isProviderExcluded(nome, list)
      || list.some((x) => compatti.includes(compactProviderName(x)) || compactProviderName(x) === compactProviderName(nome)));
    if (escluso(p.nome) || escluso(p.slug)) return '';
    if (!Array.isArray(catalog)) return p.nome;
    const host = catalog.find((h) => h && (compatti.includes(compactProviderName(h.slug))
      || compatti.includes(compactProviderName(h.name)) || catalogProvidersCoveredBy(p.nome, [h]).length));
    if (!host || escluso(host.name) || escluso(host.slug)) return '';
    return (typeof host.name === 'string' && host.name.trim()) || p.nome;
  }

  // Il catalogo degli host a ritenzione zero (GET /endpoints/zdr) → Map(id modello → [{ name, tag }]). Un elenco da
  // cui non si ricava nessun modello vale come non saputo (null), non come «nessuno»: la forma non è quella attesa. PURA.
  function zdrModelId(e) {
    for (const v of [e.model_id, e.modelId, e.model, e.model_slug]) {
      if (typeof v === 'string' && v.includes('/')) return v.trim().toLowerCase();
    }
    const m = typeof e.name === 'string' ? /\|\s*([^|\s]+\/[^|\s]+)\s*$/.exec(e.name) : null;
    return m ? m[1].toLowerCase() : '';
  }

  function zdrCatalogFrom(data) {
    const list = Array.isArray(data) ? data : Array.isArray(data && data.data) ? data.data
      : Array.isArray(data && data.data && data.data.endpoints) ? data.data.endpoints : [];
    const map = new Map();
    for (const e of list) {
      if (!e || typeof e !== 'object') continue;
      const id = zdrModelId(e);
      const name = typeof e.provider_name === 'string' ? e.provider_name.trim() : '';
      const tag = typeof e.tag === 'string' ? e.tag.trim() : '';
      if (!id || (!name && !tag)) continue;
      if (!map.has(id)) map.set(id, []);
      map.get(id).push({ name, tag });
    }
    return map.size ? map : null;
  }

  // Forme base di `base` che `list` NON copre. PURA.
  // Serve dove una lista scritta a mano SOSTITUISCE quella di build (la lista
  // remota in config/models): senza questo confronto, un'esclusione aggiunta al
  // codice resta lettera morta sulle installazioni che leggono la lista remota,
  // e nessuno se ne accorge finché non ricapita il guasto che l'aveva motivata.
  // Con `catalog` una voce è coperta anche quando la lista esclude, sotto un altro
  // nome, tutti i fornitori del catalogo che la voce esclude («NovitaAI» copre «Novita»).
  function missingExcludedProviders(base, list, catalog) {
    const out = [];
    for (const b of (Array.isArray(base) ? base : [])) {
      const name = String(b == null ? '' : b).trim();
      if (!name) continue;
      if (isProviderExcluded(name, list)) continue;
      const covered = catalogProvidersCoveredBy(name, catalog);
      if (covered.length && covered.every((p) => (Array.isArray(list) ? list : [])
        .some((l) => catalogProvidersCoveredBy(l, [p]).length))) continue;
      const k = normalizeProviderName(name);
      if (out.some((x) => normalizeProviderName(x) === k)) continue;
      out.push(name);
    }
    return out;
  }

  // Lista pulita da passare a OpenRouter come `provider.ignore`, nelle forme base e con
  // le maiuscole del registry.
  function providerIgnoreList(excluded) {
    const seen = new Set();
    const out = [];
    for (const x of (Array.isArray(excluded) ? excluded : [])) {
      const v = String(x == null ? '' : x).trim();
      if (!v) continue;
      const k = v.toLowerCase();
      if (seen.has(k)) continue;
      seen.add(k);
      out.push(v);
    }
    return out;
  }

  // Motivo di ogni voce di `list`: vince quello scritto dall'owner (`saved`),
  // poi quello di serie; il confronto sul nome è per forma normalizzata. PURA.
  function excludedProviderReasons(list, saved, defaults) {
    const clean = (r) => {
      const kind = r && EXCLUDED_PROVIDER_KINDS.includes(r.kind) ? r.kind : '';
      const note = r && typeof r.note === 'string' ? r.note.trim() : '';
      return { kind, note };
    };
    const find = (arr, k) => (Array.isArray(arr) ? arr : [])
      .find((r) => r && normalizeProviderName(r.name) === k);
    return providerIgnoreList(list).map((name) => {
      const k = normalizeProviderName(name);
      const r = find(saved, k) || find(defaults, k);
      return { name, ...clean(r) };
    });
  }

  // Catalogo dei fornitori dello smistatore: [{ name, slug }]. Un nome scritto
  // nella lista vale solo se copre almeno un fornitore del catalogo (per nome o
  // per slug): un refuso non copre niente e l'esclusione sarebbe finta. PURA.
  function catalogProvidersCoveredBy(name, catalog) {
    if (!normalizeProviderName(name)) return [];
    return (Array.isArray(catalog) ? catalog : []).filter((p) => p
      && (isProviderExcluded(p.name, [name]) || isProviderExcluded(p.slug, [name])));
  }

  function providerCoversCatalog(name, catalog) {
    return catalogProvidersCoveredBy(name, catalog).length > 0;
  }

  // Distanza di modifica con lo scambio di due lettere vicine contato come uno:
  // è il refuso più comune («Novtia»).
  function editDistance(a, b) {
    const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
    for (let j = 1; j <= b.length; j++) d[0][j] = j;
    for (let i = 1; i <= a.length; i++) {
      for (let j = 1; j <= b.length; j++) {
        const cost = a[i - 1] === b[j - 1] ? 0 : 1;
        d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
        if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
          d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
        }
      }
    }
    return d[a.length][b.length];
  }

  // Il nome del catalogo più vicino a `name`, per suggerire la correzione di un
  // refuso; '' se nessuno è abbastanza vicino da essere lo stesso. PURA.
  function closestCatalogProvider(name, catalog) {
    const n = normalizeProviderName(name);
    if (!n || n.length > 200) return '';
    let best = '';
    let bestD = Infinity;
    for (const p of (Array.isArray(catalog) ? catalog : [])) {
      if (!p || typeof p.name !== 'string') continue;
      // Anche col prefisso lungo quanto il nome scritto: «Novtia» è vicino alla
      // forma base di «NovitaAI», non all'intero nome.
      for (const c of [p.name, p.slug]) {
        const cand = normalizeProviderName(c);
        if (!cand) continue;
        const d = Math.min(editDistance(n, cand), editDistance(n, cand.slice(0, n.length)) + 1);
        if (d < bestD) { bestD = d; best = p.name; }
      }
    }
    return best && bestD <= Math.max(1, Math.floor(n.length / 3)) ? best : '';
  }

  // ── Interruttore "solo modelli a pesi aperti"───────────────────────────────
  // La politica sui modelli dice che chi usa Filo può rifiutare TUTTI i modelli
  // proprietari — Anthropic compresa, cioè anche la scelta di chi Filo lo fa —
  // e lavorare solo con modelli a pesi aperti serviti da fornitori indipendenti.
  // Qui vive la parte pura di quell'interruttore; l'applicazione alla catena di
  // tentativi è in handlers.js (buildAttemptChain).
  //
  // DUE condizioni, entrambe necessarie perché un modello sia ammesso:
  //   1. i PESI sono aperti (chi li ha addestrati non incassa nulla quando li
  //      usi altrove);
  //   2. a servirlo NON è chi li ha prodotti. Gemma sui server di Google resta
  //      Google: i pesi aperti non cambiano dove vanno i soldi.
  // La (2) esclude in blocco i provider "diretti" (l'API del produttore) e, per
  // lo smistatore, si ottiene con la lista di esclusione già esistente. Famiglie,
  // catalogo e regola dei crediti stanno in politicaModelli.js.

  // Un riferimento (nickname del registry o id grezzo legacy) è ammesso? PURA.
  function isOpenWeightsRef(ref, registry) {
    if (!ref) return false;
    const entry = registry && registry[ref];
    if (entry) return isOpenWeightsEntry(entry);
    // Id grezzo: non sappiamo da quale provider passerà, ma non è l'API diretta di un
    // produttore, dove si usano i nomi corti. Decide il nome del modello.
    if (isRawModelId(ref)) return isOpenWeightsModelId(ref);
    return false;
  }

  // Sostituti a pesi aperti dei predefiniti proprietari: senza, accendere l'interruttore
  // spegnerebbe mezza app. Chi non ha un sostituto si ferma e lo dice, mai un ripiego muto.
  const OPEN_WEIGHTS_SUBSTITUTES = {
    claude: 'deepseek',
    flash: 'gemma',
    'flash-or': 'gemma',
    'flash-lite': 'gemma-lite',
    'flash-lite-or': 'gemma-lite',
    'flash-lite-3': 'gemma-lite',
    'flash-lite-3-or': 'gemma-lite',
    'claude-haiku': 'deepseek',
  };

  // Fornitori esclusi in più quando l'interruttore è acceso. Gli host di Anthropic
  // non sono nella lista base (la politica ammette i suoi modelli): qui ci finiscono
  // perché il punto dell'interruttore è poter rifiutare anche quella scelta.
  // I produttori dei «modelli stretti» ammessi dalla politica stanno qui per lo
  // stesso motivo: pesi chiusi comprati dal produttore, l'interruttore li spegne.
  const OPEN_WEIGHTS_EXTRA_EXCLUDED = [...PRODUCER_ONLY_MODELS.flatMap((r) => r.hosts), ...NARROW_MODEL_PRODUCERS.map((r) => r.nome)];


  // Pesi, ingressi e uscite che una voce dichiara valgono per il modello con cui sono stati scritti: chi cambia il
  // modello di una riga non se li porta dietro (#830). PURA.
  const DICHIARAZIONI_DEL_MODELLO = ['weights', 'inputs', 'outputs'];
  const stessoModello = (a, b) => idDiCatalogo(a) !== '' && idDiCatalogo(a) === idDiCatalogo(b);
  function dichiarazioniPerModello(voce, model) {
    const out = {};
    if (!voce || !stessoModello(voce.model, model)) return out;
    for (const k of DICHIARAZIONI_DEL_MODELLO) if (voce[k] != null) out[k] = voce[k];
    return out;
  }
  // I pesi dichiarati dalla voce per `model`, '' se la voce parla di un altro modello. PURA.
  function pesiDichiaratiPer(voce, model) {
    return dichiarazioniPerModello(voce, model).weights || '';
  }
  // Chi usa Filo non ha dove dichiarare i pesi: una dichiarazione vale solo se il registro condiviso dice la stessa cosa
  // per lo stesso modello (una riga cambiata prima di questa regola se la porta ancora dietro). La regola sta qui, per
  // la chiamata e per la cifra accanto al modello (#1694.1). `pesiDelCondiviso` → { idDiCatalogo: pesi }, che passa
  // anche alle pagine; `pesiConfermati` → i pesi della voce se il condiviso li conferma, se no undefined. PURE.
  function pesiDelCondiviso(condiviso) {
    const out = {};
    for (const v of Object.values(condiviso || {})) {
      if (v && v.weights != null && v.model) out[idDiCatalogo(v.model)] = String(v.weights);
    }
    return out;
  }
  function pesiConfermati(voce, dichiarati) {
    const v = voce || {};
    if (v.weights == null || !v.model) return undefined;
    const id = idDiCatalogo(v.model);
    const d = dichiarati && Object.prototype.hasOwnProperty.call(dichiarati, id) ? dichiarati[id] : undefined;
    return d === String(v.weights) ? d : undefined;
  }
  // Il registro personale come lo legge il main: le righe tengono solo i pesi che il condiviso conferma. PURA.
  function registroConPesiCondivisi(personale, condiviso) {
    if (!personale || typeof personale !== 'object') return personale;
    const dichiarati = pesiDelCondiviso(condiviso);
    let cambiato = false;
    const out = {};
    for (const [nick, v] of Object.entries(personale)) {
      if (v && v.weights != null && pesiConfermati(v, dichiarati) === undefined) {
        const { weights: _tolto, ...resto } = v;
        out[nick] = resto;
        cambiato = true;
      } else {
        out[nick] = v;
      }
    }
    return cambiato ? out : personale;
  }

  // Lista di esclusione EFFETTIVA da usare per una richiesta. PURA.
  function effectiveExcludedProviders(excluded, openWeightsOnly) {
    const base = Array.isArray(excluded) ? excluded.slice() : [];
    if (!openWeightsOnly) return base;
    for (const x of OPEN_WEIGHTS_EXTRA_EXCLUDED) {
      if (!base.some((b) => normalizeProviderName(b) === normalizeProviderName(x))) base.push(x);
    }
    return base;
  }

  // La chiave OpenRouter scritta da chi usa Filo (Opzioni o Crediti), non quella dei crediti. PURA.
  function hasOwnOpenrouterKey(impostazioni) {
    const k = impostazioni && impostazioni.apiKeys && impostazioni.apiKeys.openrouter;
    return typeof k === 'string' && k.trim() !== '';
  }

  // Chi l'interruttore della chiave propria (#962) toglie dalla lista: solo chi è escluso perché produce modelli. Un
  // host che serve male o senza tipo scritto resta fuori (#962.1, #1800.1), e con «solo pesi aperti» nessuno (#962.2).
  // È l'unica regola: Opzioni e frase «nessun host» la chiedono qui per dire se accenderlo cambia qualcosa. PURA.
  function ownKeyFreedProviders(openWeightsOnly, lista = DEFAULT_EXCLUDED_PROVIDERS, motivi = []) {
    if (openWeightsOnly) return [];
    return excludedProviderReasons(lista, motivi, DEFAULT_EXCLUDED_PROVIDER_REASONS)
      .filter((r) => r.kind === 'producer')
      .map((r) => r.name);
  }

  // La lista delle richieste pagate con la chiave propria (#962), dalle impostazioni SALVATE; null quando vale la
  // lista intera. `motivi`: i tipi scritti dall'owner, sopra quelli di serie. PURA.
  function ownKeyExcludedProviders(salvate, openWeightsOnly, lista = DEFAULT_EXCLUDED_PROVIDERS, motivi = []) {
    if (!salvate || salvate.ownKeyAllProviders !== true || !hasOwnOpenrouterKey(salvate)) return null;
    const libere = new Set(ownKeyFreedProviders(openWeightsOnly, lista, motivi));
    const tenute = providerIgnoreList(lista).filter((n) => !libere.has(n));
    return effectiveExcludedProviders(tenute, openWeightsOnly);
  }

  // La lista che vale per una richiesta pagata con `keySource` ('own' | 'personal' | 'factory' | ''): quella della
  // chiave propria solo se c'è; i crediti di Filo, anche dopo un ripiego, hanno sempre l'intera. PURA.
  function excludedProvidersForKey(effettive, keySource) {
    const e = effettive || {};
    if (keySource === 'own' && Array.isArray(e.excludedProvidersOwnKey)) return e.excludedProvidersOwnKey;
    return Array.isArray(e.excludedProviders) ? e.excludedProviders : [];
  }

  // Perché chi ha servito una risposta viola la politica (come servedPolicyViolation), giudicato con la lista della
  // chiave che l'ha pagata: con la chiave propria a interruttore acceso chi serve si registra e basta. PURA.
  function servedViolationOf(effettive, result) {
    const r = result || {};
    const keySource = r.keySource || (r.usage && r.usage.keySource) || '';
    return servedPolicyViolation(r.servedBy, r.model, excludedProvidersForKey(effettive, keySource));
  }

  // Le istruzioni di routing per OpenRouter dalle impostazioni effettive: chi NON deve servire, l'ordinamento e, con
  // l'interruttore della chiave propria, la lista per quella chiave (`ownKeyIgnore`, la sceglie il provider dalla
  // chiave con cui parte davvero). null se non c'è niente da dire. PURA.
  // L'ordinamento della voce (`entrySort`) vince su quello globale; `ignore` non dipende mai dall'ordinamento.
  // `entryWeights`: i pesi dichiarati dalla voce, per la regola dei crediti (creditsAllowModel) che il provider applica.
  function providerRoutingFor(effettive, entrySort, entryWeights) {
    const e = effettive || {};
    const ignore = providerIgnoreList(e.excludedProviders || []);
    const sort = ordinamentoEffettivo(entrySort, e.providerSort);
    const weights = typeof entryWeights === 'string' ? entryWeights.trim().toLowerCase() : '';
    if (!ignore.length && !sort && !weights) return null;
    const routing = {};
    if (ignore.length) routing.ignore = ignore;
    if (sort) routing.sort = sort;
    if (weights) routing.weights = weights;
    if (Array.isArray(e.excludedProvidersOwnKey)) routing.ownKeyIgnore = providerIgnoreList(e.excludedProvidersOwnKey);
    return routing;
  }

  // Chiavi dei fornitori con «usa modelli predefiniti» acceso. PURA. Per ogni servizio vince la
  // chiave scritta da chi usa Filo (#598, #1107): è il suo conto; quella di fabbrica è il ripiego.
  function effectiveApiKeys(utente, personale, fabbrica) {
    const k = (v) => (typeof v === 'string' ? v.trim() : '');
    const u = utente || {};
    const f = fabbrica || {};
    return {
      openrouter: k(u.openrouter) || k(personale) || k(f.openrouter),
      tavily: k(u.tavily) || k(f.tavily),
    };
  }

  // Un nome che una funzione può citare: un soprannome del registro o un id grezzo. PURA.
  function riferimentoNoto(ref, registry) {
    const r = String(ref == null ? '' : ref).trim();
    return Boolean(r) && (Object.prototype.hasOwnProperty.call(registry || {}, r) || isRawModelId(r));
  }
  // Il rifiuto di nomi che il registro non ha, coi nomi che ha: la riga della pagina e la chat lo dicono uguale
  // (#1698.1). '' se ci sono tutti. PURA.
  function rifiutoNomiIgnoti(refs, registry, dove) {
    const ignoti = parseModelRefs(refs).filter((r) => !riferimentoNoto(r, registry));
    if (!ignoti.length) return '';
    const nomi = Object.keys(registry || {});
    return `${ignoti.map((r) => `«${r}»`).join(', ')} non ${ignoti.length > 1 ? 'sono' : 'è'} ${dove}: `
      + `${nomi.length ? `ci sono ${nomi.join(', ')}` : 'non ce n\'è nessuno'}`;
  }
  // La catena che vale di una scelta per una funzione sopra i predefiniti: il primo modello è quello scelto, e se il
  // registro non l'ha più la scelta non vale ('', #1346); un ripiego tolto o rinominato cade da solo (#1698.1). PURA.
  function sceltaNelRegistro(catena, registry) {
    const refs = parseModelRefs(catena);
    if (!refs.length || !riferimentoNoto(refs[0], registry)) return '';
    return refs.filter((r) => riferimentoNoto(r, registry)).join(', ');
  }
  // I modelli per funzione con «usa modelli predefiniti» acceso, più le scelte di chi usa Filo per una funzione sola
  // (#818: il modello più economico proposto quando i crediti stanno per finire). PURA.
  function effectiveModels(predefiniti, scelti, registry) {
    const out = { ...(predefiniti || {}) };
    for (const [azione, catena] of Object.entries(scelti && typeof scelti === 'object' ? scelti : {})) {
      const vale = sceltaNelRegistro(catena, registry);
      if (vale) out[azione] = vale;
    }
    return out;
  }
  // Quello che si salva di una fila scelta sopra il predefinito, dalla pagina o a parole: senza doppioni, e uguale al
  // predefinito non è una scelta ('': segue l'owner). PURA.
  function sceltaDaSalvare(catena, predefinita) {
    const refs = [...new Set(parseModelRefs(catena))];
    return refs.join(', ') === parseModelRefs(predefinita).join(', ') ? '' : refs.join(', ');
  }
  // A parole (#1698) un modello solo prende il posto del primo e i ripieghi del predefinito restano dietro, com'è la riga
  // della pagina quando si cambia il primo modello. PURA.
  function sceltaSopraPredefinito(chiesti, predefinita) {
    const refs = parseModelRefs(chiesti);
    if (!refs.length) return '';
    return sceltaDaSalvare(refs.length === 1 ? [refs[0], ...parseModelRefs(predefinita).slice(1)] : refs, predefinita);
  }
  // Le scelte da riscrivere quando cambia il registro predefinito. `perse`: il modello scelto non c'è più, la funzione
  // torna al predefinito e si dice. `ripulite`: è caduto solo un ripiego, e si salva la catena che vale già (#1698.1).
  // Con un registro vuoto (config non ancora letta) non si giudica niente. PURA.
  function scelteDaRiallineare(scelti, registry, predefiniti) {
    const out = { perse: [], ripulite: [] };
    if (!registry || !Object.keys(registry).length) return out;
    for (const [azione, catena] of Object.entries(scelti && typeof scelti === 'object' ? scelti : {})) {
      const refs = parseModelRefs(catena);
      if (!refs.length) continue;
      const vale = sceltaNelRegistro(refs, registry);
      if (!vale) out.perse.push({ azione, catena: String(catena) });
      else if (vale !== refs.join(', ')) out.ripulite.push({ azione, catena: sceltaDaSalvare(vale, (predefiniti || {})[azione]) });
    }
    return out;
  }
  const sceltePerse = (scelti, registry) => scelteDaRiallineare(scelti, registry).perse;

  // Cosa sanno masticare i sostituti, per nickname. Sta qui accanto alla tabella
  // delle sostituzioni perché è la stessa curatela: il registry personale di chi
  // usa Filo NON dichiara le capacità (le righe delle Opzioni hanno solo
  // fornitore e stringa del modello), e dedurle dal nome sarebbe indovinare.
  // Quello che non è scritto qui né dichiarato dalla voce vale "non lo
  // sappiamo", e quello che non si sa non si sostituisce.
  const OPEN_WEIGHTS_SUBSTITUTE_MODALITIES = {
    gemma: { inputs: ['text', 'image'], outputs: ['text'] },
    'gemma-lite': { inputs: ['text', 'image'], outputs: ['text'] },
    deepseek: { inputs: ['text'], outputs: ['text'] },
  };

  // Prima le modalità dichiarate dalla voce, che l'owner può correggere, poi quelle note
  // per il nickname. Null se non si sa: «non dichiarato» non vuol dire «sa fare tutto».
  function entryModalities(entry, nickname) {
    const e = entry || {};
    // Le righe delle Opzioni portano solo fornitore e stringa del modello: se il nickname è
    // uno degli integrati, le modalità del registro valgono anche per la riga personale.
    const builtin = (nickname && DEFAULT_MODEL_REGISTRY[nickname]) || {};
    const known = OPEN_WEIGHTS_SUBSTITUTE_MODALITIES[nickname] || {};
    const inputs = Array.isArray(e.inputs) ? e.inputs.filter(Boolean)
      : (Array.isArray(known.inputs) ? known.inputs
        : (Array.isArray(builtin.inputs) ? builtin.inputs : null));
    const outputs = Array.isArray(e.outputs) ? e.outputs.filter(Boolean)
      : (Array.isArray(known.outputs) ? known.outputs
        : (Array.isArray(builtin.outputs) ? builtin.outputs : null));
    if (!inputs && !outputs) return null;
    return {
      input_modalities: inputs && inputs.length ? inputs : ['text'],
      output_modalities: outputs && outputs.length ? outputs : ['text'],
    };
  }

  // Il sostituto sa fare il MESTIERE della funzione? Un modello che macina solo testo al
  // posto della dettatura è la funzione che si rompe. Capacità ignote, niente sostituzione.
  function substituteFitsAction(entry, action, nickname) {
    const caps = global.SN_MODEL_CAPS;
    const meta = entryModalities(entry, nickname);
    if (!meta || !caps || typeof caps.modelMatchesAction !== 'function') return false;
    const e = entry || {};
    const res = caps.modelMatchesAction(e.provider || 'openrouter', e.model || '', action, meta);
    return Boolean(res && res.ok);
  }

  // Perché una chiamata costruita a mano (i pulsanti «Prova») non può partire con
  // l'interruttore acceso: '' se può, 'provider' o 'model' secondo cosa la blocca.
  function openWeightsBlockKind(openWeightsOnly, entry) {
    if (openWeightsOnly !== true) return '';
    const e = entry || {};
    if (PRODUCER_DIRECT_PROVIDERS.includes(e.provider)) return 'provider';
    return isOpenWeightsEntry(e) ? '' : 'model';
  }

  // Applica l'interruttore a una catena: sostituisce i proprietari con l'equivalente aperto
  // che sa fare il mestiere di `action`, e butta via quelli che restano proprietari.
  function applyOpenWeightsPolicy(refs, registry, action) {
    const reg = registry || {};
    const out = [];
    const substituted = [];
    const dropped = [];
    const seen = new Set();
    for (const ref of refs || []) {
      if (!ref) continue;
      let use = ref;
      if (!isOpenWeightsRef(ref, reg)) {
        const alt = OPEN_WEIGHTS_SUBSTITUTES[ref];
        // Il sostituto vale solo se esiste davvero, è davvero aperto e fa il mestiere della
        // funzione: una sostituzione verso un modello incapace sembrerebbe funzionare.
        if (alt && reg[alt] && isOpenWeightsEntry(reg[alt]) && substituteFitsAction(reg[alt], action, alt)) {
          substituted.push({ from: ref, to: alt });
          use = alt;
        } else {
          dropped.push(ref);
          continue;
        }
      }
      if (seen.has(use)) continue;
      seen.add(use);
      out.push(use);
    }
    return { refs: out, substituted, dropped };
  }

  // Effetto dell'interruttore sull'intera configurazione, per mostrarlo PRIMA di
  // accenderlo: quali funzioni cambiano modello e quali restano senza. PURA.
  function openWeightsImpact(models, registry) {
    const substituted = [];
    const unavailable = [];
    for (const [action, value] of Object.entries(models || {})) {
      const refs = parseModelRefs(value);
      if (!refs.length) continue;
      const res = applyOpenWeightsPolicy(refs, registry, action);
      if (!res.refs.length) {
        unavailable.push({ action, refs });
        continue;
      }
      // Cambia modello se il PRIMARIO non è più quello di prima.
      if (res.refs[0] !== refs[0]) substituted.push({ action, from: refs[0], to: res.refs[0] });
    }
    return { substituted, unavailable };
  }

  // Risolve un riferimento nel nome concreto per quel provider; null se non ce l'ha e il
  // chiamante lo salta. Un riferimento non noto vale come id raw: i vecchi settings reggono.
  function resolveModel(ref, providerName, registry) {
    if (!ref) return null;
    const entry = registry && registry[ref];
    if (entry) {
      // Il modello è servibile solo dal SUO provider; per gli altri torna null così la catena
      // lo salta. Il ripiego cross-provider si ottiene elencando un secondo nickname.
      if (entry.provider && entry.model) {
        return entry.provider === providerName ? entry.model : null;
      }
      // Entry «duale» { openrouter, gemini } salvate da vecchie configurazioni.
      const id = entry[providerName];
      return id || null;
    }
    if (providerName === 'openrouter') return ref;
    return null;
  }

  // Rimappatura per id non più validi: un id obsoleto — o sbagliato per colpa nostra — si
  // sostituisce al volo senza che l'utente debba reimpostare a mano.
  const DEPRECATED_MODELS = {
    // Id salvati da configurazioni che puntavano a fornitori oggi esclusi o a modelli
    // ritirati: vanno sull'equivalente ammesso più vicino.
    'google/gemini-flash-latest': 'deepseek/deepseek-v4-flash',
    'google/gemini-pro-latest': 'deepseek/deepseek-v4-pro',
    'google/gemini-2.0-flash-001': 'deepseek/deepseek-v4-flash',
    'google/gemini-2.0-flash-lite-001': 'deepseek/deepseek-v4-flash',
    'google/gemini-3.1-flash-lite-preview': 'deepseek/deepseek-v4-flash',
    'anthropic/claude-3.5-haiku': 'anthropic/claude-haiku-4.5',
  };

  // Un'azione può puntare a più modelli: nickname separati da virgola, il primo primario e
  // gli altri ripieghi in ordine. Qui si normalizza in array, rimappando i deprecati.
  function parseModelRefs(ref) {
    return String(ref == null ? '' : ref)
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .map((r) => DEPRECATED_MODELS[r] || r);
  }

  // Un riferimento è un NICKNAME, oppure un id grezzo riconoscibile perché ha '/' o ':'.
  // Serve a dire con CERTEZZA che un nickname non esiste, invece di mandarlo grezzo al router.
  function isRawModelId(ref) {
    return /[/:]/.test(String(ref == null ? '' : ref));
  }

  // I «fantasmi»: nickname citati da una funzione ma mai definiti, e nemmeno id grezzi.
  function missingModelRefs(refs, registry) {
    const reg = registry || {};
    const out = [];
    for (const ref of refs || []) {
      if (!ref) continue;
      if (reg[ref]) continue;
      if (isRawModelId(ref)) continue;
      out.push(ref);
    }
    return out;
  }

  // Nomi pronti da MOSTRARE: un nome incollato per sbaglio può essere lunghissimo e sfonda
  // toast e finestre. Si tronca, ci si ferma ai primi pochi e si dice quanti ne restano.
  const MODEL_REF_MAX_CHARS = 40;
  const MODEL_REFS_MAX_SHOWN = 5;
  function formatModelRefsForMessage(refs) {
    const list = (refs || []).map((r) => {
      const s = String(r == null ? '' : r).replace(/\s+/g, ' ').trim();
      return s.length > MODEL_REF_MAX_CHARS ? `${s.slice(0, MODEL_REF_MAX_CHARS)}…` : s;
    });
    if (list.length <= MODEL_REFS_MAX_SHOWN) return list.join(', ');
    return `${list.slice(0, MODEL_REFS_MAX_SHOWN).join(', ')} +${list.length - MODEL_REFS_MAX_SHOWN}`;
  }

  // Riferimenti utilizzabili nell'ordine dato, così la catena di ripiego VOLUTA fra
  // modelli configurati resta intatta. PURA.
  function usableModelRefs(refs, registry) {
    const missing = new Set(missingModelRefs(refs, registry));
    return (refs || []).filter((r) => r && !missing.has(r));
  }

  // Livelli di reasoning forzabili dall'owner (#369): 'auto' o assente lascia il
  // comportamento del provider, gli altri chiedono uno sforzo esplicito se il modello lo sa.
  const REASONING_LEVELS = ['auto', 'off', 'low', 'medium', 'high'];

  function normalizeReasoning(v) {
    const s = String(v == null ? '' : v).toLowerCase().trim();
    if (!s || s === 'auto') return null; // nessun override
    return REASONING_LEVELS.includes(s) ? s : null;
  }

  // Ordinamento degli host scelto per una voce del registry. 'auto' (o assente, o
  // un valore ignoto) = nessuna scelta propria: vale quello globale della config.
  const PROVIDER_SORTS = ['auto', 'throughput', 'latency', 'price'];

  function normalizeProviderSort(v) {
    const s = String(v == null ? '' : v).toLowerCase().trim();
    if (!s || s === 'auto') return null;
    return PROVIDER_SORTS.includes(s) ? s : null;
  }

  // Una misura del pulsante «Prova» (latenza, token al secondo) vale per la
  // configurazione con cui è stata presa: cambiato il modello, il livello di
  // ragionamento o l'ordinamento degli host, quei numeri parlano di altro. PURA.
  function misuraValePer(misura, voce) {
    if (!misura || typeof misura !== 'object') return false;
    if (misura.ttftMs == null && misura.tokensPerSec == null) return false;
    const v = voce || {};
    const uguale = (a, b) => String(a == null ? '' : a) === String(b == null ? '' : b);
    return uguale(misura.model, v.model)
      && uguale(normalizeReasoning(misura.reasoning), normalizeReasoning(v.reasoning))
      && uguale(normalizeProviderSort(misura.sort), normalizeProviderSort(v.sort));
  }

  // L'ordinamento con cui una voce chiama DAVVERO: il suo, o quello generale
  // finché resta su «Automatico». Lo chiedono qui anche le pagine. PURA.
  function ordinamentoEffettivo(entrySort, sceltaGenerale) {
    // Anche la scelta generale si normalizza: scritta a mano nella config
    // condivisa, una maiuscola la faceva sparire in silenzio.
    return normalizeProviderSort(entrySort) || normalizeProviderSort(sceltaGenerale);
  }

  // Per una voce dei modelli PREDEFINITI: la scelta personale di chi usa Filo vince anche sull'ordinamento che
  // l'owner ha dato a quel modello, come «solo pesi aperti» sta sopra la config condivisa. PURA.
  function ordinamentoPerUtente(personale, entrySort, sceltaGenerale) {
    return normalizeProviderSort(personale) || ordinamentoEffettivo(entrySort, sceltaGenerale);
  }

  // Il registro predefinito visto da chi ha una scelta personale: senza l'ordinamento delle voci. PURA.
  function registroSenzaOrdinamento(registry) {
    const out = {};
    for (const [nick, e] of Object.entries(registry || {})) {
      if (e && typeof e === 'object' && 'sort' in e) {
        const { sort, ...resto } = e;
        out[nick] = resto;
      } else out[nick] = e;
    }
    return out;
  }

  function buildModelAttempts(refs, registry, providerOrder, apiKeys) {
    const out = [];
    const seen = new Set();
    for (const ref of refs || []) {
      // Il reasoning è una proprietà del MODELLO, non del provider: lo stesso nickname lo
      // porta su tutti i suoi tentativi.
      const entry = registry && registry[ref];
      const reasoning = normalizeReasoning(entry && entry.reasoning);
      const sort = normalizeProviderSort(entry && entry.sort);
      for (const provider of providerOrder || []) {
        const apiKey = apiKeys && apiKeys[provider];
        if (!apiKey) continue;
        const concrete = resolveModel(ref, provider, registry);
        if (!concrete) continue;
        const key = `${provider}::${concrete}`;
        if (seen.has(key)) continue;
        seen.add(key);
        const attempt = { provider, apiKey, model: concrete };
        if (reasoning) attempt.reasoning = reasoning;
        if (sort) attempt.sort = sort;
        if (entry && typeof entry.weights === 'string' && entry.weights.trim()) attempt.weights = entry.weights.trim().toLowerCase();
        out.push(attempt);
      }
    }
    return out;
  }

  const DEFAULT_PROVIDER = 'openrouter';

  // I fornitori che una richiesta prova DAVVERO, in ordine. Conta solo per i
  // ref legacy: ogni voce del registry porta già il proprio fornitore.
  const PROVIDER_ORDER = [DEFAULT_PROVIDER];

  // I fornitori di modelli per cui esiste una chiave. La chiave della ricerca
  // web non serve a rispondere e non entra nel conto. PURA.
  function modelProvidersWithKey(apiKeys) {
    return PROVIDER_ORDER.filter((p) => (apiKeys || {})[p]);
  }

  // Filo può servire questa funzione? Si guarda quello che la chiamata userà,
  // mai `settings.provider`: se nomina un fornitore ritirato, mente (#663). PURA.
  // `cfg` e non `settings`: gira solo nel main, e la sentinella delle letture sui siti non la deve contare.
  function canServeAction(cfg, action) {
    const s = cfg || {};
    const registry = s.modelRegistry || {};
    let refs = usableModelRefs(parseModelRefs((s.models || {})[action] || ''), registry);
    if (s.openWeightsOnly === true) refs = applyOpenWeightsPolicy(refs, registry, action).refs;
    return buildModelAttempts(refs, registry, PROVIDER_ORDER, s.apiKeys || {}).length > 0;
  }

  // Le funzioni che, senza un modello proprio che possa partire, usano quello della chat (#1381.1): chiamata, stima e
  // descrizione dei modelli in uso chiedono qui di quale funzione prendere il modello. Sentinella: tests/unit/chatPura.test.mjs.
  const CON_RIPIEGO_CHAT = [ACTIONS.FILO_COMPATTAZIONE, ACTIONS.CHAT_PURA, ACTIONS.SCACCHISSIMI];
  function funzioneDelModello(cfg, action) {
    if (!CON_RIPIEGO_CHAT.includes(action)) return action;
    return canServeAction(cfg, action) ? action : ACTIONS.FILO_CHAT;
  }

  // PERCHÉ Filo non può servire queste funzioni: 'chiave' (nessuna chiave da
  // nessuna parte), 'pesi-aperti' (i modelli ci sono e sono validi, li esclude
  // tutti l'interruttore) o 'modelli' (nessun modello, o solo scorciatoie che
  // il registro non conosce). Stringa vuota se Filo può servirne almeno una.
  // Chi tace deve dire il motivo GIUSTO: mandare a rivedere la configurazione
  // dei modelli chi ne ha una buona lascia senza spiegazione (#663). PURA.
  function whyCannotServe(cfg, actions) {
    const s = cfg || {};
    const lista = (actions || []).filter(Boolean);
    if (lista.some((a) => canServeAction(s, a))) return '';
    if (!modelProvidersWithKey(s.apiKeys).length) return 'chiave';
    const registry = s.modelRegistry || {};
    const bloccaLInterruttore = s.openWeightsOnly === true && lista.some((a) => {
      const refs = usableModelRefs(parseModelRefs((s.models || {})[a] || ''), registry);
      return refs.length > 0 && applyOpenWeightsPolicy(refs, registry, a).refs.length === 0;
    });
    return bloccaLInterruttore ? 'pesi-aperti' : 'modelli';
  }

  // Le chiavi che constants.js mette su SN_CONST: un nome qui finisce lì, quelli di servizio restano dentro.
  return {
    CREDIT, NOTIONAL_PRICING, NOTIONAL_PRICING_FALLBACK, notionalPricingFor, CREDIT_USAGE_GROUPS, creditUsageGroup,
    ACTION_LABELS, actionLabel, DEFAULT_MODEL_REGISTRY, DEFAULT_MODELS, EXCLUDED_PROVIDER_KINDS,
    DEFAULT_EXCLUDED_PROVIDER_REASONS, hostPolicyViolation, MODEL_AUTHOR_PROVIDERS, modelProducer, unexcludedProducer,
    zdrCatalogFrom, missingExcludedProviders, providerIgnoreList, excludedProviderReasons, providerCoversCatalog,
    closestCatalogProvider, isOpenWeightsRef, OPEN_WEIGHTS_SUBSTITUTES, OPEN_WEIGHTS_EXTRA_EXCLUDED,
    dichiarazioniPerModello, pesiDichiaratiPer, pesiDelCondiviso, pesiConfermati, registroConPesiCondivisi,
    effectiveExcludedProviders, hasOwnOpenrouterKey, ownKeyFreedProviders, ownKeyExcludedProviders,
    excludedProvidersForKey, servedViolationOf, providerRoutingFor, effectiveApiKeys, riferimentoNoto, rifiutoNomiIgnoti,
    sceltaNelRegistro, effectiveModels, sceltaDaSalvare, sceltaSopraPredefinito, scelteDaRiallineare, sceltePerse,
    OPEN_WEIGHTS_SUBSTITUTE_MODALITIES, entryModalities, substituteFitsAction, openWeightsBlockKind,
    applyOpenWeightsPolicy, openWeightsImpact, resolveModel, DEPRECATED_MODELS, parseModelRefs, isRawModelId,
    missingModelRefs, formatModelRefsForMessage, usableModelRefs, REASONING_LEVELS, normalizeReasoning, PROVIDER_SORTS,
    normalizeProviderSort, misuraValePer, ordinamentoEffettivo, ordinamentoPerUtente, registroSenzaOrdinamento,
    buildModelAttempts, DEFAULT_PROVIDER, PROVIDER_ORDER, modelProvidersWithKey, canServeAction, CON_RIPIEGO_CHAT,
    funzioneDelModello, whyCannotServe, DEFAULT_EXCLUDED_PROVIDERS, normalizeProviderName, isProviderExcluded, PRODUCER_ONLY_MODELS, producerOnlyRule,
    servedPolicyViolation, NARROW_MODEL_PRODUCERS, PRODUCER_DIRECT_PROVIDERS, OPEN_WEIGHT_MODEL_FAMILIES,
    registraCatalogoPesi, registraCaricatoreCatalogo, aggiornaCatalogoPesi, isOpenWeightsModelId, isOpenWeightsEntry,
    creditsAllowModel, creditsAllowModelLetto,
  };
  }

  global.SN_MODELLI = Object.freeze({ crea });
})(typeof globalThis !== 'undefined' ? globalThis : self);
