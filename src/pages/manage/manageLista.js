// La lista della pagina Gestione: quali segnalazioni mostra la scheda accesa, in che ordine, e com'è fatta una riga.
// Tocca il DOM solo dentro init(pagina), che manage.js chiama. Prove: tests/manage-page.spec.mjs.

(function () {
  'use strict';

  function init(pagina) {
    const {
      TAB_LABELS, mgList, mgListLoading, mgListEmpty, mgArchiveFilter, FILA, FUSIONI, MR, filaConPosti, FB, arrivate,
      LIVELLI, DOMANDE, openDetail, sezioniAttendibili, statoLeggibile, annullaRidisegno, nuovoPassaggio, reflectSortBtn,
      mostraSezioni, aggiornaFiltroFiducia, aggiornaFiltroOrigini, applySortMode, setListHead, updateTabCounts, opzSezioni, ordineInVigore,
      caricaAttesiFuori, loadHitCap, updateReevalBar, updateAlignedBar, updateFidatiBar, parolaOrigineHtml, esc,
      segnoFermataHtml, statePublicHtml, localBadgeHtml, ritiratoBadgeHtml, attesaBadgeHtml, domandaBadgeHtml,
      priorityDotsHtml, fiduciaSegnoHtml, sicurezzaSegnoHtml, fermoRestaLocale, workStateHtml, setManageMsg,
      disegnaNatiFidati, feedbackConId,
    } = pagina;

    const TAB_EMPTY = {
      inbox:    'Nessun feedback ricevuto.',
      queue:    `Nessun feedback nella ${TAB_LABELS.queue}.`,
      waiting:  'Nessun lavoro aspetta una tua decisione.',
      resolved: 'Nessun feedback risolto.',
      archived: 'Nessun feedback archiviato.',
    };
    const LIST_TABS = ['inbox', 'queue', 'waiting', 'resolved', 'archived'];
    // Come si chiama la lista quando le sezioni non ci sono: nessun nome di
    // sezione, perché nessuna sezione è stata scelta.
    const SENZA_SEZIONI_LABEL = 'Segnalazioni';

    mgList.addEventListener('click', (e) => clicSuRiga(e, RIGHE));
    function clicSuRiga(e, righe) {
      const item = e.target.closest('.mg-item');
      if (!item || e.target.closest('.mg-dot')) return;
      const fb = item.classList.contains('mg-item--result') ? null : righe.voceDi(item);
      if (!fb) { if (item.dataset.id) openDetail(item.dataset.id); return; }
      const dom = e.target.closest('.mg-domanda-badge[data-domanda]');
      if (dom) { apriDomandaDelFeedback(dom.dataset.domanda, fb._id); return; }
      if (pagina.currentTab === 'waiting' && !pagina.searchMode && sezioniAttendibili() && statoLeggibile(fb)) { apriFermoSullOwner(fb); return; }
      openDetail(fb._id);
    }

    // ── Rendering colonna sinistra ────────────────────────────────────────────
    let disegni = 0;
    function renderList() {
      annullaRidisegno();
      nuovoPassaggio();
      // In ricerca la lista mostra i risultati: cambiano solo i numeri.
      if (pagina.searchMode) { mostraSezioni(); updateTabCounts(); return; }
      disegni++;
      mgListLoading.hidden = true;
      mgListEmpty.textContent = TAB_EMPTY[pagina.currentTab] || 'Nessun feedback.';
      // L'ordine in vigore dipende da scheda e voce della Fila: il tasto lo ridice a ogni disegno.
      reflectSortBtn();

      // Stato illeggibile → niente sezioni: un elenco solo, i più recenti in cima, come la gemella.
      // Nome e filtri di sezione qui non si possono applicare.
      const sezioni = mostraSezioni();
      // I feedback dietro un numero (#4302): quelli contati e basta, senza i filtri delle altre liste.
      if (pagina.currentTab === 'elenco' && pagina.elenco) {
        if (mgArchiveFilter) mgArchiveFilter.hidden = true;
        if (FILA) FILA.mostraSelettore(false);
        aggiornaFiltroFiducia(null);
        aggiornaFiltroOrigini(null);
        pagina.currentList = applySortMode(pagina.elenco.ids().map(feedbackConId).filter(Boolean));
        mgListEmpty.textContent = 'Qui non c’è nessun feedback.';
        updateTabCounts();
        setListHead(pagina.elenco.titolo, pagina.dataLoaded ? pagina.currentList.length : null);
        renderListBody();
        return;
      }
      if (!sezioni) {
        if (mgArchiveFilter) mgArchiveFilter.hidden = true;
        if (FILA) FILA.mostraSelettore(false);
        aggiornaFiltroFiducia(null);
        aggiornaFiltroOrigini(null);
        pagina.currentList = applySortMode(window.SN_MEMO_GESTIONE.piuRecentiPrima(pagina.allFeedbacks));
        mgListEmpty.textContent = TAB_EMPTY.inbox;
        setListHead(SENZA_SEZIONI_LABEL, pagina.dataLoaded ? pagina.currentList.length : null);
        updateTabCounts();
        renderListBody();
        FUSIONI.renderFusioniOrfane();
        return;
      }

      // Il filtro ⭐ esiste solo nella tab Archiviati (DB2).
      const isArchived = pagina.currentTab === 'archived';
      if (mgArchiveFilter) mgArchiveFilter.hidden = !isArchived;

      // Sottoinsieme della tab corrente, ordinato (logica pura condivisa). Fiducia e origine si filtrano dopo, con la
      // stessa funzione che conta le schede: la lista di prima serve ai numeri sui loro tasti.
      let base;
      if (isArchived) {
        // OFF = solo i feedback `archived`; ON = tutti i preferiti ⭐ (ogni stato).
        // Il filtro "Bloccati confermati" (solo attacchi/spam confermati) è dentro
        // listArchiveTab: la stessa funzione conta la scheda, così il numero non
        // può discostarsi dalla lista.
        base = MR.listArchiveTab(pagina.allFeedbacks, opzSezioni({ starredOnly: pagina.starredOnly, confirmedOnly: pagina.confirmedOnly }));
        mgListEmpty.textContent = pagina.confirmedOnly
          ? 'Nessun attacco o spam confermato.'
          : pagina.starredOnly
            ? 'Nessun feedback preferito.'
            : (TAB_EMPTY.archived || 'Nessun feedback archiviato.');
      } else {
        // DB3: passa la versione rilasciata così "Risolti" contiene solo i fix
        // davvero in produzione; i done-ma-non-ancora-spediti restano in "In coda".
        // Macchina a stati: la tab deriva SOLO dallo status (la modalità
        // automatica non è più una lente sulle liste).
        base = MR.listForManageTab(pagina.allFeedbacks, pagina.currentTab, opzSezioni({ livelli: pagina.livelliScelti }));
        if (pagina.currentTab === 'inbox' && pagina.livelliScelti.length) {
          mgListEmpty.textContent = `Nessun feedback fermo a ${pagina.livelliScelti.slice().sort().map((l) => l.toUpperCase()).join(' o ')}.`;
        }
      }
      const M = window.SN_MITTENTI;
      const diOrigine = M.filtraOrigini(base, pagina.originiScelte);
      pagina.currentList = MR.filtraVista(base, pagina.filtriVista);
      if (pagina.soloNonFidate && diOrigine.length && !pagina.currentList.length) mgListEmpty.textContent = 'Qui sono tutte fidate.';
      aggiornaFiltroFiducia(diOrigine);
      aggiornaFiltroOrigini(MR.filtraFiducia(base, pagina.soloNonFidate));

      // La Fila a fila accesa mostra un posto alla volta (#3114): il selettore conta le righe di ogni posto, la testa
      // dice il nome di quello scelto.
      const conPosti = pagina.isAdmin && filaConPosti();
      if (FILA) FILA.mostraSelettore(conPosti);
      let nomeVoce = '';
      if (conPosti) {
        const v = FILA.vista(pagina.currentList, ordineInVigore());
        pagina.currentList = v.lista;
        nomeVoce = v.nome;
        mgListEmpty.textContent = v.vuota;
      }
      // Una lista che il filtro dell'origine ha svuotato lo dice: «Nessun feedback ricevuto» sarebbe falso.
      if (pagina.originiScelte.length && base.length && !diOrigine.length) {
        const nomi = M.ORIGINI.filter((o) => pagina.originiScelte.includes(o.key)).map((o) => o.label);
        mgListEmpty.textContent = `Qui non c’è niente con origine ${nomi.join(' o ')}.`;
      }

      // Override di ordinamento scelto dall'owner dal menu contestuale (tasto
      // destro sull'intestazione). In 'smart' resta l'ordine predefinito sopra.
      pagina.currentList = applySortMode(pagina.currentList);

      // Una fusione ferma È una decisione dell'owner: sale in cima con QUALSIASI
      // ordinamento. Fatto prima dell'ordinamento, «per numero» la rimandava a
      // metà lista e una pratica appena fermata non si vedeva arrivare.
      // In Aspettano ogni riga aspetta l'owner: lì vale solo l'età (#3114).
      if (pagina.currentTab !== 'waiting') pagina.currentList = pinFusioniFerme(pagina.currentList);

      // #495: quante ne contiene ogni scheda, senza doverle aprire. L'ordinamento
      // non cambia il numero, quindi si può contare qui.
      updateTabCounts();
      if (conPosti) setListHead(nomeVoce, null);
      else setListHead(TAB_LABELS[pagina.currentTab] || '', pagina.dataLoaded ? pagina.currentList.length : null);
      renderListBody();
      // Chi è «senza feedback» dipende da quali feedback ci sono: quando la lista cambia,
      // l'elenco in Automazioni si rifà, o una richiesta si leggerebbe due volte.
      FUSIONI.renderFusioniOrfane();
      caricaAttesiFuori();
    }

    // Lo stato della fusione di una pratica e le sue parole, dalla stessa funzione del quadrato (#1425).
    function fusioneDi(fb) {
      return MR.fusioneDi(fb, opzSezioni());
    }

    // Le segnalazioni con una fusione che aspetta l'owner davanti a tutte, conservando fra loro l'ordine
    // (`sort` è stabile).
    function pinFusioniFerme(lista) {
      return MR.fusioniFermeInCima(lista, opzSezioni());
    }

    // La riga che i giudici stanno valutando porta un segno suo, quella presa col trascinamento pure: un ridisegno li lascia.
    const RIGHE = window.SN_MANAGE_RIGHE.init({
      lista: mgList, conservate: ['mg-item--evaluating', 'mg-item--trascinata'], appesi: '.mg-eval-dots',
    });

    // La parte che NON dipende da quale sezione si guarda: la condivide anche l'elenco unico di
    // quando le sezioni non ci sono.
    function renderListBody() {
      // Il vuoto lo dice invece di negarli.
      if (loadHitCap() && pagina.dataLoaded) {
        mgListEmpty.textContent = `${mgListEmpty.textContent} ${FB.COUNT_INCOMPLETE_HINT}`;
      }

      // Solo nei Ricevuti, quando c'è almeno un feedback bianco (panel parziale) da ri-valutare.
      updateReevalBar();
      // È QUI che l'owner mette in coda in blocco i blu (scrive `todo` su ciascuno).
      updateAlignedBar();
      updateFidatiBar();
      disegnaNatiFidati();

      // Dato non arrivato: il riquadro vuoto non può dire «qui non c'è niente», perché non lo
      // sappiamo. È la cautela dei numeri (#495) applicata alle parole.
      if (!pagina.dataLoaded) {
        mgListEmpty.textContent = pagina.loadFailed
          ? 'Errore nel caricamento dei feedback.'
          : 'Caricamento dei feedback…';
      }

      // Prima del disegno: in un contenitore nascosto le righe non si misurano.
      const vuota = pagina.currentList.length === 0;
      mgList.hidden = vuota;
      mgListEmpty.hidden = !vuota;
      // Anche vuota si disegna: in un contenitore nascosto non resta la riga vecchia.
      RIGHE.disegna(pagina.currentList, {
        descrivi: descriviRiga,
        prepara: FILA ? (el, fb) => FILA.preparaRiga(el, fb, filaConPosti()) : null,
      });
    }

    // Quello che la riga di un feedback mostra adesso; il nodo e quando scriverlo sono di manageRighe.js.
    function descriviRiga(fb) {
      // La domanda è di QUESTA scheda e non solo della lista: in una coda mista basta un documento cifrato fra mille
      // leggibili perché le sezioni restino. Bordo, iter e motivo sono AFFERMAZIONI sullo stato: su una cifrata la
      // macchina le ricava da un `unlabeled` finto, e ogni scheda si direbbe «Non filtrato».
      const leggibile = sezioniAttendibili() && statoLeggibile(fb);
      // Ferma al cancello ma non per una decisione dell'owner (approvata e fusa): il bordo non dice «bloccato» (#1040.2).
      const fusione = fusioneDi(fb);
      const ferma = !!(fusione && fusione.attende);
      const bloccoL5 = leggibile ? MR.classifyBlock(fb) : null;
      const cl = bloccoL5 && bloccoL5.reason === 'l5' && fusione && !ferma ? null : bloccoL5;
      const num = FB.formatNum(fb.seq, fb.subSeq);
      const title = fb.name || FB.fallbackName(fb.text) || '(senza titolo)';
      // Allineato (tutti i giudici d'accordo, nessun blocco) → bordo BLU.
      const aligned = leggibile && !cl && MR.isAligned(fb);
      // In lavorazione la riga ha una seconda linea col passaggio dell'iter e se un'istanza ci lavora ORA.
      const progress = (leggibile && (pagina.currentTab === 'queue' || pagina.currentTab === 'waiting')) ? MR.workProgress(fb) : null;
      const arrivata = arrivate.has(String(fb._id));
      const classi = 'mg-item'
        + (fb._id === pagina.selectedId ? ' mg-item--selected' : '')
        + (cl && cl.reason === 'unfiltered' ? ' mg-item--unfiltered' : '')
        + (aligned ? ' mg-item--aligned' : '')
        + (progress ? ' mg-item--staged' : '')
        + (progress && progress.active ? ' mg-item--active-work' : '')
        + ` mg-fiducia--${MR.segnoFiducia(fb).classe}`
        // Una fusione che aspetta l'owner pesa quanto un blocco: stessa tinta rossa, così si riconosce
        // scorrendo la lista. Le altre (fusa, in volo, da riallineare) hanno l'etichetta e basta (#1425).
        + (ferma ? ' mg-item--fusione' : '')
        + (arrivata ? ' mg-item--arrivata' : '');
      const bordo = ferma
        ? MR.REASONS.secaudit.color
        : (cl ? cl.color : (aligned ? MR.ALIGNED_COLOR : 'transparent'));
      // Una riga sola: #N · segno · titolo (ellissi). Il bordo è la famiglia del motivo, il segno chi l'ha fermata.
      const norm = leggibile ? MR.normalizeStatus(fb) : { status: null, statusReason: null };
      // Quante volte questo lavoro si è arenato: si legge `stalls`, che non si azzera, e non
      // `workingResets`, che una consegna vera azzera — facendo sparire il numero quando serve.
      const ripartenze = Math.max(0, Math.round(
        Number(fb.stalls) || Number(fb.workingResets) || 0
      ));
      const titolo = (num ? `#${num} · ` : '') + title
        + (norm.statusReason ? ` — ${MR.reasonText(norm.statusReason)}` : '')
        + (fusione ? ` — ${fusione.titolo.charAt(0).toLowerCase()}${fusione.titolo.slice(1)}` : '')
        + (arrivata ? ' — arrivata qui mentre la pagina era aperta' : '')
        + (ripartenze ? ` · rientrato in coda ${ripartenze} volt${ripartenze === 1 ? 'a' : 'e'}` : '');
      // Un archiviato dice perché; un feedback aperto da un'app con un giudizio dice la sua categoria (#4302).
      const categoria = pagina.currentTab === 'elenco' && pagina.elenco && pagina.elenco.categorie ? pagina.elenco.categorie[fb._id] : null;
      const motivo = categoria ? categoria.c
        : (pagina.currentTab === 'archived' && norm.statusReason && !MR.isRitirato(fb) ? MR.reasonText(norm.statusReason) : '');
      const rowHtml = `
        ${parolaOrigineHtml(fb)}
        ${num ? `<span class="mg-item-num">#${esc(num)}</span>` : ''}
        ${leggibile ? segnoFermataHtml(fb) : ''}
        ${sicurezzaSegnoHtml(fb)}
        <span class="mg-item-title">${esc(title)}</span>
        ${motivo ? `<span class="mg-item-motivo">${esc(motivo)}</span>` : ''}
        ${fusione ?`<span class="mg-fusione-badge${ferma ? '' : ' mg-fusione-badge--quieta'}" data-stato="${esc(fusione.stato)}" title="${esc(fusione.titolo)}">${esc(fusione.etichetta)}</span>` : ''}
        ${leggibile ? '' : statePublicHtml(fb)}
        ${localBadgeHtml(fb)}
        ${leggibile ? ritiratoBadgeHtml(fb) : ''}
        ${attesaBadgeHtml(fb)}
        ${leggibile ? domandaBadgeHtml(fb) : ''}
        ${priorityDotsHtml(fb)}
        ${fiduciaSegnoHtml(fb)}
      `;
      // Un lavoro server in coda fermo «resta locale» (#2258) non ha iter, ma il suo fermo si dice lo stesso.
      const html = progress || (leggibile && fermoRestaLocale(fb))
        ? `<div class="mg-item-row">${rowHtml}</div>${workStateHtml(progress, fb)}`
        : rowHtml;
      return { classi, bordo, titolo, html };
    }

    // Aspettano (#3114): un clic apre quello che il lavoro aspetta, la domanda o l'approvazione col suo pannello.
    function apriFermoSullOwner(fb) {
      const fermo = MR.fermoSullOwner(fb, opzSezioni());
      if (fermo === 'domanda') { apriDomandaDelFeedback(MR.aspettaDomanda(fb), fb._id); return; }
      openDetail(fb._id);
      // Resta locale (#3203): si apre subito cosa diventerebbe fidato, con la conferma; il gesto è uno per riga.
      if (fermo === 'locale') { const b = document.getElementById('mgDichiaraBtn'); if (b && !b.disabled) b.click(); return; }
      const livello = fermo === 'L4' || fermo === 'L5' ? fermo.toLowerCase() : '';
      const ora = pagina.allFeedbacks.find((f) => f._id === fb._id) || fb;
      if (livello && MR.livelloPer(ora, livello, FUSIONI.opzioniLivelli(ora))) LIVELLI.openSidebarLivello(ora, livello);
    }

    // La domanda si apre nella sua sezione; se non si trova si apre il feedback, che lo dice, invece di non fare niente.
    async function apriDomandaDelFeedback(id, feedbackId) {
      const ok = !!DOMANDE && typeof DOMANDE.apriDomanda === 'function' && await DOMANDE.apriDomanda(id);
      if (ok) return;
      if (feedbackId && pagina.selectedId !== feedbackId) openDetail(feedbackId);
      setManageMsg(`La domanda ${id} non si apre adesso: riprova fra poco, o cercala nella sezione Domande.`, 'err');
    }

    return {
      LIST_TABS, RIGHE, renderList, apriDomandaDelFeedback, descriviRiga, clicSuRiga,
      get disegni() { return disegni; },
    };
  }

  window.SN_MANAGE_LISTA = { init };
})();
