// I numeri della pagina Gestione: su schede, sezioni e intestazione della lista, e dove porta il numero di una sezione.
// Tocca il DOM solo dentro init(pagina), che manage.js chiama. Prove: tests/manage-contatori.spec.mjs.

(function () {
  'use strict';

  function init(pagina) {
    const {
      CHIAVE, FB, mgListHead, MR, arrivate, LIST_TABS, mgTabs, TAB_LABELS, mgSezioni, DOMANDE, DOMANDE_TABS, FUSIONI,
      schedaPerSezione, sezioniAttendibili, aggiornaSchedeVisibili, aggiornaSegnoFerma, updateLivelliFiltro, opzSezioni,
      sezioneDi,
    } = pagina;

    // Solo le quattro schede che ELENCANO: altrove un numero non direbbe nulla. Dato non
    // arrivato → nessun numero; al tetto diventano «(24+)», minimi e non totali.
    function loadHitCap() {
      return pagina.caricoIncompleto;
    }

    // Mostra o nasconde le quattro schede-lista e l'avviso che ne spiega l'assenza; le altre
    // quattro non dipendono dallo stato e restano raggiungibili. True se si possono disegnare.
    function mostraSezioni() {
      const ok = sezioniAttendibili();
      CHIAVE.mostra(!ok);
      aggiornaSchedeVisibili();
      return ok;
    }
    // «(24)» o «(24+)» secondo il tetto: una sola regola per barra, intestazione e ricerca.
    function countText(n) {
      return FB.countLabel(n, loadHitCap());
    }

    // `n === null` (dato non ancora arrivato, o ricerca non ancora fatta) → solo il nome.
    function setListHead(label, n) {
      if (!mgListHead) return;
      mgListHead.textContent = (n === null || n === undefined)
        ? label
        : `${label} ${countText(n)}`;
      testaIncompleta = n !== null && n !== undefined && loadHitCap();
      aggiornaSegnoFerma();
    }

    // Il suggerimento dell'intestazione lo scrive solo questa: ridisegnando il conteggio si perdeva l'avviso del giro
    // appena messo (#676).
    let testaIncompleta = false;
    let avvisoGiro = '';
    function scriviTitoloTesta(ferma) {
      if (!mgListHead) return;
      const parti = [ferma || (testaIncompleta ? FB.COUNT_INCOMPLETE_HINT : ''), avvisoGiro ? `Aggiornamento: ${avvisoGiro}` : ''].filter(Boolean);
      if (parti.length) mgListHead.title = parti.join('\n');
      else mgListHead.removeAttribute('title');
    }

    function updateTabCounts() {
      // Sezioni non disegnabili: non c'è niente da numerare. Uscire QUI evita di
      // lasciare "(3) (0) (0) (0)" appiccicato ai bottoni nascosti, pronto a
      // ricomparire al primo dato leggibile che non passa da renderList.
      updateSezioniCounts();
      updateLivelliFiltro();
      if (!sezioniAttendibili()) return;
      const counts = pagina.dataLoaded
        ? MR.manageTabCounts(pagina.allFeedbacks, opzSezioni({ starredOnly: pagina.starredOnly, confirmedOnly: pagina.confirmedOnly, livelli: pagina.livelliScelti, soloNonFidate: pagina.soloNonFidate }))
        : null;
      const capped = counts ? loadHitCap() : false;
      // Una sezione che ha ricevuto schede mentre si guardava altro lo dice.
      const conArrivi = new Set();
      for (const fb of arrivate.size ? pagina.allFeedbacks : []) {
        if (arrivate.has(String(fb._id))) conArrivi.add(sezioneDi(fb));
      }
      for (const tab of LIST_TABS) {
        const btn = mgTabs.querySelector(`.mg-tab[data-tab="${tab}"]`);
        if (!btn) continue;
        btn.classList.toggle('mg-tab--arrivi', conArrivi.has(tab));
        btn.textContent = counts ? `${TAB_LABELS[tab] || tab} ` : (TAB_LABELS[tab] || tab);
        if (capped) btn.title = FB.COUNT_INCOMPLETE_HINT;
        else btn.removeAttribute('title');
        if (!counts) continue;
        const badge = document.createElement('span');
        badge.className = 'mg-tab-count';
        badge.textContent = countText(counts[tab]);
        btn.appendChild(badge);
      }
    }

    // Domande e le sue schede: un numero solo con le domande lette davvero.
    const DOMANDE_LABELS = {
      domande: 'Da rispondere', 'domande-smistamento': 'In smistamento', 'domande-lavoro': 'In lavorazione',
      'domande-automatiche': 'Risposte automatiche', 'domande-archivio': 'Archivio',
    };
    function updateSezioniCounts() {
      if (!mgSezioni) return;
      const scrivi = (sez, testo, titolo) => {
        const b = mgSezioni.querySelector(`.mg-sezione[data-sezione="${sez}"]`);
        const c = b && b.querySelector('.mg-sezione-count');
        if (!c) return null;
        c.textContent = testo;
        if (titolo) b.title = titolo; else b.removeAttribute('title');
        return b;
      };
      const d = DOMANDE ? DOMANDE.stato() : null;
      const nd = d && d.lette ? MR.contaDomande(d.domande) : null;
      // Le cose da fare si contano a parte da quelle da decidere (#2229): «(2 · 1 da fare)», «(1 da fare)», «(2)».
      const daRispondere = (lista) => {
        const n = MR.contaDaRispondere(lista);
        const testo = n.daFare ? [n.daDecidere ? String(n.daDecidere) : '', `${n.daFare} da fare`].filter(Boolean).join(' · ') : String(n.daDecidere);
        const titolo = n.daFare ? `${n.daDecidere} da decidere, ${n.daFare} da fare` : `${n.daDecidere} da rispondere`;
        return { testo, titolo };
      };
      const rd = nd ? daRispondere(d.domande) : null;
      const bd = scrivi('domande', rd ? `(${rd.testo})` : '',
        rd ? `${rd.titolo}${d.aggiornamento ? ' · l’ultimo aggiornamento non è riuscito' : ''}` : '');
      if (bd) bd.classList.toggle('mg-sezione--urgente', !!(nd && MR.bloccanteAperta(d.domande)));
      // Le schede contano quello che mostrano, col filtro della fiducia; la sezione, come Feedback, a filtro spento.
      const nt = nd && pagina.soloNonFidate ? MR.contaDomande(MR.filtraFiducia(d.domande, true)) : nd;
      for (const tab of DOMANDE_TABS) {
        const btn = mgTabs.querySelector(`.mg-tab[data-tab="${tab}"]`);
        if (!btn) continue;
        btn.textContent = nd ? `${DOMANDE_LABELS[tab]} ` : DOMANDE_LABELS[tab];
        if (!nd) continue;
        const badge = document.createElement('span');
        badge.className = 'mg-tab-count';
        // Oltre il tetto dell'elenco le chiuse sono solo le più recenti: il numero è un minimo.
        if (tab === 'domande') {
          const rt = daRispondere(pagina.soloNonFidate ? MR.filtraFiducia(d.domande, true) : d.domande);
          badge.textContent = `(${rt.testo})`;
          btn.title = rt.titolo;
        } else badge.textContent = `(${nt[tab]}${d.altre && (tab === 'domande-archivio' || tab === 'domande-automatiche') ? '+' : ''})`;
        btn.appendChild(badge);
      }

      // Feedback = quello che aspetta l'owner, a filtro spento: i Ricevuti e i lavori fermi su di lui (Aspettano, #3114).
      const leggibili = pagina.dataLoaded && sezioniAttendibili();
      const ricevuti = leggibili ? MR.listForManageTab(pagina.allFeedbacks, 'inbox', opzSezioni()).length : null;
      const aspettano = leggibili ? MR.listForManageTab(pagina.allFeedbacks, 'waiting', opzSezioni()).length : null;
      const bf = scrivi('feedback', ricevuti === null ? '' : countText(ricevuti + aspettano),
        ricevuti === null ? '' : `${ricevuti} nei Ricevuti, ${aspettano} in Aspettano${loadHitCap() ? ` · ${FB.COUNT_INCOMPLETE_HINT}` : ''}`);
      if (bf) bf.classList.toggle('mg-sezione--arrivi', pagina.sezioneAttiva !== 'feedback'
        && pagina.allFeedbacks.some((fb) => arrivate.has(String(fb._id))));

      // Routine: le fusioni senza segnalazione che aspettano il via libera in Automazioni. Zero non si scrive:
      // la sezione non è vuota, contiene le automazioni.
      const orfane = FUSIONI.fusioniOk && pagina.dataLoaded ? FUSIONI.fusioniOrfane().filter((r) => !r.used).length : 0;
      scrivi('routine', orfane ? `(${orfane})` : '', orfane ? `${orfane} fusioni aspettano il tuo via libera in Automazioni` : '');
      const tabAuto = mgTabs.querySelector('.mg-tab[data-tab="automation"]');
      if (tabAuto) {
        tabAuto.textContent = orfane ? `${TAB_LABELS.automation || 'Automazioni'} ` : (TAB_LABELS.automation || 'Automazioni');
        if (orfane) {
          const badge = document.createElement('span');
          badge.className = 'mg-tab-count';
          badge.textContent = `(${orfane})`;
          tabAuto.appendChild(badge);
          tabAuto.title = `${orfane} fusioni aspettano il tuo via libera`;
        } else tabAuto.removeAttribute('title');
      }

      // Dove porta il numero di ogni sezione:
      // dove stanno le cose contate; la scheda ricordata se è già una di quelle, o se il numero è zero.
      const ricordata = (sez, tra) => (tra.includes(schedaPerSezione[sez]) ? schedaPerSezione[sez] : tra[0]);
      const contate = [ricevuti ? 'inbox' : '', aspettano ? 'waiting' : ''].filter(Boolean);
      pagina.schedaDelNumero = {
        domande: rd && rd.testo !== '0' ? 'domande' : '',
        feedback: contate.length ? ricordata('feedback', contate) : '',
        routine: orfane ? 'automation' : '',
      };
    }

    return {
      loadHitCap, mostraSezioni, countText, setListHead, scriviTitoloTesta, updateTabCounts, updateSezioniCounts,
      get avvisoGiro() { return avvisoGiro; },
      set avvisoGiro(v) { avvisoGiro = v; },
    };
  }

  window.SN_MANAGE_CONTEGGI = { init };
})();
