// Le azioni di stato nel dettaglio della pagina Gestione: i tasti che offre MR.ownerActions, la scrittura che li segue
// e «Fidato e in coda». Tocca il DOM solo dentro init(pagina), che manage.js chiama. Prove: tests/fidato-e-in-coda.spec.mjs.

(function () {
  'use strict';

  function init(pagina) {
    const {
      TAB_LABELS, MR, FUSIONI, FILA, mgActions, mgActionsRow, mgSideBody, mgReopenConfirm, mgReopenCancel, FB,
      FIDUCIA_SEGNA, mgDetail, mgDetailEmpty, mgManage, mgOwnerBar, chiudiRiapertura, riprendiRiapertura, scartaRiapertura, chiudiConfermaSegno, setActionMsg,
      opzSezioni, apriDomandaDelFeedback, apriRiapertura, aggiornaBottoneSegno, fraseAlSicuro, mostraFrase, sendToMain,
      updateTabCounts, fiduciaScritta, toast, renderList, collassaFrase, closeSidebar, setManageMsg, reflectManage,
      openDetail,
    } = pagina;

    const mgAcceptComment = document.getElementById('mgAcceptComment');
    // Il commento scritto a metà, per pratica: aprirne un'altra (il lavoro di partenza, #4395) e tornare lo ritrova.
    const bozzeCommento = new Map();

    // ── «💻 Lavoro server» sul rombo azzurro (#913, #1575) ────────────────────
    // Il segno a mano non c'è più: lo mette il server quando chi lavora lo chiede (#1358). Resta l'uscita dei rombi
    // azzurri nati prima, dove il sì dell'owner vale anche alla fusione: un segnalato si guarda prima.
    const TITOLO_LAVORO_LOCALE = `Diventa un lavoro server e torna nella ${TAB_LABELS.queue}. Lo lavorano le routine se in Automazioni i lavori server sono accesi, altrimenti una sessione. La fusione non aspetta il tuo sì.`;
    function titoloLavoroLocale(fb) {
      const c = MR.localApprovalCheck(fb, { releasedVersion: pagina.releasedVersion, fusioni: FUSIONI.fusioni });
      return c.segnalato ? `${TITOLO_LAVORO_LOCALE} Attenzione: ${c.segnalato}, guardalo prima.` : TITOLO_LAVORO_LOCALE;
    }

    // L'etichetta di stato non si scrive nel dettaglio (scelta dell'owner): lo dicono il colore
    // della scheda e le forme, e la decisione presa si legge nel pannello del triangolo.

    // Ogni azione ha un id stabile, così resta indirizzabile da fuori. Archivia e Ripristina
    // condividono l'id: sono i due versi della stessa azione e non compaiono mai insieme.
    const ACTION_BTN_ID = {
      accept: 'mgAcceptBtn',
      accept_local: 'mgAcceptLocalBtn',
      confirm_attack: 'mgConfirmBtn',
      confirm_spam: 'mgConfirmSpamBtn',
      archive: 'mgArchiveBtn',
      restore: 'mgArchiveBtn',
      resolve: 'mgResolveBtn',
      reopen: 'mgReopenBtn',
    };
    const ACTION_TITLE = {
      accept: `Approva la segnalazione: va nella ${TAB_LABELS.queue}`,
      accept_local: TITOLO_LAVORO_LOCALE,
      confirm_attack: 'Conferma che è un attacco: esce dai Ricevuti e resta consultabile negli Archiviati',
      confirm_spam: 'Conferma che è spam: esce dai Ricevuti e resta consultabile negli Archiviati',
      archive: 'Sposta la segnalazione negli archiviati',
      restore: 'Riporta la segnalazione in coda',
      resolve: 'Chiudi la segnalazione a mano',
      reopen: 'Riapri spiegando cosa manca ancora',
    };
    // A fila accesa l'approvazione dice il posto che la pratica avrà davvero: senza priorità non entra in fila (#3114.1).
    function titoloApprova(a, fb) {
      const base = ACTION_TITLE[a.key] || a.label;
      const P = window.SN_FILA_POSTI;
      if (a.key !== 'accept' || !FILA || !FILA.attiva() || !P) return base;
      const p = P.postoDi(fb);
      if (!p || p.posto !== P.POSTO.fuori) return base;
      return `${base}. Senza priorità resta ${P.VOCI[p.posto].nome.toLowerCase()}, da giudicare, finché non riceve un posto: dal giro di lettura, o da te col tasto destro sulla riga.`;
    }
    const TASTO_MANDA_CORREZIONE = window.SN_TASTI ? window.SN_TASTI.etichetta('Ctrl+Invio') : 'Ctrl+Invio';
    const TITOLO_CORREZIONE = `Torna a chi corregge, col testo scritto sopra (${TASTO_MANDA_CORREZIONE})`;
    const ETICHETTA_SENZA_TESTO = MR.CORREZIONE.etichettaSenzaTesto;
    const AVVISO_SENZA_TESTO = MR.CORREZIONE.avviso;
    const ACTION_PROGRESS = {
      accept: 'Metto in coda…',
      accept_local: 'Lo passo ai lavori server…',
      confirm_attack: 'Conferma in corso…',
      confirm_spam: 'Conferma in corso…',
      archive: 'Archivio…',
      restore: 'Ripristino…',
      resolve: 'Chiudo…',
      reopen: 'Riapro…',
    };

    function renderActions(fb) {
      if (!mgActions || !mgActionsRow) return;
      disarmaCorrezione();
      riprendiRiapertura(fb);
      chiudiConfermaSegno();
      setActionMsg('', '');
      mgActionsRow.querySelectorAll('button').forEach((b) => b.remove());
      const azioni = (pagina.isAdmin && fb) ? MR.ownerActions(fb, opzSezioni()) : [];
      // Chi aspetta una domanda si sblocca rispondendo lì: è la prima azione, e la sola strada per farlo ripartire.
      const domandaId = (pagina.isAdmin && fb) ? MR.aspettaDomanda(fb) : '';
      mgActions.hidden = !azioni.length && !domandaId;
      if (domandaId) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'sn-btn';
        b.id = 'mgDomandaBtn';
        b.dataset.domanda = domandaId;
        b.textContent = `Rispondi alla domanda ${domandaId}`;
        b.title = 'Si risponde in un posto solo: la domanda, con le sue opzioni. La risposta fa ripartire il lavoro.';
        b.addEventListener('click', () => apriDomandaDelFeedback(domandaId));
        mgActionsRow.appendChild(b);
      }
      if (!azioni.length) {
        if (mgAcceptComment) mgAcceptComment.hidden = true;
        return;
      }
      // Il commento di revisione accompagna le decisioni sui Ricevuti; altrove non c'è niente da
      // commentare e la casella sarebbe rumore.
      if (mgAcceptComment) {
        const conCommento = azioni.some((a) => a.kind === 'accept' || a.kind === 'reject');
        mgAcceptComment.hidden = !conCommento;
        mgAcceptComment.value = bozzeCommento.get(fb._id) || '';
        mgAcceptComment.dataset.ripresa = mgAcceptComment.value;
        mgAcceptComment.placeholder = azioni.some((a) => a.correzione)
          ? MR.CORREZIONE.segnaposto
          : MR.classifyBlock(fb)
            ? 'Commento (opzionale): perché lo sblocchi…'
            : 'Commento (opzionale): perché lo approvi…';
      }
      for (const a of azioni) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'sn-btn' + (a.primary ? '' : ' sn-btn-secondary');
        const id = ACTION_BTN_ID[a.key];
        if (id) b.id = id;
        b.dataset.actionKey = a.key;
        if (a.correzione) b.dataset.correzione = '1';
        b.textContent = a.label;
        b.title = a.titolo || (a.correzione ? TITOLO_CORREZIONE
          : a.key === 'accept_local' ? titoloLavoroLocale(fb) : titoloApprova(a, fb));
        b.addEventListener('click', (e) => {
          if (a.kind === 'reopen') { apriRiapertura(); return; }
          applyAction(a, null, { btn: b, detail: e.detail });
        });
        mgActionsRow.appendChild(b);
      }
      // Chi chiede la fiducia, chiunque l'abbia aperto: i due gesti in uno, primo e pieno (#3225.2); «→ In coda» resta.
      if (pagina.isAdmin && MR.fidatoEInCoda(fb, opzSezioni())) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'sn-btn';
        b.id = 'mgFidatoInCodaBtn';
        b.textContent = '🤝 Fidato e in coda';
        b.title = TITOLO_FIDATO_IN_CODA;
        b.addEventListener('click', () => fidatoEInCodaGesto(fb._id));
        const coda = mgActionsRow.querySelector('#mgAcceptBtn');
        if (coda) coda.className = 'sn-btn sn-btn-secondary';
        mgActionsRow.insertBefore(b, coda || mgActionsRow.firstChild);
      }
      aggiornaBottoneSegno(fb);
    }

    // «Segna fidato» mette in coda senza passare da applyAction, e il ridisegno svuota la casella: il commento scritto
    // sopra i tasti si salva prima, e senza di lui il gesto non parte (#3917).
    async function commentoAlSicuro(id) {
      const reviewComment = pagina.selectedId === id && mgAcceptComment && !mgAcceptComment.hidden ? mgAcceptComment.value.trim() : '';
      if (!reviewComment) return;
      const campi = { reviewComment, reviewedAt: new Date().toISOString() };
      const r = await sendToMain(Object.assign({ type: 'feedback_update', id }, campi));
      if (!r || r.ok === false) throw new Error(`il commento non si è salvato. ${(r && r.error) || 'Il server non ha risposto.'}`);
      const fb = pagina.allFeedbacks.find((f) => f._id === id);
      if (fb) Object.assign(fb, campi);
      if ((bozzeCommento.get(id) || '').trim() === reviewComment) bozzeCommento.delete(id);
    }
    function ridisegnaTenendoIlCommento(fb) {
      const testo = mgAcceptComment ? mgAcceptComment.value : '';
      renderActions(fb);
      if (mgAcceptComment && !mgAcceptComment.hidden) mgAcceptComment.value = testo;
    }

    // Una scrittura in volo spegne TUTTA la riga, non solo il bottone premuto:
    // «Archivia» premuto mentre «→ In coda» è ancora in volo scriverebbe due
    // decisioni sulla stessa segnalazione.
    let azioniInVolo = false;
    function setActionsBusy(busy) {
      azioniInVolo = !!busy;
      if (mgActionsRow) mgActionsRow.querySelectorAll('button').forEach((b) => { b.disabled = !!busy; });
      if (mgSideBody) mgSideBody.querySelectorAll('[data-strada]').forEach((b) => { b.disabled = !!busy; });
      if (mgReopenConfirm) mgReopenConfirm.disabled = !!busy;
      if (mgReopenCancel) mgReopenCancel.disabled = !!busy;
    }

    // Una correzione senza testo parte solo al secondo gesto sullo stesso tasto (#2575): chi riprende non saprebbe cosa
    // correggere. L'avviso sta nella casella vuota, dove si rimedia, e non sposta il tasto; scrivere o cambiare scheda disarma.
    let correzioneArmata = null;
    let correzioneTimer = null;
    function disarmaCorrezione() {
      if (correzioneTimer) { clearTimeout(correzioneTimer); correzioneTimer = null; }
      const btn = correzioneArmata;
      correzioneArmata = null;
      if (!btn) return;
      window.SN_CONFERMA_SUL_POSTO.disarma(btn, btn.dataset.etichetta || btn.textContent);
      avvisoSenzaTesto(false);
    }
    function avvisoSenzaTesto(acceso) {
      if (!mgAcceptComment) return;
      if (acceso) {
        if (mgAcceptComment.dataset.segnaposto == null) mgAcceptComment.dataset.segnaposto = mgAcceptComment.placeholder;
        mgAcceptComment.placeholder = AVVISO_SENZA_TESTO;
      } else if (mgAcceptComment.dataset.segnaposto != null) {
        mgAcceptComment.placeholder = mgAcceptComment.dataset.segnaposto;
        delete mgAcceptComment.dataset.segnaposto;
      }
      mgAcceptComment.classList.toggle('mg-accept-comment--avviso', !!acceso);
    }
    function correzioneDaConfermare(action, comment, gesto) {
      if (!action.correzione || comment) return false;
      const btn = gesto && gesto.btn;
      if (btn && correzioneArmata === btn) {
        // La coda di un doppio clic non è la conferma.
        if (gesto.detail > 1) return true;
        disarmaCorrezione();
        return false;
      }
      disarmaCorrezione();
      if (!btn) return true;
      btn.dataset.etichetta = btn.textContent;
      window.SN_CONFERMA_SUL_POSTO.arma(btn, ETICHETTA_SENZA_TESTO);
      correzioneArmata = btn;
      correzioneTimer = setTimeout(disarmaCorrezione, 8000);
      avvisoSenzaTesto(true);
      return true;
    }
    if (mgAcceptComment) {
      mgAcceptComment.addEventListener('input', () => {
        const testo = mgAcceptComment.value;
        if (pagina.selectedId && testo.trim()) bozzeCommento.set(pagina.selectedId, testo);
        else bozzeCommento.delete(pagina.selectedId);
        if (correzioneArmata && testo.trim()) disarmaCorrezione();
      });
      // Invio va a capo; Ctrl+Invio (Cmd sul Mac) manda la correzione passando dal tasto, avviso compreso.
      mgAcceptComment.addEventListener('keydown', (e) => {
        if (e.key !== 'Enter' || !(e.ctrlKey || e.metaKey) || e.isComposing) return;
        const btn = mgActionsRow && mgActionsRow.querySelector('button[data-correzione]');
        if (!btn || btn.disabled) return;
        e.preventDefault();
        btn.click();
      });
    }

    // Il cammino UNICO di ogni azione di stato del pannello. `gesto` ({ btn, detail }): il tasto premuto, per l'avviso sul posto.
    // → { ok, motivo }: chi la compone con un altro gesto (Fidato e in coda) dice perché non è andata.
    async function applyAction(action, extra, gesto) {
      if (!pagina.selectedId || !action) return { ok: false, motivo: 'nessun feedback aperto' };
      const id = pagina.selectedId;
      const fb = pagina.allFeedbacks.find((f) => f._id === id);
      if (!fb) return { ok: false, motivo: 'feedback non trovato' };
      // Il guardiano sta SOTTO ai pulsanti: si scrive solo uno stato che la segnalazione offre
      // adesso, o un pannello rimasto aperto riscrive un attacco confermato ad «archiviato».
      if (!MR.ownerActionAllowsStatus(fb, action.to, opzSezioni())) {
        renderActions(fb);
        setActionMsg('Lo stato di questa segnalazione è cambiato: questa azione non è più disponibile.', 'err');
        return { ok: false, motivo: 'il suo stato è cambiato e l’azione non c’è più' };
      }
      const testoCorrezione = (mgAcceptComment && !mgAcceptComment.hidden) ? (mgAcceptComment.value || '').trim() : '';
      if (correzioneDaConfermare(action, testoCorrezione, gesto)) return { ok: false, motivo: 'aspetta la conferma' };
      // La riga per chi ha segnalato parte PRIMA del cambio di stato, e il
      // cambio di stato non parte se lei non è arrivata: chiudere una
      // segnalazione buttando via l'unica frase che il mittente leggerà è il
      // modo più facile di perderla, e succedeva in silenzio.
      // Il commento della revisione si legge PRIMA dell'attesa qui sotto: nel
      // frattempo la casella può svuotarsi, e il "perché" andrebbe perso senza
      // che niente lo dica.
      const comment = testoCorrezione;
      setActionsBusy(true);
      const fraseOk = await fraseAlSicuro();
      if (!fraseOk) {
        setActionsBusy(false);
        setActionMsg('La frase per chi ha segnalato non si è salvata: riprova prima di cambiare stato.', 'err');
        mostraFrase(true);
        return { ok: false, motivo: 'la frase per chi ha segnalato non si è salvata' };
      }
      // Nell'attesa l'owner può essere passato a un'altra segnalazione: l'azione era per questa.
      if (pagina.selectedId !== id) { setActionsBusy(false); return { ok: false, motivo: 'hai aperto un altro feedback prima che partisse' }; }
      const payload = { type: 'feedback_update', id, status: action.to };
      const locale = { status: action.to };
      if (action.kind === 'accept' || action.kind === 'reject') {
        const decision = action.kind === 'accept' ? 'accepted' : 'rejected';
        payload.reviewDecision = decision;
        payload.reviewComment = comment;
        payload.reviewedAt = new Date().toISOString();
        locale.reviewDecision = decision;
        locale.reviewComment = comment;
        locale.reviewedAt = payload.reviewedAt;
      }
      // Archiviazione a mano = scelta esplicita: vince per sempre sull'auto-archiviazione a punteggio
      // (DC3), in un verso e nell'altro.
      if (action.kind === 'archive') { payload.archiveOverride = 'archived'; locale.archiveOverride = 'archived'; }
      if (action.kind === 'restore') { payload.archiveOverride = 'keep_open'; locale.archiveOverride = 'keep_open'; }
      if (extra && typeof extra.notes === 'string') { payload.notes = extra.notes; locale.notes = extra.notes; }
      // #913: il segno, e il sì dell'owner a chi ne ha bisogno, nella stessa scrittura dell'approvazione. Il CHI lo
      // mette il main.
      if (action.locale) { payload.localOnly = true; if (action.approva) payload.localApproval = true; }

      setActionsBusy(true);
      setActionMsg(action.correzione ? 'Rimando in correzione…' : (ACTION_PROGRESS[action.key] || 'Salvo…'), '');
      try {
        const r = await sendToMain(payload);
        if (!r || r.ok === false) throw new Error((r && r.error) || 'aggiornamento rifiutato');
        if (action.locale) {
          const segno = { by: (r && r.by) || 'te', at: Number(r && r.at) || Date.now() };
          locale.localOnly = segno;
          if (action.approva) locale.localApproval = { ...segno };
        }
        Object.assign(fb, locale);
        bozzeCommento.delete(id);
        scartaRiapertura(id);
        updateTabCounts();
        if (action.locale) {
          const num = FB.formatNum(fb.seq, fb.subSeq);
          // Il sì dato leggendo il testo nei Ricevuti è anche fiducia (SPEC-DOMANDE.md §1.1): senza, la fusione
          // del lavoro locale tornerebbe a chiederlo. La scrive il server.
          let fiducia = '';
          if (!MR.isFidato(fb)) {
            const f = await sendToMain({ type: FIDUCIA_SEGNA, feedbackId: id }).catch((err) => ({ ok: false, error: err.message }));
            // Il server può lasciarlo non fidato anche col sì dell'owner (una radice che nessun timbro toglie): vale la sua risposta.
            if (f && f.ok && f.fiducia !== 'non_fidato') fiduciaScritta(fb, true, null);
            else if (f && f.ok) fiducia = ' Resta non fidato: porta una radice che nessun timbro toglie, e alla fusione ti chiederà il via libera.';
            else fiducia = ` Non segnato fidato: ${(f && f.error) || 'il server non ha risposto'}.`;
          }
          toast(`${num ? `#${num}` : 'Il feedback'} è nella ${TAB_LABELS.queue} come lavoro server.${fiducia}`, fiducia ? 'err' : 'ok');
        }
        // Nell'attesa l'owner può aver aperto un ALTRO feedback. Il dato è
        // salvato lo stesso e la lista si ridisegna, ma il pannello NON si tocca:
        // chiuderlo adesso chiuderebbe il dettaglio dell'altro feedback, che
        // sparirebbe sotto le mani senza motivo apparente.
        if (pagina.selectedId !== id) { renderList(); return { ok: true }; }
        // La segnalazione cambia sezione: chiudi il dettaglio e ricalcola la lista.
        pagina.selectedId = null;
        mgDetail.hidden = true;
        mgDetailEmpty.hidden = false;
        mgActions.hidden = true;
        collassaFrase();
        mgManage.hidden = true;
        if (mgOwnerBar) mgOwnerBar.hidden = true;
        chiudiRiapertura();
        chiudiConfermaSegno();
        closeSidebar();
        renderList();
        return { ok: true };
      } catch (e) {
        setActionsBusy(false);
        if (pagina.selectedId === id) setActionMsg(e.message || 'Errore', 'err');
        return { ok: false, motivo: e.message || 'errore' };
      }
    }

    // «Fidato e in coda» (#3140): Segna fidato e poi «→ In coda», i due cammini di sempre. Se il secondo non va resta
    // fidato, e il messaggio dice che non è in coda e perché.
    const TITOLO_FIDATO_IN_CODA = 'Segna fidato e mette in coda';
    async function fidatoEInCodaGesto(id) {
      const fb = pagina.allFeedbacks.find((f) => f._id === id);
      if (!fb || !pagina.isAdmin || azioniInVolo || !MR.fidatoEInCoda(fb, opzSezioni())) return;
      const num = FB.formatNum(fb.seq, fb.subSeq);
      const chi = num ? ` (#${num})` : '';
      const dove = (testo, tono) => { if (pagina.selectedId === id) setActionMsg(testo, tono); else setManageMsg(testo, tono); };
      setActionsBusy(true);
      dove('Lo segno fidato…', '');
      let r;
      try {
        await commentoAlSicuro(id);
        r = await sendToMain({ type: FIDUCIA_SEGNA, feedbackId: id });
        if (!r || r.ok === false) throw new Error((r && r.error) || 'il server non ha risposto');
      } catch (e) {
        setActionsBusy(false);
        dove(`Non segnato fidato${chi}, quindi nemmeno messo in coda: ${e.message || 'Errore'}`, 'err');
        return;
      }
      const ora = pagina.allFeedbacks.find((f) => f._id === id) || fb;
      fiduciaScritta(ora, true, r);
      setActionsBusy(false);
      renderList();
      updateTabCounts();
      if (ora.fiducia !== 'fidato') {
        if (pagina.selectedId === id) { reflectManage(ora); ridisegnaTenendoIlCommento(ora); }
        dove(`Resta non fidato${chi}: porta una radice che nessun timbro toglie, la vedi qui sotto. Non l’ho messo in coda.`, 'err');
        return;
      }
      // Il server l'ha già messo in coda con la fiducia (#2617): il secondo gesto non serve.
      if (r.rimessoInCoda || r.inCoda) {
        if (pagina.selectedId === id) openDetail(id, { ridisegno: true });
        toast(`Da ora${chi} è fidato, ed è nella ${TAB_LABELS.queue}.`, 'ok');
        return;
      }
      if (pagina.selectedId !== id) openDetail(id);
      reflectManage(ora);
      ridisegnaTenendoIlCommento(ora);
      const coda = MR.ownerActionFor(ora, 'accept', opzSezioni());
      const verso = `→ ${TAB_LABELS.queue}`;
      const esito = coda ? await applyAction(coda, null, null) : { ok: false, motivo: `questa scheda non offre più «${verso}»` };
      if (esito.ok) { toast(`Da ora${chi} è fidato, ed è nella ${TAB_LABELS.queue}.`, 'ok'); return; }
      dove(`È fidato${chi}, ma non è entrato nella ${TAB_LABELS.queue}: ${esito.motivo}. Riprova con «${verso}».`, 'err');
    }

    return {
      titoloLavoroLocale, ACTION_TITLE, TITOLO_CORREZIONE, renderActions, applyAction, TITOLO_FIDATO_IN_CODA,
      fidatoEInCodaGesto, commentoAlSicuro,
      get azioniInVolo() { return azioniInVolo; },
    };
  }

  window.SN_MANAGE_AZIONI = { init };
})();
