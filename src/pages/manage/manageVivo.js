// L'aggiornamento continuo della pagina Gestione: gli agganci al giro dal vivo e i ridisegni che non portano via né la
// bozza né il punto della lista. Tocca il DOM solo dentro init(pagina), che manage.js chiama. Prove: tests/manage-live-update.spec.mjs.

(function () {
  'use strict';

  function init(pagina) {
    // STATISTICHE nasce dopo questa parte: si legge da `pagina` quando serve.
    const {
      FB, FUSIONI, DOMANDE, MR, mgListHead, mgDetail, mgUserNote, mgUserNoteText, mgSegnoConferma, mgSide, mgDetailEmpty,
      mgList, FILA, sendToMain, loadData, reindexByClient, domandeRileggonoLista, caricaLocali, sezioniAttendibili,
      statoLeggibile, opzSezioni, scriviTitoloTesta, formatDateTime, openDetail, renderList,
    } = pagina;

    // ── Aggiornamento continuo ────────────────────────────────────────────────
    // Solo mentre qualcuno guarda: patterns/chi-guarda-in-continuo-chiede-cosa-e-cambiato.md. Il giro
    // della pagina sta in SN_FEEDBACK_LIVE_PAGINA; qui solo gli agganci.
    const LIVE = window.SN_FEEDBACK_LIVE;
    // Sorgenti sostituibili dagli spec (che non hanno Firestore); `giro` lo mette il modulo (il main).
    const liveSources = {
      // Il giro dal vivo rilegge le RIGHE: stessa proiezione del caricamento.
      getMany: (ids) => FB.getMany(ids, { fields: FB.CAMPI_LISTA, timeoutMs: 20000 }),
      // Il documento intero, per il feedback che l'owner ha aperto. Col tempo
      // massimo: una richiesta appesa terrebbe il pannello su «Caricamento…» e
      // dietro di sé tutti i tasti che scrivono sulla conversazione.
      getDettagli: (ids) => FB.getMany(ids, { timeoutMs: 20000 }),
      leggiTutti: () => FB.listAllPaged({ fields: FB.CAMPI_LISTA, lista: true }),
      // La lista com'era all'ultima lettura, dal disco e senza rete (#4302): null se sul PC non c'è.
      copia: () => FB.listaDallaCopia({ fields: FB.CAMPI_LISTA }),
    };
    const live = window.SN_FEEDBACK_LIVE_PAGINA.crea({
      nome: 'manage',
      invia: sendToMain,
      sorgenti: liveSources,
      pronta: () => pagina.dataLoaded,
      carica: () => loadData(),
      righe: () => pagina.allFeedbacks,
      sostituisci: (lista) => { pagina.allFeedbacks = lista; reindexByClient(); domandeRileggonoLista(); },
      decifra: () => pagina.isAdmin,
      sezioneDi: (fb) => sezioneDi(fb),
      ridisegna: ({ ids, righe, removed }) => {
        rerenderAfterLive(ids);
        pagina.STATISTICHE.fsSegueLive(righe, removed).catch(() => {});
        caricaLocali();
      },
      senzaNovita: ({ giro }) => {
        // L'indice dei locali cambia senza che cambi una scheda: si rilegge a ogni giro.
        caricaLocali();
        // Niente di nuovo, ma una scheda sparita in un giro precedente (tenuta
        // aperta per una bozza) può chiudersi ora che la bozza non c'è più.
        closeDetailIfGone();
        // Il registro delle routine può essere cresciuto lo stesso: le
        // statistiche seguono anche questo giro (feedback #496).
        if (giro && live.inVista()) pagina.STATISTICHE.fsSegueLive([], []).catch(() => {});
      },
      rileggiFusioni: () => { if (pagina.isAdmin) FUSIONI.loadMergeApprovals(null, { dalGiro: true }); },
      avvisi: (testo) => segnaAvvisoGiro(testo),
      segno: () => { aggiornaSegnoFerma(); domandeDalVivo(); },
      quandoInVista: () => domandeDalVivo(),
    });

    // Anche le domande cambiano sul server: col ritmo del giro dal vivo, e solo in vista, se ne rileggono le cambiate.
    // Senza, contatore e segno di una bloccante restavano quelli dell'apertura.
    let domandePollMs = (window.SN_FEEDBACK_LIVE && window.SN_FEEDBACK_LIVE.POLL_MS) || 60000;
    let domandeChiesteAt = Date.now();
    function domandeDalVivo() {
      if (!DOMANDE || !live.acceso() || !live.inVista()) return;
      const s = DOMANDE.stato();
      if (s.nonDisponibile || s.soloOwner || Date.now() - domandeChiesteAt < domandePollMs) return;
      domandeChiesteAt = Date.now();
      DOMANDE.carica();
    }
    // Arrivate in una sezione mentre la pagina era aperta: con un ordinamento a
    // scelta possono finire a metà lista, e senza un segno l'arrivo non si vede.
    const arrivate = live.arrivate;
    const refreshFromRemote = (opts) => live.giro(opts);
    const startLive = () => live.start();
    const stopLive = () => live.stop();
    const aggiornaSeguiti = () => live.aggiornaSeguiti();

    // Un originale assorbito in un pacchetto non sta in nessuna scheda (#2270): si apre dove si è.
    function sezioneDi(fb) {
      if (!sezioniAttendibili() || !statoLeggibile(fb) || MR.assorbito(fb, pagina.allFeedbacks)) return null;
      return MR.manageTabFor(fb, opzSezioni());
    }

    function segnaArrivi(prima, fresh) {
      live.segnaArrivi(prima, fresh);
    }

    // «Ferma» si dice solo a chi guarda, e solo dopo più giri mancati.
    function aggiornaSegnoFerma() {
      if (!mgListHead) return;
      // Una copia di ieri non è una lista ferma: la lettura vera sta arrivando.
      const ferma = !pagina.inLettura && live.ferma();
      mgListHead.classList.toggle('mg-list-head--ferma', ferma);
      scriviTitoloTesta(ferma
        ? `Lista ferma alle ${formatDateTime(new Date(live.okAt()).toISOString())}: il server non risponde, riprovo da solo.`
        : '');
    }

    // L'owner sta scrivendo nel pannello? Allora non si ridisegna sotto le sue dita: i dati si
    // fondono lo stesso e il pannello si aggiorna al giro dopo.
    function detailBeingEdited() {
      if (!mgDetail) return false;
      const el = document.activeElement;
      if (el && mgDetail.contains(el)) {
        const tag = String(el.tagName || '').toLowerCase();
        if (tag === 'textarea' || tag === 'input' || tag === 'select' || el.isContentEditable) return true;
      }
      // Una bozza lasciata in una casella vale quanto il cursore dentro: ridisegnare la butterebbe
      // via. Una bozza ripresa com'era (`ripresa`) la rimette il ridisegno: fermarlo lascerebbe il dettaglio a metà.
      for (const box of mgDetail.querySelectorAll('textarea')) {
        const testo = String(box.value || '');
        if (!box.hidden && box.offsetParent !== null && testo.trim() && testo !== box.dataset.ripresa) return true;
      }
      // La riga della frase parte già piena col valore salvato: è una bozza solo se differisce.
      // Vale anche a sezione CHIUSA, o un ridisegno cancellerebbe quello che l'owner ha scritto.
      if (mgUserNote && mgUserNoteText) {
        if (String(mgUserNoteText.value || '') !== String(mgUserNoteText.dataset.saved || '')) return true;
      }
      // La risposta scritta nel pannello del rombo (#1033) sta fuori dal dettaglio, ma è sua.
      const rispostaLaterale = document.getElementById('mgSideRispostaText');
      if (rispostaLaterale && (el === rispostaLaterale || String(rispostaLaterale.value || '').trim())) return true;
      // Una conferma del segno aperta (#922): ridisegnare la chiuderebbe mentre l'owner la legge.
      if (mgSegnoConferma && !mgSegnoConferma.hidden && mgSegnoConferma.offsetParent !== null) return true;
      if (document.querySelector('#mgSideSegno .mg-segno-conferma:not([hidden])')) return true;
      return false;
    }

    // ── Un ridisegno non porta via quello che l'owner sta scrivendo ──────────
    //
    // Ridisegnare il pannello RIEMPIE le sue caselle col feedback: motivo della
    // riapertura, risposta al chiarimento, commento della revisione, frase per
    // chi ha segnalato. Su una bozza in corso vuol dire cancellarla, e la
    // scrittura che parte dopo legge la casella ormai vuota: la segnalazione si
    // riapre senza il motivo, e nessun errore lo dice. Quindi un ridisegno
    // aspetta che la bozza non ci sia più, e allora riparte — senza il rinvio
    // resterebbe in eterno sulla riga «Caricamento della conversazione…».
    let ridisegnoRimandato = null;
    function ridisegnaRispettandoLaBozza(id) {
      if (pagina.selectedId !== id) { ridisegnoRimandato = null; return; }
      if (detailBeingEdited()) { ridisegnoRimandato = id; return; }
      ridisegnoRimandato = null;
      openDetail(id, { ridisegno: true });
    }
    function riprendiRidisegnoRimandato() {
      if (ridisegnoRimandato === null) return;
      ridisegnaRispettandoLaBozza(ridisegnoRimandato);
    }
    {
      // `focusout` arriva mentre il fuoco è ancora sul campo che lo perde: il
      // rinvio di un giro fa trovare a detailBeingEdited() la situazione vera.
      // Anche il pannello: la risposta alle domande si scrive lì.
      const piuTardi = () => setTimeout(riprendiRidisegnoRimandato, 0);
      for (const el of [mgDetail, mgSide]) {
        if (!el) continue;
        el.addEventListener('input', piuTardi);
        el.addEventListener('focusout', piuTardi);
      }
    }

    // La scheda aperta non è più in pagina: il pannello non può mostrare un
    // feedback che non c'è. Si chiude (senza toccare una bozza in corso: quella
    // resta finché l'owner non la svuota, e al giro dopo si chiude).
    function closeDetailIfGone() {
      if (!pagina.selectedId || pagina.allFeedbacks.some((f) => f._id === pagina.selectedId)) return false;
      if (detailBeingEdited()) return true;
      pagina.selectedId = null;
      mgDetail.hidden = true;
      mgDetailEmpty.hidden = false;
      return true;
    }

    const puntatoreLista = window.SN_FEEDBACK_LIVE_PAGINA.seguiPuntatore(mgList, { quandoLibera: () => riprendiLista() });
    function listaOccupata() {
      return puntatoreLista.occupata();
    }
    let listaIndietro = false;
    function rimandaLista() {
      listaIndietro = true;
      puntatoreLista.rimanda();
    }
    // Il puntatore che esce dalla lista chiama qui ogni volta: senza niente in sospeso non c'è niente da ridisegnare.
    function riprendiLista() {
      if (!pagina.dataLoaded || pagina.searchMode || !listaIndietro) return;
      if (listaOccupata()) { rimandaLista(); return; }
      puntatoreLista.annulla();
      ridisegnaListaAlSuoPosto();
    }
    function listaCheScorre() {
      return [mgList, mgList && mgList.parentElement]
        .find((el) => el && el.scrollHeight > el.clientHeight) || null;
    }
    function ridisegnaListaAlSuoPosto() {
      if (!mgList) { renderList(); return; }
      window.SN_FEEDBACK_LIVE_PAGINA.alSuoPosto({ lista: mgList, voci: '.mg-item', scorre: listaCheScorre }, () => {
        pagina.scrollDelGiroAt = Date.now();
        renderList();
      });
    }

    // I ridisegni che nessuno ha chiesto con un gesto (giro dal vivo, fusioni, attese, fila) si sommano in uno solo al
    // frame dopo (#3413). Fuori vista i frame non arrivano: il timer fa da rete. Un disegno intero li assorbe.
    let ridisegnoInArrivo = null;
    function annullaRidisegno() {
      listaIndietro = false;
      if (!ridisegnoInArrivo) return;
      cancelAnimationFrame(ridisegnoInArrivo.frame);
      clearTimeout(ridisegnoInArrivo.timer);
      ridisegnoInArrivo = null;
    }
    function ridisegnaListaPresto() {
      if (ridisegnoInArrivo || pagina.searchMode) return;
      const via = () => { annullaRidisegno(); if (pagina.dataLoaded && !pagina.searchMode) ridisegnaListaAlSuoPosto(); };
      ridisegnoInArrivo = { via, frame: requestAnimationFrame(via), timer: setTimeout(via, 80) };
    }
    function ridisegnaSeInArrivo() {
      if (ridisegnoInArrivo) ridisegnoInArrivo.via();
    }

    // Ridisegna la lista senza perdere lo scorrimento né la selezione. In
    // ricerca la lista mostra i risultati: quelli restano, i dati sotto sono
    // comunque aggiornati (il dettaglio li legge da lì).
    // Ritorna true se il DETTAGLIO è stato ridisegnato davvero: serve ai test per
    // distinguere "trattenuto da una bozza in corso" da "non c'era niente da
    // ridisegnare". I chiamanti veri il valore lo ignorano.
    function rerenderAfterLive(touched) {
      if (!pagina.dataLoaded) return false;
      // Una riga cambiata altrove può aver cambiato la fila: i posti si rileggono (#3114).
      if (FILA && pagina.isAdmin && FILA.attiva() && touched && touched.size) FILA.chiedi({ forza: true });
      if (!pagina.searchMode) {
        if (listaOccupata()) rimandaLista();
        else ridisegnaListaPresto();
      }
      if (!pagina.selectedId || closeDetailIfGone()) return false;
      if (touched.has(pagina.selectedId) && !detailBeingEdited()) {
        // Ridisegno, non una nuova apertura: la sezione della frase resta come l'ha lasciata l'owner.
        openDetail(pagina.selectedId, { ridisegno: true });
        return true;
      }
      return false;
    }

    // ── Il giro dei cambiati (#676) ───────────────────────────────────────────
    // Vive nel main, uno per tutte le pagine iscritte: regola in
    // patterns/chi-guarda-in-continuo-chiede-cosa-e-cambiato.md.

    // Avvisi del giro (freno sulle pagine, tetto dei seguiti, registro
    // illeggibile): si dicono sull'intestazione della lista, non si tacciono.
    function segnaAvvisoGiro(testo) {
      pagina.avvisoGiro = testo || '';
      if (!mgListHead) return;
      mgListHead.classList.toggle('mg-list-head--avviso', !!pagina.avvisoGiro);
      aggiornaSegnoFerma();
    }

    // Chi la pagina chiede al giro di seguire con l'ora vera di Firestore (la regola sta nel modulo).
    function idsDaSeguire() {
      return live.seguiti();
    }

    return {
      LIVE, liveSources, live, arrivate, refreshFromRemote, startLive, stopLive, aggiornaSeguiti, sezioneDi, segnaArrivi,
      aggiornaSegnoFerma, ridisegnaRispettandoLaBozza, closeDetailIfGone, listaOccupata, rimandaLista,
      ridisegnaListaAlSuoPosto, annullaRidisegno, ridisegnaListaPresto, ridisegnaSeInArrivo, rerenderAfterLive,
      idsDaSeguire,
      get domandePollMs() { return domandePollMs; },
      set domandePollMs(v) { domandePollMs = v; },
    };
  }

  window.SN_MANAGE_VIVO = { init };
})();
