// L'avviso di Gestione quando lo stato delle segnalazioni non si legge (#1042): perché, e il tasto che carica la
// chiave privata dei feedback. La chiave non passa di qui: la finestra di scelta la apre il main, che risponde solo
// com'è andata. Prove: tests/manage-accesso-chiave.spec.mjs.

(function () {
  'use strict';

  const MSG = (window.SN_MSG && window.SN_MSG.MSG) || {};
  const STATO = MSG.FEEDBACK_CHIAVE_STATO || 'feedback_chiave_stato';
  const CARICA = MSG.FEEDBACK_CHIAVE_CARICA || 'feedback_chiave_carica';
  const CAMBIATA = MSG.FEEDBACK_CHIAVE_CAMBIATA || 'feedback_chiave_cambiata';

  const CODA = ' Le trovi tutte qui sotto, in un elenco solo.';
  const TESTI = {
    manca: 'Questo computer non può leggere lo stato delle segnalazioni: manca la chiave privata dei feedback.' + CODA,
    altra: 'Questo computer non può leggere lo stato delle segnalazioni: la chiave privata che ha non lo apre.' + CODA,
  };

  // `el` il riquadro dell'avviso, `invia(msg)` verso il main, `ricarica()` rilegge le segnalazioni.
  function crea({ el, invia, ricarica }) {
    let stato = null;     // { presente, fonte, salvabile, motivo } dal main, mai la chiave
    let esito = null;     // { kind, text } dell'ultimo tentativo
    let inCorso = false;
    let visibile = false;
    let disegnato = '';
    let propriaAt = 0;

    // Si ridisegna solo se cambia qualcosa: l'avviso torna a ogni ridisegno della lista, e il tasto non deve muoversi.
    function disegna() {
      if (!el || !visibile) return;
      const firma = JSON.stringify([stato, esito, inCorso]);
      if (firma === disegnato && el.childNodes.length) return;
      disegnato = firma;
      el.textContent = '';
      const testo = document.createElement('span');
      testo.textContent = stato && stato.presente ? TESTI.altra : TESTI.manca;
      el.appendChild(testo);
      // Senza un portachiavi di sistema il tasto non potrebbe funzionare: al suo posto il perché.
      if (stato && stato.salvabile === false) {
        const no = document.createElement('span');
        no.className = 'mg-chiave-esito';
        no.dataset.kind = 'err';
        no.textContent = stato.motivo || '';
        el.appendChild(no);
        return;
      }
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.id = 'mgChiaveCarica';
      btn.className = 'sn-btn sn-btn-secondary mg-chiave-btn';
      btn.textContent = 'Carica la chiave';
      btn.title = 'Scegli il file con la chiave privata dei feedback: Filo la custodisce cifrata su questo computer.';
      btn.disabled = inCorso;
      btn.addEventListener('click', carica);
      el.appendChild(btn);
      if (esito) {
        const s = document.createElement('span');
        s.className = 'mg-chiave-esito';
        s.id = 'mgChiaveEsito';
        s.setAttribute('role', 'status');
        s.dataset.kind = esito.kind;
        s.textContent = esito.text;
        el.appendChild(s);
      }
    }

    async function leggiStato() {
      try {
        const r = await invia({ type: STATO });
        stato = r && r.ok ? { presente: !!r.presente, fonte: r.fonte || null, salvabile: r.salvabile !== false, motivo: r.motivo || '' } : null;
      } catch (_) { stato = null; }
      disegna();
    }

    async function carica() {
      if (inCorso) return;
      inCorso = true;
      esito = { kind: 'wait', text: 'Scegli il file nella finestra che si è aperta.' };
      disegna();
      let r = null;
      try { r = await invia({ type: CARICA }); } catch (_) { r = null; }
      inCorso = false;
      if (r && r.ok) {
        propriaAt = Date.now();
        // L'ambiente o il .env dello sviluppo vincono sul file: lo si dice, invece di far credere che valga questa.
        esito = r.fonte === 'file'
          ? { kind: 'ok', text: 'Chiave caricata: rileggo le segnalazioni…' }
          : { kind: 'warn', text: 'Chiave salvata, ma su questo computer vale quella impostata per lo sviluppo.' };
        await leggiStato();
        ricarica();
        return;
      }
      esito = r && r.annullato ? null : { kind: 'err', text: (r && r.error) || 'Chiave non caricata: riprova.' };
      disegna();
    }

    function mostra(si) {
      visibile = !!si;
      if (!visibile) return;
      if (!stato) leggiStato();
      disegna();
    }

    // Un'altra finestra l'ha caricata: questa rilegge come se l'avesse fatto lei.
    if (window.filo && typeof window.filo.onBroadcast === 'function') {
      window.filo.onBroadcast((m) => {
        // Il proprio carico arriva anche come annuncio, prima o dopo la risposta: si rilegge una volta sola.
        if (!m || m.type !== CAMBIATA || inCorso || Date.now() - propriaAt < 5000) return;
        leggiStato();
        ricarica();
      });
    }

    return { mostra };
  }

  window.SN_MG_CHIAVE = { crea, TESTI };
})();
