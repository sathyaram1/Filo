// Gestione → «Modelli predefiniti», i campi che non sono modelli: pagine delicate, quanto ricorda la chat, lunghezza
// delle risposte, corsia veloce. Li crea managePredefiniti.js con `SN_PREDEF_CAMPI.crea()`; non salva da sé.
// Prove: tests/admin-defaults-editor.spec.mjs.

(function () {
  'use strict';

  // Il tetto delle risposte per famiglia di funzioni (#1097.3): famiglia → campo.
  const CAMPI_LUNGHEZZA = [['conversazioni', 'lunghezzaConversazioni'], ['testi', 'lunghezzaTesti'], ['brevi', 'lunghezzaBrevi']];

  function crea() {
    const { MSG } = window.SN_MSG;
    const I18n = window.SN_I18N;
    const BOZZE = window.SN_MANAGE_BOZZE;
    const $ = (id) => document.getElementById(id);
    const uguali = (a, b) => JSON.stringify(a || []) === JSON.stringify(b || []);

    // Vero durante una rilettura: un campo con una bozza la tiene.
    let rileggendo = false;
    const metti = (campo, valore) => { if (rileggendo) BOZZE.mostra(campo, valore); else BOZZE.segna(campo, valore); };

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
      const categorie = [...new Set([...Object.keys(delicateDiSerie), ...Object.keys(delicateCaricate)])];
      if (!categorie.every((k) => $(`delicate-${k}`))) box.textContent = '';
      for (const k of categorie) {
        const id = `delicate-${k}`;
        let ta = $(id);
        if (!ta) {
          const label = document.createElement('label');
          label.htmlFor = id;
          label.style.marginTop = '12px';
          const nome = I18n.t(`admin_defaults_delicate_${k}`);
          label.textContent = nome && !nome.startsWith('admin_defaults_') ? nome : k;
          ta = document.createElement('textarea');
          ta.id = id;
          ta.dataset.categoria = k;
          ta.spellcheck = false;
          ta.rows = 6;
          ta.style.width = '100%';
          box.append(label, ta);
        }
        metti(ta, (delicateCaricate[k] || []).join('\n'));
      }
    }
    // Le categorie da salvare: tutte quelle che non sono come nel codice. null = niente di cambiato.
    function collectDelicate() {
      const ora = {};
      for (const ta of $('delicateLists').querySelectorAll('textarea[data-categoria]')) ora[ta.dataset.categoria] = righeSiti(ta.value);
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
        const campo = $(window.SN_FILO_CONTESTO.campoDelTetto(k));
        metti(campo, contestoCaricato[k] != null ? String(contestoCaricato[k]) : '');
        campo.placeholder = diSerie && diSerie[k] != null ? String(diSerie[k]) : '';
      }
      metti($('contestoCache'), contestoCaricato.cache === '5m' || contestoCaricato.cache === '1h' ? contestoCaricato.cache : '');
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
        metti($(id), lunghezzaCaricata[f] != null ? String(lunghezzaCaricata[f]) : '');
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
      metti($('corsiaSoglia'), percento(corsiaCaricata.soglia));
      $('corsiaSoglia').placeholder = percento(diSerie && diSerie.soglia);
    }
    // Vuoto: vale quella di partenza del modello. Un numero fuori dai limiti non si salva. null = niente di cambiato.
    function collectCorsia() {
      const CV = window.SN_CORSIA_VELOCE;
      const soglia = CV ? CV.sogliaIn($('corsiaSoglia').value) : null;
      const ora = soglia != null ? { soglia } : {};
      return JSON.stringify(ora) === JSON.stringify(corsiaCaricata) ? null : ora;
    }

    function mostra(cfg) {
      renderDelicate(cfg.sitiDelicati, cfg.sitiDelicatiDiSerie);
      renderContesto(cfg.contestoFilo, cfg.contestoFiloDiSerie);
      renderLunghezza(cfg.lunghezzaRisposte, cfg.lunghezzaRisposteDiSerie);
      renderCorsia(cfg.corsiaVeloce, cfg.corsiaVeloceDiSerie);
    }
    function rileggi(cfg) {
      rileggendo = true;
      try { mostra(cfg); } finally { rileggendo = false; }
    }
    /** Mette in `config` solo le sezioni toccate. */
    function aggiungiAlSalvataggio(config) {
      const delicate = collectDelicate();
      if (delicate) config.sitiDelicati = delicate;
      const contesto = collectContesto();
      if (contesto) config.contestoFilo = contesto;
      const lunghezza = collectLunghezza();
      if (lunghezza) config.lunghezzaRisposte = lunghezza;
      const corsia = collectCorsia();
      if (corsia) config.corsiaVeloce = corsia;
    }

    return { mostra, rileggi, aggiungiAlSalvataggio };
  }

  window.SN_PREDEF_CAMPI = { crea, CAMPI_LUNGHEZZA };
})();
