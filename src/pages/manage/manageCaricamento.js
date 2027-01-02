// La lettura intera delle segnalazioni nella pagina Gestione: all'avvio, a «Riprova» e a «Ri-valuta». Tocca il DOM solo
// dentro init(pagina), che manage.js chiama. Prove: tests/manage-letture-apertura.spec.mjs.

(function () {
  'use strict';

  function init(pagina) {
    const {
      liveSources, mgListLoading, mgList, mgListEmpty, LIVE, aggiornaSeguiti, live, sendToMain, caricaLocali,
      setManageMsg, reindexByClient, domandeRileggonoLista, ridisegnaListaAlSuoPosto, renderList, closeDetailIfGone,
      ridisegnaRispettandoLaBozza, aggiornaSegnoFerma,
    } = pagina;

    // ── Caricamento dati ──────────────────────────────────────────────────────
    // Se il freno sulle pagine scatta, la pagina lo dice (loadHitCap → «N+»).
    let caricoIncompleto = false;
    function leggiTutti() {
      return liveSources.leggiTutti();
    }

    // Mentre il main apre le buste dice a che punto è (#3129): un numero vero invece della sola attesa.
    const AVANZAMENTO = window.SN_MSG?.MSG?.FEEDBACK_LISTA_AVANZAMENTO || 'feedback_lista_avanzamento';
    // `always`: in italiano le cifre si raggruppano solo da 10.000, e «2300 di 5867» si legge peggio.
    const conPunti = (n) => Number(n).toLocaleString('it-IT', { useGrouping: 'always' });
    if (window.filo && typeof window.filo.onBroadcast === 'function') {
      window.filo.onBroadcast((m) => {
        if (!m || m.type !== AVANZAMENTO || mgListLoading.hidden) return;
        if (!Number.isInteger(m.fatte) || !Number.isInteger(m.di) || m.di <= 0) return;
        mgListLoading.textContent = `Caricamento… ${conPunti(Math.min(m.fatte, m.di))} di ${conPunti(m.di)}`;
      });
    }

    // Prima la copia che sta sul PC (#4302), se arriva prima della lettura vera: i numeri e le liste ci sono subito, e
    // restano anche se la rete non c'è. → vero se l'ha disegnata.
    async function mostraCopia(vera) {
      let arrivata = false;
      vera.then(() => { arrivata = true; }, () => {});
      const c = await Promise.resolve().then(() => liveSources.copia()).catch(() => null);
      if (arrivata || !c || !Array.isArray(c.rows) || pagina.testDataInjected || pagina.dataLoaded) return false;
      pagina.allFeedbacks = c.rows;
      pagina.dataLoaded = true;
      pagina.loadFailed = false;
      live.segnaCopia(Date.parse(c.readTime) || 0);
      reindexByClient();
      domandeRileggonoLista();
      renderList();
      return true;
    }

    let letture = 0;
    async function loadData() {
      letture += 1;
      try { await leggiEDisegna(); } finally { letture -= 1; aggiornaSegnoFerma(); }
    }
    async function leggiEDisegna() {
      // Una ricarica (Ri-valuta, riprova) lascia lista e dettaglio dove sono finché arrivano i dati nuovi (#1332).
      let ricarica = pagina.dataLoaded && !pagina.loadFailed;
      if (!ricarica) {
        mgListLoading.textContent = 'Caricamento…';
        mgListLoading.hidden = false;
        mgList.hidden = true;
        mgListEmpty.hidden = true;
      }

      // DB3: la versione in esecuzione è per definizione l'ultima rilasciata (l'owner gira una
      // build pubblicata). Si legge dal recap aggiornamento, che il main calcola.
      if (!pagina.releasedVersion) {
        try {
          const r = await sendToMain({ type: 'get_update_recap' });
          if (r && r.current) pagina.releasedVersion = r.current;
        } catch (_) { /* gate inattivo: senza versione, done→Risolti come prima */ }
      }
      if (pagina.testDataInjected) return;

      try {
        // TUTTI i feedback, a pagine, solo i campi della lista (#676): un
        // feedback vecchio che torna nei Ricevuti deve esserci. La prima lettura
        // parte all'apertura (init) e qui la si aspetta soltanto.
        const pending = pagina.firstListPromise;
        pagina.firstListPromise = null;
        const vera = Promise.resolve(pending || leggiTutti());
        if (!ricarica && await mostraCopia(vera)) ricarica = true;
        const letti = await vera;
        const fresh = letti.rows;
        if (!pagina.testDataInjected) caricoIncompleto = !letti.complete;
        // Nel frattempo uno spec ha iniettato dati finti? Quelli vincono: la
        // lista vera arrivata dopo non li sovrascrive (era una gara persa a caso,
        // e più il caricamento è veloce più spesso la si perdeva).
        if (pagina.testDataInjected) return;
        pagina.allFeedbacks = ricarica ? LIVE.ricarica(pagina.allFeedbacks, fresh) : fresh;
        pagina.dataLoaded = true;
        caricaLocali();
        pagina.loadFailed = false;
      } catch (err) {
        if (pagina.testDataInjected) return;
        // Una ricarica non riuscita lascia quello che c'era, e lo dice.
        if (ricarica) {
          console.error('[manage] ricarica non riuscita:', err);
          setManageMsg('Lista non ricaricata: resta quella di prima, si riallinea da sola al prossimo giro.', 'err');
          return;
        }
        // Il guasto va RICORDATO, non scritto una volta sola: il primo click su una scheda rirende
        // il riquadro, e senza il flag ci scriverebbe «Nessun feedback» al posto di un guasto.
        pagina.loadFailed = true;
        mgListLoading.hidden = true;
        mgListEmpty.hidden = false;
        // Un permesso che manca non è un guasto (#583): chiamarlo «errore» manda a controllare la
        // rete e a premere Aggiorna, e nessuna delle due cambia qualcosa.
        mgListEmpty.textContent = (err && err.code === 'FEEDBACK_READ_DENIED')
          ? 'I feedback li vede chi li gestisce: accedi con un account amministratore.'
          : 'Errore nel caricamento dei feedback.';
        console.error('[manage] errore caricamento:', err);
        return;
      }

      // Le righe arrivano già in chiaro dal main (#3129): niente secondo viaggio della lista.
      reindexByClient();
      domandeRileggonoLista();
      if (ricarica) ridisegnaListaAlSuoPosto();
      else renderList();
      ridisegnaDettaglioAperto();
      aggiornaSeguiti();
      live.segnaRiuscito();
    }

    // Il dettaglio aperto segue i dati nuovi al suo posto (#1332), come al giro dal vivo: una bozza lo trattiene finché
    // c'è, e il documento si rilegge solo se è cambiato (dettaglioDaRileggere).
    function ridisegnaDettaglioAperto() {
      if (!pagina.selectedId || closeDetailIfGone()) return;
      ridisegnaRispettandoLaBozza(pagina.selectedId);
    }

    return {
      leggiTutti, loadData, ridisegnaDettaglioAperto,
      get inLettura() { return letture > 0; },
      get caricoIncompleto() { return caricoIncompleto; },
      set caricoIncompleto(v) { caricoIncompleto = v; },
    };
  }

  window.SN_MANAGE_CARICAMENTO = { init };
})();
