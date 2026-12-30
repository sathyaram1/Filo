// Modelli di supporto di Gestione (Automazioni, #1110, #634): gli slot dei giudici e del sanitizzatore, la chiave
// OpenRouter dei giudici e il registro dei loro nickname, letti e scritti dal main. Tocca il DOM solo dentro
// init(pagina), che manage.js chiama. Prove: tests/manage-support-models-judges.spec.mjs.

(function () {
  'use strict';

  function init(pagina) {
    const {
      sendToMain,
    } = pagina;
    const SPESA = window.SN_MANAGE_MODELLI_SPESA.init({ sendToMain });

    // ── Sezione "Modelli di supporto" (DD1) ──────────────────────────────────
    // Slot → editor a segmenti (buildChain del modelChainEditor).
    // Caricato pigro: viene inizializzato la prima volta che l'utente clicca la tab.
    // I nomi (mai l'id grezzo) vengono dal modulo condiviso: gli stessi della chat dell'owner.
    const SM_SLOT_LABELS = window.SN_MODEL_USAGE.NOMI_SLOT;
    const SM_SLOTS = Object.keys(SM_SLOT_LABELS);
    let smChains = {};        // slot → { getValue }
    // Nickname del registro condiviso (Modelli predefiniti): il server dei giudici
    // lo unisce al loro, quindi valgono anche qui. Arrivano col GET.
    let smSharedNicknames = [];
    // Registro con cui l'app risolve gli slot spostati (#465): arriva col GET.
    let smAppRegistry = {};
    // Slot spostati mai impostati → catena mostrata: se al salvataggio è ancora quella non si scrive (#465).
    let smUnsetShown = {};
    // La catena mostrata di ogni slot: si salva solo quella toccata, così un cambio del manutentore a pagina aperta resta (#3226).
    let smMostrati = {};
    let smLoaded  = false;    // true dopo il primo caricamento riuscito
    let smLoading = false;    // guard anti-doppio-caricamento

    const mgSmLoading = document.getElementById('mgSmLoading');
    const mgSmDenied  = document.getElementById('mgSmDenied');
    const mgSmEditor  = document.getElementById('mgSmEditor');
    const mgSmSaveBtn = document.getElementById('mgSmSaveBtn');
    const mgSmStatus  = document.getElementById('mgSmStatus');
    const mgSmKeyInput     = document.getElementById('mgSmKeyOpenrouter');
    const mgSmKeyState     = document.getElementById('mgSmKeyOpenrouterState');
    const mgSmRegistryList = document.getElementById('mgSmRegistryList');
    const mgSmRegistryAdd  = document.getElementById('mgSmRegistryAdd');

    // I nickname che i giudici possono usare: registro giudici + predefiniti condivisi. Va
    // richiamata dopo ogni modifica al registro.
    function populateSmNicknames() {
      const dl = document.getElementById('nicknames-list');
      if (!dl) return;
      dl.innerHTML = '';
      const seen = new Set();
      const addNick = (nick, label) => {
        const name = String(nick || '').trim();
        if (!name || seen.has(name)) return;
        seen.add(name);
        const opt = document.createElement('option');
        opt.value = name;
        if (label) opt.label = label;
        dl.appendChild(opt);
      };
      // Registro dedicato ai giudici: compaiono per primi.
      const judgeReg = collectJudgeRegistry();
      for (const nick of Object.keys(judgeReg)) addNick(nick, judgeReg[nick].label);
      // 2. Registro condiviso (Modelli predefiniti).
      for (const n of smSharedNicknames) addNick(n && n.nick, n && n.label);
      const shared = (window.SN_CONST && window.SN_CONST.DEFAULT_MODEL_REGISTRY) || {};
      for (const nick of Object.keys(shared)) addNick(nick, (shared[nick] || {}).label);
    }

    // Catalogo OpenRouter del campo «Modello OpenRouter», dal main come in Modelli predefiniti (#465):
    // finché non arriva la tendina propone i modelli già scritti; se non arriva, il campo resta libero.
    let smCatalog = null;
    let smCatalogPending = null;
    function ensureSmCatalog() {
      if (smCatalog || smCatalogPending) return smCatalogPending;
      const type = (window.SN_MSG && window.SN_MSG.MSG && window.SN_MSG.MSG.DEFAULT_MODELS_LIST) || 'default_models_list';
      smCatalogPending = Promise.resolve()
        .then(() => sendToMain({ type, provider: 'openrouter' }))
        .then((r) => {
          if (!(r && r.ok && Array.isArray(r.items) && r.items.length)) return;
          smCatalog = r.items;
          if (window.SN_COMBOBOX) window.SN_COMBOBOX.opzioniArrivate();
        })
        .catch(() => {})
        .finally(() => { smCatalogPending = null; });
      return smCatalogPending;
    }

    // `self`: il campo che chiede; senza catalogo il suo testo a metà non è un modello da proporre.
    function readSmModelOptions(self) {
      const out = [];
      const seen = new Set();
      const add = (id, label) => {
        const v = String(id || '').trim();
        if (!v || seen.has(v)) return;
        seen.add(v);
        out.push({ value: v, label: label && label !== v ? String(label) : '' });
      };
      if (smCatalog) for (const it of smCatalog) add(it && it.id, it && it.label);
      else if (mgSmRegistryList) for (const el of mgSmRegistryList.querySelectorAll('.sn-model-id')) { if (el !== self) add(el.value, ''); }
      return out;
    }

    // ── Registro modelli dei giudici (nickname → modello OpenRouter) ───────────
    // Una riga = nickname + stringa modello OpenRouter + rimuovi. Provider implicito
    // OpenRouter (il backend dei giudici è OpenRouter-only).
    function makeRegistryRow(nick, entry) {
      const e = entry || {};
      const row = document.createElement('div');
      row.className = 'sn-model-row mg-sm-reg-row';
      row.dataset.label = (e.label || '');

      const nickIn = document.createElement('input');
      nickIn.type = 'text';
      nickIn.className = 'sn-model-nick';
      nickIn.placeholder = 'nickname (es. giudice-veloce)';
      nickIn.value = nick || '';

      const modelIn = document.createElement('input');
      modelIn.type = 'text';
      modelIn.className = 'sn-model-id';
      modelIn.setAttribute('autocomplete', 'off');
      modelIn.placeholder = 'modello OpenRouter (es. deepseek/deepseek-v4-pro)';
      modelIn.value = e.model || '';
      const modelWrap = document.createElement('div');
      modelWrap.className = 'sn-model-id-wrap';
      modelWrap.appendChild(modelIn);
      modelIn.addEventListener('focus', () => { ensureSmCatalog(); });
      if (window.SN_COMBOBOX) {
        window.SN_COMBOBOX.attach(modelWrap, modelIn, {
          readOptions: () => readSmModelOptions(modelIn),
          onPick: () => populateSmNicknames(),
        });
      }

      const del = document.createElement('button');
      del.type = 'button';
      del.className = 'sn-btn sn-btn-secondary';
      del.textContent = 'Rimuovi';
      del.addEventListener('click', () => { row.remove(); populateSmNicknames(); });

      const warn = document.createElement('div');
      warn.className = 'sn-model-row-warn';
      warn.setAttribute('role', 'status');
      warn.hidden = true;

      // Aggiornare nickname o modello ridisegna i suggerimenti dei selettori
      // (un nickname compare tra i suggerimenti solo quando ha anche un modello).
      nickIn.addEventListener('input', () => populateSmNicknames());
      modelIn.addEventListener('input', () => { populateSmNicknames(); avvisaProduttoreGiudice(row); });

      row.appendChild(nickIn);
      row.appendChild(modelWrap);
      row.appendChild(del);
      row.appendChild(warn);
      avvisaProduttoreGiudice(row);
      return row;
    }

    // I giudici girano sul server con la lista di esclusione del codice, la stessa di build qui (un test del server le
    // confronta): un modello il cui produttore resta fra gli host lo si dice sulla riga (#1059).
    function avvisaProduttoreGiudice(row) {
      const warn = row.querySelector('.sn-model-row-warn');
      const C = window.SN_CONST;
      if (!warn || !C || typeof C.unexcludedProducer !== 'function') return;
      const nome = C.unexcludedProducer(row.querySelector('.sn-model-id').value.trim(), C.DEFAULT_EXCLUDED_PROVIDERS);
      warn.textContent = nome
        ? `${nome} produce questo modello e i giudici non lo escludono come fornitore: le richieste possono arrivare a lui.`
        : '';
      warn.hidden = !nome;
    }

    function renderJudgeRegistry(registry) {
      if (!mgSmRegistryList) return;
      mgSmRegistryList.innerHTML = '';
      const head = document.createElement('div');
      head.className = 'sn-model-row sn-model-row-head mg-sm-reg-row';
      ['Nickname', 'Modello OpenRouter', ''].forEach((label) => {
        const c = document.createElement('div'); c.textContent = label; head.appendChild(c);
      });
      mgSmRegistryList.appendChild(head);

      const entries = Object.entries(registry || {});
      if (!entries.length) {
        mgSmRegistryList.appendChild(makeRegistryRow('', {}));
      } else {
        for (const [nick, e] of entries) mgSmRegistryList.appendChild(makeRegistryRow(nick, e));
      }
    }

    function collectJudgeRegistry() {
      const out = {};
      if (!mgSmRegistryList) return out;
      for (const row of mgSmRegistryList.querySelectorAll('.sn-model-row:not(.sn-model-row-head)')) {
        const nick = row.querySelector('.sn-model-nick').value.trim();
        const model = row.querySelector('.sn-model-id').value.trim();
        const label = (row.dataset.label || '').trim();
        if (!nick || !model) continue;
        if (out[nick]) continue;
        const entry = { provider: 'openrouter', model };
        if (label) entry.label = label;
        out[nick] = entry;
      }
      return out;
    }

    function appSlotAction(slot) {
      const pairs = (window.SN_MODEL_USAGE && window.SN_MODEL_USAGE.ownerActions && window.SN_MODEL_USAGE.ownerActions()) || [];
      const hit = pairs.find((p) => p.slot === slot);
      return hit ? hit.action : '';
    }

    // Lo stesso registro della risoluzione nell'app: quello in uso lì con sopra quello dei giudici.
    function appSlotRegistry() {
      return { ...smAppRegistry, ...collectJudgeRegistry() };
    }

    function appSlotCtx(action) {
      const MC = window.SN_MODEL_CHAIN;
      return {
        validate: MC.makeValidator ? MC.makeValidator(action, appSlotRegistry) : undefined,
        isKnown: MC.makeKnownCheck ? MC.makeKnownCheck(appSlotRegistry) : undefined,
        readOptions: () => {
          const out = [];
          const seen = new Set();
          for (const reg of [collectJudgeRegistry(), smAppRegistry]) {
            for (const [nick, e] of Object.entries(reg || {})) {
              if (seen.has(nick)) continue;
              seen.add(nick);
              const label = e && e.label && e.label !== nick ? String(e.label) : '';
              out.push({ value: nick, label });
            }
          }
          return out;
        },
      };
    }

    // Rende gli editor a segmenti per tutti gli slot, usando SN_MODEL_CHAIN.buildChain.
    // Ogni chain è attaccata al div #mgSmChain-<slot>.
    function renderSmSlots(models) {
      const ModelChain = window.SN_MODEL_CHAIN;
      if (!ModelChain) return;
      smChains = {};
      smUnsetShown = {};
      smMostrati = {};
      const unset = Array.isArray(models.movedUnset) ? models.movedUnset : [];
      for (const slot of SM_SLOTS) {
        const host = document.getElementById(`mgSmChain-${slot}`);
        if (!host) continue;
        const slotEl = host.closest('.mg-sm-slot');
        const labelEl = slotEl && slotEl.querySelector('label');
        if (labelEl && SM_SLOT_LABELS[slot]) labelEl.textContent = SM_SLOT_LABELS[slot];
        host.innerHTML = '';
        // Gli slot dei giudici non corrispondono a un'azione: accettano qualunque nickname.
        // Quelli spostati dall'app (#465) hanno i controlli e i suggerimenti che avevano nelle Opzioni.
        const action = appSlotAction(slot);
        const chain = ModelChain.buildChain(models[slot] || '', null, action ? appSlotCtx(action) : {});
        host.appendChild(chain.el);
        smChains[slot] = chain;
        smMostrati[slot] = chain.getValue();
        if (unset.includes(slot)) smUnsetShown[slot] = chain.getValue();
      }
    }

    // Tasto destro su uno slot: chi l'ha cambiato, quando e perché, e «Torna a prima» (#3226, come #3180), solo sugli slot
    // che il server segue nel registro. Il menu dei campi di testo resta quello del testo. Agganciato una volta: le catene
    // si ridisegnano, il riquadro no. Una voce del registro dei giudici vince su quella condivisa con lo stesso nome.
    const vociCondivise = (chain) => {
      const dedicate = collectJudgeRegistry();
      return String(chain.getValue() || '').split(',').map((x) => x.trim()).filter((x) => x && !Object.prototype.hasOwnProperty.call(dedicate, x));
    };
    for (const slot of SM_SLOTS) {
      const slotEl = document.querySelector(`.mg-sm-slot[data-slot="${slot}"]`);
      if (!slotEl) continue;
      slotEl.addEventListener('contextmenu', (e) => {
        const C = window.SN_PREDEFINITI_CAMBI;
        if (!C || !smChains[slot] || e.target.closest('input, textarea, select')) return;
        e.preventDefault();
        C.apri(e, `supportModels.${slot}`, (v) => {
          const valore = typeof v === 'string' ? v : '';
          smChains[slot].imposta(valore);
          smMostrati[slot] = smChains[slot].getValue();
        }, [], vociCondivise(smChains[slot]));
      });
    }

    function setSmStatus(text, kind) {
      mgSmStatus.textContent = text || '';
      mgSmStatus.className = 'mg-sm-status' + (kind ? ` mg-${kind}` : '');
    }

    // La chiave vera non lascia mai il main: dal GET arriva solo il booleano.
    function applyJudgeKeyState(models) {
      if (!mgSmKeyState) return;
      const present = !!(models && models.openrouterKeyPresent);
      mgSmKeyState.textContent = present ? '(configurata)' : '(non configurata)';
    }

    async function loadSupportModels() {
      if (smLoading) return;
      smLoading = true;
      SPESA.carica(); // insieme agli slot, non dopo: nessuno dei due aspetta l'altro
      mgSmLoading.hidden = false;
      mgSmDenied.hidden  = true;
      mgSmEditor.hidden  = true;

      try {
        const r = await sendToMain({ type: 'support_models_get' });
        if (!r || r.ok === false) {
          mgSmLoading.hidden = true;
          mgSmDenied.hidden  = false;
          return;
        }
        renderSupportModelsEditor(r.models || {});
        smLoaded = true;
      } catch (e) {
        mgSmLoading.hidden = true;
        mgSmDenied.hidden  = false;
        console.error('[manage] errore caricamento modelli di supporto:', e);
      } finally {
        smLoading = false;
      }
    }

    function rileggiModelliRifiutati() {
      if (!smLoaded && !smLoading && mgSmDenied && !mgSmDenied.hidden) loadSupportModels();
    }

    // Render dell'editor (chiave + registro giudici + nickname + slot) e reveal.
    // Estratta da loadSupportModels così i test possono esercitarla senza il canale.
    function renderSupportModelsEditor(models) {
      if (models && Array.isArray(models.sharedNicknames)) smSharedNicknames = models.sharedNicknames;
      if (models && models.appRegistry && typeof models.appRegistry === 'object') smAppRegistry = models.appRegistry;
      ensureSmCatalog();
      applyJudgeKeyState(models || {});
      renderJudgeRegistry((models || {}).judgeRegistry || {});
      populateSmNicknames();
      renderSmSlots(models || {});
      mgSmLoading.hidden = true;
      mgSmDenied.hidden  = true;
      mgSmEditor.hidden  = false;
    }

    async function saveSupportModels() {
      if (!smLoaded) return;
      const models = {};
      const sullaPagina = {};
      for (const slot of SM_SLOTS) {
        const value = smChains[slot] ? smChains[slot].getValue() : '';
        sullaPagina[slot] = value;
        if (slot in smUnsetShown && value === smUnsetShown[slot]) continue;
        if (slot in smMostrati && value === smMostrati[slot]) continue;
        models[slot] = value;
      }
      const judgeRegistry = collectJudgeRegistry();
      const openrouterKey = mgSmKeyInput ? mgSmKeyInput.value.trim() : '';
      mgSmSaveBtn.disabled = true;
      setSmStatus('Salvataggio…', '');
      try {
        const r = await sendToMain({ type: 'support_models_update', models, judgeRegistry, openrouterKey });
        if (!r || r.ok === false) throw new Error((r && r.error) || 'aggiornamento rifiutato');
        // Ricarica i valori salvati (confirma round-trip Firestore).
        if (mgSmKeyInput) mgSmKeyInput.value = ''; // non riteniamo la chiave in pagina
        applyJudgeKeyState(r.models || {});
        if (r.models && Array.isArray(r.models.sharedNicknames)) smSharedNicknames = r.models.sharedNicknames;
        if (r.models && r.models.appRegistry && typeof r.models.appRegistry === 'object') smAppRegistry = r.models.appRegistry;
        renderJudgeRegistry((r.models || {}).judgeRegistry || judgeRegistry);
        populateSmNicknames();
        renderSmSlots(r.models || sullaPagina);
        setSmStatus('Salvato.', 'ok');
      } catch (e) {
        setSmStatus(e.message || 'Errore nel salvataggio', 'err');
      } finally {
        mgSmSaveBtn.disabled = false;
        window.SN_AVVISI.aTempo(mgSmStatus, 4000, () => setSmStatus('', ''));
      }
    }

    // Uno slot cambiato dalla chat a pagina aperta (#2249): si riscrive solo quello, e solo se qui non lo sta toccando nessuno.
    async function rileggiSlot() {
      if (!smLoaded) return;
      let r = null;
      try { r = await sendToMain({ type: 'support_models_get' }); } catch (_) { /* resta quello che c'è */ }
      if (!r || r.ok === false || !r.models || mgSmSaveBtn?.disabled) return;
      const unset = Array.isArray(r.models.movedUnset) ? r.models.movedUnset : [];
      for (const [slot, chain] of Object.entries(smChains)) {
        const scritto = [...chain.el.querySelectorAll('.sn-chain-input')].map((x) => x.value.trim()).filter(Boolean).join(', ');
        const nuovo = String(r.models[slot] || '').split(',').map((x) => x.trim()).filter(Boolean).join(', ');
        if (scritto !== smMostrati[slot] || nuovo === smMostrati[slot]) continue;
        chain.imposta(nuovo);
        smMostrati[slot] = chain.getValue();
        if (unset.includes(slot)) smUnsetShown[slot] = smMostrati[slot]; else delete smUnsetShown[slot];
      }
    }
    if (window.filo?.onBroadcast) {
      window.filo.onBroadcast((m) => { if (m && m.type === 'gestione_cambiata' && m.scheda === 'automation') rileggiSlot(); });
    }

    if (mgSmSaveBtn) mgSmSaveBtn.addEventListener('click', saveSupportModels);
    if (mgSmRegistryAdd) mgSmRegistryAdd.addEventListener('click', () => {
      if (mgSmRegistryList) mgSmRegistryList.appendChild(makeRegistryRow('', {}));
    });

    // Caricamento pigro: la prima volta che si mostra "Automazioni", che li ospita (#1110).
    document.addEventListener('mg-scheda', (e) => {
      if (e.detail.tab !== 'automation') return;
      if (!smLoaded && !smLoading) loadSupportModels();
      else SPESA.carica(); // la spesa cambia da sola: si rilegge a ogni apertura
    });

    window.__mgTest.loadSupportModels = loadSupportModels;
    window.__mgTest.getSmChains = () => smChains;
    window.__mgTest.getSmSlots = () => SM_SLOTS;
    // Render diretto con dati finti: i test non hanno né sessione admin né Firestore.
    window.__mgTest.renderSupportModelsEditor = (models) => { renderSupportModelsEditor(models); smLoaded = true; };
    window.__mgTest.collectJudgeRegistry = collectJudgeRegistry;

    return {
      rileggiModelliRifiutati,
    };
  }

  window.SN_MANAGE_MODELLI = { init };
})();
