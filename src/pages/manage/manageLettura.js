// Il resto di UNA segnalazione nella pagina Gestione: conversazione, livelli e allegati che l'elenco non porta, letti
// quando si apre. Tocca il DOM solo dentro init(pagina), che manage.js chiama. Prove: tests/manage-letture-apertura.spec.mjs.

(function () {
  'use strict';

  function init(pagina) {
    const {
      liveSources, FB, mgList, sendToMain, nuovoPassaggio, reindexByClient, feedbackConId, ridisegnaRispettandoLaBozza,
    } = pagina;

    // ── Il resto del feedback, quando serve davvero ──────────────────────────
    //
    // L'elenco scarica una proiezione: niente conversazione, livelli, allegati.
    // Sono i campi che pesano, e una riga non ne mostra nessuno — ma il pannello
    // sì. Qui si completa il feedback aperto, una lettura sola, e si ridisegna.
    // La richiesta in corso si ricorda per id: passare due volte sulla stessa
    // riga non la chiede due volte.
    const dettagliInCorso = new Map();
    // Chi ha già un ridisegno in arrivo con la sua lettura: ridisegnarsi intanto non ne aggiunge un secondo.
    const ridisegnoAtteso = new Set();

    // Una riga la cui lettura NON è tornata (guasto, tempo scaduto, documento
    // sparito) non è uguale a una mai chiesta: senza il segno il pannello resta
    // su «Caricamento…», chi scrive crede che la conversazione sia vuota, e ogni
    // clic ricompra la stessa lettura mancata.
    function segnaDettaglioMancato(key, motivo) {
      // Sul posto: la stessa riga sta anche nell'indice per mittente e nella
      // lista disegnata, e sostituirla lascerebbe quelle copie senza il segno.
      const riga = pagina.allFeedbacks.find((f) => f._id === key);
      if (riga) riga._dettaglioMancato = motivo || 'rete';
    }

    function completaDettaglio(id) {
      const key = String(id || '');
      if (!key) return Promise.resolve(null);
      if (dettagliInCorso.has(key)) return dettagliInCorso.get(key);
      const p = (async () => {
        let rows;
        let decifrato = false;
        try {
          rows = await liveSources.getDettagli([key]);
        } catch (e) {
          segnaDettaglioMancato(key, 'rete');
          throw e;
        }
        if (pagina.isAdmin && rows.length > 0) {
          try {
            const r = await sendToMain({ type: 'feedback_decrypt_fields', list: rows });
            if (r && r.ok && Array.isArray(r.list)) { rows = r.list; decifrato = true; }
          } catch (_) { /* come al caricamento: valori cifrati piuttosto che niente */ }
        }
        const pieno = rows[0];
        if (!pieno) { segnaDettaglioMancato(key, 'sparito'); return null; }
        // La riga può essere cambiata nel frattempo (giro dal vivo): si tiene
        // quella, completata — non si riporta indietro lo stato appena letto.
        const i = pagina.allFeedbacks.findIndex((f) => f._id === key);
        if (i < 0) return null;
        const { _proiezione, _dettaglioMancato, _dettaglioVecchio, ...resto } = pagina.allFeedbacks[i];
        // Della riga si tiene quello che un ELENCO sa: lo stato appena riletto
        // vince su quello di prima. I campi del dettaglio no: quelli qui sono la
        // copia vecchia, e rimetterli sopra il documento appena arrivato
        // cancellerebbe proprio il turno nuovo che si stava aspettando.
        for (const campo of (FB.CAMPI_DETTAGLIO || [])) delete resto[campo];
        // Un documento rimasto cifrato non è il testo intero: la riga leggera resta, e il suo intero lo dà il main.
        if (decifrato) window.SN_RIGHE_RIDOTTE.senzaEstratti(resto);
        pagina.allFeedbacks[i] = { ...pieno, ...resto };
        nuovoPassaggio();
        reindexByClient();
        return pagina.allFeedbacks[i];
      })().finally(() => { dettagliInCorso.delete(key); });
      dettagliInCorso.set(key, p);
      return p;
    }

    // Il testo e il giudizio interi di una riga leggera (#3413): stanno nel main, arrivano in pochi millisecondi e senza
    // rete. Vero se la riga aspettava e adesso è intera.
    const interiInCorso = new Map();
    function rimettiIntero(id) {
      const key = String(id || '');
      const riga = feedbackConId(key);
      if (!riga || !riga._ridotta) return Promise.resolve(false);
      if (!interiInCorso.has(key)) {
        interiInCorso.set(key, FB.interiDalMain([key])
          .then(([intera]) => window.SN_RIGHE_RIDOTTE.completa(pagina.allFeedbacks.find((f) => f._id === key), intera))
          .catch((e) => { console.warn('[manage] testo intero non arrivato:', e?.message || e); return false; })
          .finally(() => interiInCorso.delete(key)));
      }
      return interiInCorso.get(key);
    }
    // Chi si ferma su una riga di solito la apre: al clic il testo c'è già.
    let preparaTimer = null;
    mgList.addEventListener('pointerover', (e) => {
      const item = e.target.closest('.mg-item');
      clearTimeout(preparaTimer);
      if (item && item.dataset.id) preparaTimer = setTimeout(() => rimettiIntero(item.dataset.id), 40);
    });

    // Riprova a leggere il resto, su richiesta dell'owner.
    function riprovaDettaglio(id, btn) {
      const key = String(id || '');
      const riga = pagina.allFeedbacks.find((f) => f._id === key);
      if (!riga) return;
      delete riga._dettaglioMancato;
      // Risponde il tasto, non un ridisegno: ridisegnare adesso cancellerebbe
      // una bozza in corso, che è il danno già visto su questo pannello.
      if (btn) { btn.disabled = true; btn.textContent = 'Riprovo…'; }
      completaDettaglio(key)
        .catch((e) => console.warn('[manage] dettaglio non completato:', e?.message || e))
        .finally(() => { if (pagina.selectedId === key) ridisegnaRispettandoLaBozza(key); });
    }

    // La conversazione in mano non è quella di adesso: o non è mai arrivata
    // (riga d'elenco), o il documento è cambiato sul server dopo che l'avevamo
    // letta. In tutti e due i casi va riletta prima di scriverci sopra.
    function dettaglioDaRileggere(fb) {
      return !!fb && (FB.soloLista(fb) || !!fb._dettaglioVecchio);
    }

    // Il feedback COMPLETO E AGGIORNATO, aspettando la lettura se serve. Chi
    // APPENDE alla conversazione deve passare di qui: una riga d'elenco non ha
    // le note, e una copia vecchia non ha i turni arrivati dopo — scriverci
    // sopra la risposta cancellerebbe il report invece di aggiungersi in coda.
    // Torna null se nel frattempo la riga non c'è più.
    async function feedbackCompleto(id) {
      const key = String(id || '');
      const riga = pagina.allFeedbacks.find((f) => f._id === key);
      if (!riga || !dettaglioDaRileggere(riga)) return riga || null;
      try { await completaDettaglio(key); } catch (_) { /* sotto: una riga non riletta è un no */ }
      const dopo = pagina.allFeedbacks.find((f) => f._id === key) || null;
      // La lettura non è riuscita. Tornare la riga com'è la farebbe passare per
      // «questo feedback non ha altro», e chi appende la risposta o il motivo
      // della riapertura scriverebbe il suo testo AL POSTO del report. Meglio
      // niente: chi chiama lo dice.
      return dettaglioDaRileggere(dopo) ? null : dopo;
    }

    return {
      ridisegnoAtteso, completaDettaglio, rimettiIntero, riprovaDettaglio, dettaglioDaRileggere, feedbackCompleto,
    };
  }

  window.SN_MANAGE_LETTURA = { init };
})();
