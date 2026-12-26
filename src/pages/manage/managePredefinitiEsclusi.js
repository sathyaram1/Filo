// Gestione → «Modelli predefiniti», la lista dei fornitori esclusi (politica sui modelli, #421/#518/#541): righe, catalogo
// dello smistatore, avvisi. La crea managePredefiniti.js con `SN_PREDEF_ESCLUSI.crea(...)`; non salva da sé.
// Prove: tests/admin-defaults-editor.spec.mjs.

(function () {
  'use strict';

  // La lista salvata qui SOSTITUISCE per intero quella scritta nel codice
  // (defaultsStore.get): è voluto, l'owner deve poterla svuotare o riscrivere,
  // ma un'esclusione aggiunta al codice non arriva dove questa lista esiste già.
  // Perciò la pagina confronta le due e lo dice.
  function crea({ segnalaModifica, ricontrollaAvvisi }) {
    const { MSG } = window.SN_MSG;
    const I18n = window.SN_I18N;
    const $ = (id) => document.getElementById(id);

    // Fornitori che lo smistatore conosce ([{ name, slug }]); null finché non
    // arrivano o se non arrivano: allora un nome non si può controllare.
    let providerCatalog = null;

    async function ensureProviderCatalog() {
      if (providerCatalog) return;
      try {
        const res = await chrome.runtime.sendMessage({ type: MSG.DEFAULT_PROVIDERS_LIST });
        if (res?.ok && Array.isArray(res.items) && res.items.length) {
          providerCatalog = res.items;
          for (const row of $('excludedList').querySelectorAll('.sn-excluded-row')) checkExcludedName(row);
          renderExcludedDrift();
        }
      } catch (_) { /* senza catalogo il campo resta libero e non si segnala niente */ }
    }

    function readCatalogOptions() {
      return (providerCatalog || []).map((p) => ({ value: p.name, label: '' }));
    }

    // Un nome che non copre nessun fornitore del catalogo non esclude niente: lo
    // si dice sulla riga, con la correzione più probabile a un click. Le voci di
    // serie no: alcune («Qwen») sono riserve volute, e le tiene una prova unit (#1354).
    function isDefaultExcludedName(name) {
      const C = window.SN_CONST;
      const k = C.normalizeProviderName(name);
      return (C.DEFAULT_EXCLUDED_PROVIDERS || []).some((d) => C.normalizeProviderName(d) === k);
    }

    function checkExcludedName(row) {
      const C = window.SN_CONST;
      const msg = row.querySelector('.sn-model-row-msg');
      const input = row.querySelector('.sn-excluded-name');
      msg.textContent = '';
      row.classList.remove('sn-row-invalid');
      input.classList.remove('sn-input-invalid');
      const name = input.value.trim();
      if (!name || !providerCatalog || !C || typeof C.providerCoversCatalog !== 'function') return;
      if (C.providerCoversCatalog(name, providerCatalog) || isDefaultExcludedName(name)) return;
      row.classList.add('sn-row-invalid');
      input.classList.add('sn-input-invalid');
      const text = document.createElement('span');
      text.textContent = I18n.t('admin_defaults_excluded_unknown');
      msg.appendChild(text);
      const guess = C.closestCatalogProvider(name, providerCatalog);
      if (guess) {
        const fix = document.createElement('button');
        fix.type = 'button';
        fix.className = 'sn-excluded-guess';
        fix.textContent = I18n.t('admin_defaults_excluded_guess', guess);
        fix.addEventListener('click', () => {
          input.value = guess;
          adoptDefaultReason(row);
          checkExcludedName(row);
          renderExcludedDrift();
        });
        msg.appendChild(fix);
      }
    }

    function makeExcludedRow(name, reason) {
      const r = reason || {};
      const row = document.createElement('div');
      row.className = 'sn-model-row sn-excluded-row';

      const wrap = document.createElement('div');
      wrap.className = 'sn-model-id-wrap';
      const input = document.createElement('input');
      input.type = 'text';
      input.className = 'sn-excluded-name';
      input.placeholder = I18n.t('admin_defaults_excluded_name');
      input.setAttribute('autocomplete', 'off');
      input.value = name || '';
      input.addEventListener('input', () => { checkExcludedName(row); renderExcludedDrift(); });
      wrap.appendChild(input);
      if (window.SN_COMBOBOX) {
        window.SN_COMBOBOX.attach(wrap, input, {
          readOptions: readCatalogOptions,
          onPick: () => { adoptDefaultReason(row); checkExcludedName(row); renderExcludedDrift(); },
        });
      }

      const kind = document.createElement('select');
      kind.className = 'sn-excluded-kind';
      for (const k of ['', ...((window.SN_CONST && window.SN_CONST.EXCLUDED_PROVIDER_KINDS) || [])]) {
        const opt = document.createElement('option');
        opt.value = k;
        opt.textContent = I18n.t('admin_defaults_excluded_kind_' + (k || 'none'));
        kind.appendChild(opt);
      }
      kind.value = r.kind || '';

      const note = document.createElement('input');
      note.type = 'text';
      note.className = 'sn-excluded-note';
      note.placeholder = I18n.t('admin_defaults_excluded_note');
      note.setAttribute('autocomplete', 'off');
      note.value = r.note || '';

      const del = document.createElement('button');
      del.type = 'button';
      del.className = 'sn-btn sn-btn-secondary';
      del.textContent = I18n.t('admin_defaults_excluded_remove');
      del.addEventListener('click', () => { row.remove(); renderExcludedDrift(); segnalaModifica(); });

      const msg = document.createElement('div');
      msg.className = 'sn-model-row-msg';

      row.append(wrap, kind, note, del, msg);
      checkExcludedName(row);
      return row;
    }

    function excludedHead() {
      const head = document.createElement('div');
      head.className = 'sn-model-row sn-model-row-head sn-excluded-head';
      for (const key of ['admin_defaults_excluded_name', 'admin_defaults_excluded_kind', 'admin_defaults_excluded_note', '']) {
        const c = document.createElement('div');
        c.textContent = key ? I18n.t(key) : '';
        head.appendChild(c);
      }
      return head;
    }

    // Com'era all'ultimo caricamento: serve a distinguere "non l'ho toccata" da
    // "l'ho svuotata", per i nomi e per i motivi separatamente.
    let loadedExcluded = [];
    let loadedReasons = '[]';
    let excludedLoaded = false;

    function renderExcluded(list, reasons) {
      const host = $('excludedList');
      host.innerHTML = '';
      host.appendChild(excludedHead());
      const byName = new Map((Array.isArray(reasons) ? reasons : [])
        .filter((r) => r && typeof r.name === 'string')
        .map((r) => [r.name.trim().toLowerCase(), r]));
      for (const name of (Array.isArray(list) ? list : [])) {
        if (typeof name !== 'string' || !name.trim()) continue;
        host.appendChild(makeExcludedRow(name.trim(), byName.get(name.trim().toLowerCase())));
      }
      loadedExcluded = collectExcluded();
      loadedReasons = JSON.stringify(collectExcludedReasons());
      excludedLoaded = true;
      renderExcludedDrift();
    }

    // La lista cambiata altrove (#2249): entrano ed escono solo i nomi cambiati, le righe scritte qui restano.
    function rileggiEsclusi(list, reasons) {
      const nuovi = (Array.isArray(list) ? list : []).filter((n) => typeof n === 'string' && n.trim()).map((n) => n.trim());
      const ha = (elenco, n) => elenco.some((x) => x.toLowerCase() === n.toLowerCase());
      if (JSON.stringify(nuovi) === JSON.stringify(loadedExcluded)) return;
      const bozza = {};
      aggiungiAlSalvataggio(bozza);
      if (!Object.keys(bozza).length) { renderExcluded(list, reasons); return; }
      for (const { row, name } of excludedRows()) if (ha(loadedExcluded, name) && !ha(nuovi, name)) row.remove();
      const inPagina = collectExcluded();
      for (const n of nuovi) {
        if (ha(loadedExcluded, n) || ha(inPagina, n)) continue;
        $('excludedList').appendChild(makeExcludedRow(n, (reasons || []).find((r) => r && r.name === n)));
      }
      loadedExcluded = nuovi;
      renderExcludedDrift();
    }

    // Righe con un nome, una per nome (le maiuscole non contano): la prima vince.
    function excludedRows() {
      const out = [];
      const seen = new Set();
      for (const row of $('excludedList').querySelectorAll('.sn-excluded-row')) {
        const v = row.querySelector('.sn-excluded-name').value.trim();
        if (!v) continue;
        const k = v.toLowerCase();
        if (seen.has(k)) continue;
        seen.add(k);
        out.push({ row, name: v });
      }
      return out;
    }

    function collectExcluded() {
      return excludedRows().map((x) => x.name);
    }

    function collectExcludedReasons() {
      return excludedRows().map(({ row, name }) => ({
        name,
        kind: row.querySelector('.sn-excluded-kind').value,
        note: row.querySelector('.sn-excluded-note').value.trim(),
      }));
    }

    // La lista si invia SOLO se l'owner l'ha toccata, [] compreso: salvarla sempre congelerebbe
    // nel doc quella letta dal codice, e un'esclusione aggiunta con un rilascio non arriverebbe.
    // I motivi stanno in un campo a parte e non decidono niente: viaggiano se sono cambiati, o insieme ai nomi.
    function aggiungiAlSalvataggio(config) {
      const excluded = collectExcluded();
      if (JSON.stringify(excluded) !== JSON.stringify(loadedExcluded)) {
        config.excludedProviders = excluded;
      }
      const reasons = collectExcludedReasons();
      if (config.excludedProviders || JSON.stringify(reasons) !== loadedReasons) {
        config.excludedProviderReasons = reasons;
      }
    }

    // Voci escluse dal codice che la lista in pagina non copre: se ce ne sono,
    // l'avviso le nomina e offre di rimetterle (un elenco senza il modo di
    // rimediare sarebbe solo una brutta notizia).
    function excludedMissingFromBuild() {
      const C = window.SN_CONST;
      if (!C || typeof C.missingExcludedProviders !== 'function') return [];
      return C.missingExcludedProviders(C.DEFAULT_EXCLUDED_PROVIDERS || [], collectExcluded(), providerCatalog);
    }

    // Un nome scelto dal catalogo che copre una voce del codice ne prende il motivo
    // di serie, se la riga non ne ha già uno: stessa regola dell'avviso sopra.
    function adoptDefaultReason(row) {
      const C = window.SN_CONST || {};
      const kind = row.querySelector('.sn-excluded-kind');
      const note = row.querySelector('.sn-excluded-note');
      if (kind.value || note.value.trim() || typeof C.missingExcludedProviders !== 'function') return;
      const name = row.querySelector('.sn-excluded-name').value.trim();
      const d = (C.DEFAULT_EXCLUDED_PROVIDER_REASONS || [])
        .find((r) => !C.missingExcludedProviders([r.name], [name], providerCatalog).length);
      if (!d) return;
      kind.value = d.kind || '';
      note.value = d.note || '';
    }

    // Un soprannome che porta a un modello il cui produttore questa lista lascia servire (#1059): lo si dice sulla
    // riga, mentre lo si imposta, col bottone che lo esclude. Prima che la lista sia in pagina non c'è niente da dire.
    function avvisaProduttore(row) {
      const warn = row.querySelector('.sn-model-row-warn');
      const C = window.SN_CONST;
      if (!warn || !C || typeof C.unexcludedProducer !== 'function') return;
      const model = row.querySelector('.sn-model-id').value.trim();
      const nome = excludedLoaded ? C.unexcludedProducer(model, collectExcluded(), providerCatalog) : '';
      if (warn.dataset.nome === nome) return;
      warn.dataset.nome = nome;
      warn.replaceChildren();
      warn.hidden = !nome;
      if (!nome) return;
      const text = document.createElement('span');
      text.textContent = I18n.t('admin_defaults_producer_not_excluded', nome);
      const fix = document.createElement('button');
      fix.type = 'button';
      fix.className = 'sn-excluded-guess';
      fix.textContent = I18n.t('admin_defaults_producer_exclude', nome);
      fix.addEventListener('click', () => escludiProduttore(nome));
      warn.append(text, fix);
    }

    function escludiProduttore(nome) {
      if (!collectExcluded().some((x) => x.toLowerCase() === nome.toLowerCase())) {
        $('excludedList').appendChild(makeExcludedRow(nome, { kind: 'producer', note: '' }));
        segnalaModifica();
      }
      renderExcludedDrift();
    }

    function renderExcludedDrift() {
      // Ogni cambio della lista passa di qui: l'avviso di voce e dettatura nella griglia la segue.
      ricontrollaAvvisi();
      const box = $('excludedDrift');
      if (!box) return;
      const missing = excludedMissingFromBuild();
      if (!missing.length) { box.hidden = true; return; }
      $('excludedDriftTitle').textContent = I18n.t('admin_defaults_excluded_drift_title');
      $('excludedDriftText').textContent = I18n.t('admin_defaults_excluded_drift', missing.join(', '));
      $('excludedDriftFix').textContent = I18n.t('admin_defaults_excluded_drift_fix');
      box.hidden = false;
    }

    function addMissingExcluded() {
      const C = window.SN_CONST || {};
      const reasons = typeof C.excludedProviderReasons === 'function'
        ? C.excludedProviderReasons(excludedMissingFromBuild(), [], C.DEFAULT_EXCLUDED_PROVIDER_REASONS)
        : excludedMissingFromBuild().map((name) => ({ name }));
      const host = $('excludedList');
      for (const r of reasons) host.appendChild(makeExcludedRow(r.name, r));
      renderExcludedDrift();
    }

    return {
      ensureProviderCatalog, renderExcluded, rileggiEsclusi, collectExcluded, aggiungiAlSalvataggio, avvisaProduttore,
      makeExcludedRow, addMissingExcluded, renderExcludedDrift,
    };
  }

  window.SN_PREDEF_ESCLUSI = { crea };
})();
