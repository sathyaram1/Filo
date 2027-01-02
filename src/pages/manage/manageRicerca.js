// L'app Cerca della pagina Gestione: il numero, la ricerca «a senso» (classificatore, modello che ordina, ripiego per
// parole) e i risultati al posto della lista. Tocca il DOM solo dentro init(pagina). Prove: tests/manage-search.spec.mjs.

(function () {
  'use strict';

  function init(pagina) {
    const {
      mgArchiveFilter, mgLivelliFiltro, mgFiduciaFiltro, mgOriginiFiltro, mgReevalBar, mgAlignedBar, FILA, mgListLoading, mgList, RIGHE,
      mgListEmpty, FB, MR, TAB_LABELS, setListHead, annullaRidisegno, sendToMain, opzSezioni, formatDate, openDetail,
      parolaOrigineHtml, esc, fiduciaSegnoHtml, segnoSullaRiga, loadHitCap, feedbackConId, refreshFromRemote,
      selectTab, indietro, live, sezioniAttendibili, statoLeggibile,
    } = pagina;
    const CONTI = window.SN_CONTI_GESTIONE;

    const mgSearchBar   = document.getElementById('mgSearchBar');
    const mgSearchIco    = document.getElementById('mgSearchIco');
    const mgSearchInput  = document.getElementById('mgSearchInput');
    const mgSearchMsg    = document.getElementById('mgSearchMsg');
    const mgSearchClose  = document.getElementById('mgSearchClose');
    const SRCH = window.SN_MANAGE_SEARCH;
    let searchSeq     = 0;          // guardia anti-race tra ricerche concorrenti

    // Ricerca «a senso»: un modello ordina i feedback per pertinenza; se manca o risponde male
    // si ripiega sulle parole, la ricerca non si rompe mai. Logica pura in SN_MANAGE_SEARCH.
    const INVITO = 'Scrivi un numero, oppure cosa cerchi e premi Invio.';
    // Ciò che la vista mostra adesso, per ritrovarlo tornando indietro senza richiamare il modello.
    let mostrati = null;

    function setSearchMsg(text, kind) {
      if (!mgSearchMsg) return;
      mgSearchMsg.textContent = text || '';
      mgSearchMsg.classList.toggle('mg-err', kind === 'err');
      mgSearchMsg.classList.toggle('mg-count', kind === 'count');
    }

    // Durante la ricerca la lista è trasversale alle schede: le barre della scheda spariscono.
    function hideTabBars() {
      if (mgArchiveFilter) mgArchiveFilter.hidden = true;
      if (mgLivelliFiltro) mgLivelliFiltro.hidden = true;
      // La ricerca cerca fra tutte: i filtri della fiducia e dell'origine non la toccano, quindi non si offrono.
      if (mgFiduciaFiltro) mgFiduciaFiltro.hidden = true;
      if (mgOriginiFiltro) mgOriginiFiltro.hidden = true;
      if (mgReevalBar)     mgReevalBar.hidden = true;
      if (mgAlignedBar)    mgAlignedBar.hidden = true;
      if (FILA) FILA.mostraSelettore(false);
      pagina.disegnaNatiFidati();
    }

    // Aperta dalle Domande la lente cerca fra quelle (#2976.1): i risultati li disegna manageDomande.js nel suo pannello.
    const DOMANDE = window.SN_MG_DOMANDE;
    const TESTI = { feedback: [mgSearchInput?.placeholder, mgSearchInput?.getAttribute('aria-label')], domande: ['Cerca fra le domande', 'Cerca una domanda'] };
    let fraDomande = false;
    function cercaFraDomande(id) {
      const scritto = mgSearchInput.value;
      const cercato = DOMANDE.cerca(scritto, { id });
      setSearchMsg(!cercato && scritto.trim() ? 'Scrivi un numero o almeno due lettere' : '', null);
      return cercato;
    }

    // La aprono e la chiudono solo i cambi di vista (selectTab): chi la chiude con un gesto torna a quella di prima.
    function openSearch({ fuoco = true, fraDomande: dalleDomande = false } = {}) {
      pagina.searchMode = true;
      fraDomande = dalleDomande;
      if (mgSearchBar) mgSearchBar.hidden = false;
      if (mgSearchInput) {
        const [invito, nome] = TESTI[fraDomande ? 'domande' : 'feedback'];
        mgSearchInput.placeholder = invito;
        mgSearchInput.setAttribute('aria-label', nome);
      }
      RIGHE.ferma();
      annullaRidisegno();
      if (fraDomande) setSearchMsg('', null); else invita();
      if (fuoco && mgSearchInput) { try { mgSearchInput.focus(); } catch (_) {} }
    }
    // Un invito finché non si cerca davvero: nessun numero, non c'è niente da contare (#495).
    function invita() {
      searchSeq++;
      stopClassify();
      showClassifyProgress(null);
      mostrati = null;
      resultCards = new Map();
      setListHead('Ricerca', null);
      hideTabBars();
      mgListLoading.hidden = true;
      mgList.hidden = true;
      mgList.innerHTML = '';
      mgListEmpty.hidden = false;
      mgListEmpty.textContent = INVITO;
      setSearchMsg('', null);
    }

    function closeSearch() {
      searchSeq++;               // invalida ricerche eventualmente in volo
      stopClassify();
      pagina.searchMode = false;
      if (fraDomande) DOMANDE.finisciRicerca();
      fraDomande = false;
      mostrati = null;
      resultCards = new Map();
      if (mgSearchBar) mgSearchBar.hidden = true;
      if (mgSearchInput) mgSearchInput.value = '';
      setSearchMsg('', null);
      showClassifyProgress(null);
    }
    const lascia = () => { if (!indietro()) selectTab('waiting'); };

    const fotoRicerca = () => ({
      scritto: mgSearchInput ? mgSearchInput.value : '', mostrati,
      fra: fraDomande ? 'domande' : 'feedback', domanda: fraDomande ? DOMANDE.mostrata() : '',
    });
    function rimettiRicerca({ scritto, mostrati: m, domanda }) {
      if (mgSearchInput) mgSearchInput.value = scritto;
      if (fraDomande) { cercaFraDomande(domanda); return; }
      if (m) renderSearchResults(m.results, m.opts); else cercaNumero();
    }

    // Un numero risponde mentre lo si scrive, da ciò che è sul PC (#4302): titolo, dove sta e da quando.
    // Falso se non è un numero.
    function cercaNumero() {
      const r = CONTI.perNumero(pagina.allFeedbacks, mgSearchInput ? mgSearchInput.value : '');
      if (!r) return false;
      invita();
      if (r.trovati.length) {
        renderSearchResults(r.trovati.map((f) => ({ id: f._id })), { numero: true });
        return true;
      }
      if (!pagina.dataLoaded) { mgListEmpty.textContent = 'I feedback non sono ancora arrivati.'; return true; }
      if (!r.recente) { mgListEmpty.textContent = `Il ${r.numero} non esiste.`; return true; }
      mgListEmpty.textContent = `Il ${r.numero} è più recente dell’ultimo aggiornamento. `;
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'sn-btn sn-btn-secondary';
      b.textContent = 'Aggiorna';
      b.addEventListener('click', async () => {
        b.disabled = true;
        const mia = searchSeq;
        await refreshFromRemote({ force: true }).catch(() => {});
        if (mia !== searchSeq || !pagina.searchMode) return;
        const dopo = CONTI.perNumero(pagina.allFeedbacks, mgSearchInput.value);
        if (dopo && dopo.recente) mgListEmpty.textContent = live.ferma() || !navigator.onLine ? 'Non riesco ad aggiornare: controlla la rete e riprova.' : `Il ${r.numero} non esiste ancora.`;
        else cercaNumero();
      });
      mgListEmpty.appendChild(b);
      return true;
    }

    // ── Il classificatore della ricerca (#1118) ──────────────────────────────
    // Se in Modelli di supporto c'è un classificatore, legge TUTTI i feedback in parallelo e dice quali sono quelli
    // cercati, con una probabilità; il giro gira nel main e la pagina chiede a che punto è, mostrando i risultati
    // mentre arrivano. Se manca o non risponde, la ricerca resta quella di prima: li ordina il modello, poi le parole.
    const CLASSIFY_MSG = (window.SN_MSG && window.SN_MSG.MSG && window.SN_MSG.MSG.MANAGE_SEARCH_CLASSIFY) || 'manage_search_classify';
    const CLASSIFY_POLL_MS = 200;
    const mgSearchProgress = document.getElementById('mgSearchProgress');
    const mgSearchProgressFill = document.getElementById('mgSearchProgressFill');
    let classifyJob = null;
    const CLASSIFY_ASSENTE = ['NO_MODEL_FOR_ACTION', 'not_admin', 'forbidden'];

    function stopClassify() {
      if (!classifyJob) return;
      const jobId = classifyJob;
      classifyJob = null;
      Promise.resolve().then(() => sendToMain({ type: CLASSIFY_MSG, op: 'stop', jobId })).catch(() => {});
    }

    const numIt = (n) => Number(n || 0).toLocaleString('it-IT', { useGrouping: true });

    // null nasconde la barra; altrimenti quanti feedback ha già letto il classificatore, su quanti.
    function showClassifyProgress(state) {
      if (!mgSearchProgress) return;
      if (!state) { mgSearchProgress.hidden = true; return; }
      const total = Math.max(0, Number(state.total) || 0);
      const done = Math.min(total, Math.max(0, Number(state.done) || 0));
      mgSearchProgress.hidden = false;
      mgSearchProgress.setAttribute('aria-valuemax', String(total));
      mgSearchProgress.setAttribute('aria-valuenow', String(done));
      if (mgSearchProgressFill) mgSearchProgressFill.style.width = `${total ? (done / total) * 100 : 0}%`;
      setSearchMsg(`Letti ${numIt(done)} di ${numIt(total)}`, 'count');
    }

    const pausa = (ms) => new Promise((ok) => setTimeout(ok, ms));

    // Torna null se la ricerca è stata superata o il classificatore non è impostato; { used:false, motivo } se c'è ma
    // non ha risposto; { used:true, hits, nota } se ha letto i feedback (anche solo una parte: la nota dice quale).
    async function classifySearch(query, my, testi) {
      if (!SRCH || typeof SRCH.classifierOrder !== 'function') return null;
      const max = SRCH.CLASSIFIER && SRCH.CLASSIFIER.MAX_TEXT;
      const candidates = SRCH.classifierOrder(SRCH.buildCandidates(pagina.allFeedbacks, max, testi), query);
      let r = null;
      try { r = await sendToMain({ type: CLASSIFY_MSG, op: 'start', query, candidates }); } catch (_) { r = null; }
      const superata = () => my !== searchSeq || !pagina.searchMode;
      if (superata()) {
        if (r && r.ok && r.jobId) sendToMain({ type: CLASSIFY_MSG, op: 'stop', jobId: r.jobId }).catch(() => {});
        return null;
      }
      if (!r) return null;
      // Nessun classificatore impostato, o chi guarda non gestisce Filo: la ricerca di sempre, senza note.
      if (!r.ok) return CLASSIFY_ASSENTE.includes(r.code) ? null : { used: false, motivo: String(r.error || '').trim() };
      classifyJob = r.jobId;
      showClassifyProgress({ done: 0, total: r.total });
      for (;;) {
        await pausa(CLASSIFY_POLL_MS);
        if (superata() || classifyJob !== r.jobId) return null;
        let st = null;
        try { st = await sendToMain({ type: CLASSIFY_MSG, op: 'status', jobId: r.jobId }); } catch (_) { st = null; }
        if (superata() || classifyJob !== r.jobId) return null;
        if (!st || !st.ok) {
          classifyJob = null;
          showClassifyProgress(null);
          return { used: false, motivo: 'Il classificatore si è interrotto.' };
        }
        const hits = Array.isArray(st.hits) ? st.hits : [];
        showClassifyProgress(st);
        if (hits.length) renderSearchResults(hits, { running: true });
        if (!st.finished) continue;
        classifyJob = null;
        showClassifyProgress(null);
        const skipped = Math.max(0, Number(st.skipped) || 0);
        const letti = Math.max(0, (Number(st.done) || 0) - skipped);
        const errore = String(st.error || '').trim();
        if (!letti) return { used: false, motivo: errore };
        let nota = '';
        if (errore) nota = `Il classificatore si è fermato dopo ${numIt(letti)} feedback su ${numIt(st.total)}: ${errore}`;
        else if (skipped) nota = `${numIt(skipped)} feedback non letti dal classificatore.`;
        return { used: true, hits, nota };
      }
    }

    // Le card dei risultati restano le stesse finché la ricerca è la stessa: i risultati del classificatore arrivano
    // mentre la lista è già lì, e una card rifatta a ogni giro perderebbe il clic che ci stava cadendo sopra.
    let resultCards = new Map();

    function resultCard(fb, res) {
      let item = resultCards.get(fb._id);
      if (!item) {
        const num = FB.formatNum(fb.seq, fb.subSeq);
        const title = fb.name || FB.fallbackName(fb.text) || '(senza titolo)';
        item = document.createElement('div');
        item.className = `mg-item mg-item--result${res.sotto ? ' mg-item--staged' : ''}`;
        item.dataset.id = fb._id;
        const riga = `
        ${parolaOrigineHtml(fb)}
        ${num ? `<span class="mg-item-num">#${esc(num)}</span>` : ''}
        <span class="mg-item-title">${esc(title)}</span>
        ${fiduciaSegnoHtml(fb)}
      `;
        item.innerHTML = res.sotto ? `<div class="mg-item-row">${riga}</div><div class="mg-item-sotto">${esc(res.sotto)}</div>` : riga;
        resultCards.set(fb._id, item);
      }
      const num = FB.formatNum(fb.seq, fb.subSeq);
      const title = fb.name || FB.fallbackName(fb.text) || '(senza titolo)';
      const p = Number(res.p);
      const reason = String(res.reason || '').trim()
        || (Number.isFinite(p) ? `pertinenza ${Math.round(p * 100)}%` : '');
      item.title = (num ? `#${num} · ` : '') + title + (reason ? ` — ${reason}` : '');
      item.classList.toggle('mg-item--selected', fb._id === pagina.selectedId);
      // La card resta, la fiducia può cambiare mentre la si guarda: il segno si riscrive al suo posto.
      const classe = MR.segnoFiducia(fb).classe;
      item.classList.toggle('mg-fiducia--fidata', classe === 'fidata');
      item.classList.toggle('mg-fiducia--nonfidata', classe !== 'fidata');
      const scudo = item.querySelector('.mg-fiducia-segno');
      if (scudo && !scudo.classList.contains(`mg-fiducia-segno--${classe}`)) scudo.outerHTML = fiduciaSegnoHtml(fb);
      segnoSullaRiga(item, fb);
      return item;
    }

    // Disegna i risultati (ordinati per pertinenza) al posto della lista. `reason`
    // (il perché è pertinente) vive nel tooltip, non nel colore del bordo.
    // `running`: il classificatore sta ancora leggendo, e i risultati sono quelli trovati finora.
    function renderSearchResults(results, opts) {
      const fallback = !!(opts && opts.fallback);
      const running = !!(opts && opts.running);
      mostrati = { results, opts };
      hideTabBars();
      mgListLoading.hidden = true;
      // Il motivo del main dice anche dove si imposta il modello: senza, l'owner lo cercava dove non c'è più (#465).
      const motivo = opts && opts.motivo ? String(opts.motivo).trim() : '';
      if (!running) {
        setSearchMsg(fallback
          ? (motivo ? `${motivo} Intanto mostro i risultati per testo.` : 'Modello non disponibile: mostro i risultati per testo.')
          : motivo, null);
      }

      // "Nessun risultato" al tetto del caricamento significa "nessuno fra quelli
      // caricati": la ricerca legge solo i feedback che stanno in pagina.
      const nessuno = () => {
        mgList.hidden = true;
        mgListEmpty.hidden = false;
        mgListEmpty.textContent = running ? 'Cerco…' : 'Nessun feedback pertinente.'
          + (loadHitCap() ? ` ${FB.COUNT_INCOMPLETE_HINT}` : '');
      };

      const cards = [];
      for (const res of results || []) {
        const fb = feedbackConId(res.id);
        if (fb) cards.push(resultCard(fb, opts && opts.numero ? { ...res, sotto: doveSta(fb) } : res));
      }
      const keep = new Set(cards);
      for (const child of Array.from(mgList.children)) if (!keep.has(child)) child.remove();
      for (const [id, el] of resultCards) if (!keep.has(el)) resultCards.delete(id);
      // Si sposta solo la card fuori posto: quella già al suo posto non esce dal documento.
      cards.forEach((el, i) => { if (mgList.children[i] !== el) mgList.insertBefore(el, mgList.children[i] || null); });

      // Quanti ne ha trovati è esattamente la domanda della ricerca: zero è una
      // risposta, e si scrive come le altre (#495). Il numero è quello delle card
      // DAVVERO disegnate: un risultato il cui feedback non è più fra i caricati
      // non viene mostrato, e non va contato.
      setListHead('Ricerca', running && !cards.length ? null : cards.length);
      if (!cards.length) { nessuno(); return; }
      mgListEmpty.hidden = true;
      mgList.hidden = false;
    }

    // «Archiviato · doppione · ultimo cambio 12/03/2026»: la risposta a «che fine ha fatto la 3871?».
    function doveSta(fb) {
      const leggibile = sezioniAttendibili() && statoLeggibile(fb);
      const motivo = leggibile ? MR.reasonText(MR.normalizeStatus(fb).statusReason) : '';
      return [leggibile ? TAB_LABELS[MR.manageTabFor(fb, opzSezioni())] : '', motivo,
        `arrivato il ${formatDate(fb.createdAt)}`, fb.updatedAt ? `ultimo cambio ${formatDate(fb.updatedAt)}` : ''].filter(Boolean).join(' · ');
    }

    async function runSearch(rawQuery) {
      if (!pagina.searchMode || !SRCH) return;
      const query = String(rawQuery || '').trim();
      if (!query) { invita(); return; }
      const my = ++searchSeq;
      stopClassify();
      showClassifyProgress(null);
      if (!pagina.allFeedbacks.length) {
        renderSearchResults([], { fallback: false });
        setSearchMsg('Nessun feedback da cercare.', null);
        return;
      }

      // Via il numero della ricerca precedente, che qui sarebbe già falso.
      setListHead('Ricerca', null);
      hideTabBars();
      mgListLoading.hidden = true;
      mgList.hidden = true; mgList.innerHTML = '';
      resultCards = new Map();
      mgListEmpty.hidden = false; mgListEmpty.textContent = 'Cerco…';
      setSearchMsg('', null);

      // Delle righe leggere il testo intero ce l'ha il main: la metà della ricerca che lo guarda la fa lui (#3413).
      const leggere = pagina.allFeedbacks.filter((f) => f && f._ridotta).map((f) => f._id);
      let testi = null;
      try { testi = await FB.cercaNelMain(leggere, query); } catch (e) {
        console.warn('[manage] ricerca nei testi interi non riuscita:', e?.message || e);
      }
      if (my !== searchSeq || !pagina.searchMode) return;
      if (!navigator.onLine) {
        renderSearchResults(SRCH.keywordSearch(pagina.allFeedbacks, query, testi), { motivo: 'Senza rete: cerco le parole nei testi che sono sul PC.' });
        return;
      }
      const cls = await classifySearch(query, my, testi);
      if (my !== searchSeq || !pagina.searchMode) return;
      if (cls && cls.used) {
        renderSearchResults(cls.hits, { motivo: cls.nota });
        return;
      }
      // Il classificatore c'è ma non ha risposto: lo si dice accanto ai risultati del modello.
      const motivoCls = cls ? String(cls.motivo || '').replace(/[.\s]+$/, '') : '';
      const notaClassificatore = cls
        ? `Classificatore: ${motivoCls ? motivoCls.replace(/^([A-Z])(?=[a-zà-ù])/, (m) => m.toLowerCase()) : 'nessuna risposta'}. `
        : '';
      if (cls) setSearchMsg('', null);

      const candidates = SRCH.buildCandidates(pagina.allFeedbacks, 0, testi);
      const validIds = new Set(candidates.map((c) => c.id));
      let ranked = null;
      let motivo = '';
      try {
        const r = await sendToMain({
          type: (window.SN_MSG && window.SN_MSG.MSG && window.SN_MSG.MSG.AI_REQUEST) || 'ai_request',
          // Funzione propria e non quella di «Categorizza»: in prestito, cambiarne uno cambiava
          // l'altra. Non style-aware (il prompt JSON non va inquinato) e fuori dalla cronologia.
          action: (window.SN_CONST && window.SN_CONST.ACTIONS && window.SN_CONST.ACTIONS.MANAGE_SEARCH) || 'manage_search',
          payload: { messages: SRCH.buildMessages(query, candidates) },
          // Una classifica fermata dal tetto torna come errore, e il ripiego per parole dice perché (#1302).
          intera: true,
        });
        if (r && r.ok && typeof r.text === 'string') {
          const parsed = SRCH.parseRanking(r.text, validIds);
          if (parsed.length) ranked = parsed;
        } else if (r && r.ok === false && typeof r.error === 'string') {
          motivo = r.error;
        }
      } catch (_) { /* ripiego per parole qui sotto */ }

      // Superata da una ricerca più recente o chiusa nel frattempo: non toccare la UI.
      if (my !== searchSeq || !pagina.searchMode) return;

      if (ranked) {
        renderSearchResults(ranked, {
          fallback: false,
          motivo: notaClassificatore ? `${notaClassificatore}Li ha ordinati il modello della ricerca.` : '',
        });
      } else {
        // Ripiego per parole: la ricerca trova comunque qualcosa.
        renderSearchResults(SRCH.keywordSearch(pagina.allFeedbacks, query, testi), {
          fallback: true, motivo: `${notaClassificatore}${motivo}`.trim(),
        });
      }
    }

    /** Un testo già scritto altrove, cercato come se si fosse premuto Invio. */
    function scriviECerca(testo) {
      if (mgSearchInput) mgSearchInput.value = testo;
      if (!cercaNumero()) runSearch(testo);
    }

    if (mgSearchClose) mgSearchClose.addEventListener('click', lascia);
    if (mgSearchInput) {
      let eraNumero = false;
      mgSearchInput.addEventListener('input', () => {
        if (fraDomande) { cercaFraDomande(); return; }
        const numero = cercaNumero();
        // Un numero diventato parola, o il campo svuotato: la risposta di prima non vale più.
        if (!numero && (eraNumero || !mgSearchInput.value.trim())) invita();
        eraNumero = numero;
      });
      mgSearchInput.addEventListener('keydown', (e) => {
        if (e.key !== 'Enter') return;
        e.preventDefault();
        // I risultati ci sono già mentre si scrive: Invio ci porta la tastiera.
        if (fraDomande) { DOMANDE.fuocoAiRisultati(); return; }
        const n = CONTI.perNumero(pagina.allFeedbacks, mgSearchInput.value);
        if (!n) { runSearch(mgSearchInput.value); return; }
        cercaNumero();
        if (n.trovati.length) openDetail(n.trovati[0]._id);
      });
    }

    // Icone iniettate da JS così restano nel tema di Filo (SVG outline, currentColor) invece di un
    // glifo emoji.
    function injectSearchIcons() {
      const ICONS = window.SN_ICONS;
      if (!ICONS || !ICONS.search) return;
      if (mgSearchIco) mgSearchIco.innerHTML = ICONS.search(16);
    }

    return { openSearch, closeSearch, runSearch, scriviECerca,fotoRicerca, rimettiRicerca, injectSearchIcons };
  }

  window.SN_MANAGE_RICERCA = { init };
})();
