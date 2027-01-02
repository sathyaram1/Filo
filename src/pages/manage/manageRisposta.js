// Quello che l'owner scrive nella conversazione dalla pagina Gestione: il motivo di una riapertura e la risposta a un
// chiarimento. Tocca il DOM solo dentro init(pagina), che manage.js chiama. Prove: tests/manage-risposta-rombo.spec.mjs.

(function () {
  'use strict';

  function init(pagina) {
    const {
      MR, mgDetail, mgDetailEmpty, mgOwnerBar, setActionMsg, feedbackCompleto, opzSezioni, renderActions, applyAction,
      statoLeggibile, sendToMain, renderList, collassaFrase, closeSidebar,
    } = pagina;

    const mgReopen        = document.getElementById('mgReopen');
    const mgReopenText    = document.getElementById('mgReopenText');
    const mgReopenCancel  = document.getElementById('mgReopenCancelBtn');
    const mgReopenConfirm = document.getElementById('mgReopenConfirmBtn');

    // Risposta alle domande di Claude (owner-only), nel pannello del rombo verde:
    // bozza ed esito stanno fuori dai nodi che i ridisegni ricostruiscono, un
    // solo invio per volta per pratica.
    const bozzeRisposta = new Map();
    const rispostaInVolo = new Set();
    let esitoRisposta = { text: '', kind: '' };
    // Immagini e file incollati, trascinati o scelti nelle caselle che scrivono nella conversazione (#1331): la risposta
    // del rombo e la riapertura, per pratica, coi tipi e i tetti dell'invio dei feedback.
    const allegatiRisposta = window.SN_MG_ALLEGATI.crea({
      alCambio: (id) => {
        const vecchia = document.querySelector('.mg-liv-risposta .mg-dq-allegati');
        if (vecchia && id === pagina.selectedId) vecchia.replaceWith(allegatiRisposta.riga(id, { disabilitata: rispostaInVolo.has(id) }));
      },
      alMessaggio: (id, testo) => { if (id === pagina.selectedId) setClarifyMsg(testo, testo ? 'err' : ''); },
    });
    const allegatiRiapertura = window.SN_MG_ALLEGATI.crea({
      alCambio: () => disegnaAllegatiRiapertura(),
      alMessaggio: (id, testo) => { if (id === pagina.selectedId) setActionMsg(testo, testo ? 'err' : ''); },
    });

    // Riapertura di un fix già uscito. Come la gemella: chiede COSA manca e lo appende alla
    // conversazione come turno dell'utente, così il report di chi ci ha lavorato resta leggibile.
    const bozzeRiapertura = new Map();
    function scartaRiapertura(id) {
      bozzeRiapertura.delete(id);
      allegatiRiapertura.svuota(id);
    }
    function chiudiRiapertura() {
      if (mgReopen && mgReopen.dataset.per) scartaRiapertura(mgReopen.dataset.per);
      nascondiRiapertura();
    }
    // Aprire un'altra pratica (#4395) o ridisegnare questa non butta il motivo scritto a metà né i suoi allegati.
    function riprendiRiapertura(fb) {
      nascondiRiapertura();
      const testo = (fb && bozzeRiapertura.get(fb._id)) || '';
      if (!mgReopen || !fb || !pagina.isAdmin || !(testo || allegatiRiapertura.di(fb._id).length || allegatiRiapertura.caricando(fb._id))) return;
      if (!MR.ownerActionFor(fb, 'reopen', opzSezioni())) return;
      mgReopen.hidden = false;
      mgReopen.dataset.per = fb._id;
      if (mgReopenText) { mgReopenText.value = testo; mgReopenText.dataset.ripresa = testo; }
      disegnaAllegatiRiapertura();
    }
    function nascondiRiapertura() {
      if (!mgReopen) return;
      mgReopen.hidden = true;
      if (mgReopenText) { mgReopenText.value = ''; mgReopenText.dataset.ripresa = ''; }
      delete mgReopen.dataset.per;
      disegnaAllegatiRiapertura();
      // I due bottoni del modulo vivono nell'HTML: senza riaccenderli qui, una riapertura riuscita li
      // lascerebbe spenti per sempre.
      if (mgReopenConfirm) mgReopenConfirm.disabled = false;
      if (mgReopenCancel) mgReopenCancel.disabled = false;
    }

    function conversazioneIlleggibile(fb) {
      const T = window.SN_FEEDBACK_THREAD;
      const notes = String((fb && fb.notes) || '');
      return !!(T && T.reportUnreadable && T.reportUnreadable(notes));
    }

    const RIAPERTURA_ILLEGGIBILE = 'La conversazione di questo feedback non è leggibile su questo computer '
      + '(manca la chiave privata): riaprirlo adesso sostituirebbe il report. Configura la chiave e riprova.';

    // Il resto della segnalazione non è arrivato: scrivere adesso metterebbe
    // questo testo al posto del report. Vale per tutti i tasti che appendono
    // alla conversazione, quindi la frase sta in un posto solo.
    const CONVERSAZIONE_NON_ARRIVATA = 'La conversazione di questa segnalazione non è arrivata: '
      + 'scrivere adesso la sostituirebbe. Riprova dal pannello qui sopra.';

    function apriRiapertura() {
      if (!mgReopen) return;
      const fb = pagina.allFeedbacks.find((f) => f._id === pagina.selectedId);
      if (!fb) return;
      // Come per la risposta ai chiarimenti: non si riscrive una conversazione che non si è letta.
      if (conversazioneIlleggibile(fb)) { setActionMsg(RIAPERTURA_ILLEGGIBILE, 'err'); return; }
      setActionMsg('', '');
      mgReopen.hidden = false;
      mgReopen.dataset.per = fb._id;
      disegnaAllegatiRiapertura();
      if (mgReopenText) mgReopenText.focus();
    }

    function disegnaAllegatiRiapertura() {
      const posto = document.getElementById('mgReopenAllegati');
      if (!posto) return;
      const id = mgReopen && mgReopen.dataset.per;
      posto.replaceChildren(...(id ? [allegatiRiapertura.riga(id)] : []));
    }
    if (mgReopenText) allegatiRiapertura.collega(mgReopenText, () => (mgReopen && mgReopen.dataset.per) || '');

    async function confermaRiapertura() {
      // Quello che l'owner ha scritto si legge PRIMA di ogni attesa, come nella
      // gemella che risponde a un chiarimento: durante l'attesa la casella può
      // svuotarsi, e allora si riaprirebbe la segnalazione senza il motivo.
      const reason = mgReopenText ? (mgReopenText.value || '').trim() : '';
      const per = (mgReopen && mgReopen.dataset.per) || '';
      if (per && allegatiRiapertura.caricando(per)) { setActionMsg('Aspetta che gli allegati finiscano di caricarsi.', 'err'); return; }
      const atts = per === pagina.selectedId ? allegatiRiapertura.di(per) : [];
      // La conversazione su cui si appende va letta PRIMA: dall'elenco arriva
      // senza note, e appenderci sopra il motivo le cancellerebbe.
      const fb = await feedbackCompleto(pagina.selectedId);
      if (!fb) { setActionMsg(CONVERSAZIONE_NON_ARRIVATA, 'err'); return; }
      const azione = MR.ownerActionFor(fb, 'reopen', opzSezioni());
      if (!azione) {
        chiudiRiapertura();
        renderActions(fb);
        setActionMsg('Questa segnalazione non è più riapribile: lo stato è cambiato.', 'err');
        return;
      }
      const oldNotes = String(fb.notes || '');
      if (conversazioneIlleggibile(fb)) { setActionMsg(RIAPERTURA_ILLEGGIBILE, 'err'); return; }
      let extra = null;
      const T = window.SN_FEEDBACK_THREAD;
      if (reason || (atts.length && T)) {
        const ts = new Date().toLocaleString('it-IT', { dateStyle: 'short', timeStyle: 'short' });
        const newNotes = T
          ? T.appendUserTurn(oldNotes, reason, { ts, label: 'Riaperto il', attachments: atts })
          : (oldNotes ? `${oldNotes}\n\n--- Riaperto il ${ts} ---\n${reason}` : `--- Riaperto il ${ts} ---\n${reason}`);
        extra = { notes: newNotes };
      }
      applyAction(azione, extra);
    }

    if (mgReopenCancel) mgReopenCancel.addEventListener('click', () => { chiudiRiapertura(); });
    if (mgReopenConfirm) mgReopenConfirm.addEventListener('click', confermaRiapertura);
    if (mgReopenText) {
      mgReopenText.addEventListener('input', () => {
        const per = mgReopen && mgReopen.dataset.per;
        if (!per) return;
        if (mgReopenText.value.trim()) bozzeRiapertura.set(per, mgReopenText.value); else bozzeRiapertura.delete(per);
      });
      mgReopenText.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') { e.preventDefault(); chiudiRiapertura(); }
        else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); confermaRiapertura(); }
      });
    }

    // La casella della risposta e il rombo verde della fila nascono dalla stessa domanda.
    function rispostaOfferta(fb) {
      return !!(pagina.isAdmin && fb && statoLeggibile(fb) && MR.aspettaRisposta(fb));
    }
    function scriviBozzaRisposta(casella) {
      if (!pagina.selectedId) return;
      const v = casella.value || '';
      if (v) bozzeRisposta.set(pagina.selectedId, v); else bozzeRisposta.delete(pagina.selectedId);
    }
    function tastiRisposta(e) {
      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); sendClarifyReply(e.currentTarget); }
    }

    function riflettiEsitoRisposta(el) {
      el.textContent = esitoRisposta.text;
      el.className = 'mg-action-msg' + (esitoRisposta.kind ? ` mg-${esitoRisposta.kind}` : '');
    }
    function setClarifyMsg(text, kind) {
      esitoRisposta = { text: text || '', kind: kind || '' };
      const el = document.getElementById('mgSideRispostaMsg');
      if (el) riflettiEsitoRisposta(el);
    }

    // Risposta dell'owner a un feedback in `clarify`: la risposta si appende alle
    // note (come turno utente, preservando lo storico) e il feedback rientra in
    // coda (todo) per la prossima passata.
    async function sendClarifyReply(origine) {
      if (!pagina.selectedId) return;
      const id = pagina.selectedId;
      if (rispostaInVolo.has(id)) return;
      const reply = (bozzeRisposta.get(id) || '').trim();
      if (allegatiRisposta.caricando(id)) { setClarifyMsg('Aspetta che gli allegati finiscano di caricarsi.', 'err'); return; }
      const atts = allegatiRisposta.di(id);
      if (!reply && !atts.length) { const c = document.getElementById('mgSideRispostaText') || origine; if (c) c.focus(); return; }
      // Come la riapertura: la conversazione si legge intera prima di
      // appenderci la risposta, o al suo posto resterebbe la sola risposta.
      const fb = await feedbackCompleto(id);
      if (!fb) { setClarifyMsg(CONVERSAZIONE_NON_ARRIVATA, 'err'); return; }
      const oldNotes = fb.notes || '';
      // Da quando il report viaggia cifrato, la conversazione può arrivare qui
      // illeggibile (chiave assente, o decifratura fallita e al suo posto un
      // segnaposto). Appenderci sopra la risposta e risalvare cancellerebbe il
      // report vero: si scrive solo su ciò che si è potuto leggere.
      const T = window.SN_FEEDBACK_THREAD;
      if (T && T.reportUnreadable && T.reportUnreadable(oldNotes)) {
        setClarifyMsg('La conversazione di questo feedback non è leggibile su questo computer (manca la chiave privata): '
          + 'rispondere adesso la sostituirebbe. Configura la chiave e riprova.', 'err');
        return;
      }
      // Lo stesso guardiano delle azioni di stato: in coda ci si rimette solo da dove la tabella
      // condivisa lo prevede.
      if (fb && !MR.ownerActionAllowsStatus(fb, 'todo', opzSezioni())) {
        setClarifyMsg('Lo stato di questa segnalazione è cambiato: aggiorna e riprova.', 'err');
        return;
      }
      if (!T && !reply) { setClarifyMsg('Gli allegati da soli non si possono mandare qui: scrivi anche due parole.', 'err'); return; }
      const newNotes = T
        ? T.appendUserTurn(oldNotes, reply, { attachments: atts })
        : (oldNotes ? `${oldNotes}\n\n${reply}` : reply);

      rispostaInVolo.add(id);
      bottoneRisposta();
      setClarifyMsg('Invio in corso…', '');
      try {
        const r = await sendToMain({ type: 'feedback_update', id, status: 'todo', notes: newNotes });
        if (!r || r.ok === false) throw new Error((r && r.error) || 'aggiornamento rifiutato');
        if (fb) { fb.status = 'todo'; fb.notes = newNotes; }
        bozzeRisposta.delete(id);
        allegatiRisposta.svuota(id);
        // Nell'attesa l'owner può aver aperto un ALTRO feedback. Il dato è
        // salvato lo stesso e la lista si ridisegna, ma il pannello NON si tocca:
        // chiuderlo adesso chiuderebbe il dettaglio dell'altro feedback, che
        // sparirebbe sotto le mani senza motivo apparente.
        if (pagina.selectedId !== id) { renderList(); return; }
        // Il feedback non è più in chiarimento: esce dalla tab Ricevuti.
        pagina.selectedId = null;
        mgDetail.hidden = true;
        mgDetailEmpty.hidden = false;
        collassaFrase();
        if (mgOwnerBar) mgOwnerBar.hidden = true;
        closeSidebar();
        renderList();
      } catch (e) {
        if (pagina.selectedId !== id) return;
        setClarifyMsg(e.message || 'Errore nell\'invio', 'err');
      } finally {
        rispostaInVolo.delete(id);
        bottoneRisposta();
      }
    }

    // Il tasto è uno solo e segue la pratica che il pannello mostra ADESSO.
    function bottoneRisposta() {
      const b = document.getElementById('mgSideRispostaBtn');
      if (b) b.disabled = rispostaInVolo.has(pagina.selectedId);
    }

    // Nel pannello del rombo verde, sotto le domande: l'unico posto dove si risponde (#1061).
    function pannelloRisposta(fb) {
      const box = document.createElement('div');
      box.className = 'mg-liv-risposta';
      const t = document.createElement('textarea');
      t.id = 'mgSideRispostaText';
      t.className = 'mg-accept-comment';
      t.rows = 3;
      t.placeholder = 'Rispondi a Claude…';
      t.value = bozzeRisposta.get(fb._id) || '';
      t.addEventListener('input', () => scriviBozzaRisposta(t));
      t.addEventListener('keydown', tastiRisposta);
      allegatiRisposta.collega(t, fb._id);
      const riga = document.createElement('div');
      riga.className = 'mg-actions-row';
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'sn-btn';
      btn.id = 'mgSideRispostaBtn';
      btn.textContent = 'Invia risposta';
      btn.title = 'La risposta entra nella conversazione e la segnalazione torna in coda.';
      btn.disabled = rispostaInVolo.has(fb._id);
      btn.addEventListener('click', () => sendClarifyReply(t));
      const msg = document.createElement('span');
      msg.id = 'mgSideRispostaMsg';
      msg.setAttribute('role', 'status');
      riflettiEsitoRisposta(msg);
      riga.appendChild(btn); riga.appendChild(msg);
      box.appendChild(t);
      box.appendChild(allegatiRisposta.riga(fb._id, { disabilitata: rispostaInVolo.has(fb._id) }));
      box.appendChild(riga);
      return box;
    }

    return {
      mgReopenConfirm, mgReopenCancel, chiudiRiapertura, riprendiRiapertura, scartaRiapertura, apriRiapertura, rispostaOfferta, setClarifyMsg, pannelloRisposta,
    };
  }

  window.SN_MANAGE_RISPOSTA = { init };
})();
