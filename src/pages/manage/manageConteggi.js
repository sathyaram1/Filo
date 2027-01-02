// I numeri della pagina Gestione: quelli delle app nella griglia (SN_MANAGE_SCHEDA) e dell'intestazione della lista.
// Tocca il DOM solo dentro init(pagina), che manage.js chiama. Prove: tests/manage-contatori.spec.mjs.

(function () {
  'use strict';

  const S = window.SN_MANAGE_SCHEDA;

  function init(pagina) {
    const {
      CHIAVE, FB, mgListHead, MR, arrivate, LIST_TABS, DOMANDE, DOMANDE_TABS, FUSIONI,
      sezioniAttendibili, aggiornaAvvisoSezioni, aggiornaSegnoFerma, updateLivelliFiltro, opzSezioni, sezioneDi,
      contiCambiati,
    } = pagina;

    // Dato non arrivato → nessun numero; al tetto della lettura diventano «(24+)», minimi e non totali.
    function loadHitCap() {
      return pagina.caricoIncompleto;
    }

    // L'avviso che spiega perché le liste non si dividono. True se si possono disegnare.
    function mostraSezioni() {
      const ok = sezioniAttendibili();
      CHIAVE.mostra(!ok);
      aggiornaAvvisoSezioni();
      return ok;
    }
    // «(24)» o «(24+)» secondo il tetto: una sola regola per intestazione, filtri e ricerca.
    function countText(n) {
      return FB.countLabel(n, loadHitCap());
    }
    // Lo stesso numero su un'app, dove le parentesi non servono.
    const numero = (n) => countText(n).replace(/^\((.*)\)$/, '$1');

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
      updateSezioniCounts();
      updateLivelliFiltro();
      // Senza dati i numeri restano quelli di prima: dicono l'ultima cosa che si sa, e «Aggiornato» dice di quando.
      if (!pagina.dataLoaded) return;
      const counts = sezioniAttendibili()
        ? MR.manageTabCounts(pagina.allFeedbacks, opzSezioni({ starredOnly: pagina.starredOnly, confirmedOnly: pagina.confirmedOnly, livelli: pagina.livelliScelti, ...pagina.filtriVista }))
        : null;
      // Una lista che ha ricevuto schede mentre si guardava altro lo dice.
      const conArrivi = new Set();
      for (const fb of arrivate.size ? pagina.allFeedbacks : []) {
        if (arrivate.has(String(fb._id))) conArrivi.add(sezioneDi(fb));
      }
      for (const tab of LIST_TABS) {
        S.scriviConto(tab, counts ? {
          testo: numero(counts[tab]),
          ...(loadHitCap() ? { titolo: FB.COUNT_INCOMPLETE_HINT } : {}),
          ...(conArrivi.has(tab) ? { arrivi: true } : {}),
        } : null);
      }
      contiCambiati();
    }

    // Le cose da fare si contano a parte da quelle da decidere (#2229): «2 · 1 da fare», «1 da fare», «2».
    function daRispondere(lista) {
      const n = MR.contaDaRispondere(lista);
      return {
        testo: n.daFare ? [n.daDecidere ? String(n.daDecidere) : '', `${n.daFare} da fare`].filter(Boolean).join(' · ') : String(n.daDecidere),
        titolo: n.daFare ? `${n.daDecidere} da decidere, ${n.daFare} da fare` : `${n.daDecidere} da rispondere`,
      };
    }

    // I numeri che non vengono dalla lista: le domande, e le fusioni senza segnalazione che aspettano in Automazioni.
    function updateSezioniCounts() {
      const d = DOMANDE ? DOMANDE.stato() : null;
      if (d && d.lette) {
        // Contano quello che si vede aprendole, col filtro della fiducia; l'urgenza è di tutte.
        const viste = pagina.soloNonFidate ? MR.filtraFiducia(d.domande, true) : d.domande;
        const n = MR.contaDomande(viste);
        for (const tab of DOMANDE_TABS) {
          if (tab === 'domande') {
            const r = daRispondere(viste);
            S.scriviConto(tab, {
              testo: r.testo, titolo: `${r.titolo}${d.aggiornamento ? ' · l’ultimo aggiornamento non è riuscito' : ''}`,
              ...(MR.bloccanteAperta(d.domande) ? { urgente: true } : {}),
            });
            continue;
          }
          // Oltre il tetto dell'elenco le chiuse sono solo le più recenti: il numero è un minimo.
          const minimo = d.altre && (tab === 'domande-archivio' || tab === 'domande-automatiche');
          S.scriviConto(tab, { testo: `${n[tab]}${minimo ? '+' : ''}` });
        }
      } else if (d && d.errore) {
        for (const tab of DOMANDE_TABS) S.scriviConto(tab, null);
      }
      // Zero non si scrive: l'app non è vuota, contiene le automazioni.
      if (!FUSIONI.fusioniOk || !pagina.dataLoaded) return;
      const orfane = FUSIONI.fusioniOrfane().filter((r) => !r.used).length;
      S.scriviConto('automation', orfane ? { testo: String(orfane), titolo: orfane === 1 ? 'una fusione aspetta il tuo via libera' : `${orfane} fusioni aspettano il tuo via libera` } : null);
    }

    return {
      loadHitCap, mostraSezioni, countText, setListHead, scriviTitoloTesta, updateTabCounts, updateSezioniCounts,
      get avvisoGiro() { return avvisoGiro; },
      set avvisoGiro(v) { avvisoGiro = v; },
    };
  }

  window.SN_MANAGE_CONTEGGI = { init };
})();
