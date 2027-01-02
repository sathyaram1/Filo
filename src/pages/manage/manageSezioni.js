// Quale app di Gestione occupa la pagina (#4302), cosa si vede cambiandola, e come si torna a quella di prima.
// Tocca il DOM solo dentro init(pagina), che manage.js chiama. Prove: tests/manage-griglia.spec.mjs.

(function () {
  'use strict';

  const S = window.SN_MANAGE_SCHEDA;
  // Le app che non sono una scheda di prima: la ricerca, i due conti nuovi, e quelle scritte da Filo (`g-…`).
  const NUOVE = ['cerca', 'oggi', 'fusioni'];
  const scritta = (tab) => window.SN_PANNELLI_APP.eScritta(tab);
  // Le app che non hanno una vista loro aprono quella che contano: i quattro numeri delle code sono la Fila divisa.
  const VISTA_DI = Object.freeze({ priorita: 'queue' });
  const vistaDi = (tab) => VISTA_DI[tab] || tab;
  // Quante viste si ripercorrono all'indietro: oltre, un pomeriggio di clic resterebbe in memoria per niente.
  const INDIETRO = 30;
  // Chi prende l'Esc prima di «torna indietro»: ciò che sta aperto sopra la vista.
  const APERTI = '.sn-select-pop:not([hidden]), .fc-box, .sn-menu, .mg-lightbox.open, .gp-elenco:not([hidden])';

  function init(pagina) {
    const {
      MR, LIST_TABS, DOMANDE_TABS, mgDetail, mgDetailEmpty, mgActions, mgManage, mgOwnerBar, DOMANDE,
      mgNoSections, closeSearch, openSearch, scriviECerca, fotoRicerca, rimettiRicerca, salvaFraseAutomatico, collassaFrase,
      closeSidebar, renderList, openDetail, updateSezioniCounts, apriFeedbackDi, descriviFeedbackDi, apriBozza,
      impostaSoloNonFidate, sezioniAttendibili, aggiornaDomandeNominate,
    } = pagina;

    const pila = [];
    let ultimaLista = 'inbox';
    const pannelloAperto = () => document.querySelector('.mg-panel--active');

    // ── Aprire ────────────────────────────────────────────────────────────────
    // Le app-lista condividono `panel-list` e quelle delle domande `panel-domande`; oggi, fusioni e le app scritte da
    // Filo `panel-app`; ogni altra ha `panel-<nome>`.
    // `opts.apertura`: la vista con cui la pagina si apre, che non si ricorda e da cui non si torna indietro.
    // `opts.elenco`: { titolo, ids() }, i feedback dietro un numero dell'app `tab`, nella lista di Filo.
    // `opts.fra`: 'domande' o 'feedback', dove cerca la lente; senza, nelle domande se si parte da lì (#2976.1).
    function selectTab(app, opts = {}) {
      const tab = vistaDi(app);
      if (!MR.sezioneDiScheda(tab) && !NUOVE.includes(tab) && !scritta(tab)) return false;
      const { apertura = false, indietro = false, elenco = null } = opts;
      const daDomande = !apertura && !!pannelloAperto() && pannelloAperto().id === 'panel-domande';
      const fraDomande = !!DOMANDE && tab === 'cerca' && !elenco && (opts.fra ? opts.fra === 'domande' : daDomande);
      const cambia = tab !== S.attiva() || !!elenco || !!pagina.elenco || (pagina.searchMode && fraDomande !== daDomande);
      if (!apertura && !indietro && cambia && S.attiva()) {
        pila.push(foto());
        if (pila.length > INDIETRO) pila.shift();
      }
      if (!apertura) pagina.apertaDaSola = false;
      if (pagina.searchMode) closeSearch();
      pagina.elenco = elenco;
      S.imposta(tab);
      if (!apertura) S.ricorda(tab);

      const lista = !!elenco || (tab === 'cerca' && !fraDomande) || LIST_TABS.includes(tab);
      const panelId = lista ? 'panel-list'
        : (fraDomande || DOMANDE_TABS.includes(tab) ?'panel-domande' : (NUOVE.includes(tab) || scritta(tab) ?'panel-app' : `panel-${tab}`));
      document.querySelectorAll('.mg-panel').forEach((p) => p.classList.toggle('mg-panel--active', p.id === panelId));
      if (lista) {
        pagina.currentTab = elenco ? 'elenco' : tab;
        if (LIST_TABS.includes(pagina.currentTab)) ultimaLista = tab;
        // La frase scritta e non ancora partita se ne va con la selezione: si salva finché
        // `selectedId` dice a chi appartiene.
        salvaFraseAutomatico();
        // Cambiando vista si azzera la selezione: il feedback aperto può non essere nella nuova lista.
        pagina.selectedId = null;
        mgDetail.hidden = true;
        mgDetailEmpty.hidden = false;
        mgActions.hidden = true;
        collassaFrase();
        mgManage.hidden = true;
        if (mgOwnerBar) mgOwnerBar.hidden = true;
        closeSidebar();
        if (pagina.currentTab === 'cerca') openSearch({ fuoco: !indietro });
        else renderList();
      }
      if (fraDomande) openSearch({ fuoco: !indietro, fraDomande: true });
      aggiornaAvvisoSezioni();
      updateSezioniCounts();
      if (DOMANDE && !elenco && DOMANDE_TABS.includes(tab)) DOMANDE.mostra(tab);
      // I caricamenti pigri ascoltano questo, non il clic: una vista si mostra anche da un indirizzo o all'apertura.
      document.dispatchEvent(new CustomEvent('mg-scheda', { detail: { tab: elenco ? 'elenco' : tab, apertura } }));
      return true;
    }
    // `altro`: le categorie di un'app con un giudizio, e le voci di menu per correggerle (manageAppScritte.js).
    const mostraElenco = (app, titolo, ids, altro = {}) => selectTab(app, { elenco: { titolo, ids, ...altro } });

    // ── Tornare indietro ──────────────────────────────────────────────────────
    function foto() {
      const p = pannelloAperto();
      const scorsi = p ? [p, ...p.querySelectorAll('*')].filter((el) => el.scrollTop > 0).map((el) => [el, el.scrollTop]) : [];
      return {
        tab: S.attiva(), elenco: pagina.elenco, selectedId: p && p.id === 'panel-list' ? pagina.selectedId : null, scorsi,
        ricerca: pagina.searchMode ? fotoRicerca() : null,
      };
    }
    /** Torna alla vista di prima, con lo stesso punto e lo stesso feedback aperto. Falso se non ce n'è una. */
    function indietro() {
      const v = pila.pop();
      if (!v) return false;
      selectTab(v.tab, { indietro: true, elenco: v.elenco, fra: v.ricerca ? v.ricerca.fra : '' });
      if (v.ricerca) rimettiRicerca(v.ricerca);
      if (v.selectedId && pagina.allFeedbacks.some((f) => f._id === v.selectedId)) openDetail(v.selectedId);
      const rimetti = () => { for (const [el, y] of v.scorsi) if (el.isConnected) el.scrollTop = y; };
      rimetti();
      // Le righe fuori vista prendono la loro altezza al disegno: prima di allora il punto può non esistere.
      requestAnimationFrame(rimetti);
      return true;
    }
    /** Il clic su un'app: la apre, e su quella già aperta torna a quella di prima. */
    function apriOTorna(app) {
      const tab = vistaDi(app);
      if (tab === S.attiva() && !pagina.elenco) return indietro();
      if (tab === S.attiva() && pila.length && pila[pila.length - 1].tab === tab && !pila[pila.length - 1].elenco) return indietro();
      return selectTab(tab);
    }

    // Esc torna indietro solo se nient'altro lo vuole: in cattura si guarda cosa è aperto, prima che chi sta sopra si chiuda.
    let occupato = false;
    window.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      const el = document.activeElement;
      const campo = el && el.id !== 'mgSearchInput' && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));
      occupato = !!campo || !!document.querySelector(APERTI);
    }, true);
    window.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape' || occupato || e.defaultPrevented) return;
      // La ricerca si chiude anche quando è la prima vista della pagina.
      if (indietro() || (pagina.searchMode && selectTab('waiting'))) e.preventDefault();
    });

    // ── Le domande ────────────────────────────────────────────────────────────
    // Si rileggono a ogni apertura di una loro vista; all'avvio le ha già chieste init.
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
        cercaFraFeedback: (testo) => { selectTab('cerca', { fra: 'feedback' }); scriviECerca(testo); },
      });
    }

    // Senza uno stato leggibile le liste non si dividono: la riga dice perché, sopra la lista e non altrove.
    function aggiornaAvvisoSezioni() {
      const p = pannelloAperto();
      if (mgNoSections) mgNoSections.hidden = sezioniAttendibili() || !p || p.id !== 'panel-list';
    }

    /** Il dettaglio sta in `panel-list`: chi lo apre da un'altra vista passa prima da una lista. */
    function mostraUnaLista() {
      const p = pannelloAperto();
      if (!p || p.id !== 'panel-list') selectTab(ultimaLista);
    }

    S.collega({ apre: (tab) => selectTab(tab) });

    return { selectTab, mostraElenco, indietro, apriOTorna, aggiornaAvvisoSezioni, mostraUnaLista };
  }

  window.SN_MANAGE_SEZIONI = { init };
})();
