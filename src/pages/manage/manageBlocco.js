// Le azioni in blocco sopra la lista della pagina Gestione: ri-valuta i non filtrati, approva gli allineati, segna
// fidati. Tocca il DOM solo dentro init(pagina), che manage.js chiama. Prove: tests/manage-fiducia.spec.mjs.

(function () {
  'use strict';

  function init(pagina) {
    const {
      MR, mgReevalBar, mgAlignedBar, TAB_LABELS, mgList, statoLeggibile, sezioniAttendibili, sendToMain, renderList,
      fiduciaScritta, openDetail, updateTabCounts, cssSel, loadData, opzSezioni, commentoAlSicuro, reflectManage,
    } = pagina;

    const RG = window.SN_RIVALUTA_GIUDICI;
    const mgReevalBtn     = document.getElementById('mgReevalBtn');
    const mgReevalMsg     = document.getElementById('mgReevalMsg');
    const mgAlignedBtn    = document.getElementById('mgAlignedBtn');
    const mgAlignedMsg    = document.getElementById('mgAlignedMsg');

    // Un feedback è «non filtrato» (bianco) quando il panel dei giudici è rimasto parziale; il
    // bottone ne ri-prova solo i giudici mancanti.
    function isUnfiltered(fb) {
      // Su una cifrata «non filtrato» la macchina se lo inventa: la segnalazione finirebbe fra
      // quelle da rimandare ai giudici, crediti spesi su una pratica forse già chiusa.
      if (!statoLeggibile(fb)) return false;
      const cl = MR.classifyBlock(fb);
      return !!(cl && cl.reason === 'unfiltered');
    }
    // Le due barre agiscono solo su quello che si vede: col filtro della fiducia acceso, sulle non fidate. Un allineato di
    // prima di #3794 con un'immagine mai vista dai giudici si ri-valuta anche lui: quel sì non la copre.
    function unfilteredFeedbacks() {
      return MR.filtraFiducia(pagina.allFeedbacks, pagina.soloNonFidate)
        .filter((f) => isUnfiltered(f) || (statoLeggibile(f) && MR.isAligned(f) && MR.immaginiNonViste(f).length > 0));
    }
    function setReevalMsg(text, kind) {
      if (!mgReevalMsg) return;
      mgReevalMsg.textContent = text || '';
      mgReevalMsg.className = 'mg-reeval-msg' + (kind ? ` mg-${kind}` : '');
    }
    // Le due barre agiscono su pratiche ferme ai giudici (L2): col filtro che le nasconde agirebbero su ciò che non si vede.
    function l2Visibili() {
      return !pagina.livelliScelti.length || pagina.livelliScelti.includes('l2');
    }

    function updateReevalBar() {
      if (!mgReevalBar) return;
      // Senza il criterio ogni segnalazione cifrata ricadrebbe fra i bianchi, e la barra offrirebbe
      // di ri-giudicare anche i chiusi.
      const whites = sezioniAttendibili() ? unfilteredFeedbacks() : [];
      // Solo l'owner, solo nei Ricevuti (dove vivono i bianchi), solo se ce n'è.
      const show = pagina.isAdmin && pagina.currentTab === 'inbox' && l2Visibili() && whites.length > 0;
      mgReevalBar.hidden = !show;
      if (show && mgReevalBtn) mgReevalBtn.textContent = `Ri-valuta i non filtrati (${whites.length})`;
      if (pagina.rivalutaChiesto && pagina.dataLoaded) {
        pagina.rivalutaChiesto = false;
        if (show && mgReevalBtn) { mgReevalBtn.scrollIntoView({ block: 'nearest' }); mgReevalBtn.focus(); }
      }
    }

    // ── Approvazione in blocco degli allineati (macchina a stati) ─────────────
    // L'approvazione È scrivere `todo`: la modalità automatica di oggi non sposta
    // più nulla nelle liste, quindi i blu si mettono in coda da qui (o uno a uno
    // dal dettaglio).
    // `tutti`: anche quelli che il filtro della fiducia nasconde, per chi li conta fuori dalla lista (Automazioni).
    function alignedFeedbacks(tutti) {
      // Stesso motivo dei bianchi: "allineato" è una lettura dello status, e
      // approvare in blocco quello che non si è potuto leggere è la scrittura
      // più pesante della pagina.
      if (!sezioniAttendibili()) return [];
      // Un lavoro server non fidato si approva solo col suo tasto, che lo rende anche fidato (#2217).
      return MR.filtraFiducia(pagina.allFeedbacks, pagina.soloNonFidate && !tutti).filter((f) => statoLeggibile(f) && MR.isAligned(f) && !MR.chiedeFiduciaPerLaCoda(f));
    }
    function updateAlignedBar() {
      if (!mgAlignedBar) return;
      const blues = alignedFeedbacks();
      const show = pagina.isAdmin && pagina.currentTab === 'inbox' && l2Visibili() && blues.length > 0;
      mgAlignedBar.hidden = !show;
      if (!show || !mgAlignedBtn) return;
      mgAlignedBtn.textContent = `Approva tutti gli allineati (${blues.length}) → ${TAB_LABELS.queue}`;
    }
    async function approveAllAligned() {
      const blues = alignedFeedbacks();
      if (!blues.length || !mgAlignedBtn) return;
      mgAlignedBtn.disabled = true;
      let ok = 0, errs = 0;
      for (const fb of blues) {
        try {
          const r = await sendToMain({
            type: 'feedback_update', id: fb._id,
            reviewDecision: 'accepted', reviewedAt: new Date().toISOString(),
            status: 'todo',
          });
          if (!r || r.ok === false) throw new Error((r && r.error) || 'rifiutato');
          fb.reviewDecision = 'accepted'; fb.status = 'todo'; ok++;
          if (mgAlignedMsg) mgAlignedMsg.textContent = `Approvati ${ok}/${blues.length}…`;
        } catch (_) { errs++; }
      }
      if (mgAlignedMsg) mgAlignedMsg.textContent = errs ? `${ok} approvati, ${errs} falliti.` : `${ok} approvati e messi in coda.`;
      mgAlignedBtn.disabled = false;
      renderList();
    }
    if (mgAlignedBtn) mgAlignedBtn.addEventListener('click', approveAllAligned);

    // «Segna fidati» in blocco (#1926): sulla lista che l'owner ha filtrato, i non fidati, con un secondo clic per
    // confermare. La fiducia la scrive il server, uno per uno; quelli che rifiuta restano non fidati col motivo.
    const mgFidatiBar = document.getElementById('mgFidatiBar');
    const mgFidatiBtn = document.getElementById('mgFidatiBtn');
    const mgFidatiMsg = document.getElementById('mgFidatiMsg');
    const FIDUCIA_SEGNA_BLOCCO = (window.SN_MSG?.MSG?.FIDUCIA_SEGNA_BLOCCO) || 'fiducia_segna_blocco';
    let fidatiConferma = null;
    let fidatiInCorso = false;
    // La regola del tasto della singola scheda (fiduciaCheck): una chiusa non si segna, e una segnalata come attacco o
    // spam si segna solo dopo averla guardata, quindi resta fuori dal blocco.
    function nonFidatiInLista() {
      return (pagina.currentList || []).filter((fb) => {
        if (!fb || !fb._id) return false;
        const c = MR.fiduciaCheck(fb);
        return c.ok && !c.segnalato;
      });
    }
    function fuoriDalBlocco() {
      const s = (pagina.currentList || []).filter((fb) => fb && fb._id && MR.fiduciaCheck(fb).segnalato).length;
      if (!s) return '';
      return s === 1
        ? '1 segnalato come attacco, spam o file sospetto resta fuori: guardalo e segnalo dalla sua scheda.'
        : `${s} segnalati come attacco, spam o file sospetto restano fuori: guardali e segnali dalla loro scheda.`;
    }
    // Come il gesto singolo: chi col «Segna fidato» finisce anche nella Fila lo si sa prima di confermare (#3917).
    const vaInCoda = (fb) => !!(MR.dopoIlSi(fb, opzSezioni()) || {}).inCoda;
    function updateFidatiBar() {
      if (!mgFidatiBar || !mgFidatiBtn) return;
      const lista = nonFidatiInLista();
      const n = lista.length;
      const show = pagina.isAdmin && pagina.soloNonFidate && !pagina.searchMode && (n > 0 || fidatiInCorso || !!(mgFidatiMsg && mgFidatiMsg.textContent));
      mgFidatiBar.hidden = !show;
      if (fidatiInCorso) return;
      if (!n) { annullaConfermaFidati(); mgFidatiBtn.hidden = true; return; }
      mgFidatiBtn.hidden = false;
      mgFidatiBtn.textContent = fidatiConferma ? `Confermi? Sono ${n}` : `Segna fidati tutti (${n})`;
      mgFidatiBtn.title = fidatiConferma ? 'Clicca di nuovo per segnarli fidati'
        : `Segna fidati i feedback di questa lista${lista.some(vaInCoda) ? `, e mette nella ${TAB_LABELS.queue} quelli che aspettano solo questo` : ''}: chiede conferma`;
    }
    function annullaConfermaFidati() {
      if (fidatiConferma) clearTimeout(fidatiConferma);
      fidatiConferma = null;
    }
    async function segnaFidatiInBlocco() {
      const lista = nonFidatiInLista();
      if (!lista.length || fidatiInCorso) return;
      if (!fidatiConferma) {
        const inCoda = lista.filter(vaInCoda).length;
        if (mgFidatiMsg) {
          mgFidatiMsg.textContent = [inCoda ? `${inCoda} ${inCoda === 1 ? 'va' : 'vanno'} anche nella ${TAB_LABELS.queue}.` : '', fuoriDalBlocco()]
            .filter(Boolean).join(' ');
        }
        // La conferma cade dove è caduto il primo clic: il tasto non cambia misura. La
        // misura è quella frazionaria: offsetWidth arrotonda, e con lo schermo al 125% il tasto si stringerebbe.
        mgFidatiBtn.style.minWidth = `${mgFidatiBtn.getBoundingClientRect().width}px`;
        fidatiConferma = setTimeout(() => { fidatiConferma = null; updateFidatiBar(); }, 6000);
        updateFidatiBar();
        return;
      }
      annullaConfermaFidati();
      fidatiInCorso = true;
      mgFidatiBtn.disabled = true;
      mgFidatiBtn.textContent = `Segno fidati ${lista.length}…`;
      const aperta = lista.find((fb) => fb._id === pagina.selectedId);
      const r = await Promise.resolve(aperta && vaInCoda(aperta) ? commentoAlSicuro(aperta._id) : null)
        .then(() => sendToMain({ type: FIDUCIA_SEGNA_BLOCCO, feedbackIds: lista.map((fb) => fb._id) }))
        .catch((err) => ({ ok: false, error: err && err.message }));
      fidatiInCorso = false;
      mgFidatiBtn.disabled = false;
      if (!r || r.ok === false) {
        if (mgFidatiMsg) mgFidatiMsg.textContent = `Non riuscito: ${(r && r.error) || 'il server non ha risposto'}.`;
        updateFidatiBar();
        return;
      }
      const perId = new Map(lista.map((fb) => [fb._id, fb]));
      const falliti = [];
      let fatti = 0;
      let ripartiti = 0;
      const entrati = new Set();
      for (const e of Array.isArray(r.esiti) ? r.esiti : []) {
        const fb = perId.get(e && e.feedbackId);
        if (!fb) continue;
        if (!e.ok) { falliti.push(e); continue; }
        fiduciaScritta(fb, true, e);
        fatti += 1;
        if (e.rimessoInCoda) ripartiti += 1;
        if (e.rimessoInCoda || e.inCoda) entrati.add(fb._id);
      }
      if (mgFidatiMsg) {
        const nuovi = entrati.size - ripartiti;
        const coda = (nuovi ? `, ${nuovi} ${nuovi === 1 ? 'è' : 'sono'} nella ${TAB_LABELS.queue}` : '')
          + (ripartiti ? `, ${ripartiti === 1 ? '1 è ripartito' : `${ripartiti} sono ripartiti`} nella ${TAB_LABELS.queue} come lavoro server` : '');
        const fuori = fuoriDalBlocco();
        mgFidatiMsg.textContent = (falliti.length
          ? `${fatti} segnati fidati${coda}, ${falliti.length} no: ${String(falliti[0].error || 'rifiutato dal server').replace(/[.\s]+$/, '')}.`
          : `${fatti} segnati fidati${coda}.`) + (fuori ? ` ${fuori}` : '');
      }
      // Il ridisegno intero svuota la casella del commento: solo dove il commento è già partito.
      const scelta = perId.get(pagina.selectedId);
      if (scelta && entrati.has(scelta._id)) openDetail(scelta._id, { ridisegno: true });
      else if (scelta) reflectManage(scelta);
      renderList();
      updateTabCounts();
    }
    if (mgFidatiBtn) mgFidatiBtn.addEventListener('click', segnaFidatiInBlocco);
    function startCardEvaluating(id) {
      const card = mgList.querySelector(`.mg-item[data-id="${cssSel(id)}"]`);
      if (!card) return null;
      card.classList.add('mg-item--evaluating');
      if (!card.querySelector('.mg-eval-dots')) {
        const dots = document.createElement('span');
        dots.className = 'mg-eval-dots';
        dots.setAttribute('aria-label', 'Valutazione dei giudici in corso');
        dots.innerHTML = '<i></i><i></i><i></i>';
        card.appendChild(dots);
      }
      try { card.scrollIntoView({ block: 'nearest' }); } catch (_) {}
      return card;
    }
    function stopCardEvaluating(card) {
      if (!card) return;
      card.classList.remove('mg-item--evaluating');
      const dots = card.querySelector('.mg-eval-dots');
      if (dots) dots.remove();
    }

    // Ri-valuta i bianchi UNO ALLA VOLTA: animazione sulla card di turno, un solo id ai giudici,
    // attesa dell'esito, poi il successivo. Così si vede quale stanno valutando ora.
    async function reevaluateUnfiltered() {
      const ids = unfilteredFeedbacks().map((f) => f._id).filter(Boolean);
      if (!ids.length) return;
      mgReevalBtn.disabled = true;

      const total = ids.length;
      let valued = 0;            // quanti feedback hanno recuperato almeno un giudice
      let wasteStreak = 0;       // ri-valutazioni di fila che hanno speso crediti a vuoto
      let stopped = null;        // 'budget' | 'error' | 'nofix' se ci fermiamo prima
      let lastErrorKind = null;  // causa dell'ultimo "a vuoto" (credit/auth/…)

      for (let i = 0; i < total; i++) {
        const id = ids[i];
        setReevalMsg(`Valutazione ${i + 1} di ${total}…`, '');
        const card = startCardEvaluating(id);
        let r;
        try {
          r = await sendToMain({ type: 'feedback_reevaluate', feedbackIds: [id] });
        } catch (e) {
          stopped = 'error';
          stopCardEvaluating(card);
          break;
        }
        stopCardEvaluating(card);
        const { outcome, recovered, errorKind } = RG.classifyReevalResult(r);
        if (outcome === 'error') { stopped = 'error'; break; }
        // "remaining" lato server = budget/tempo esaurito: fermati e riprova dopo.
        if (outcome === 'budget') { stopped = 'budget'; break; }
        if (outcome === 'recovered') {
          valued += recovered ? 1 : 0;
          wasteStreak = 0;
        } else if (outcome === 'wasted') {
          // Giudici rieseguiti ma nessuno recuperato: crediti spesi a vuoto. Più volte di fila è un
          // problema strutturale: fermarsi per non bruciare crediti sul resto della lista.
          if (errorKind) lastErrorKind = errorKind;
          wasteStreak += 1;
          if (wasteStreak >= RG.REEVAL_WASTE_LIMIT) { stopped = 'nofix'; break; }
        } else if (errorKind && !lastErrorKind) {
          // 'noop': non spende crediti e si prosegue, ma se il server dice perché va detto.
          lastErrorKind = errorKind;
        }
      }

      // Causa specifica (credito/chiave/modelli/timeout): vince sul generico, così l'owner sa cosa
      // sistemare.
      const hint = RG.reevalErrorHint(lastErrorKind);
      if (stopped === 'budget') {
        setReevalMsg(`Recuperati ${valued} feedback. Limite raggiunto: riprova più tardi.`, 'ok');
      } else if (stopped === 'error') {
        setReevalMsg(`Recuperati ${valued} feedback prima di un errore. Riprova per continuare.`, 'err');
      } else if (stopped === 'nofix') {
        setReevalMsg(
          (hint || 'I giudici hanno continuato a non rispondere e i feedback sono rimasti non filtrati.')
            + ` Mi sono fermato. Recuperati ${valued} feedback.`,
          'err'
        );
      } else {
        setReevalMsg(
          valued
            ? `Recuperati ${valued} feedback.`
            : ((hint || 'Nessun giudice recuperato: i feedback sono rimasti non filtrati (controlla modelli e credito dei giudici).')),
          valued ? 'ok' : 'err'
        );
      }

      // Ricarica: i feedback giudicati escono dai bianchi e si spostano di tab.
      await loadData();
      mgReevalBtn.disabled = false;
    }
    if (mgReevalBtn) mgReevalBtn.addEventListener('click', reevaluateUnfiltered);

    return {
      updateReevalBar, alignedFeedbacks, updateAlignedBar, updateFidatiBar, startCardEvaluating, stopCardEvaluating,
    };
  }

  window.SN_MANAGE_BLOCCO = { init };
})();
