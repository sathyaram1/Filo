// Il dettaglio di una segnalazione nella pagina Gestione: come si apre e si ridisegna, il preferito, le righe degli
// esiti e il pannello di destra. Tocca il DOM solo dentro init(pagina), che manage.js chiama. Prove: tests/manage-dettaglio-al-suo-posto.spec.mjs.

(function () {
  'use strict';

  function init(pagina) {
    const {
      arrivate, ridisegnoAtteso, mgDetailEmpty, mgDetail, LIVELLI, mgWorkState, MR, mgOwnerBar, mgUserNote,
      mgUserNoteText, mgUserNoteBtn, mgManage, FUSIONI, mgSideBody, mgSide, mgForme, mgClasse, salvaFraseAutomatico,
      updateTabCounts, rimettiIntero, ridisegnaRispettandoLaBozza, dettaglioDaRileggere, completaDettaglio,
      statoLeggibile, formatDate, esc, origineTesto, origineHover, lavoroHtml, agganciaLavoro, senderKeyOf, leggiSegno, fermoRestaLocale, workStateHtml,
      aggiungiDichiara, reflectAssorbite, renderThread, renderActions, disegnaSegnoTestata, setClarifyMsg, collassaFrase,
      riflettiFrase, setUserNoteMsg, rispostaOfferta, reflectAttese, reflectFiducia, reflectSicurezza, sendToMain, renderList,
    } = pagina;

    const mgDetailHead  = document.getElementById('mgDetailHead');
    const mgSideEmpty  = document.getElementById('mgSideEmpty');
    const mgSideTitle  = document.getElementById('mgSideTitle');
    const mgActionMsg     = document.getElementById('mgActionMsg');
    const mgOwnerMsgs     = document.getElementById('mgOwnerMsgs');
    const mgStarBtn    = document.getElementById('mgStarBtn');
    const mgManageMsg  = document.getElementById('mgManageMsg');

    // La pratica che aveva già le domande al disegno prima: il pannello si apre
    // da sé quando arrivano, non a ogni ridisegno dopo che l'owner l'ha chiuso.
    let attesaDisegnata = null;

    // La pagina da cui è partita (#3071). `target="_blank"` porta il clic dalla porta delle uscite: l'indirizzo l'ha
    // scritto chi segnala, e niente lo contatta prima.
    function origineHtml(fb) {
      const o = MR.valueUnreadable(fb.url) ? null : window.SN_ORIGINE.origine(fb.url, fb.userAgent);
      if (!o) return '';
      const testo = [['sito', o.sito], ['percorso', o.percorso]].filter(([, t]) => t)
        .map(([parte, t]) => `<span class="mg-origine-${parte}"><bdi>${esc(t)}</bdi></span>`).join('');
      return o.href
        ? `<a class="mg-origine" href="${esc(o.href)}" target="_blank" rel="noopener noreferrer" title="${esc(o.hover)}">${testo}</a>`
        : `<div class="mg-origine" title="${esc(o.hover)}">${testo}</div>`;
    }

    // ── Rendering pannello centrale ───────────────────────────────────────────
    // `opts.ridisegno` = questo non è l'owner che apre una segnalazione, è il
    // pannello che si ridipinge da solo (un aggiornamento arrivato da remoto).
    // La differenza conta per la frase: una sezione che l'owner ha aperto non
    // deve richiudersi da sé mentre lui la sta guardando.
    function openDetail(id, opts) {
      const ridisegno = !!(opts && opts.ridisegno && id === pagina.selectedId);
      // La frase nella casella e non ancora partita parte ADESSO, finché `selectedId` è quello di
      // prima: un istante dopo finirebbe sul feedback sbagliato.
      if (!ridisegno) salvaFraseAutomatico();
      // Cambiando segnalazione il pannello di destra riparte da zero: la forma scelta era di un'altra
      // pratica. Su un ridisegno resta dov'era.
      if (!ridisegno) pagina.livelloAperto = null;
      pagina.selectedId = id;
      // Aperta dall'owner: l'arrivo l'ha visto.
      const eraArrivata = !ridisegno && arrivate.delete(String(id));

      document.querySelectorAll('.mg-item').forEach((el) => {
        el.classList.toggle('mg-item--selected', el.dataset.id === id);
        if (el.dataset.id === id) el.classList.remove('mg-item--arrivata');
      });
      if (eraArrivata) updateTabCounts();

      const fb = pagina.allFeedbacks.find((f) => f._id === id);
      if (!fb) return;

      // Aperto da un elenco proiettato: il resto arriva adesso e il pannello si
      // ridisegna da sé. Nel frattempo quello che c'è si vede già, e la parte
      // che manca lo dice invece di sembrare vuota.
      // Una lettura già fallita riparte solo dal «Riprova»: altrimenti tornare
      // sulla stessa segnalazione la ricomprava a ogni clic, senza fine.
      if (fb._ridotta && !ridisegno) rimettiIntero(id).then((si) => { if (si && pagina.selectedId === id) ridisegnaRispettandoLaBozza(id); });
      if (dettaglioDaRileggere(fb) && !fb._dettaglioMancato && !ridisegnoAtteso.has(id)) {
        ridisegnoAtteso.add(id);
        completaDettaglio(id)
          .catch((e) => console.warn('[manage] dettaglio non completato:', e?.message || e))
          // Anche quando non è arrivato: è il ridisegno che lo fa dire.
          .finally(() => { ridisegnoAtteso.delete(id); if (pagina.selectedId === id) ridisegnaRispettandoLaBozza(id); });
      }

      mgDetailEmpty.hidden = true;
      mgDetail.hidden = false;

      // Tutto ciò che il pannello dice partendo dallo stato passa da qui: la regola della barra delle
      // sezioni, un gradino più in dentro.
      const leggibile = statoLeggibile(fb);

      const clientId = fb.clientId || 'anonimo';
      const dateStr  = formatDate(fb.createdAt);
      // La parola della lista, col suo hover; l'identificativo grezzo sta nel pannello del mittente, che si apre da qui.
      const origine = origineTesto(fb);
      const autore = origineHover(fb);
      mgDetailHead.innerHTML = `<a class="mg-sender-link" id="senderLink" href="#" data-client="${esc(clientId)}" title="${esc(autore)}" aria-label="${esc(`${origine}. ${autore}`)}">${esc(origine)}</a> · ${lavoroHtml(fb)}${dateStr} <span id="mgSicurezzaTestata"></span>${origineHtml(fb)}<div class="mg-segno" id="mgSegnoTestata" hidden></div>`;
      document.getElementById('senderLink').addEventListener('click', (e) => {
        e.preventDefault();
        LIVELLI.openSidebarSender(senderKeyOf(fb));
      });
      agganciaLavoro(fb);
      leggiSegno(fb);

      LIVELLI.renderLivelliRow(fb);

      // Solo per i feedback nell'iter; stessi contenuti della card pinnata in lista.
      if (mgWorkState) {
        const progress = leggibile ? MR.workProgress(fb) : null;
        const mostra = !!progress || (leggibile && !!fermoRestaLocale(fb));
        mgWorkState.innerHTML = mostra ? workStateHtml(progress, fb) : '';
        // Anche fuori dall'iter: un'unita archiviata può tenere fermo il suo pacchetto.
        aggiungiDichiara(fb);
        mgWorkState.hidden = !mgWorkState.childElementCount;
      }
      reflectAssorbite(fb);

      renderThread(fb);

      // Azioni di stato (owner-only). QUALI sono NON lo decide questa pagina:
      // le legge da MR.ownerActions, la tabella unica delle azioni (#509).
      //
      // Stato illeggibile: la tabella non offre niente e il blocco sparisce. I
      // pulsanti nascono dallo stato, e su una segnalazione cifrata la macchina
      // lo inventa (`unlabeled`): offrire "→ In coda" o "Conferma attacco" su una
      // pratica che potrebbe essere già chiusa è peggio che non offrire niente.
      renderActions(fb);
      disegnaSegnoTestata(fb);
      if (!ridisegno) setClarifyMsg('', '');

      // La barra dell'owner sta in piedi per lui e per nessun altro. La frase per chi ha segnalato
      // è in chiaro: si legge e si scrive anche senza la chiave privata.
      if (mgOwnerBar) mgOwnerBar.hidden = !pagina.isAdmin;

      // La frase parte CHIUSA su ogni segnalazione: si scrive una volta sola, e da aperta mangia
      // una fetta di dettaglio. Su un ridisegno resta com'era.
      if (mgUserNote) {
        const restaAperta = ridisegno && !mgUserNote.hidden;
        if (!restaAperta) collassaFrase();
        mgUserNoteText.value = String(fb.userNote || '');
        riflettiFrase(mgUserNoteText.value);
        // Il valore con cui la riga è stata riempita: una bozza è ciò che differisce.
        mgUserNoteText.dataset.saved = mgUserNoteText.value;
        pagina.userNoteToccata = false;
        // Il salvataggio di un ALTRO feedback può essere in volo: il bottone è uno solo, e spegnerlo
        // qui bloccherebbe una scrittura che non c'entra.
        mgUserNoteBtn.disabled = false;
        setUserNoteMsg('', '');
      }

      mgManage.hidden = !pagina.isAdmin;
      reflectManage(fb);
      setManageMsg('', '');

      // Pannello laterale: su un ridisegno (aggiornamento continuo della stessa
      // pratica) la forma che l'owner stava leggendo resta aperta e si riempie
      // di nuovo, come già fa quando cambia l'elenco delle fusioni; a chiuderlo
      // era ogni ridisegno, e con una segnalazione lunga si perdeva il punto.
      // Cambiando pratica si chiude, come sempre. Su una pratica che aspetta la
      // risposta dell'owner si apre invece il rombo verde: lì si risponde (#1061).
      const domandeGiaDisegnate = ridisegno && attesaDisegnata === fb._id;
      attesaDisegnata = rispostaOfferta(fb) ? fb._id : null;
      if (ridisegno && pagina.livelloAperto) {
        FUSIONI.quandoPannelloLibero(() => {
          if (pagina.selectedId !== fb._id || !pagina.livelloAperto) return;
          riapriPannelloLivello(pagina.allFeedbacks.find((f) => f._id === fb._id) || fb);
        });
      } else if (attesaDisegnata && !domandeGiaDisegnate) LIVELLI.openSidebarLivello(fb, 'l3');
      else closeSidebar();
    }

    function riapriPannelloLivello(fb) {
      const scrolls = [mgSideBody, mgSide].map((el) => (el ? el.scrollTop : 0));
      if (pagina.livelloAperto === 'l2' && pagina.giudiceAperto != null) LIVELLI.openSidebarJudge(fb, pagina.giudiceAperto);
      else LIVELLI.openSidebarLivello(fb, pagina.livelloAperto);
      [mgSideBody, mgSide].forEach((el, i) => { if (el) el.scrollTop = scrolls[i]; });
    }

    // Il preferito è un flag in chiaro, indipendente dallo stato: resta anche su una
    // segnalazione illeggibile. Archivia/Ripristina invece è un'azione di stato.
    function reflectManage(fb) {
      mgStarBtn.disabled = false;
      const starred = MR.isStarred(fb);
      mgStarBtn.setAttribute('aria-pressed', starred ? 'true' : 'false');
      mgStarBtn.textContent = starred ? '★ Preferito' : '☆ Preferito';
      mgStarBtn.title = starred ? 'Rimuovi dai preferiti' : 'Aggiungi ai preferiti';
      reflectAttese(fb);
      reflectFiducia(fb);
      reflectSicurezza(fb);
    }

    function setManageMsg(text, kind) {
      mgManageMsg.textContent = text || '';
      mgManageMsg.className = 'mg-action-msg' + (kind ? ` mg-${kind}` : '');
      riflettiMessaggiOwner();
    }

    // `starred` è indipendente dallo stato: l'owner può parcheggiare qualunque feedback. Compare
    // nel filtro ⭐ degli Archiviati.
    async function toggleStarred() {
      if (!pagina.selectedId) return;
      const id = pagina.selectedId;
      const fb = pagina.allFeedbacks.find((f) => f._id === id);
      if (!fb) return;
      const next = !MR.isStarred(fb);

      mgStarBtn.disabled = true;
      setManageMsg(next ? 'Aggiungo ai preferiti…' : 'Rimuovo dai preferiti…', '');
      try {
        const r = await sendToMain({ type: 'feedback_update', id, starred: next });
        if (!r || r.ok === false) throw new Error((r && r.error) || 'aggiornamento rifiutato');
        fb.starred = next;
        // Col filtro ⭐ acceso gli Archiviati elencano i preferiti: cambiarne uno cambia quel numero
        // anche da un'altra scheda, dove la lista non si ridisegna.
        updateTabCounts();
        // Nell'attesa il pannello può essere passato a un altro feedback: ridipingerlo direbbe il
        // falso su quello aperto.
        if (pagina.selectedId !== id) { if (pagina.currentTab === 'archived' && pagina.starredOnly) renderList(); return; }
        reflectManage(fb);
        setManageMsg(next ? 'Aggiunto ai preferiti.' : 'Rimosso dai preferiti.', 'ok');
        // Se il filtro ⭐ è attivo, un feedback de-preferito deve sparire dalla lista.
        if (pagina.currentTab === 'archived' && pagina.starredOnly) renderList();
      } catch (e) {
        // Come il ramo di successo: se il pannello è passato a un altro feedback, l'errore di questo
        // non ci va scritto sopra.
        if (pagina.selectedId !== id) return;
        setManageMsg(e.message || 'Errore', 'err');
      } finally {
        mgStarBtn.disabled = false;
      }
    }

    mgStarBtn.addEventListener('click', toggleStarred);

    function setActionMsg(text, kind) {
      mgActionMsg.textContent = text || '';
      mgActionMsg.className = 'mg-action-msg' + (kind ? ` mg-${kind}` : '');
      // Chi ha premuto nel quadrato guarda il pannello, non la riga in fondo.
      const specchio = document.getElementById('mgL5StradeEsito');
      if (specchio) {
        specchio.textContent = text || '';
        specchio.dataset.kind = kind === 'err' || kind === 'ok' ? kind : (text ? 'wait' : '');
      }
      riflettiMessaggiOwner();
    }

    // La riga degli esiti esiste solo quando ha qualcosa da dire: vuota lascerebbe uno spazio che
    // non significa niente.
    function riflettiMessaggiOwner() {
      if (!mgOwnerMsgs) return;
      const vuoto = !(mgActionMsg && mgActionMsg.textContent.trim())
        && !(mgManageMsg && mgManageMsg.textContent.trim());
      mgOwnerMsgs.hidden = vuoto;
    }

    // Pannello laterale
    function openSidebar(title, html) {
      pagina.mittenteAperto = null;
      mgSideEmpty.hidden = true;
      mgSide.hidden = false;
      mgSideTitle.textContent = title;
      mgSideBody.innerHTML = html;
    }

    function closeSidebar() {
      pagina.mittenteAperto = null;
      mgSide.hidden = true;
      mgSideEmpty.hidden = false;
      mgSideTitle.textContent = '';
      mgSideBody.innerHTML = '';
      pagina.livelloAperto = null;
      pagina.giudiceAperto = null;
      if (mgForme) mgForme.querySelectorAll('.mg-forma--scelta')
        .forEach((el) => el.classList.remove('mg-forma--scelta'));
      if (mgClasse) mgClasse.classList.remove('mg-classe--scelta');
    }

    // Segna quale forma guarda il pannello: con cinque forme in fila non si saprebbe più quale si
    // era premuta.
    function segnaForma(key) {
      pagina.livelloAperto = key || null;
      if (mgClasse) mgClasse.classList.toggle('mg-classe--scelta', pagina.livelloAperto === 'consegna');
      if (!mgForme) return;
      mgForme.querySelectorAll('.mg-forma').forEach((el) => {
        el.classList.toggle('mg-forma--scelta', el.dataset.livello === pagina.livelloAperto);
      });
    }

    return { openDetail, reflectManage, setManageMsg, setActionMsg, openSidebar, closeSidebar, segnaForma };
  }

  window.SN_MANAGE_DETTAGLIO = { init };
})();
