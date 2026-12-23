// Gestione → Impostazioni predefinite → «Modelli predefiniti» (pagina admin-defaults fino a #1414): la config condivisa
// (registry, modelli per azione, chiavi predefinite) che arriva a TUTTI. Il main rifiuta i non admin (DEFAULTS_GET/UPDATE)
// e le regole Firestore sono la garanzia forte; le chiavi vere non arrivano qui, solo `apiKeysPresent`.

(function () {
  'use strict';

  const { MSG } = window.SN_MSG;
  const I18n = window.SN_I18N;
  const Storage = window.SN_STORAGE;
  const ModelChain = window.SN_MODEL_CHAIN;

  let modelChains = {};
  // Catene lette che la griglia non mostra: il salvataggio riscrive la mappa intera, e senza
  // queste cancellerebbe la scelta di una funzione spostata in Gestione prima che lì la si salvi (#465).
  let hiddenModels = {};

  // Cataloghi per provider, recuperati dal MAIN con le chiavi predefinite: questa pagina non
  // vede mai le chiavi. `null` = non ancora caricato.
  const providerModelCache = { openrouter: null };

  // Il tetto delle risposte per famiglia di funzioni (#1097.3): famiglia → campo.
  const CAMPI_LUNGHEZZA = [['conversazioni', 'lunghezzaConversazioni'], ['testi', 'lunghezzaTesti'], ['brevi', 'lunghezzaBrevi']];

  function $(id) { return document.getElementById(id); }

  // La lista dei soprannomi per i menu delle catene: in Gestione `nicknames-list` è dei Modelli di supporto.
  const NICKNAMES = 'nicknames-list-predefiniti';
  function leggiSoprannomi() {
    const dl = $(NICKNAMES);
    return dl ? Array.from(dl.options).map((o) => ({ value: o.value, label: o.label && o.label !== o.value ? o.label : '' })) : [];
  }

  // Id della datalist (combobox) associata a un provider.
  function datalistIdFor(provider) {
    return `models-list-${provider}`;
  }

  // Le <datalist> per-provider sono l'unica sorgente di verità: il combobox non le duplica.
  function readProviderOptions(provider) {
    const dl = $(datalistIdFor(provider));
    if (!dl) return [];
    return Array.from(dl.options).map((o) => ({
      value: o.value,
      label: o.label && o.label !== o.value ? o.label : '',
    }));
  }

  function populateDatalist(provider, items) {
    const dl = $(datalistIdFor(provider));
    if (!dl) return;
    dl.innerHTML = '';
    const seen = new Set();
    for (const it of items || []) {
      const id = typeof it === 'string' ? it : it.id;
      if (!id || seen.has(id)) continue;
      seen.add(id);
      const opt = document.createElement('option');
      opt.value = id;
      if (it && it.label) opt.label = it.label;
      dl.appendChild(opt);
    }
    if (window.SN_COMBOBOX) window.SN_COMBOBOX.opzioniArrivate();
  }

  // Silenzioso: in caso di errore il campo resta un input libero.
  async function ensureProviderModels(provider) {
    if (providerModelCache[provider]) return;
    try {
      const res = await chrome.runtime.sendMessage({ type: MSG.DEFAULT_MODELS_LIST, provider });
      if (res?.ok && Array.isArray(res.items) && res.items.length) {
        providerModelCache[provider] = res.items;
        populateDatalist(provider, res.items);
      }
    } catch (_) { /* lista non disponibile: il campo resta libero */ }
  }

  // Il valore corrente compare subito; il catalogo completo poi lo rimpiazza.
  function seedDatalistsFromRegistry(registry) {
    const byProv = { openrouter: [] };
    for (const nick of Object.keys(registry || {})) {
      const s = entryToSingle(registry[nick]);
      if (s.model && byProv[s.provider]) byProv[s.provider].push(s.model);
    }
    if (!providerModelCache.openrouter) populateDatalist('openrouter', byProv.openrouter);
  }

  function fillStaticText() {
    $('denied-msg').textContent = I18n.t('admin_defaults_denied');
    $('intro').textContent = I18n.t('admin_defaults_intro');
    $('h-keys').textContent = I18n.t('admin_defaults_keys');
    $('keys-desc').textContent = I18n.t('admin_defaults_keys_desc');
    $('apiKeySafebrowse-desc').textContent = I18n.t('admin_defaults_safebrowse_key_desc');
    $('h-model-registry').textContent = I18n.t('options_h_model_registry');
    $('model-registry-desc').textContent = I18n.t('options_model_registry_desc');
    $('h-models').textContent = I18n.t('options_models');
    $('models-desc').textContent = I18n.t('options_models_desc');
    $('addModelRow').textContent = I18n.t('options_model_add');
    $('providerSortLabel').textContent = I18n.t('admin_defaults_sort_general');
    $('providerSortDesc').textContent = I18n.t('admin_defaults_sort_general_desc');
    riempiSceltaGenerale();
    $('h-excluded').textContent = I18n.t('admin_defaults_excluded');
    $('excluded-desc').textContent = I18n.t('admin_defaults_excluded_desc');
    $('addExcludedRow').textContent = I18n.t('admin_defaults_excluded_add');
    $('saveBtn').textContent = I18n.t('admin_defaults_save');
    $('h-delicate').textContent = I18n.t('admin_defaults_delicate');
    $('delicate-desc').textContent = I18n.t('admin_defaults_delicate_desc');
    $('h-contesto').textContent = I18n.t('admin_defaults_contesto');
    $('contesto-desc').textContent = I18n.t('admin_defaults_contesto_desc');
    $('l-contesto-giorni').textContent = I18n.t('admin_defaults_contesto_giorni');
    $('l-contesto-token').textContent = I18n.t('admin_defaults_contesto_token');
    $('l-contesto-soglia').textContent = I18n.t('admin_defaults_contesto_soglia');
    $('l-contesto-esito').textContent = I18n.t('admin_defaults_contesto_esito');
    $('l-contesto-budget').textContent = I18n.t('admin_defaults_contesto_budget');
    $('l-contesto-memoria').textContent = I18n.t('admin_defaults_contesto_memoria');
    $('l-contesto-indice').textContent = I18n.t('admin_defaults_contesto_indice');
    $('l-contesto-cache').textContent = I18n.t('admin_defaults_contesto_cache');
    $('contestoCache5m').textContent = I18n.t('admin_defaults_contesto_cache_5m');
    $('contestoCache1h').textContent = I18n.t('admin_defaults_contesto_cache_1h');
    $('contestoCacheDiSerie').textContent = I18n.t('admin_defaults_contesto_cache_codice');
    $('h-lunghezza').textContent = I18n.t('admin_defaults_lunghezza');
    $('lunghezza-desc').textContent = I18n.t('admin_defaults_lunghezza_desc');
    for (const [f] of CAMPI_LUNGHEZZA) $(`l-lunghezza-${f}`).textContent = I18n.t(`admin_defaults_lunghezza_${f}`);
    $('h-corsia').textContent = I18n.t('admin_defaults_corsia');
    $('l-corsia-soglia').textContent = I18n.t('admin_defaults_corsia_soglia');
    $('l-corsia-soglia').title = I18n.t('admin_defaults_corsia_soglia_hint');
    $('corsiaSoglia').title = I18n.t('admin_defaults_corsia_soglia_hint');
  }

  function keyStateText(present) {
    return present ? I18n.t('admin_defaults_key_present') : I18n.t('admin_defaults_key_absent');
  }

  // Registry: ogni modello ha UN solo provider e la stringa concreta per chiamarlo.
  function entryToSingle(entry) {
    const e = entry || {};
    if (e.provider && e.model) return { provider: e.provider, model: e.model };
    if (e.openrouter) return { provider: 'openrouter', model: e.openrouter };
    return { provider: 'openrouter', model: '' };
  }

  // Fonte di verità SN_CONST; 'auto' = nessun override (valore assente nella voce salvata).
  const REASONING_LEVELS = (window.SN_CONST && window.SN_CONST.REASONING_LEVELS)
    || ['auto', 'off', 'low', 'medium', 'high'];

  function normReasoning(v) {
    if (window.SN_CONST && window.SN_CONST.normalizeReasoning) {
      return window.SN_CONST.normalizeReasoning(v);
    }
    const s = String(v == null ? '' : v).toLowerCase().trim();
    return s && s !== 'auto' && REASONING_LEVELS.includes(s) ? s : null;
  }

  function ricontrollaAvvisi() {
    for (const row of $('modelRegistryList').querySelectorAll('.sn-model-row:not(.sn-model-row-head)')) avvisaProduttore(row);
    if (modelChains) ModelChain.ricontrolla(modelChains);
    // Una riga del registro cambiata o tolta può essere il sostituto aperto di qualche funzione.
    renderOpenWeightsImpact();
  }

  const PROVIDER_SORTS = (window.SN_CONST && window.SN_CONST.PROVIDER_SORTS)
    || ['auto', 'throughput', 'latency', 'price'];

  // Le misure del «Prova» stanno con chi le ha prese (la config condivisa è di
  // tutti), per nickname, nello stesso posto delle Opzioni: sono la stessa cosa.
  let misureProva = {};

  async function ricordaMisura(nickname, esito) {
    if (!nickname) return;
    misureProva = { ...misureProva, [nickname]: esito };
    try {
      await chrome.runtime.sendMessage({
        type: MSG.UPDATE_SETTINGS,
        settings: { defaultModelTests: misureProva },
      });
    } catch (_) {}
  }

  // Con che modello, ragionamento, ordinamento e qualità la riga chiamerebbe adesso:
  // «Automatico» rimanda alla scelta generale, che sta su questa stessa pagina.
  function configurazioneRiga(row) {
    const val = (sel) => { const el = row.querySelector(sel); return el ? el.value : ''; };
    const model = val('.sn-model-id').trim();
    return {
      model,
      reasoning: normReasoning(val('.sn-model-reason')),
      sort: window.SN_CONST.ordinamentoEffettivo(val('.sn-model-sort'), $('providerSort').value),
      quality: window.SN_CONST.dichiarazioniPerModello(row._entry, model).quality,
    };
  }

  function mostraMisura(row) {
    const statusEl = row.querySelector('.sn-model-row-status');
    if (!statusEl) return;
    const misura = row._misura;
    if (!window.SN_CONST.misuraValePer(misura, configurazioneRiga(row))) {
      statusEl.textContent = I18n.t('options_model_untested');
      return;
    }
    const giorno = giornoMisura(misura.at);
    statusEl.textContent = I18n.t('options_test_result', misura.ttftMs ?? '—', misura.tokensPerSec ?? '—') + giorno;
  }

  // Il giorno solo se non è oggi: numeri di settimane fa messi accanto a quelli
  // appena presi si leggerebbero allo stesso modo.
  function giornoMisura(at) {
    const d = at ? new Date(at) : null;
    if (!d || Number.isNaN(d.getTime())) return '';
    if (d.toDateString() === new Date().toDateString()) return '';
    return ` · ${d.toLocaleDateString()}`;
  }

  function rinfrescaMisure() {
    for (const row of $('modelRegistryList').querySelectorAll('.sn-model-row:not(.sn-model-row-head)')) {
      mostraMisura(row);
    }
  }

  function normSort(v) {
    if (window.SN_CONST && window.SN_CONST.normalizeProviderSort) {
      return window.SN_CONST.normalizeProviderSort(v);
    }
    const s = String(v == null ? '' : v).toLowerCase().trim();
    return s && s !== 'auto' && PROVIDER_SORTS.includes(s) ? s : null;
  }

  function makeModelRow(nick, entry) {
    const row = document.createElement('div');
    row.className = 'sn-model-row sn-model-row-reason';
    const single = entryToSingle(entry);
    row.dataset.label = (entry && entry.label) || '';
    row._entry = { ...(entry || {}) };

    const nickIn = document.createElement('input');
    nickIn.type = 'text';
    nickIn.placeholder = I18n.t('options_model_nickname');
    nickIn.value = nick || '';
    nickIn.className = 'sn-model-nick';

    const provSel = document.createElement('select');
    provSel.className = 'sn-model-provider';
    [['openrouter', 'OpenRouter']].forEach(([val, label]) => {
      const opt = document.createElement('option');
      opt.value = val; opt.textContent = label;
      provSel.appendChild(opt);
    });
    provSel.value = single.provider;

    // Combobox custom (stile Filo, non il popup nativo): filtra digitando e accetta anche un id
    // fuori lista. Il wrapper è position:relative per ancorare .sn-select-pop.
    const idWrap = document.createElement('div');
    idWrap.className = 'sn-model-id-wrap';
    const idIn = document.createElement('input');
    idIn.type = 'text';
    idIn.placeholder = I18n.t('options_model_id');
    idIn.setAttribute('autocomplete', 'off');
    idIn.value = single.model;
    idIn.className = 'sn-model-id';
    idWrap.appendChild(idIn);
    idIn.addEventListener('focus', () => ensureProviderModels(provSel.value));
    if (window.SN_COMBOBOX) {
      window.SN_COMBOBOX.attach(idWrap, idIn, {
        readOptions: () => readProviderOptions(provSel.value),
      });
    }

    provSel.addEventListener('change', () => {
      ensureProviderModels(provSel.value);
    });

    // Livello di reasoning per QUESTO modello (#369). Select nativa, come i controlli fratelli.
    const reasonSel = document.createElement('select');
    reasonSel.className = 'sn-model-reason';
    reasonSel.title = I18n.t('admin_defaults_reasoning_desc');
    for (const lvl of REASONING_LEVELS) {
      const opt = document.createElement('option');
      opt.value = lvl;
      opt.textContent = I18n.t('reasoning_' + lvl);
      reasonSel.appendChild(opt);
    }
    reasonSel.value = normReasoning(entry && entry.reasoning) || 'auto';

    // Con che criterio OpenRouter sceglie l'host per QUESTO modello: gemello del
    // select del reasoning, perché sono le due manopole della velocità.
    const sortSel = document.createElement('select');
    sortSel.className = 'sn-model-sort';
    sortSel.title = I18n.t('admin_defaults_sort_desc');
    for (const val of PROVIDER_SORTS) {
      const opt = document.createElement('option');
      opt.value = val;
      opt.textContent = I18n.t('provider_sort_' + val);
      sortSel.appendChild(opt);
    }
    sortSel.value = normSort(entry && entry.sort) || 'auto';

    const del = document.createElement('button');
    del.type = 'button';
    del.className = 'sn-btn sn-btn-secondary';
    del.textContent = I18n.t('options_model_remove');
    del.addEventListener('click', () => { row.remove(); ricontrollaAvvisi(); segnalaModifica(); });
    for (const el of [nickIn, idIn]) el.addEventListener('change', ricontrollaAvvisi);

    const test = document.createElement('button');
    test.type = 'button';
    test.className = 'sn-btn sn-btn-secondary';
    test.textContent = I18n.t('options_model_test');
    test.addEventListener('click', () => runRowTest(nickIn, provSel, idIn, row, test));

    const status = document.createElement('div');
    status.className = 'sn-model-row-status';

    // Perché una riga non è stata salvata: qui, accanto alla riga, e non in un
    // avviso generico che non dice quale.
    const msg = document.createElement('div');
    msg.className = 'sn-model-row-msg';

    const warn = document.createElement('div');
    warn.className = 'sn-model-row-warn';
    warn.setAttribute('role', 'status');
    warn.hidden = true;

    row.appendChild(nickIn);
    row.appendChild(provSel);
    row.appendChild(idWrap);
    row.appendChild(reasonSel);
    row.appendChild(sortSel);
    row.appendChild(del);
    row.appendChild(test);
    row.appendChild(status);
    const nota = document.createElement('div');
    nota.className = 'sn-model-row-nota';
    nota.hidden = true;

    row.appendChild(msg);
    row.appendChild(warn);
    row.appendChild(nota);
    idIn.addEventListener('input', () => avvisaProduttore(row));
    avvisaProduttore(row);
    for (const [el, evento] of [[idIn, 'input'], [reasonSel, 'change']]) el.addEventListener(evento, () => notaRagionaSempre(row));
    notaRagionaSempre(row);

    // Una misura parla della configurazione con cui è stata presa: toccare la
    // riga la rimette in discussione subito, non al prossimo caricamento.
    row._misura = misureProva[nick] || null;
    for (const [el, evento] of [[nickIn, 'input'], [idIn, 'input'], [reasonSel, 'change'], [sortSel, 'change']]) {
      el.addEventListener(evento, () => {
        if (el === nickIn) row._misura = misureProva[nickIn.value.trim()] || null;
        mostraMisura(row);
      });
    }
    mostraMisura(row);
    return row;
  }

  // I modelli che hanno rifiutato il ragionamento spento (#3445): li dice il main insieme alle stime.
  let ragionaSempre = [];
  function notaRagionaSempre(row) {
    const c = configurazioneRiga(row);
    window.SN_RAGIONA_SEMPRE?.aggiorna(row.querySelector('.sn-model-row-nota'), c.model, c.reasoning, ragionaSempre);
  }

  async function runRowTest(nickIn, provSel, idIn, row, btn) {
    const statusEl = row.querySelector('.sn-model-row-status');
    const nickname = nickIn.value.trim();
    const provider = provSel.value;
    const modelId = idIn.value.trim();
    if (!modelId) {
      statusEl.textContent = I18n.t('options_model_no_id');
      return;
    }
    statusEl.textContent = `${provider} · ${modelId} — ${I18n.t('options_test_running')}`;
    btn.disabled = true;
    try {
      // Testa la riga così com'è scritta, scelta generale compresa e anche
      // prima del salvataggio: è la configurazione a cui la misura viene poi
      // attribuita. Il nickname viaggia solo come informazione di contorno.
      const conf = configurazioneRiga(row);
      const res = await chrome.runtime.sendMessage({
        type: MSG.TEST_DEFAULT_MODEL,
        nickname,
        provider,
        model: modelId,
        reasoning: conf.reasoning || '',
        sort: conf.sort || '',
        quality: conf.quality || '',
      });
      if (!res?.ok) {
        statusEl.textContent = `${provider} · ${modelId} — ${I18n.t('options_test_failed', res?.error || '—')}`;
      } else {
        row._misura = {
          ttftMs: res.ttftMs ?? null,
          tokensPerSec: res.tokensPerSec ?? null,
          at: new Date().toISOString(),
          ...conf,
        };
        mostraMisura(row);
        ricordaMisura(nickname, row._misura);
      }
    } catch (e) {
      statusEl.textContent = I18n.t('options_test_failed', e?.message || String(e));
    } finally {
      btn.disabled = false;
    }
  }

  function renderModelRegistry(registry) {
    const host = $('modelRegistryList');
    host.innerHTML = '';
    const head = document.createElement('div');
    head.className = 'sn-model-row sn-model-row-head sn-model-row-reason';
    [
      I18n.t('options_model_nickname'),
      I18n.t('options_model_provider'),
      I18n.t('options_model_id'),
      I18n.t('admin_defaults_reasoning'),
      I18n.t('admin_defaults_sort'),
      '', '',
    ].forEach((label) => {
      const c = document.createElement('div'); c.textContent = label; head.appendChild(c);
    });
    host.appendChild(head);

    const entries = Object.entries(registry || {});
    if (!entries.length) {
      host.appendChild(makeModelRow('', {}));
    } else {
      for (const [nick, e] of entries) host.appendChild(makeModelRow(nick, e));
    }
    populateNicknames(registry);
  }

  // Una riga scartata (soprannome mancante o già usato) non sparisce in
  // silenzio: torna a chi salva, che la segnala e non annuncia un salvataggio
  // intero. Stessa regola della pagina Opzioni.
  function collectModelRegistry() {
    const host = $('modelRegistryList');
    const out = {};
    const missingNickRows = [];
    const dupRows = [];
    for (const row of host.querySelectorAll('.sn-model-row:not(.sn-model-row-head)')) {
      const nick = row.querySelector('.sn-model-nick').value.trim();
      const provider = row.querySelector('.sn-model-provider').value;
      const model = row.querySelector('.sn-model-id').value.trim();
      const label = (row.dataset.label || '').trim();
      const reasonEl = row.querySelector('.sn-model-reason');
      const reasoning = normReasoning(reasonEl && reasonEl.value);
      const sortEl = row.querySelector('.sn-model-sort');
      const sort = normSort(sortEl && sortEl.value);
      if (!nick && !model) continue;
      if (!nick) { missingNickRows.push(row); continue; }
      if (out[nick]) { dupRows.push({ row, nick }); continue; }
      const entry = { provider, model };
      if (label) entry.label = label;
      // Il livello si salva solo se diverso da 'auto': «auto» non deve gonfiare il doc condiviso.
      if (reasoning) entry.reasoning = reasoning;
      if (sort) entry.sort = sort;
      // Ciò che la voce dichiara del modello resta solo se il modello è ancora quello.
      Object.assign(entry, window.SN_CONST.dichiarazioniPerModello(row._entry, model));
      out[nick] = entry;
    }
    return { registry: out, missingNickRows, dupRows };
  }

  // Evidenzia le righe che il salvataggio ha scartato e ripulisce le altre.
  function markRegistryRowIssues(missingNickRows, dupRows) {
    const host = $('modelRegistryList');
    for (const row of host.querySelectorAll('.sn-model-row:not(.sn-model-row-head)')) {
      row.classList.remove('sn-row-invalid');
      row.querySelector('.sn-model-nick').classList.remove('sn-input-invalid');
      const msg = row.querySelector('.sn-model-row-msg');
      if (msg) msg.textContent = '';
    }
    for (const row of missingNickRows || []) {
      row.classList.add('sn-row-invalid');
      row.querySelector('.sn-model-nick').classList.add('sn-input-invalid');
      const msg = row.querySelector('.sn-model-row-msg');
      if (msg) msg.textContent = I18n.t('options_model_nickname_required');
    }
    for (const { row, nick } of dupRows || []) {
      row.classList.add('sn-row-invalid');
      row.querySelector('.sn-model-nick').classList.add('sn-input-invalid');
      const msg = row.querySelector('.sn-model-row-msg');
      if (msg) msg.textContent = I18n.t('options_model_nickname_duplicate', nick);
    }
  }

  function populateNicknames(registry) {
    const dl = $(NICKNAMES);
    dl.innerHTML = '';
    for (const nick of Object.keys(registry || {})) {
      const opt = document.createElement('option');
      opt.value = nick;
      const entry = registry[nick] || {};
      if (entry.label) opt.label = entry.label;
      dl.appendChild(opt);
    }
  }

  // Fornitori esclusi: la lista, il catalogo e i loro avvisi stanno in managePredefinitiEsclusi.js.
  const {
    ensureProviderCatalog, renderExcluded, collectExcluded, aggiungiAlSalvataggio, avvisaProduttore,
    makeExcludedRow, addMissingExcluded, renderExcludedDrift,
  } = window.SN_PREDEF_ESCLUSI.crea({
    segnalaModifica,
    // Ogni cambio della lista passa di qui: anche chi ha servito la segue, sullo schermo prima del salvataggio.
    ricontrollaAvvisi: () => { ricontrollaAvvisi(); servito.renderServito(); },
  });
  // Chi ha servito le ultime richieste dei crediti (#542): sta in managePredefinitiServito.js.
  const servito = window.SN_PREDEF_SERVITO.crea({ segnalaModifica, makeExcludedRow, collectExcluded, renderExcludedDrift });

  // Modelli per azione: stesso editor a segmenti della pagina Opzioni.
  function renderModelsGrid(models) {
    modelChains = ModelChain.renderGrid($('modelsGrid'), {
      models: models || {},
      getRegistry: () => collectModelRegistry().registry,
      readOptions: leggiSoprannomi,
      // Qui si decidono anche i fornitori esclusi: l'avviso li legge dalla pagina, non da quelli in vigore.
      avvisoDi: (action, ref) => ModelChain.avvisoHostAudio(action, ref, collectModelRegistry().registry[ref], collectExcluded()),
      costoDi: costoModello,
      // Mentre si scrive il segmento è a metà: l'avviso segue solo i valori confermati.
      onChange: (scrivendo) => { if (!scrivendo) renderOpenWeightsImpact(); },
      cellaInPiu: (action, chain) => window.SN_PREDEFINITI_LEGGERO?.cella(action, {
        slugs: slugsDelRegistro, costoDi: costoModello,
        primoDi: () => String(chain.getValue() || '').split(',')[0].trim(),
      }),
    });
    hiddenModels = Object.fromEntries(Object.entries(models || {})
      .filter(([action, chain]) => !(action in modelChains) && typeof chain === 'string'));
    // Tasto destro sulla funzione: chi l'ha cambiata e «Torna a prima» (#3180). I campi tengono il menu del testo.
    for (const [action, chain] of Object.entries(modelChains)) {
      chain.el.parentElement.addEventListener('contextmenu', (e) => {
        const C = window.SN_PREDEFINITI_CAMBI;
        if (!C || e.target.closest('input, textarea, select, .mg-leggera')) return;
        e.preventDefault();
        C.apri(e, `models.${action}`, (v) => { chain.imposta(typeof v === 'string' ? v : ''); renderOpenWeightsImpact(); });
      });
    }
    renderOpenWeightsImpact();
  }

  // Il costo di un uso accanto a ogni modello (#819), come nelle Opzioni. Senza avviso: qui si decide il predefinito,
  // che è proprio il metro dell'avviso. Chi paga lo decide il main come per l'avviso sotto la catena: i crediti.
  let stimaCtx = null;
  async function caricaStime() {
    let ctx = null;
    try {
      const r = await chrome.runtime.sendMessage({ type: MSG.STIMA_COSTO_MODELLI, perPredefiniti: true });
      if (r && r.ok && r.contesto) ctx = r.contesto;
      if (r && Array.isArray(r.ragionaSempre)) ragionaSempre = r.ragionaSempre.map(String);
    } catch (_) { ctx = null; }
    for (const row of $('modelRegistryList').querySelectorAll('.sn-model-row:not(.sn-model-row-head)')) notaRagionaSempre(row);
    stimaCtx = { ...(ctx || { modo: 'crediti', listino: null, registro: {} }), predefiniti: {} };
    if (modelChains) ModelChain.aggiornaCosti(modelChains);
    window.SN_PREDEFINITI_LEGGERO?.aggiornaStime();
  }
  // Il profilo leggero vuole slug OpenRouter veri: quelli dei modelli del registro.
  function slugsDelRegistro() {
    const out = [];
    for (const e of Object.values(collectModelRegistry().registry || {})) {
      const m = e && (e.provider === 'openrouter' || !e.provider) && typeof e.model === 'string' ? e.model : '';
      if (window.SN_PROFILO_LEGGERO?.slug(m)) out.push(m);
    }
    return [...new Set(out)].sort();
  }
  function costoModello(action, ref) {
    const S = window.SN_STIMA_COSTO;
    if (!S || !ref) return null;
    if (!stimaCtx) return { breve: '…', testo: 'Sto leggendo il listino di OpenRouter.' };
    return S.valuta(action, ref, collectModelRegistry().registry, stimaCtx);
  }

  function collectModels() {
    return { ...hiddenModels, ...ModelChain.collect(modelChains) };
  }

  // I modelli come la pagina li mostrava appena letti: il salvataggio scrive solo le righe cambiate SULLO SCHERMO da
  // allora, sopra quelle rilette dal server. Un cambio del manutentore (#3180) non torna indietro da una pagina vecchia,
  // e un valore che la pagina non sa mostrare intero (modello e ragionamento della leggera) resta com'è.
  const RADICI_TOCCATE = ['models', 'modelRegistry', 'profiloLeggero'];
  let mostrati = null;
  const copia = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));
  function ordinato(v) {
    if (Array.isArray(v)) return v.map(ordinato);
    if (v && typeof v === 'object') return Object.fromEntries(Object.keys(v).sort().map((k) => [k, ordinato(v[k])]));
    return v;
  }
  const confronto = (v) => (v === undefined || v === null || v === '' ? '' : JSON.stringify(ordinato(v)));
  function sulloSchermo() {
    return { models: collectModels(), modelRegistry: collectModelRegistry().registry, profiloLeggero: window.SN_PREDEFINITI_LEGGERO?.collect() || {} };
  }
  function segnaMostrati(valori = sulloSchermo()) {
    mostrati = Object.fromEntries(RADICI_TOCCATE.map((r) => [r, copia(valori[r]) || {}]));
  }
  function soloToccate(pagina, prima, fresche) {
    const out = { ...(fresche || {}) };
    for (const k of new Set([...Object.keys(pagina || {}), ...Object.keys(prima || {})])) {
      if (confronto(pagina && pagina[k]) === confronto(prima && prima[k])) continue;
      if (pagina && Object.prototype.hasOwnProperty.call(pagina, k)) out[k] = pagina[k];
      else delete out[k];
    }
    return out;
  }
  async function conSoloToccate(config) {
    if (!mostrati) return config;
    let fresche = null;
    try {
      const r = await chrome.runtime.sendMessage({ type: MSG.DEFAULTS_GET });
      if (r && r.ok && r.config) fresche = r.config;
    } catch (_) {}
    // Senza i modelli di adesso la pagina non sa cosa è cambiato altrove: non li riscrive alla cieca.
    if (!fresche) throw new Error('non riesco a rileggere i modelli di adesso, quindi non ho salvato niente. Riprova fra poco');
    const out = { ...config };
    for (const r of RADICI_TOCCATE) {
      if (out[r] !== undefined && fresche[r] && typeof fresche[r] === 'object') out[r] = soloToccate(out[r], mostrati[r], fresche[r]);
    }
    return out;
  }
  // «Torna a prima» ha già scritto sul server: la riga rimessa dalla pagina non conta come toccata.
  window.SN_PREDEFINITI_LETTI = {
    segna(campo) {
      const [radice, chiave] = [String(campo).split('.')[0], String(campo).split('.').slice(1).join('.')];
      if (!mostrati || !mostrati[radice] || !chiave) return;
      const ora = sulloSchermo()[radice] || {};
      if (Object.prototype.hasOwnProperty.call(ora, chiave)) mostrati[radice][chiave] = copia(ora[chiave]);
      else delete mostrati[radice][chiave];
    },
  };

  // Cosa trova chi accende «Solo modelli a pesi aperti» con la config com'è sulla pagina, non salvata: lo stesso calcolo
  // delle Opzioni sulle sole funzioni della griglia (#465). È un avviso, il salvataggio resta libero (#833).
  function renderOpenWeightsImpact() {
    const host = $('openWeightsImpact');
    const C = window.SN_CONST;
    if (!host) return;
    const models = ModelChain.collect(modelChains);
    // Senza nessun modello scelto non c'è niente da dire: «partono già da modelli aperti» sarebbe falso.
    const conModello = Object.values(models).some((v) => String(v || '').trim());
    if (!C || typeof C.openWeightsImpact !== 'function' || !conModello) { host.hidden = true; return; }
    const impact = C.openWeightsImpact(models, collectModelRegistry().registry);
    const riga = (testo, cls) => {
      const p = document.createElement('p');
      p.textContent = testo;
      if (cls) p.className = cls;
      return p;
    };
    host.replaceChildren();
    if (!impact.unavailable.length && !impact.substituted.length) {
      host.className = 'sn-muted sn-ow-impact';
      host.appendChild(riga(I18n.t('admin_defaults_open_weights_all_open')));
      host.hidden = false;
      return;
    }
    host.className = 'sn-info-box sn-ow-impact';
    const titolo = document.createElement('div');
    titolo.className = 'sn-info-box-title';
    titolo.textContent = I18n.t('admin_defaults_open_weights_title');
    host.appendChild(titolo);
    if (impact.unavailable.length) {
      const nomi = impact.unavailable.map((u) => ModelChain.etichetta(u.action));
      host.appendChild(riga(I18n.t('options_open_weights_unavailable', nomi.join(', ')), 'sn-ow-stop'));
    }
    const perModello = new Map();
    for (const s of impact.substituted) {
      if (!perModello.has(s.to)) perModello.set(s.to, []);
      perModello.get(s.to).push(ModelChain.etichetta(s.action));
    }
    for (const [to, nomi] of perModello) host.appendChild(riga(I18n.t('admin_defaults_open_weights_to', to, nomi.join(', '))));
    if (!impact.unavailable.length) host.appendChild(riga(I18n.t('admin_defaults_open_weights_none_stop')));
    host.hidden = false;
  }

  // ── Pagine delicate (#1004) ─────────────────────────────────────────────────
  let delicateCaricate = {};
  let delicateDiSerie = {};
  const righeSiti = (testo) => [...new Set(String(testo || '').split(/[\n,]+/)
    .map((x) => x.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '').replace(/^www\./, ''))
    .filter(Boolean))];
  function renderDelicate(elenco, diSerie) {
    delicateCaricate = elenco || {};
    delicateDiSerie = diSerie || {};
    const box = $('delicateLists');
    box.textContent = '';
    for (const k of [...new Set([...Object.keys(delicateDiSerie), ...Object.keys(delicateCaricate)])]) {
      const id = `delicate-${k}`;
      const label = document.createElement('label');
      label.htmlFor = id;
      label.style.marginTop = '12px';
      const nome = I18n.t(`admin_defaults_delicate_${k}`);
      label.textContent = nome && !nome.startsWith('admin_defaults_') ? nome : k;
      const ta = document.createElement('textarea');
      ta.id = id;
      ta.dataset.categoria = k;
      ta.spellcheck = false;
      ta.rows = 6;
      ta.style.width = '100%';
      ta.value = (delicateCaricate[k] || []).join('\n');
      box.append(label, ta);
    }
  }
  // Le categorie da salvare: tutte quelle che non sono come nel codice. null = niente di cambiato.
  function collectDelicate() {
    const ora = {};
    for (const ta of $('delicateLists').querySelectorAll('textarea[data-categoria]')) ora[ta.dataset.categoria] = righeSiti(ta.value);
    const uguali = (a, b) => JSON.stringify(a || []) === JSON.stringify(b || []);
    if (Object.keys(ora).every((k) => uguali(ora[k], delicateCaricate[k]))) return null;
    const out = {};
    for (const [k, v] of Object.entries(ora)) if (!uguali(v, delicateDiSerie[k])) out[k] = v;
    return out;
  }

  // ── Quanto ricorda la chat (#868) ───────────────────────────────────────────
  let contestoCaricato = {};
  function renderContesto(salvato, diSerie) {
    contestoCaricato = salvato || {};
    for (const k of window.SN_FILO_CONTESTO.NUMERI_DEI_TETTI) {
      const id = window.SN_FILO_CONTESTO.campoDelTetto(k);
      $(id).value = contestoCaricato[k] != null ? String(contestoCaricato[k]) : '';
      $(id).placeholder = diSerie && diSerie[k] != null ? String(diSerie[k]) : '';
    }
    $('contestoCache').value = contestoCaricato.cache === '5m' || contestoCaricato.cache === '1h' ? contestoCaricato.cache : '';
    $('contestoSoglia').oninput = stimaSoglia;
    $('contestoBudget').oninput = stimaBudget;
    $('contestoEsito').oninput = stimaBudget;
    $('contestoMemoria').oninput = stimaMemoria;
    $('contestoIndice').oninput = stimaMemoria;
    stimaSoglia();
    stimaBudget();
    stimaMemoria();
    const serie = diSerie && diSerie.cache === '5m' ? 'admin_defaults_contesto_cache_5m' : 'admin_defaults_contesto_cache_1h';
    $('contestoCacheDiSerie').textContent = I18n.t('admin_defaults_contesto_cache_serie', I18n.t(serie));
  }
  // Accanto alla soglia di compattazione, la sua stima: costo al mese e attesa, coi prezzi di adesso (filo_design.txt).
  const stimaSoglia = window.SN_FILO_CONTESTO.stimatoreSoglia({
    campo: () => $('contestoSoglia'), uscita: () => $('contestoSogliaStima'),
    chiedi: (soglia) => chrome.runtime.sendMessage({ type: MSG.FILO_STIMA_SOGLIA, soglia }),
  });
  const stimaBudget = window.SN_FILO_CONTESTO.stimatoreBudget({
    trova: $, chiedi: (q) => chrome.runtime.sendMessage({ type: MSG.FILO_STIMA_SOGLIA, ...q }),
  });
  const stimaMemoria = window.SN_FILO_CONTESTO.stimatoreMemoria({
    trova: $, chiedi: (q) => chrome.runtime.sendMessage({ type: MSG.FILO_STIMA_SOGLIA, ...q }),
  });
  window.SN_FILO_CONTESTO.limitiAiCampi($);
  // Un campo vuoto non si salva: segue il codice. null = niente di cambiato.
  function collectContesto() {
    const ora = {};
    for (const k of window.SN_FILO_CONTESTO.NUMERI_DEI_TETTI) {
      const v = $(window.SN_FILO_CONTESTO.campoDelTetto(k)).value.trim();
      if (v !== '' && Number.isFinite(Number(v))) ora[k] = Number(v);
    }
    if ($('contestoCache').value) ora.cache = $('contestoCache').value;
    return JSON.stringify(ora) === JSON.stringify(contestoCaricato) ? null : ora;
  }

  // ── Quanto può essere lunga una risposta (#1097.3) ─────────────────────────
  let lunghezzaCaricata = {};
  function renderLunghezza(salvato, diSerie) {
    lunghezzaCaricata = salvato || {};
    for (const [f, id] of CAMPI_LUNGHEZZA) {
      $(id).value = lunghezzaCaricata[f] != null ? String(lunghezzaCaricata[f]) : '';
      $(id).placeholder = diSerie && diSerie[f] != null ? String(diSerie[f]) : '';
    }
  }
  // Un campo vuoto non si salva: segue il codice. null = niente di cambiato.
  function collectLunghezza() {
    const ora = {};
    for (const [f, id] of CAMPI_LUNGHEZZA) {
      const v = $(id).value.trim();
      if (v !== '' && Number.isFinite(Number(v))) ora[f] = Number(v);
    }
    return JSON.stringify(ora) === JSON.stringify(lunghezzaCaricata) ? null : ora;
  }

  // ── La soglia della corsia veloce (#3178): salvata fra 0,5 e 1, nel campo in percento ──
  let corsiaCaricata = {};
  const percento = (v) => (v != null && Number.isFinite(Number(v)) ? String(Math.round(Number(v) * 100)) : '');
  function renderCorsia(salvato, diSerie) {
    corsiaCaricata = salvato || {};
    $('corsiaSoglia').value = percento(corsiaCaricata.soglia);
    $('corsiaSoglia').placeholder = percento(diSerie && diSerie.soglia);
  }
  // Vuoto: vale quella di partenza del modello. Un numero fuori dai limiti non si salva. null = niente di cambiato.
  function collectCorsia() {
    const CV = window.SN_CORSIA_VELOCE;
    const soglia = CV ? CV.sogliaIn($('corsiaSoglia').value) : null;
    const ora = soglia != null ? { soglia } : {};
    return JSON.stringify(ora) === JSON.stringify(corsiaCaricata) ? null : ora;
  }

  // ── Load / Save ─────────────────────────────────────────────────────────────
  // Le voci della scelta generale sono le stesse delle righe, meno «Automatico»:
  // a livello generale «automatico» vuol dire lasciar scegliere il router.
  function riempiSceltaGenerale() {
    const sel = $('providerSort');
    sel.innerHTML = '';
    for (const val of PROVIDER_SORTS) {
      const opt = document.createElement('option');
      opt.value = val;
      opt.textContent = val === 'auto'
        ? I18n.t('provider_sort_general_auto')
        : I18n.t('provider_sort_' + val);
      sel.appendChild(opt);
    }
  }

  function applyStatoChiavi(cfg) {
    const present = cfg.apiKeysPresent || {};
    $('apiKey-state').textContent = `(${keyStateText(present.openrouter)})`;
    $('apiKeyTavily-state').textContent = `(${keyStateText(present.tavily)})`;
    $('apiKeySafebrowse-state').textContent = `(${keyStateText(cfg.safeBrowsingKeyPresent)})`;
  }

  function applyConfig(cfg) {
    applyStatoChiavi(cfg);
    renderModelRegistry(cfg.modelRegistry || {});
    window.SN_PREDEFINITI_LEGGERO?.carica(cfg.profiloLeggero);
    renderModelsGrid(cfg.models || {});
    segnaMostrati();
    caricaStime();
    // Lista EFFETTIVA (codice ⊕ override remoto): è quella che l'app applica, ed
    // è quella che il salvataggio riscrive per intero.
    renderExcluded(cfg.excludedProviders || [], cfg.excludedProviderReasons || []);
    renderDelicate(cfg.sitiDelicati, cfg.sitiDelicatiDiSerie);
    renderContesto(cfg.contestoFilo, cfg.contestoFiloDiSerie);
    renderLunghezza(cfg.lunghezzaRisposte, cfg.lunghezzaRisposteDiSerie);
    renderCorsia(cfg.corsiaVeloce, cfg.corsiaVeloceDiSerie);
    ensureProviderCatalog();
    $('providerSort').value = normSort(cfg.providerSort) || 'auto';
    // Combobox modelli: semina con gli id già nel registry (compaiono subito),
    // poi carica i cataloghi completi in background (non blocca il render).
    seedDatalistsFromRegistry(cfg.modelRegistry || {});
    ensureProviderModels('openrouter');
    // Le righe nascono prima che la scelta generale sia in pagina, e senza di
    // quella non sanno a cosa rimanda l'«Automatico» della loro misura.
    rinfrescaMisure();
  }

  async function load() {
    fillStaticText();
    try {
      const settings = await Storage.getSettings();
      window.SN_PAGE_BOOTSTRAP.applyTheme(settings.theme);
      misureProva = settings.defaultModelTests || {};
    } catch (_) {}

    let res;
    try {
      res = await chrome.runtime.sendMessage({ type: MSG.DEFAULTS_GET });
    } catch (e) {
      res = { ok: false, error: e?.message || String(e) };
    }
    if (!res || !res.ok) {
      $('sec-denied').hidden = false;
      $('editor').hidden = true;
      return;
    }
    $('sec-denied').hidden = true;
    $('editor').hidden = false;
    applyConfig(res.config || {});
    servito.caricaServito();
    window.SN_PREDEFINITI_CAMBI?.carica();
  }

  // La conferma parla dell'ULTIMO salvataggio: appena qualcosa sullo schermo non
  // è più ciò che è partito agli utenti, lo dice invece di lasciar credere di sì.
  function segnalaModifica() {
    // Una modifica fatta mentre il salvataggio viaggia non è partita con lui:
    // la ricorda, e a risposta arrivata la pagina lo dice invece di annunciare
    // un salvataggio che quella modifica non contiene.
    if (save._inCorso) { save._modificatoDurante = true; return; }
    const status = $('saveStatus');
    if (save._avviso) save._avviso.annulla();
    status.classList.remove('sn-error');
    status.textContent = I18n.t('admin_defaults_unsaved');
  }

  async function save() {
    const status = $('saveStatus');
    const btn = $('saveBtn');
    btn.disabled = true;
    save._inCorso = true;
    save._modificatoDurante = false;
    status.classList.remove('sn-error');
    status.textContent = I18n.t('admin_defaults_saving');

    // Per le chiavi: invia solo i campi non vuoti (vuoto = "non toccare").
    const apiKeys = {};
    const or = $('apiKey').value.trim();
    const tav = $('apiKeyTavily').value.trim();
    if (or) apiKeys.openrouter = or;
    if (tav) apiKeys.tavily = tav;

    const { registry, missingNickRows, dupRows } = collectModelRegistry();
    const config = {
      modelRegistry: registry,
      models: collectModels(),
      providerSort: normSort($('providerSort').value) || '',
    };
    const profiloLeggero = window.SN_PREDEFINITI_LEGGERO ? window.SN_PREDEFINITI_LEGGERO.collect() : undefined;
    if (profiloLeggero !== undefined) config.profiloLeggero = profiloLeggero;
    aggiungiAlSalvataggio(config);
    const delicate = collectDelicate();
    if (delicate) config.sitiDelicati = delicate;
    const contesto = collectContesto();
    if (contesto) config.contestoFilo = contesto;
    const lunghezza = collectLunghezza();
    if (lunghezza) config.lunghezzaRisposte = lunghezza;
    const corsia = collectCorsia();
    if (corsia) config.corsiaVeloce = corsia;
    if (Object.keys(apiKeys).length) config.apiKeys = apiKeys;
    const gsb = $('apiKeySafebrowse').value.trim();
    if (gsb) config.safeBrowsingKey = gsb;

    try {
      const schermo = copia({ models: config.models, modelRegistry: config.modelRegistry, profiloLeggero: config.profiloLeggero || {} });
      const inviata = await conSoloToccate(config);
      const res = await chrome.runtime.sendMessage({ type: MSG.DEFAULTS_UPDATE, config: inviata });
      if (!res || !res.ok) throw new Error(res?.error || 'errore sconosciuto');
      segnaMostrati(schermo);
      // I campi chiave si svuotano dopo il salvataggio; lo stato «configurata» torna dal main.
      $('apiKey').value = '';
      $('apiKeyTavily').value = '';
      $('apiKeySafebrowse').value = '';
      // Ridisegnare la pagina dalla risposta cancella quello che non è dentro
      // la risposta: la scelta fatta mentre il salvataggio viaggiava e le righe
      // che il salvataggio ha scartato. In quei due casi resta lo schermo.
      const scartate = missingNickRows.length + dupRows.length;
      if (save._modificatoDurante || scartate) {
        applyStatoChiavi(res.config || {});
      } else {
        applyConfig(res.config || {});
      }
      markRegistryRowIssues(missingNickRows, dupRows);
      if (save._modificatoDurante) {
        status.textContent = I18n.t('admin_defaults_unsaved');
      } else if (scartate) {
        status.classList.add('sn-error');
        status.textContent = I18n.t('admin_defaults_saved_partial');
      } else {
        status.textContent = I18n.t('admin_defaults_saved');
      }
    } catch (e) {
      status.classList.add('sn-error');
      status.textContent = I18n.t('admin_defaults_save_fail', e?.message || String(e));
    } finally {
      btn.disabled = false;
      save._inCorso = false;
      save._avviso = window.SN_AVVISI.aTempo(status, 4000, () => { status.textContent = ''; status.classList.remove('sn-error'); });
    }
  }

  // Si legge quando la scheda si mostra, e di nuovo solo dopo una porta chiusa (l'accesso può essere arrivato nel
  // frattempo): una seconda lettura riscriverebbe le modifiche non ancora salvate.
  let letta = false;
  function aMostra() {
    // Chi ha servito si rilegge a ogni ritorno sulla scheda: non tocca le modifiche, e le richieste nuove arrivano.
    if (letta && $('sec-denied').hidden) { if (!$('editor').hidden) servito.caricaServito(); return; }
    letta = true;
    load().catch((e) => { letta = false; console.error('[manage/predefiniti] lettura fallita', e); });
  }
  const mostrata = () => !!document.querySelector('.mg-tab[data-tab="predefiniti"].mg-tab--active');
  document.addEventListener('mg-scheda', (e) => { if (e.detail && e.detail.tab === 'predefiniti') aMostra(); });
  if (window.filo && window.filo.onBroadcast) {
    window.filo.onBroadcast((m) => { if (m && m.type === (MSG.AUTH_CHANGED || 'auth_changed') && mostrata()) aMostra(); });
  }

  document.addEventListener('DOMContentLoaded', () => {
    if (mostrata()) aMostra();
    // Una regola sola per tutta la pagina, campi di oggi e righe aggiunte dopo:
    // ciò che cambia sullo schermo spegne la conferma dell'ultimo salvataggio.
    for (const evento of ['input', 'change']) {
      $('editor').addEventListener(evento, segnalaModifica);
    }
    $('addModelRow').addEventListener('click', () => {
      $('modelRegistryList').appendChild(makeModelRow('', {}));
      segnalaModifica();
    });
    $('addExcludedRow').addEventListener('click', () => {
      const row = makeExcludedRow('');
      $('excludedList').appendChild(row);
      row.querySelector('.sn-excluded-name').focus();
      segnalaModifica();
    });
    $('excludedDriftFix').addEventListener('click', () => { addMissingExcluded(); segnalaModifica(); });
    $('servitoStato').addEventListener('contextmenu', (e) => servito.menuServito(e, null));
    $('providerSort').addEventListener('change', rinfrescaMisure);
    $('saveBtn').addEventListener('click', save);
  });
})();
