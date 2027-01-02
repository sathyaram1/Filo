// Le schede e le sezioni della pagina Gestione: quale è accesa, cosa si vede cambiandola, su quale si apre la pagina.
// Tocca il DOM solo dentro init(pagina), che manage.js chiama. Prove: tests/manage-page.spec.mjs.

(function () {
  'use strict';

  function init(pagina) {
    const {
      MR, schedaPerSezione, LIST_TABS, DOMANDE_TABS, mgDetail, mgDetailEmpty, mgActions, mgManage, mgOwnerBar, DOMANDE,
      mgTabs, mgSezioni, mgNoSections, closeSearch, salvaFraseAutomatico, collassaFrase, closeSidebar, renderList,
      updateSezioniCounts, apriFeedbackDi, descriviFeedbackDi, apriBozza, impostaSoloNonFidate, sezioniAttendibili,
      opzSezioni, aggiornaDomandeNominate,
    } = pagina;

    const SEZIONE_KEY = 'filo_manage_sezione';

    // ── Tab bar ───────────────────────────────────────────────────────────────
    // Le tab-lista (inbox/queue/resolved/archived) condividono il pannello
    // `panel-list`: cambia solo quale sottoinsieme di feedback popola la lista a
    // sinistra. Le altre (fbstats/stats/models/automation/log) hanno il loro
    // pannello, `panel-<nome>`.
    // `opts.apertura`: la scelta automatica d'apertura, che non conta come scelta dell'utente e non si ricorda.
    function selectTab(tab, opts) {
      const sezione = MR.sezioneDiScheda(tab);
      if (!sezione) return;
      const apertura = !!(opts && opts.apertura);
      if (!apertura) pagina.utenteHaScelto = true;
      pagina.sezioneAttiva = sezione;
      schedaPerSezione[sezione] = tab;
      if (!apertura) salvaSezione();
      // Cambiando scheda la ricerca si chiude da sola: vedi la scheda scelta.
      if (pagina.searchMode) closeSearch({ keepList: true });
      document.querySelectorAll('.mg-tab').forEach((t) => {
        t.classList.toggle('mg-tab--active', t.dataset.tab === tab);
      });
      aggiornaSezioniAttive();
      const isList = LIST_TABS.includes(tab);
      const panelId = isList ? 'panel-list' : (DOMANDE_TABS.includes(tab) ? 'panel-domande' : `panel-${tab}`);
      document.querySelectorAll('.mg-panel').forEach((p) => {
        p.classList.toggle('mg-panel--active', p.id === panelId);
      });
      if (isList) {
        pagina.currentTab = tab;
        // La frase scritta e non ancora partita se ne va con la selezione: si salva finché
        // `selectedId` dice a chi appartiene.
        salvaFraseAutomatico();
        // Cambiando tab si azzera la selezione: il feedback aperto può non essere nella nuova lista.
        pagina.selectedId = null;
        mgDetail.hidden = true;
        mgDetailEmpty.hidden = false;
        mgActions.hidden = true;
        collassaFrase();
        mgManage.hidden = true;
        if (mgOwnerBar) mgOwnerBar.hidden = true;
        closeSidebar();
        renderList();
      }
      if (DOMANDE && DOMANDE_TABS.includes(tab)) DOMANDE.mostra(tab);
      // I caricamenti pigri ascoltano questo, non il clic: una scheda si mostra anche da una sezione o all'apertura.
      document.dispatchEvent(new CustomEvent('mg-scheda', { detail: { tab, apertura } }));
    }

    // Le domande si rileggono a ogni apertura di una loro scheda; all'avvio le ha già chieste init.
    document.addEventListener('mg-scheda', (e) => {
      if (DOMANDE && DOMANDE_TABS.includes(e.detail.tab) && !e.detail.apertura) DOMANDE.carica();
    });
    if (DOMANDE) {
      DOMANDE.alCambio(() => { updateSezioniCounts(); aggiornaDomandeNominate(); });
      // Un feedback nominato da una domanda si apre nella sua scheda, come dall'avviso di una fusione.
      DOMANDE.collega({
        apriFeedback: (id, num) => apriFeedbackDi(id, num),
        descriviFeedback: (id, num, riserva) => descriviFeedbackDi(id, num, riserva),
        apriScheda: (tab) => selectTab(tab),
        apriBozza: (img) => apriBozza(img),
        soloNonFidate: () => pagina.soloNonFidate,
        impostaSoloNonFidate: (v) => impostaSoloNonFidate(v),
      });
    }

    function schedaAttiva() {
      const btn = mgTabs.querySelector('.mg-tab.mg-tab--active');
      return btn ? btn.dataset.tab : '';
    }

    mgTabs.addEventListener('click', (e) => {
      const btn = e.target.closest('.mg-tab');
      if (!btn) return;
      selectTab(btn.dataset.tab);
    });

    if (mgSezioni) {
      mgSezioni.addEventListener('click', (e) => {
        const btn = e.target.closest('.mg-sezione');
        if (!btn) return;
        selectTab(pagina.schedaDelNumero[btn.dataset.sezione] || schedaPerSezione[btn.dataset.sezione]);
      });
    }

    function aggiornaSezioniAttive() {
      if (mgSezioni) {
        mgSezioni.querySelectorAll('.mg-sezione').forEach((b) => {
          const on = b.dataset.sezione === pagina.sezioneAttiva;
          b.classList.toggle('mg-sezione--active', on);
          b.setAttribute('aria-selected', on ? 'true' : 'false');
        });
      }
      aggiornaSchedeVisibili();
      updateSezioniCounts();
    }

    // Una scheda si vede se è della sezione accesa; le schede-lista anche solo se lo stato si legge (mostraSezioni).
    function aggiornaSchedeVisibili() {
      const ok = sezioniAttendibili();
      mgTabs.querySelectorAll('.mg-tab').forEach((btn) => {
        const tab = btn.dataset.tab;
        btn.hidden = MR.sezioneDiScheda(tab) !== pagina.sezioneAttiva || (LIST_TABS.includes(tab) && !ok);
      });
      if (mgNoSections) mgNoSections.hidden = ok || pagina.sezioneAttiva !== 'feedback';
    }

    function salvaSezione() {
      try { localStorage.setItem(SEZIONE_KEY, JSON.stringify({ sezione: pagina.sezioneAttiva, schede: schedaPerSezione })); } catch (_) {}
    }
    function leggiSezione() {
      try { return MR.leggiSceltaSezione(localStorage.getItem(SEZIONE_KEY)); } catch (_) { return null; }
    }

    // Gira una volta, quando feedback e domande sono arrivati (o falliti), e mai dopo un clic dell'utente.
    function sceltaApertura(opts) {
      const forza = !!(opts && opts.forza);
      if (!forza && (pagina.aperturaFatta || pagina.utenteHaScelto)) return null;
      pagina.aperturaFatta = true;
      const d = DOMANDE ? DOMANDE.stato() : null;
      const ricevuti = pagina.dataLoaded && sezioniAttendibili()
        ? MR.listForManageTab(pagina.allFeedbacks, 'inbox', opzSezioni()).length
        : null;
      const scelta = MR.sezioneDiApertura({ domande: d && d.lette ? d.domande : null, ricevuti, ultima: leggiSezione() });
      // Si apre sui Ricevuti per quello che c'è dentro: a filtri spenti, o un blocco nuovo resterebbe nascosto.
      if (scelta.scheda === 'inbox' && (pagina.livelliScelti.length || pagina.originiScelte.length)) {
        pagina.livelliScelti = [];
        pagina.originiScelte = [];
        renderList();
      }
      const giaQui = scelta.sezione === pagina.sezioneAttiva && schedaPerSezione[pagina.sezioneAttiva] === scelta.scheda
        && document.querySelector(`.mg-tab--active[data-tab="${scelta.scheda}"]`);
      if (!giaQui) selectTab(scelta.scheda, { apertura: true });
      return scelta;
    }

    return { selectTab, schedaAttiva, aggiornaSchedeVisibili, sceltaApertura };
  }

  window.SN_MANAGE_SEZIONI = { init };
})();
