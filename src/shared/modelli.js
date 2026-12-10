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
    [ACTIONS.FILE_NAME]: 'Nomi dei file',
    [ACTIONS.BT_DISPOSITIVO]: 'Dispositivi Bluetooth',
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
    [ACTIONS.DECKS_CHAT]: 'Mazzi — ricerca carte',
    [ACTIONS.CHAT_PURA]: 'Chat pura',
    [ACTIONS.SCACCHISSIMI]: 'Scacchissimi — modello del gioco',
    [ACTIONS.DECKS_OPINION]: 'Mazzi — parere carta',
    [ACTIONS.DECKS_AUTOTAG]: 'Mazzi — etichette',
    [ACTIONS.DECKS_SEARCH_FILTER]: 'Mazzi — filtro ricerca',
    [ACTIONS.SAFEBROWSE_JUDGE]: 'Siti pericolosi — giudizio',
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
    // Vuoto: quello della chat (chiamateModello.js, modelloCheCompatta), anche per il riordino delle memorie.
    [ACTIONS.FILO_COMPATTAZIONE]: '',
    [ACTIONS.DECKS_CHAT]: '',
    // Vuoti: quello della chat (services/chatPura.js, funzioneDiPartenza).
    [ACTIONS.CHAT_PURA]: '',
    [ACTIONS.SCACCHISSIMI]: '',
    [ACTIONS.DECKS_OPINION]: '',
    [ACTIONS.DECKS_AUTOTAG]: '',
    [ACTIONS.DECKS_SEARCH_FILTER]: '',
    [ACTIONS.FILO_TAB_TRIAGE]: '',
    [ACTIONS.FILO_TAB_SUMMARY]: '',
    [ACTIONS.FILO_TAB_SEARCH]: '',
    [ACTIONS.FILO_CHAT_TRIAGE]: '',
    [ACTIONS.TTS]: '',
    [ACTIONS.SAFEBROWSE_JUDGE]: '',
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

  // @@SEGUE@@
