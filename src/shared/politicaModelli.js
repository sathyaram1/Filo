// La politica sui modelli come regola: quali modelli girano coi crediti di Filo e quali fornitori li possono servire.
// PURO e autosufficiente (niente require, niente altri SN_*): il server lo incorpora al deploy e ci giudica le sue
// chiamate e il consumo delle chiavi dei crediti (#1520). constants.js lo riespone. Prove: tests/unit/politicaModelli.test.mjs.

(function (global) {
  'use strict';

  // ── Fornitori esclusi ──────────────────────────────────────────────────────
  // Si esclude il PRODUTTORE del modello in quanto fornitore, qualunque modello serva (owner, 06/10/2026): una lista
  // di esclusione regge quando arriva un fornitore indipendente nuovo. Forma BASE del nome («Google» copre «Google
  // Vertex»). Secondo motivo: un host che serve male. Anthropic non c'è: la politica ammette i suoi modelli.
  // L'owner la sostituisce per intero dal doc `config/models` (`excludedProviders`): un nome aggiunto qui va aggiunto
  // anche là. Sentinella sui produttori: tests/unit/produttoriEsclusi.test.mjs.
  const DEFAULT_EXCLUDED_PROVIDERS = [
    'Google',       // produttore di Gemini (copre Google AI Studio / Vertex)
    'OpenAI',
    'xAI',
    'DeepSeek',
    'Mistral',      // copre "Mistral AI"
    'Moonshot AI',
    'MiniMax',
    'Qwen',         // Alibaba/Qwen
    'Alibaba',      // l'host di Alibaba Cloud su OpenRouter: la sola voce "Qwen" lo lasciava passare
    'Cohere',
    'Meta',         // produttore di Llama
    'Z.AI',         // Zhipu / GLM
    'Xiaomi',       // produttore di MiMo
    'NVIDIA',       // produttore di Nemotron
    'Hexgrad',      // produttore di Kokoro
    // Non è un produttore: nel banco di prova del 30/08 ha risposto ad alcune richieste con la risposta di un'ALTRA
    // richiesta in corso. Escluso per tutti i modelli che instrada.
    'Novita',
  ];

  function normalizeProviderName(name) {
    return String(name == null ? '' : name).toLowerCase().replace(/\s+/g, ' ').trim();
  }

  // Escluso se coincide con una forma base o ne è una variante (base più spazio o
  // separatore): «Google Vertex» cade sotto «Google», «Googleplex-AI» no.
  function isProviderExcluded(served, excluded) {
    return matchesProviderBase(served, excluded);
  }

  function matchesProviderBase(served, bases) {
    const s = normalizeProviderName(served);
    if (!s) return false;
    const list = Array.isArray(bases) ? bases : [];
    return list.some((base) => {
      const b = normalizeProviderName(base);
      if (!b) return false;
      return s === b || s.startsWith(b + ' ') || s.startsWith(b + '/')
        || s.startsWith(b + '-') || s.startsWith(b + ',') || s.startsWith(b + '.');
    });
  }

  // Modelli chiusi che la politica ammette solo comprati dal produttore (#904): il
  // router li fa servire anche da rivenditori (Amazon Bedrock, Azure) che la lista
  // di esclusione non può togliere, perché servono anche modelli a pesi aperti.
  // `only` va a OpenRouter come slug, ed è anche l'ordine (#1583): il produttore per primo. `hosts` sono i nomi con cui
  // riporta chi ha servito; `nome` è il produttore nelle frasi.
  // Claude Platform on AWS lo gestisce Anthropic (diverso da Bedrock, gestito da AWS).
  const PRODUCER_ONLY_MODELS = [
    { prefix: 'anthropic/', nome: 'Anthropic', only: ['anthropic', 'claude-on-aws'], hosts: ['Anthropic', 'Claude Platform on AWS'] },
  ];

  // Quarta categoria (#3497): chi fa solo modelli di immagini, video e design, ammesso anche a pesi chiusi e comprato da
  // lui. Un nome entra o esce qui e nel documento (transparency/models.md; sentinella in produttoriImmagini.test.mjs).
  // Fuori: chi fa anche modelli linguistici (decide l'owner) e Riverflow di Sourceful, che dentro usa modelli di terzi.
  const IMAGE_MODEL_PRODUCERS = [
    { prefix: 'black-forest-labs/', nome: 'Black Forest Labs', only: ['black-forest-labs'], hosts: ['Black Forest Labs'] },
    { prefix: 'recraft/', nome: 'Recraft', only: ['recraft'], hosts: ['Recraft'] },
    { prefix: 'krea/', nome: 'Krea', only: ['krea'], hosts: ['Krea'] },
  ];

  const conPrefisso = (lista, modelId) => {
    const id = String(modelId == null ? '' : modelId).trim().toLowerCase().replace(/^~/, '');
    return (id && lista.find((r) => id.startsWith(r.prefix))) || null;
  };
  function imageProducerRule(modelId) { return conPrefisso(IMAGE_MODEL_PRODUCERS, modelId); }
  // Il modello si compra solo da chi lo fa: Anthropic e i produttori di immagini.
  function producerOnlyRule(modelId) { return conPrefisso(PRODUCER_ONLY_MODELS, modelId) || imageProducerRule(modelId); }

  // Perché chi ha servito viola la politica: 'excluded' (è nella lista di
  // esclusione), 'not-producer' (il modello si compra solo dal produttore e
  // l'host non è dei suoi), '' se non la viola o se chi ha servito non si sa. PURA.
  function servedPolicyViolation(servedBy, modelId, excluded) {
    if (!normalizeProviderName(servedBy)) return '';
    if (isProviderExcluded(servedBy, excluded)) return 'excluded';
    const rule = producerOnlyRule(modelId);
    if (rule && !matchesProviderBase(servedBy, [...rule.hosts, ...rule.only])) return 'not-producer';
    return '';
  }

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

  // Lo stesso endpoint di un host: per etichetta quando ce l'hanno tutti e due (un fornitore può averne uno a
  // ritenzione zero e uno no), altrimenti per nome. PURA.
  function isZdrHost(h, zdr) {
    const low = (s) => String(s || '').trim().toLowerCase();
    return (Array.isArray(zdr) ? zdr : []).some((z) => (h.tag && z.tag ? low(h.tag) === low(z.tag) : !!low(h.name) && low(h.name) === low(z.name)));
  }

  // Quando paga Filo vale la ritenzione zero (#831), tranne per i modelli che si comprano solo dal produttore (#904).
  function ritenzioneZeroRichiesta(modelId) { return !producerOnlyRule(modelId); }

  // La sola regola di «questi host bastano a una chiamata pagata da Filo», per le chiamate e per i cambi dei
  // predefiniti (#3180): TUTTI gli host ammessi (non esclusi, del produttore se è solo suo) dichiarano la ritenzione
  // zero. → gli host ammessi che non la dichiarano: [] = bastano. `zdr` = quelli dichiarati per il modello. PURA.
  function hostSenzaRitenzione({ hosts, model, excluded, zdr } = {}) {
    if (!ritenzioneZeroRichiesta(model)) return [];
    const ammessi = (Array.isArray(hosts) ? hosts : []).filter((h) => h && !hostPolicyViolation(h, model, excluded));
    return ammessi.filter((h) => !isZdrHost(h, zdr));
  }

  // I modelli stretti ammessi dalla politica (transparency/models.md, «Ammessi oggi»): comprati dal produttore, che
  // quindi non va escluso. Una voce qui va anche nel documento (sentinella in openWeightsOnly.test). `prefix` ammette
  // solo ciò che il documento nomina: di Perplexity la famiglia pplx-decider, non Sonar (#3273).
  const NARROW_MODEL_PRODUCERS = [
    { prefix: 'typesafe/', nome: 'TypeSafe' },
    { prefix: 'perplexity/pplx-decider', nome: 'Perplexity' },
  ];

  // La regola di un modello stretto, o null. Una famiglia finisce dove finisce la sua parola. PURA.
  function narrowModelRule(modelId) {
    const id = String(modelId == null ? '' : modelId).trim().toLowerCase().replace(/^~/, '');
    return NARROW_MODEL_PRODUCERS.find((r) => id.startsWith(r.prefix)
      && (r.prefix.endsWith('/') || !/^[a-z0-9]/.test(id.slice(r.prefix.length)))) || null;
  }

  // ── Pesi aperti ────────────────────────────────────────────────────────────
  // DIFFIDENTE PER COSTRUZIONE: un modello che non sappiamo classificare vale come proprietario. Ammettere ciò che
  // non riconosciamo trasformerebbe la regola in una promessa a caso.

  // Provider che sono l'API del PRODUTTORE: qualunque cosa servano, i soldi vanno a chi i
  // modelli li fa. Oggi vuota; il meccanismo resta per quando servirà.
  const PRODUCER_DIRECT_PROVIDERS = [];

  // Famiglie a PESI APERTI, lista curabile: un id che non ricade qui è trattato come
  // proprietario. Il confronto è sul nome del modello, non sul percorso del fornitore.
  const OPEN_WEIGHT_MODEL_FAMILIES = [
    'gemma', 'llama', 'qwen', 'deepseek', 'mistral', 'mixtral', 'kimi', 'glm',
    'minimax', 'olmo', 'phi', 'granite', 'nemotron', 'falcon', 'yi', 'command-r',
    'stablelm', 'smollm', 'whisper', 'step', 'kokoro', 'parakeet', 'bge', 'gpt-oss',
    // Coi crediti (#830) un aperto che manca qui viene fermato: le famiglie aperte del catalogo del router.
    'qwq', 'devstral', 'magistral', 'pixtral', 'ministral', 'voxtral', 'hermes', 'deephermes', 'ernie', 'hunyuan',
    'seed-oss', 'longcat', 'jamba', 'lfm2', 'lfm-2', 'intellect', 'ling', 'ring', 'command-a', 'aya', 'trinity',
    'dolphin', 'apriel', 'cogito', 'mimo', 'tongyi', 'ui-tars',
    // Il catalogo del router non porta l'indirizzo dei suoi pesi: senza il nome qui risulterebbe chiuso (#3497).
    'flux-3-image-klein',
    // Ripiego quando il catalogo del router non si legge (la regola vera è lì, registraCatalogoPesi).
    'wizardlm', 'mythomax', 'l3', 'magnum', 'cydonia', 'rocinante', 'mai-ds', 'tng-r1t', 'deepcoder', 'goliath',
  ];
  // Il catalogo del router dice, per ogni modello a pesi aperti, dove sono pubblicati (`hugging_face_id`): un modello
  // che lo porta è aperto qualunque sia il suo nome; per gli altri restano le famiglie qui sopra (#830). Lo registra
  // chi scarica il catalogo; chi deve decidere prima di spendere può chiederne la lettura (aggiornaCatalogoPesi).
  let catalogoPesiAperti = null;
  let caricatoreCatalogo = null;
  const idDiCatalogo = (id) => String(id == null ? '' : id).trim().toLowerCase().replace(/^~/, '').replace(/:[a-z0-9-]+$/, '');
  // La sola regola che legge i pesi aperti da una voce del catalogo: la usano le chiamate e i cambi dei predefiniti.
  function apertoNelCatalogo(m) {
    return Boolean(m && typeof m.id === 'string' && typeof m.hugging_face_id === 'string' && m.hugging_face_id.trim());
  }
  function registraCatalogoPesi(voci) {
    const aperti = new Set();
    for (const m of Array.isArray(voci) ? voci : []) {
      if (apertoNelCatalogo(m)) aperti.add(idDiCatalogo(m.id));
    }
    catalogoPesiAperti = aperti;
  }
  function apertoPerCatalogo(id) { return Boolean(catalogoPesiAperti && catalogoPesiAperti.has(idDiCatalogo(id))); }
  function registraCaricatoreCatalogo(fn) { caricatoreCatalogo = typeof fn === 'function' ? fn : null; }
  async function aggiornaCatalogoPesi() {
    if (!caricatoreCatalogo) return false;
    try { await caricatoreCatalogo(); return true; } catch (_) { return false; }
  }

  // Famiglie aperte che vendono anche versioni a pesi CHIUSI, solo via API: una di queste parole nel nome dopo la
  // famiglia la rende chiusa ('qwen3-max', 'mistral-medium-3.1', 'yi-large'). Prove: tests/unit/creditiPolitica.test.mjs.
  const CLOSED_VARIANTS_OF_OPEN_FAMILIES = {
    qwen: ['max', 'plus', 'turbo', 'flash'],
    mistral: ['medium', 'saba'],
    devstral: ['medium'],
    magistral: ['medium'],
    yi: ['large', 'lightning', 'turbo', 'vision'],
    ernie: ['x1', 'turbo'],
    hunyuan: ['t1', 'turbo', 'turbos'],
  };

  // Guarda l'ULTIMO segmento dell'id, il nome vero: il prefisso del fornitore non deve
  // poter far passare per aperto un modello che non lo è.
  function isOpenWeightsModelId(modelId) {
    const raw = String(modelId == null ? '' : modelId).toLowerCase().trim();
    if (!raw || narrowModelRule(raw)) return false;
    if (apertoPerCatalogo(raw)) return true;
    const name = raw.split('/').pop();
    // Il nome può portare la versione attaccata alla famiglia: conta ciò che segue la
    // famiglia, non un separatore fisso.
    return OPEN_WEIGHT_MODEL_FAMILIES.some((fam) => {
      const f = String(fam).toLowerCase();
      if (!name.startsWith(f)) return false;
      const rest = name.slice(f.length);
      if (!(rest === '' || /^[\d\-._:]/.test(rest))) return false;
      const chiuse = CLOSED_VARIANTS_OF_OPEN_FAMILIES[f] || [];
      return !rest.split(/[-._:]/).some((parola) => chiuse.includes(parola));
    });
  }

  // La voce può dichiararlo da sé (`weights`), così l'owner corregge dalla config senza
  // rilasciare codice; in assenza decide il nome. Un provider del produttore mai ammesso, e nemmeno un modello stretto:
  // si compra da chi lo fa, anche quando ne pubblica i pesi, e nessuna dichiarazione cambia dove vanno i soldi (#3273).
  function isOpenWeightsEntry(entry) {
    const e = entry || {};
    const provider = e.provider || (e.gemini ? 'gemini' : (e.openrouter ? 'openrouter' : ''));
    if (PRODUCER_DIRECT_PROVIDERS.includes(provider)) return false;
    const model = e.model || e.openrouter || e.gemini || '';
    if (narrowModelRule(model)) return false;
    const declared = String(e.weights == null ? '' : e.weights).toLowerCase().trim();
    if (declared === 'open') return true;
    if (declared === 'proprietary' || declared === 'closed') return false;
    return isOpenWeightsModelId(model);
  }

  // ── Coi crediti di Filo ────────────────────────────────────────────────────
  // Girano solo le quattro categorie della politica sui modelli: Anthropic, pesi aperti, modelli stretti ammessi per
  // nome, produttori di sole immagini; gli altri solo con la chiave propria (#830). `weights` è quello dichiarato dalla voce del registro, che vince
  // sul nome come per l'interruttore. PURA. Prove: tests/unit/creditiPolitica.test.mjs.
  function creditsAllowModel(modelId, weights) {
    const id = String(modelId == null ? '' : modelId).trim().toLowerCase().replace(/^~/, '');
    if (producerOnlyRule(id)) return true;
    if (narrowModelRule(id)) return true;
    return isOpenWeightsEntry({ model: id, weights });
  }
  // Come creditsAllowModel, ma un modello che i nomi non riconoscono lo si cerca anche nel catalogo del router, letto
  // se serve: si paga un'attesa solo sul rifiuto, mai su una richiesta che parte.
  async function creditsAllowModelLetto(modelId, weights) {
    if (creditsAllowModel(modelId, weights)) return true;
    if (!(await aggiornaCatalogoPesi())) return false;
    return creditsAllowModel(modelId, weights);
  }

  // Il giudizio su un uso GIÀ pagato coi crediti, come lo riporta il router (modello e chi l'ha servito): 'model' se
  // il modello è fuori dalle quattro categorie, 'excluded' o 'not-producer' se l'ha servito chi la politica non ammette,
  // '' se rientra. È la stessa regola che l'app applica prima della chiamata: il server la usa sul consumo delle
  // chiavi (#1520), dove un uso fuori da Filo non passa da nessun controllo dell'app. PURA.
  function creditsUsageViolation(uso, excluded) {
    const u = uso || {};
    if (!creditsAllowModel(u.model, u.weights)) return 'model';
    return servedPolicyViolation(u.provider, u.model, Array.isArray(excluded) ? excluded : DEFAULT_EXCLUDED_PROVIDERS);
  }

  // Un modello che entra nei predefiniti senza l'owner (#3180): la stessa regola delle chiamate coi crediti, ma i pesi
  // aperti li dice solo il catalogo del router letto adesso (`catalogo`: voci di /models, anche quelle a decisioni), non
  // il nome. `hosts` [{ name, tag }] dagli endpoints del modello, `zdr` la mappa di zdrCatalogFrom: null = non letto, e
  // un dato non letto rifiuta. `campo`: dove si scrive. I produttori di immagini non dichiarano la ritenzione zero, quindi
  // vanno solo nella funzione che disegna (o nel registro, che da solo non chiama nessuno): altrove riceverebbero il testo
  // dell'utente. Senza `campo` si rifiutano. → { ok: true, weights? } | { ok: false, regola, host? }. PURA.
  function giudizioCambioModello({ provider, model, campo, catalogo, hosts, zdr, excluded } = {}) {
    const id = String(model == null ? '' : model).trim().toLowerCase().replace(/^~/, '');
    const no = (regola, host) => ({ ok: false, regola, ...(host && host.length ? { host } : {}) });
    // L'API di Anthropic chiama i suoi modelli senza il prefisso del router.
    if (provider === 'anthropic') return producerOnlyRule(id) || /^claude-[a-z0-9.-]+$/.test(id) ? { ok: true } : no('fornitore');
    if (provider !== 'openrouter') return no('fornitore');
    if (!slugDelRouter(id)) return no('modello');
    const rule = producerOnlyRule(id);
    if (imageProducerRule(id)) {
      const c = campoDeiModelli(campo);
      if (!c || (c.radice !== 'modelRegistry' && c.chiave !== FUNZIONE_CHE_DISEGNA)) return no('soloImmagini');
    }
    if (!Array.isArray(hosts)) return no('catalogo');
    const lista = Array.isArray(excluded) ? excluded : DEFAULT_EXCLUDED_PROVIDERS;
    if (rule) {
      if (!hosts.some((h) => !hostPolicyViolation(h, id, lista))) return no('produttore');
      return imageProducerRule(id) && isOpenWeightsModelId(id) ? { ok: true, weights: 'open' } : { ok: true };
    }
    const voce = Array.isArray(catalogo)
      ? catalogo.find((m) => m && typeof m.id === 'string' && idDiCatalogo(m.id) === idDiCatalogo(id)) : null;
    if (!narrowModelRule(id)) {
      if (!Array.isArray(catalogo) || !catalogo.length) return no('catalogo');
      if (!voce) return no('sconosciuto');
      if (!apertoNelCatalogo(voce)) return no('chiuso');
    }
    // Anche per un modello stretto coi pesi pubblicati: le versioni dell'app che non lo conoscono per nome lo ammettono
    // coi crediti solo da questa dichiarazione.
    const weights = apertoNelCatalogo(voce) ? 'open' : '';
    const ammessi = hosts.filter((h) => h && !hostPolicyViolation(h, id, lista));
    if (!ammessi.length) return no('esclusi', hosts.map((h) => (h && (h.name || h.tag)) || '').filter(Boolean));
    if (!(zdr instanceof Map)) return no('catalogo');
    const dichiarati = zdr.get(id) || zdr.get(idDiCatalogo(id)) || [];
    const senza = hostSenzaRitenzione({ hosts, model: id, excluded: lista, zdr: dichiarati });
    if (senza.length) return no('ritenzione', senza.map((h) => h.name || h.tag));
    return weights ? { ok: true, weights } : { ok: true };
  }

  // Le liste del catalogo del router da cui la regola dei crediti legge i pesi aperti: quella semplice ha solo i modelli
  // di testo. Le legge l'app prima di spendere e il server prima di ammettere un cambio dei predefiniti (#3180).
  const CATALOGHI_DEI_CREDITI = Object.freeze(['', '?output_modalities=speech', '?output_modalities=transcription', '?output_modalities=embeddings', '?output_modalities=image']);

  // I crediti accettano la chiamata come la fa l'app: coi pesi dichiarati dalla voce, o senza e allora col nome e con
  // le voci lette da CATALOGHI_DEI_CREDITI (`catalogo`). PURA.
  function creditiAmmettonoChiamata(modelId, weights, catalogo) {
    if (creditsAllowModel(modelId, weights)) return true;
    if (String(weights == null ? '' : weights).trim() !== '') return false;
    const id = idDiCatalogo(modelId);
    return Array.isArray(catalogo) && catalogo.some((v) => v && typeof v.id === 'string' && idDiCatalogo(v.id) === id && apertoNelCatalogo(v));
  }

  // ── La forma dei valori di config/models ───────────────────────────────────
  // Una sola, per l'app che li legge e per il server che li scrive senza l'owner (#3180): con due copie il server può
  // scrivere un valore che l'app scarta in silenzio. Prove: tests/unit/politicaModelli.test.mjs.
  const LIVELLI_RAGIONAMENTO = Object.freeze(['auto', 'off', 'low', 'medium', 'high']);
  const ORDINI_FORNITORI = Object.freeze(['auto', 'throughput', 'latency', 'price']);
  // La qualità di un modello che disegna; 'auto' non manda niente e decide il produttore (per FLUX 3.1 è l'alta).
  const QUALITA_IMMAGINI = Object.freeze(['auto', 'low', 'medium', 'high']);
  const SLUG_ROUTER_RE = /^[a-z0-9][a-z0-9._-]*\/[a-z0-9][a-z0-9._:-]*$/i;
  const LEGGERA_SPENTA = 'spenta';
  // Le radici di config/models che si scrivono per funzione (models, profiloLeggero) o per voce del registro.
  const RADICI_DEI_MODELLI = Object.freeze({ models: 'normale', profiloLeggero: 'leggero', modelRegistry: 'registro' });
  const CHIAVE_DEI_MODELLI_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;
  const FUNZIONE_CHE_DISEGNA = 'image_gen';
  // Le funzioni di Filo che prendono un modello da config/models, col nome che hanno nei contatori anonimi: il server non
  // ha il censimento dell'app, e un nome sbagliato di una lettera si scriverebbe senza cambiare niente. Uguale al
  // censimento: tests/unit/formaModelli.test.mjs.
  const FUNZIONI_DEI_MODELLI = Object.freeze({
    explain: 'explain', explain_deep: 'explain-deep', explain_link: 'explain-link',
    translate_selection: 'translate-selection', translate_page: 'translate-page', edit_text: 'edit-text',
    describe_image: 'describe-image', transcribe_image: 'transcribe-image',
    photo_data: 'photo-data', photo_edit: 'photo-edit',
    spellcheck_semantic: 'spellcheck-semantic', spellcheck_context: 'spellcheck-context',
    transcribe_audio: 'transcribe-audio', dictation_cleanup: 'dictation-cleanup', tts: 'tts', help: 'help',
    help_intent_guess: 'help-intent-guess', help_intent_judge: 'help-intent-judge', filo_chat: 'filo-chat',
    filo_dashboard: 'filo-dashboard', filo_compattazione: 'filo-compattazione', filo_chat_triage: 'filo-chat-triage',
    filo_chat_corsia: 'filo-chat-corsia', filo_tab_triage: 'tab-triage', filo_tab_summary: 'tab-summary',
    archive_embed: 'archive-embed', filo_tab_search: 'tab-search', editor_title: 'editor-title',
    editor_summary: 'editor-summary', file_name: 'file-name', bluetooth_device: 'bluetooth-device',
    wifi_network: 'wifi-network', riflessione: 'riflessione', compito_ricorrente: 'compito-ricorrente', posta_giro: 'posta', battery_advice: 'battery-advice', salute_computer: 'salute-computer',prefetch_link_judge: 'prefetch-link-judge', page_tab_judge: 'page-tab-judge', image_gen: 'image-gen', chat_pura_ai: 'chat-pura', scacchissimi_ai: 'scacchissimi',
    commenti_riassunto: 'commenti-riassunto',
    decks_chat_ai: 'decks-chat', decks_opinion_ai: 'decks-opinion', decks_autotag_ai: 'decks-autotag',
    decks_search_filter_ai: 'decks-search-filter', safebrowse_judge: 'safebrowse-judge',
    guardiano: 'guardiano', guardiano_script: 'guardiano-script', geoblock_classify: 'geoblock-classify', categoria_siti: 'categoria-siti', categoria_pagina: 'categoria-pagina',
    embed_cookie_check: 'embed-cookie-check', feedback_title: 'feedback-title', feedback_l0: 'feedback-l0',
    feedback_l0_immagini: 'feedback-l0-immagini', manageSearch: 'manage-search',
    manageSearchClassifier: 'manage-search-classify', manageApp: 'gestione-app', manageGiudizio: 'gestione-giudizio', provider_test: 'provider-test',
  });
  // Una funzione si scrive se Filo la conosce, o se il documento la porta già (una versione vecchia o nuova dell'app). PURA.
  function funzioneDeiModelliNota(chiave, doc) {
    if (Object.prototype.hasOwnProperty.call(FUNZIONI_DEI_MODELLI, chiave)) return true;
    const d = doc && typeof doc === 'object' ? doc : {};
    return ['models', 'profiloLeggero'].some((r) => d[r] && typeof d[r] === 'object' && Object.prototype.hasOwnProperty.call(d[r], chiave));
  }

  function slugDelRouter(v) {
    const s = typeof v === 'string' ? v.trim() : '';
    return SLUG_ROUTER_RE.test(s) ? s : '';
  }

  // Una catena: soprannomi separati da virgola, il primo primario. PURA.
  function catenaDi(ref) {
    return String(ref == null ? '' : ref).split(',').map((s) => s.trim()).filter(Boolean);
  }

  // Un valore del profilo leggero come lo usa l'app: 'spenta', uno slug, { model?, reasoning? }; null = come il normale.
  function valoreLeggero(v) {
    if (typeof v === 'string') {
      if (v.trim().toLowerCase() === LEGGERA_SPENTA) return LEGGERA_SPENTA;
      return slugDelRouter(v) || null;
    }
    if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
    const out = {};
    if (slugDelRouter(v.model)) out.model = slugDelRouter(v.model);
    const r = typeof v.reasoning === 'string' ? v.reasoning.trim().toLowerCase() : '';
    if (LIVELLI_RAGIONAMENTO.includes(r)) out.reasoning = r;
    return Object.keys(out).length ? out : null;
  }

  // 'models.chat' → { radice, chiave, profilo }, o null se non è un campo di config/models che porta un modello.
  function campoDeiModelli(campo) {
    const s = String(campo == null ? '' : campo);
    const i = s.indexOf('.');
    const radice = i < 0 ? s : s.slice(0, i);
    const chiave = i < 0 ? '' : s.slice(i + 1);
    if (!Object.prototype.hasOwnProperty.call(RADICI_DEI_MODELLI, radice) || !CHIAVE_DEI_MODELLI_RE.test(chiave)) return null;
    return { radice, chiave, profilo: RADICI_DEI_MODELLI[radice] };
  }

  global.SN_POLITICA_MODELLI = {
    DEFAULT_EXCLUDED_PROVIDERS,
    normalizeProviderName,
    isProviderExcluded,
    matchesProviderBase,
    PRODUCER_ONLY_MODELS,
    IMAGE_MODEL_PRODUCERS,
    imageProducerRule,
    producerOnlyRule,
    servedPolicyViolation,
    hostPolicyViolation,
    zdrCatalogFrom,
    isZdrHost,
    ritenzioneZeroRichiesta,
    hostSenzaRitenzione,
    giudizioCambioModello,
    NARROW_MODEL_PRODUCERS,
    narrowModelRule,
    PRODUCER_DIRECT_PROVIDERS,
    OPEN_WEIGHT_MODEL_FAMILIES,
    CLOSED_VARIANTS_OF_OPEN_FAMILIES,
    idDiCatalogo,
    apertoNelCatalogo,
    registraCatalogoPesi,
    registraCaricatoreCatalogo,
    aggiornaCatalogoPesi,
    isOpenWeightsModelId,
    isOpenWeightsEntry,
    creditsAllowModel,
    creditsAllowModelLetto,
    creditsUsageViolation,
    CATALOGHI_DEI_CREDITI,
    creditiAmmettonoChiamata,
    LIVELLI_RAGIONAMENTO,
    ORDINI_FORNITORI,
    QUALITA_IMMAGINI,
    LEGGERA_SPENTA,
    RADICI_DEI_MODELLI,
    CHIAVE_DEI_MODELLI_RE,
    slugDelRouter,
    catenaDi,
    valoreLeggero,
    campoDeiModelli,
    FUNZIONI_DEI_MODELLI,
    funzioneDeiModelliNota,
  };

})(typeof globalThis !== 'undefined' ? globalThis : self);
