// Gestione di Filo (filo://manage/, solo owner): ciò che tiene insieme la pagina, cioè lo stato, l'accesso, l'avvio e
// le regole che le parti condividono. Tutto il resto sta nei manage*.js accanto, che si montano qui con init(pagina)
// (patterns/una-pagina-divisa-in-parti-la-pagina-possiede-lo-stato.md, tests/unit/manageParti.test.mjs): non si riporta qui.

(function () {
  'use strict';

  // Elementi DOM
  const mgTabs       = document.getElementById('mgTabs');
  const mgBanner     = document.getElementById('mgBanner');
  const mgSignInBtn  = document.getElementById('mgSignIn');

  const mgLavoriServer       = document.getElementById('mgLavoriServer');

  const mgNoSections   = document.getElementById('mgNoSections');
  const mgListHead     = document.getElementById('mgListHead');
  const mgListLoading  = document.getElementById('mgListLoading');
  const mgList         = document.getElementById('mgList');
  const mgListEmpty    = document.getElementById('mgListEmpty');
  const mgArchiveFilter = document.getElementById('mgArchiveFilter');
  const mgReevalBar     = document.getElementById('mgReevalBar');
  const mgAlignedBar    = document.getElementById('mgAlignedBar');

  const mgDetailEmpty = document.getElementById('mgDetailEmpty');
  const mgDetail      = document.getElementById('mgDetail');
  const mgForme       = document.getElementById('mgForme');
  const mgClasse      = document.getElementById('mgClasse');
  const mgWorkState   = document.getElementById('mgWorkState');

  const mgSide       = document.getElementById('mgSide');
  const mgSideBody   = document.getElementById('mgSideBody');

  // La barra dell'owner: tutti i tasti in una fila e, sotto, i moduli che aprono.
  const mgOwnerBar      = document.getElementById('mgOwnerBar');

  // I pulsanti li genera renderActions() da MR.ownerActions, la tabella della gemella.
  const mgActions       = document.getElementById('mgActions');
  const mgActionsRow    = document.getElementById('mgActionsRow');
  const mgSegnoConferma = document.getElementById('mgSegnoConferma');

  // Frase per chi ha segnalato: il modulo (`mgUserNote`) sta chiuso finché non
  // lo si apre col tasto della barra (`mgUserNoteToggle`).
  const mgUserNote       = document.getElementById('mgUserNote');

  // I disegni delle forme vivono nel modulo condiviso.
  const FORME_SVG = window.SN_MANAGE_REVIEW.FORME_SVG;

  // Preferito ⭐ (owner-only): flag in chiaro, indipendente dallo stato.
  const mgManage     = document.getElementById('mgManage');

  let isAdmin       = false;
  let allFeedbacks  = [];
  let dataLoaded    = false;    // i feedback sono arrivati davvero (vs. in corso/fallito)
  let loadFailed    = false;    // l'ultimo caricamento è fallito (≠ non ancora finito)
  let currentTab    = 'inbox';  // tab lista attiva (inbox/queue/resolved/archived)
  let currentList   = [];       // feedback della tab corrente, ordinati
  let selectedId    = null;     // ID del feedback selezionato nel pannello centrale
  let mittenteAperto = null;    // il mittente aperto a destra, col feedback con cui chiederne il segno (#922)
  let allByClient   = {};       // clientId → array di feedback (per il pannello mittente)
  let starredOnly   = false;    // filtro ⭐ della tab Archiviati (DB2)
  let confirmedOnly = false;    // filtro "Bloccati confermati" (attack/spam confermati)
  let releasedVersion = '';     // versione dell'app in esecuzione = ultima rilasciata (DB3)
  let firstListPromise = null;  // prima lettura della lista, avviata da init PRIMA del resto
  let testDataInjected = false; // uno spec ha iniettato la lista: il caricamento vero non la tocca più
  let searchMode    = false;      // true = la lista mostra i risultati di ricerca
  // #903: gli aspettati che l'elenco non ha caricato, letti a parte una volta (id → riga, o { missing: true }).
  const attesiFuori = new Map();

  // Etichette/testi vuoto per le tab-lista (DB1).
  const TAB_LABELS = window.SN_MANAGE_REVIEW.NOMI_SCHEDE;
  // L'avviso che spiega l'assenza delle sezioni porta il tasto che carica la chiave (#1042, manageChiave.js).
  const CHIAVE = window.SN_MG_CHIAVE.crea({ el: mgNoSections, invia: (m) => sendToMain(m), ricarica: () => loadData() });

  const FB  = window.SN_FEEDBACK;
  const MR  = window.SN_MANAGE_REVIEW;
  const ATT = window.SN_FB_ATTESE;
  const TH  = window.SN_FEEDBACK_THREAD;
  const DOMANDE = window.SN_MG_DOMANDE;

  // ── Sezioni (SPEC-DOMANDE §2.1) ───────────────────────────────────────────
  const mgSezioni = document.getElementById('mgSezioni');
  const mgLivelliFiltro = document.getElementById('mgLivelliFiltro');
  let sezioneAttiva = 'feedback';
  const schedaPerSezione = {};
  for (const s of MR.SEZIONI) schedaPerSezione[s.id] = s.schede[0];
  // La scheda dove stanno le cose contate dal numero di ogni sezione (#1237): la scrive updateSezioniCounts.
  let schedaDelNumero = {};
  // Dopo un gesto vero dell'owner la sezione d'apertura non scatta più: una pratica aperta, un filtro o una ricerca
  // cominciati mentre le domande arrivano non si portano via. Vale ogni gesto, non le sole schede.
  let utenteHaScelto = false;
  let aperturaFatta = false;
  for (const ev of ['pointerdown', 'keydown', 'wheel']) {
    document.addEventListener(ev, (e) => { if (e.isTrusted) utenteHaScelto = true; }, { capture: true, passive: true });
  }
  // Il filtro per livello non si ricorda: un L4 lasciato acceso nasconderebbe un L1 arrivato dopo.
  let livelliScelti = [];
  let rivalutaChiesto = false; // #906: aperta da `#rivaluta`, il tasto dei non filtrati va messo in vista appena c'è
  // «Solo non fidate» (#1575) vale per le schede dei feedback e per le Domande; non si ricorda, per lo stesso motivo.
  let soloNonFidate = false;
  const mgFiduciaFiltro = document.getElementById('mgFiduciaFiltro');
  const DOMANDE_TABS = (MR.SEZIONI.find((s) => s.id === 'domande') || { schede: [] }).schede;

  const FILA = window.SN_MANAGE_FILA;
  // La Fila a fila accesa, col selettore dei posti (#3114).
  const filaConPosti = () => !!FILA && FILA.attiva() && currentTab === 'queue' && !searchMode && sezioniAttendibili();

  const FIDUCIA_SEGNA = (window.SN_MSG?.MSG?.FIDUCIA_SEGNA) || 'fiducia_segna';
  const MERGE_APPROVALS_CHANGED = (window.SN_MSG?.MSG?.MERGE_APPROVALS_CHANGED) || 'merge_approvals_changed';

  // Quale forma guarda il pannello: serve a ridisegnarlo a ogni aggiornamento e a segnarla.
  let livelloAperto = null;
  // Quale cerchio dei giudici è aperto, quando livelloAperto è 'l2': serve a riaprire lo stesso
  // giudice su un ridisegno.
  let giudiceAperto = null;

  // ── Le parti ──────────────────────────────────────────────────────────────
  // Quello che ogni parte riceve: elementi e regole di qui, lo stato come coppie che leggono e scrivono le variabili
  // qui sopra, e ciò che offrono le altre parti.
  const pagina = {
    mgTabs, mgLavoriServer, mgNoSections, mgListHead, mgListLoading, mgList, mgListEmpty, mgArchiveFilter, mgReevalBar,
    mgAlignedBar, mgDetailEmpty, mgDetail, mgForme, mgClasse, mgWorkState, mgSide, mgSideBody, mgOwnerBar, mgActions,
    mgActionsRow, mgSegnoConferma, mgUserNote, mgManage, mgSezioni, mgLivelliFiltro, mgFiduciaFiltro,
    FORME_SVG, TAB_LABELS, CHIAVE, FB, MR, ATT, TH, DOMANDE, DOMANDE_TABS, FILA, FIDUCIA_SEGNA,
    schedaPerSezione, attesiFuori, filaConPosti,
    esc, cssSel, formatDate, formatDateTime, sendToMain, apriFeedbackDi, descriviFeedbackDi, domandeRileggonoLista,
    sezioniAttendibili, statoLeggibile, nuovoPassaggio, feedbackConId, trovaAtteso, opzSezioni,
    get FUSIONI() { return FUSIONI; },
    get LIVELLI() { return LIVELLI; },
    get STATISTICHE() { return STATISTICHE; },
    get isAdmin() { return isAdmin; },
    get testDataInjected() { return testDataInjected; },
    get allFeedbacks() { return allFeedbacks; },
    set allFeedbacks(v) { allFeedbacks = v; },
    get dataLoaded() { return dataLoaded; },
    set dataLoaded(v) { dataLoaded = v; },
    get loadFailed() { return loadFailed; },
    set loadFailed(v) { loadFailed = v; },
    get currentTab() { return currentTab; },
    set currentTab(v) { currentTab = v; },
    get currentList() { return currentList; },
    set currentList(v) { currentList = v; },
    get selectedId() { return selectedId; },
    set selectedId(v) { selectedId = v; },
    get mittenteAperto() { return mittenteAperto; },
    set mittenteAperto(v) { mittenteAperto = v; },
    get allByClient() { return allByClient; },
    set allByClient(v) { allByClient = v; },
    get starredOnly() { return starredOnly; },
    set starredOnly(v) { starredOnly = v; },
    get confirmedOnly() { return confirmedOnly; },
    set confirmedOnly(v) { confirmedOnly = v; },
    get releasedVersion() { return releasedVersion; },
    set releasedVersion(v) { releasedVersion = v; },
    get firstListPromise() { return firstListPromise; },
    set firstListPromise(v) { firstListPromise = v; },
    get searchMode() { return searchMode; },
    set searchMode(v) { searchMode = v; },
    get sezioneAttiva() { return sezioneAttiva; },
    set sezioneAttiva(v) { sezioneAttiva = v; },
    get schedaDelNumero() { return schedaDelNumero; },
    set schedaDelNumero(v) { schedaDelNumero = v; },
    get utenteHaScelto() { return utenteHaScelto; },
    set utenteHaScelto(v) { utenteHaScelto = v; },
    get aperturaFatta() { return aperturaFatta; },
    set aperturaFatta(v) { aperturaFatta = v; },
    get livelliScelti() { return livelliScelti; },
    set livelliScelti(v) { livelliScelti = v; },
    get rivalutaChiesto() { return rivalutaChiesto; },
    set rivalutaChiesto(v) { rivalutaChiesto = v; },
    get soloNonFidate() { return soloNonFidate; },
    set soloNonFidate(v) { soloNonFidate = v; },
    get livelloAperto() { return livelloAperto; },
    set livelloAperto(v) { livelloAperto = v; },
    get giudiceAperto() { return giudiceAperto; },
    set giudiceAperto(v) { giudiceAperto = v; },
  };

  // Le parti si chiamano a vicenda, anche quelle che si montano dopo: di una funzione ognuna riceve il rimando, che la
  // cerca quando serve. Una costante invece esiste solo da quando la sua parte è montata: l'ordine qui sotto conta.
  const offerte = {};
  for (const nome of [
    'authorKindOf', 'authorMetaOf', 'authorIconHtml', 'senderLabel', 'senderKeyOf', 'chiaveServerMittente',
    'mittenteDaChiave', 'reindexByClient',
    'roleLabel', 'renderWorkerLog', 'loadWorkerLog', 'renderChannelLog',
    'toast',
    'resolveBubbleImages', 'resolveBubbleFiles', 'apriBozza', 'openLightbox', 'closeLightbox',
    'mostraFrase', 'collassaFrase', 'riflettiFrase', 'setUserNoteMsg', 'salvaFraseAutomatico', 'fraseAlSicuro',
    'refreshFromRemote', 'startLive', 'stopLive', 'aggiornaSeguiti', 'sezioneDi', 'segnaArrivi', 'aggiornaSegnoFerma',
    'ridisegnaRispettandoLaBozza', 'closeDetailIfGone', 'listaOccupata', 'rimandaLista', 'ridisegnaListaAlSuoPosto',
    'annullaRidisegno', 'ridisegnaListaPresto', 'ridisegnaSeInArrivo', 'rerenderAfterLive', 'idsDaSeguire',
    'leggiTutti', 'loadData', 'ridisegnaDettaglioAperto',
    'completaDettaglio', 'rimettiIntero', 'riprovaDettaglio', 'dettaglioDaRileggere', 'feedbackCompleto',
    'priorityDotsHtml', 'domandaBadgeHtml', 'segnoFermataHtml', 'statePublicHtml', 'localBadgeHtml',
    'ritiratoBadgeHtml', 'fiduciaSegnoHtml',
    'chiudiRiapertura', 'apriRiapertura', 'rispostaOfferta', 'setClarifyMsg', 'pannelloRisposta',
    'titoloLavoroLocale', 'renderActions', 'applyAction', 'fidatoEInCodaGesto', 'commentoAlSicuro',
    'renderList', 'apriDomandaDelFeedback',
    'selectTab', 'schedaAttiva', 'aggiornaSchedeVisibili', 'sceltaApertura',
    'mostraNelFiltro', 'impostaSoloNonFidate', 'aggiornaFiltroFiducia', 'updateLivelliFiltro',
    'loadHitCap', 'mostraSezioni', 'countText', 'setListHead', 'scriviTitoloTesta', 'updateTabCounts',
    'updateSezioniCounts',
    'ordineInVigore', 'applySortMode', 'reflectSortBtn', 'loadSortMode',
    'caricaLocali', 'fermoRestaLocale', 'workStateHtml', 'aggiungiDichiara',
    'updateReevalBar', 'alignedFeedbacks', 'updateAlignedBar', 'updateFidatiBar', 'startCardEvaluating',
    'stopCardEvaluating',
    'closeSearch', 'runSearch', 'injectSearchIcons',
    'fiduciaScritta', 'titoloFiducia', 'titoloTogliFiducia', 'reflectFiducia', 'impostaFiducia',
    'caricaAttesiFuori', 'testoStatiAttese', 'attesaBadgeHtml', 'reflectAttese', 'accodaAttese', 'apriCasellaAttese',
    'reflectAssorbite',
    'apriMenu', 'closeSortMenu',
    'leggiSegno', 'disegnaSegnoTestata', 'aggiornaBottoneSegno', 'chiudiConfermaSegno', 'disegnaSegnoMittente',
    'verdictByName', 'renderThread',
    'openDetail', 'reflectManage', 'setManageMsg', 'setActionMsg', 'openSidebar', 'closeSidebar', 'segnaForma',
  ]) pagina[nome] = (...a) => offerte[nome](...a);
  function monta(parte) {
    const pezzi = Object.getOwnPropertyDescriptors(parte);
    Object.defineProperties(offerte, pezzi);
    Object.defineProperties(pagina, pezzi);
  }

  const {
    senderLabel, chiaveServerMittente, mittenteDaChiave, reindexByClient, roleLabel, renderWorkerLog, loadWorkerLog,
    renderChannelLog, toast, openLightbox, closeLightbox, refreshFromRemote, startLive, stopLive, segnaArrivi,
    listaOccupata, rimandaLista, ridisegnaListaPresto, ridisegnaSeInArrivo, rerenderAfterLive, idsDaSeguire, leggiTutti,
    loadData, segnoFermataHtml, fiduciaSegnoHtml, rispostaOfferta, pannelloRisposta, applyAction, renderList,
    apriDomandaDelFeedback, selectTab, schedaAttiva, sceltaApertura, mostraNelFiltro, impostaSoloNonFidate, countText,
    updateSezioniCounts, reflectSortBtn, loadSortMode, caricaLocali, updateReevalBar, alignedFeedbacks,
    startCardEvaluating, stopCardEvaluating, runSearch, injectSearchIcons, apriMenu, leggiSegno, disegnaSegnoMittente,
    verdictByName, openDetail, setManageMsg, openSidebar, closeSidebar, segnaForma,
  } = pagina;

  // Canale main process
  function sendToMain(msg) {
    if (window.filo?.message)               return window.filo.message(msg);
    if (window.chrome?.runtime?.sendMessage) return window.chrome.runtime.sendMessage(msg);
    return Promise.reject(new Error('canale main non disponibile'));
  }

  // Auth — chi guarda cambia: unica porta, e unico posto dove si svuotano le risposte tenute
  // da parte. Un «no» su un allegato dipende da CHI guarda, o restano segnaposti.
  function setIsAdmin(v) {
    const nuovo = !!v;
    if (nuovo === isAdmin) return;
    isAdmin = nuovo;
    imgCache.clear();
    segniMittente.clear();
    // Anche le risposte sulle pillole dei documenti: dipendono da chi guarda
    // esattamente come quelle delle immagini, e tenerne una sola delle due
    // avrebbe lasciato metà del difetto in piedi.
    fileWhyCache.clear();
    // Le statistiche dicono «riservata all'owner» finché non lo sei. Se
    // l'accesso arriva mentre quella scheda è aperta, deve accorgersene da
    // aperta: senza, restava il rifiuto finché non si cambiava scheda e si
    // tornava indietro.
    const panFs = document.getElementById('panel-fbstats');
    if (nuovo && panFs && panFs.classList.contains('mg-panel--active')) STATISTICHE.loadFsData();
  }

  // Vero da quando l'avvio ha chiesto le impostazioni: un accesso arrivato dopo le richiede di nuovo.
  let impostazioniAvviate = false;
  function caricaImpostazioni() {
    // Le pause non trattengono gli altri controlli «in lettura»: sono una riga in più, non un valore da scegliere.
    AUTOMAZIONI.loadPause();
    return Promise.allSettled([AUTOMAZIONI.loadAutoMode(), AUTOMAZIONI.loadCaps(), AUTOMAZIONI.loadSessions(), FASI.loadRoleModels(), FASI.loadClassi(), FASI.loadJudgeTimeout(), FASI.loadJudgeBudget(), FUSIONI.loadMergeApprovals()])
      .finally(fineLetturaAutomazioni);
  }

  // Finché la prima lettura non risponde i controlli non mostrano un valore (regola nel CSS di manage.html).
  function fineLetturaAutomazioni() {
    const pan = document.getElementById('panel-automation');
    if (!pan) return;
    pan.classList.remove('mg-in-lettura');
    pan.removeAttribute('aria-busy');
  }

  async function refreshAuth() {
    const eraAdmin = isAdmin;
    try {
      const r = await sendToMain({ type: 'auth_status' });
      setIsAdmin(!!(r && r.isAdmin));
    } catch (_) {
      setIsAdmin(false);
    }
    mgBanner.hidden = isAdmin;
    // Un accesso fatto dal banner deve sbloccare i controlli senza riaprire la pagina.
    AUTOMAZIONI.applyAutoModeGate();
    // Sbloccati, i campi mostrerebbero ciò che si è letto da non owner (cioè niente): si rilegge dal server.
    if (isAdmin && !eraAdmin && impostazioniAvviate) await caricaImpostazioni();
    // Stessa pagina, stessa regola: i Modelli di supporto rifiutati da non owner si rileggono anche loro.
    if (isAdmin && !eraAdmin) MODELLI.rileggiModelliRifiutati();
    if (isAdmin && !eraAdmin && DOMANDE && DOMANDE.stato().soloOwner) DOMANDE.carica();
  }

  // #1352: l'accesso dal riquadro di sola lettura dice com'è andato, come nella bacheca: l'attesa di Google, e se
  // non riesce il perché del main con «Riprova». Il main tiene un accesso solo: ripremere riporta davanti la sua pagina.
  const mgBannerTesto = mgBanner.querySelector('span');
  const TESTO_BANNER = mgBannerTesto.textContent;
  let accessoInCorso = false;
  function mostraAccesso(stato, frase) {
    mgBannerTesto.textContent = frase || TESTO_BANNER;
    mgBannerTesto.title = mgBannerTesto.textContent;
    mgBanner.classList.toggle('mg-banner-ko', stato === 'ko');
    mgSignInBtn.textContent = stato === 'attesa' ? 'Torna all’accesso' : (stato === 'ko' ? 'Riprova' : 'Accedi');
  }
  mgSignInBtn.addEventListener('click', async () => {
    const primo = !accessoInCorso;
    accessoInCorso = true;
    mostraAccesso('attesa', 'Completa l’accesso nella pagina di Google che si è aperta.');
    const r = await sendToMain({ type: 'auth_signin' }).catch(() => null);
    if (!primo) return;
    accessoInCorso = false;
    // Finito l'accesso si richiede lo stato: toglie l'avviso di sola lettura e svuota le risposte
    // di quando non eravamo nessuno.
    await refreshAuth();
    if (isAdmin || (r && r.ok !== false)) { mostraAccesso(''); return; }
    mostraAccesso('ko', (r && typeof r.error === 'string' && r.error.trim()) || window.SN_CONST.FRASE_ACCESSO_FALLITO);
  });

  // Le impostazioni delle automazioni (#634): manageAutomazioni.js.
  const AUTOMAZIONI = window.SN_MANAGE_AUTOMAZIONI.init({
    mgLavoriServer, TH, sendToMain, renderList, alignedFeedbacks,
    get isAdmin() { return isAdmin; },
    get dataLoaded() { return dataLoaded; },
    get FASI() { return FASI; },
  });

  // Per classe di rischio, modello e sforzo per fase, i giudici (#634): manageFasi.js.
  const FASI = window.SN_MANAGE_FASI.init({
    automazioni: AUTOMAZIONI, sendToMain,
    get isAdmin() { return isAdmin; },
  });

  function formatDateTime(iso) {
    if (!iso) return '';
    const d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    const p = (n) => String(n).padStart(2, '0');
    return `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()} ${p(d.getHours())}:${p(d.getMinutes())}`;
  }

  // Utilità date
  function formatDate(isoOrTs) {
    if (!isoOrTs) return '—';
    const d = new Date(isoOrTs);
    if (isNaN(d.getTime())) return '—';
    const dd = String(d.getDate()).padStart(2, '0');
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const yyyy = d.getFullYear();
    return `${dd}/${mm}/${yyyy}`;
  }

  function daysAgo(isoOrTs) {
    if (!isoOrTs) return '—';
    const d = new Date(isoOrTs);
    if (isNaN(d.getTime())) return '—';
    const diff = Math.round((Date.now() - d.getTime()) / 86_400_000);
    if (diff <= 0) return 'oggi';
    if (diff === 1) return 'ieri';
    return `${diff} giorni fa`;
  }

  // Gli id Firestore sono alfanumerici, ma CSS.escape copre ogni evenienza.
  function cssSel(s) {
    const str = String(s ?? '');
    return (window.CSS && CSS.escape) ? CSS.escape(str) : str.replace(/["\\]/g, '\\$&');
  }

  function esc(s) {
    return String(s ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  // Quando lo stato non si legge, le sezioni non si disegnano: la regola sta in
  // MR.sectionsReliable, condivisa con la gemella — due copie divergono.
  function sezioniAttendibili() {
    const p = delPassaggio();
    if (p.attendibili === undefined) p.attendibili = MR.sectionsReliable(allFeedbacks);
    return p.attendibili;
  }

  // I conti di UN passaggio sincrono (#3413): indice per id, memo dei giudizi, sezioni attendibili. Valgono fino alla
  // fine del lavoro in corso e non oltre, perché una riga si modifica anche sul posto; ogni disegno riparte da capo.
  let passaggio = null;
  function nuovoPassaggio() { passaggio = null; }
  function delPassaggio() {
    if (passaggio && passaggio.lista === allFeedbacks) return passaggio;
    const p = { lista: allFeedbacks };
    passaggio = p;
    queueMicrotask(() => { if (passaggio === p) passaggio = null; });
    return p;
  }
  function feedbackConId(id) {
    const p = delPassaggio();
    if (!p.perId) {
      p.perId = new Map();
      for (const f of allFeedbacks) if (f && !p.perId.has(f._id)) p.perId.set(f._id, f);
    }
    return p.perId.get(id);
  }
  function memoDelPassaggio(o) {
    const p = delPassaggio();
    if (!window.SN_MEMO_GESTIONE.vale(p.memo, o)) p.memo = window.SN_MEMO_GESTIONE.creaMemo(o);
    return p.memo;
  }

  // Due domande separate: sezioniAttendibili() riguarda la LISTA (un documento storto non
  // toglie la barra a tutti), statoLeggibile(fb) UNA segnalazione (bordo, iter, pulsanti).
  function statoLeggibile(fb) {
    return !MR.statusUnreadable(fb);
  }

  // ── «Aspetta #N» (#903) ───────────────────────────────────────────────────
  // I feedback da fondere prima: finché uno non lo è nessuna routine lo prende, e qui sta fra quelli che aspettano.
  // Numeri, esistenza e giri li controlla il main (MSG.FEEDBACK_UPDATE); la regola sta in SN_FB_ATTESE.
  function trovaAtteso(id) {
    return feedbackConId(id) || attesiFuori.get(id);
  }
  function opzSezioni(extra) {
    const o = Object.assign({ releasedVersion, fusioni: FUSIONI.fusioni, fusioniLette: FUSIONI.fusioniOk, statoRichiesta: FUSIONI.statoRichiesta, trovaAtteso }, extra);
    o.memo = memoDelPassaggio(o);
    return o;
  }

  monta(window.SN_MANAGE_AUTORI.init(pagina));
  monta(window.SN_MANAGE_REGISTRI.init(pagina));
  monta(window.SN_MANAGE_AVVISO.init(pagina));

  // Le fusioni in attesa del via libera (#634): manageFusioni.js.
  const FUSIONI = window.SN_MANAGE_FUSIONI.init({
    mgSideBody, FB, MR, sendToMain, descriviFeedbackDi, apriFeedbackDi, updateSezioniCounts, segnaArrivi,
    ridisegnaListaPresto,
    get isAdmin() { return isAdmin; },
    get allFeedbacks() { return allFeedbacks; },
    get dataLoaded() { return dataLoaded; },
    get selectedId() { return selectedId; },
    get livelloAperto() { return livelloAperto; },
    get LIVELLI() { return LIVELLI; },
    get LIVE() { return LIVE; },
    get live() { return live; },
  });

  monta(window.SN_MANAGE_IMMAGINI.init(pagina));
  monta(window.SN_MANAGE_FRASE.init(pagina));
  monta(window.SN_MANAGE_VIVO.init(pagina));
  monta(window.SN_MANAGE_CARICAMENTO.init(pagina));
  monta(window.SN_MANAGE_LETTURA.init(pagina));
  monta(window.SN_MANAGE_SEGNI.init(pagina));
  monta(window.SN_MANAGE_RISPOSTA.init(pagina));
  monta(window.SN_MANAGE_AZIONI.init(pagina));
  const {
    imgCache, fileWhyCache, WORKER_LOG_GET, LIVE, liveSources, live, arrivate, ACTION_TITLE, TITOLO_CORREZIONE,
  } = pagina;

  // La fila dei livelli e i loro pannelli laterali (#634): manageLivelli.js.
  const LIVELLI = window.SN_MANAGE_LIVELLI.init({
    mgForme, mgClasse, mgSideBody, FORME_SVG, TAB_LABELS, FB, MR, senderLabel, sendToMain, formatDateTime,
    opzioniLivelli: FUSIONI.opzioniLivelli, opzioniFusioni: FUSIONI.opzioniFusioni,
    loadMergeApprovals: FUSIONI.loadMergeApprovals, ridisegnaPannelloAperto: FUSIONI.ridisegnaPannelloAperto,
    feedbacksColNumero, apriFeedbackDi, formatDate, daysAgo, apriMenu, statoLeggibile, segnoFermataHtml, fiduciaSegnoHtml, startCardEvaluating,
    stopCardEvaluating, openDetail, opzSezioni, ACTION_TITLE, TITOLO_CORREZIONE, applyAction, leggiSegno,
    disegnaSegnoMittente, setManageMsg, rispostaOfferta, pannelloRisposta, verdictByName, openSidebar, closeSidebar,
    segnaForma, toast, esc, chiaveServerMittente, mittenteDaChiave,
    get isAdmin() { return isAdmin; },
    get allFeedbacks() { return allFeedbacks; },
    get selectedId() { return selectedId; },
    get mittenteAperto() { return mittenteAperto; },
    set mittenteAperto(v) { mittenteAperto = v; },
    get allByClient() { return allByClient; },
    get azioniInVolo() { return pagina.azioniInVolo; },
    get livelloAperto() { return livelloAperto; },
    get giudiceAperto() { return giudiceAperto; },
    set giudiceAperto(v) { giudiceAperto = v; },
    get refreshFromRemote() { return refreshFromRemote; },
  });

  monta(window.SN_MANAGE_LISTA.init(pagina));
  monta(window.SN_MANAGE_SEZIONI.init(pagina));
  monta(window.SN_MANAGE_FILTRI.init(pagina));
  monta(window.SN_MANAGE_CONTEGGI.init(pagina));
  monta(window.SN_MANAGE_ORDINE.init(pagina));
  monta(window.SN_MANAGE_LAVORAZIONE.init(pagina));
  monta(window.SN_MANAGE_BLOCCO.init(pagina));
  monta(window.SN_MANAGE_RICERCA.init(pagina));
  monta(window.SN_MANAGE_FIDUCIA.init(pagina));
  monta(window.SN_MANAGE_ATTESE.init(pagina));
  monta(window.SN_MANAGE_MENU_LISTA.init(pagina));
  monta(window.SN_MANAGE_MITTENTE.init(pagina));
  monta(window.SN_MANAGE_CONVERSAZIONE.init(pagina));
  monta(window.SN_MANAGE_DETTAGLIO.init(pagina));
  const { LIST_TABS, RIGHE, SORT_MODES, segniMittente } = pagina;

  // Dall'etichetta al feedback vero, già in questa dashboard. Per id quando c'è: un numero può essere di più documenti
  // (#1517), e il sì dell'owner vale per l'id. Senza id vale il numero, solo se è di uno. Se non è in lista, nulla.
  function feedbacksColNumero(num) {
    const cerca = String(num || '').trim().replace(/^#+/, '');
    if (!cerca || !FB || typeof FB.formatNum !== 'function') return [];
    return allFeedbacks.filter((f) => FB.formatNum(f.seq, f.subSeq) === cerca);
  }
  function feedbackDelRiferimento(id, num) {
    if (id) return allFeedbacks.find((f) => f._id === String(id)) || null;
    const conNumero = feedbacksColNumero(num);
    return conNumero.length === 1 ? conNumero[0] : null;
  }
  function descriviFeedbackDi(id, num, riserva) {
    if (!MR || typeof MR.descriviRiferimento !== 'function') return null;
    const fb = feedbackDelRiferimento(id, num);
    const numero = String(num || '').trim() || (fb && FB ? FB.formatNum(fb.seq, fb.subSeq) : '');
    return MR.descriviRiferimento(fb, riserva, feedbacksColNumero(numero).length);
  }
  // Stato e mittente accanto ai feedback nominati dalle domande vengono da questa lista: cambiata lei, si ridisegnano.
  function domandeRileggonoLista() {
    if (DOMANDE && typeof DOMANDE.ridisegna === 'function') DOMANDE.ridisegna();
  }
  function apriFeedbackDi(id, num) {
    const fb = feedbackDelRiferimento(id, num);
    if (!fb) {
      const quanti = id ? 0 : feedbacksColNumero(num).length;
      if (quanti > 1) toast(`#${String(num).replace(/^#+/, '')} è il numero di ${quanti} segnalazioni: non so quale aprire.`, 'err');
      return false;
    }
    return apriFeedback(fb);
  }

  // Un feedback nominato da un'altra scheda (Domande, Compiti) si apre nella sua.
  function apriFeedback(fb) {
    if (!fb) return false;
    // Aprire una pratica precisa spegne il filtro dei livelli se la nasconderebbe.
    mostraNelFiltro(fb);
    // Senza sezioni non c'è una sezione in cui saltare: la lista è una sola e
    // la segnalazione è già lì.
    // Un assorbito in un pacchetto (#2270) non sta in nessuna scheda: si apre dove si è.
    if (sezioniAttendibili() && !MR.assorbito(fb, allFeedbacks)) selectTab(MR.manageTabFor(fb, opzSezioni()));
    // Dal Log o da Automazioni il dettaglio sta in un pannello che non è a schermo.
    else if (!LIST_TABS.includes(schedaAttiva())) selectTab(currentTab);
    openDetail(fb._id);
    return true;
  }

  async function loadChannelLog() {
    if (!mgChannelSection || !isAdmin) return;
    try {
      const r = await sendToMain({ type: ROUTINE_LOG_GET });
      if (!r || r.ok === false) { mgChannelSection.hidden = true; return; }
      renderChannelLog(r.rejections, r.comparisons, r.proveFusione, r.postiLasciati, r.letture);
    } catch (err) {
      console.error('[manage] caricamento registri canale fallito:', err);
      mgChannelSection.hidden = true;
    }
  }

  // ── Tab bar ───────────────────────────────────────────────────────────────
  // Le tab-lista (inbox/queue/resolved/archived) condividono il pannello
  // `panel-list`: cambia solo quale sottoinsieme di feedback popola la lista a
  // sinistra. Le altre (fbstats/stats/models/automation/log) hanno il loro
  // pannello, `panel-<nome>`.
  // `opts.apertura`: la scelta automatica d'apertura, che non conta come scelta dell'utente e non si ricorda.
  function selectTab(tab, opts) {
    const sezione = MR.sezioneDiScheda(tab);
    if (!sezione) return;
    const apertura = !!(opts && opts.apertura);
    if (!apertura) utenteHaScelto = true;
    sezioneAttiva = sezione;
    schedaPerSezione[sezione] = tab;
    if (!apertura) salvaSezione();
    // Cambiando scheda la ricerca si chiude da sola: vedi la scheda scelta.
    if (searchMode) closeSearch({ keepList: true });
    document.querySelectorAll('.mg-tab').forEach((t) => {
      t.classList.toggle('mg-tab--active', t.dataset.tab === tab);
    });
    aggiornaSezioniAttive();
    const isList = LIST_TABS.includes(tab);
    const panelId = isList ? 'panel-list' : (DOMANDE_TABS.includes(tab) ? 'panel-domande' : `panel-${tab}`);
    document.querySelectorAll('.mg-panel').forEach((p) => {
      p.classList.toggle('mg-panel--active', p.id === panelId);
    });
    if (isList) {
      currentTab = tab;
      // La frase scritta e non ancora partita se ne va con la selezione: si salva finché
      // `selectedId` dice a chi appartiene.
      salvaFraseAutomatico();
      // Cambiando tab si azzera la selezione: il feedback aperto può non essere nella nuova lista.
      selectedId = null;
      mgDetail.hidden = true;
      mgDetailEmpty.hidden = false;
      mgActions.hidden = true;
      collassaFrase();
      mgManage.hidden = true;
      if (mgOwnerBar) mgOwnerBar.hidden = true;
      closeSidebar();
      renderList();
    }
    if (DOMANDE && DOMANDE_TABS.includes(tab)) DOMANDE.mostra(tab);
    // I caricamenti pigri ascoltano questo, non il clic: una scheda si mostra anche da una sezione o all'apertura.
    document.dispatchEvent(new CustomEvent('mg-scheda', { detail: { tab, apertura } }));
  }

  // Le domande si rileggono a ogni apertura di una loro scheda; all'avvio le ha già chieste init.
  document.addEventListener('mg-scheda', (e) => {
    if (DOMANDE && DOMANDE_TABS.includes(e.detail.tab) && !e.detail.apertura) DOMANDE.carica();
  });
  if (DOMANDE) {
    DOMANDE.alCambio(() => updateSezioniCounts());
    // Un feedback nominato da una domanda si apre nella sua scheda, come dall'avviso di una fusione.
    DOMANDE.collega({
      apriFeedback: (id, num) => apriFeedbackDi(id, num),
      descriviFeedback: (id, num, riserva) => descriviFeedbackDi(id, num, riserva),
      apriScheda: (tab) => selectTab(tab),
      soloNonFidate: () => soloNonFidate,
      impostaSoloNonFidate: (v) => impostaSoloNonFidate(v),
    });
  }

  function schedaAttiva() {
    const btn = mgTabs.querySelector('.mg-tab.mg-tab--active');
    return btn ? btn.dataset.tab : '';
  }

  mgTabs.addEventListener('click', (e) => {
    const btn = e.target.closest('.mg-tab');
    if (!btn) return;
    selectTab(btn.dataset.tab);
  });

  if (mgSezioni) {
    mgSezioni.addEventListener('click', (e) => {
      const btn = e.target.closest('.mg-sezione');
      if (!btn) return;
      selectTab(schedaDelNumero[btn.dataset.sezione] || schedaPerSezione[btn.dataset.sezione]);
    });
  }

  function aggiornaSezioniAttive() {
    if (mgSezioni) {
      mgSezioni.querySelectorAll('.mg-sezione').forEach((b) => {
        const on = b.dataset.sezione === sezioneAttiva;
        b.classList.toggle('mg-sezione--active', on);
        b.setAttribute('aria-selected', on ? 'true' : 'false');
      });
    }
    aggiornaSchedeVisibili();
    updateSezioniCounts();
  }

  // Una scheda si vede se è della sezione accesa; le schede-lista anche solo se lo stato si legge (mostraSezioni).
  function aggiornaSchedeVisibili() {
    const ok = sezioniAttendibili();
    mgTabs.querySelectorAll('.mg-tab').forEach((btn) => {
      const tab = btn.dataset.tab;
      btn.hidden = MR.sezioneDiScheda(tab) !== sezioneAttiva || (LIST_TABS.includes(tab) && !ok);
    });
    if (mgNoSections) mgNoSections.hidden = ok || sezioneAttiva !== 'feedback';
  }

  function salvaSezione() {
    try { localStorage.setItem(SEZIONE_KEY, JSON.stringify({ sezione: sezioneAttiva, schede: schedaPerSezione })); } catch (_) {}
  }
  function leggiSezione() {
    try { return MR.leggiSceltaSezione(localStorage.getItem(SEZIONE_KEY)); } catch (_) { return null; }
  }

  // Gira una volta, quando feedback e domande sono arrivati (o falliti), e mai dopo un clic dell'utente.
  function sceltaApertura(opts) {
    const forza = !!(opts && opts.forza);
    if (!forza && (aperturaFatta || utenteHaScelto)) return null;
    aperturaFatta = true;
    const d = DOMANDE ? DOMANDE.stato() : null;
    const ricevuti = dataLoaded && sezioniAttendibili()
      ? MR.listForManageTab(allFeedbacks, 'inbox', opzSezioni()).length
      : null;
    const scelta = MR.sezioneDiApertura({ domande: d && d.lette ? d.domande : null, ricevuti, ultima: leggiSezione() });
    // Si apre sui Ricevuti per quello che c'è dentro: a filtri spenti, o un blocco nuovo resterebbe nascosto.
    if (scelta.scheda === 'inbox' && livelliScelti.length) { livelliScelti = []; renderList(); }
    const giaQui = scelta.sezione === sezioneAttiva && schedaPerSezione[sezioneAttiva] === scelta.scheda
      && document.querySelector(`.mg-tab--active[data-tab="${scelta.scheda}"]`);
    if (!giaQui) selectTab(scelta.scheda, { apertura: true });
    return scelta;
  }

  // ── Filtro dei Ricevuti per livello ──────────────────────────────────────
  if (mgLivelliFiltro) {
    mgLivelliFiltro.querySelectorAll('.mg-livello-btn').forEach((b) => {
      const forma = MR.FORME_SVG[MR.FORMA_DI_LIVELLO[b.dataset.livello]];
      if (forma) b.insertAdjacentHTML('afterbegin', `<svg viewBox="0 0 16 16" aria-hidden="true"><path d="${forma}"/></svg>`);
    });
    mgLivelliFiltro.addEventListener('click', (e) => {
      const btn = e.target.closest('.mg-livello-btn');
      if (!btn) return;
      const l = btn.dataset.livello;
      livelliScelti = livelliScelti.includes(l) ? livelliScelti.filter((x) => x !== l) : livelliScelti.concat(l);
      renderList();
    });
  }

  // Aprire una pratica precisa (avviso, statistiche, ricerca, una domanda) la deve far vedere anche coi filtri accesi.
  function mostraNelFiltro(fb) {
    if (!fb) return;
    if (soloNonFidate && MR.isFidato(fb)) impostaSoloNonFidate(false);
    if (!livelliScelti.length || MR.manageTabFor(fb, opzSezioni()) !== 'inbox') return;
    if (!MR.filtraLivelli([fb], livelliScelti, opzSezioni()).length) livelliScelti = [];
  }

  // ── «Solo non fidate» (#1575): un tasto nella testa della lista e uno in quella delle Domande, uno stato ─────
  function impostaSoloNonFidate(valore) {
    const v = !!valore;
    if (v === soloNonFidate) return;
    soloNonFidate = v;
    const esitoFidati = document.getElementById('mgFidatiMsg');
    if (esitoFidati) esitoFidati.textContent = '';
    renderList();
    if (DOMANDE && typeof DOMANDE.ridisegna === 'function') DOMANDE.ridisegna();
  }
  for (const b of [mgFiduciaFiltro, mgDomandeFiduciaFiltro]) {
    if (!b) continue;
    b.insertAdjacentHTML('afterbegin', `<svg viewBox="0 0 16 16" aria-hidden="true"><path d="${MR.FORME_SVG.scudo}"/></svg>`);
    b.addEventListener('click', () => impostaSoloNonFidate(!soloNonFidate));
  }
  // `base` è la lista che la scheda mostrerebbe a filtro spento: il numero dice quante ne resterebbero accendendolo.
  function aggiornaFiltroFiducia(base) {
    if (!mgFiduciaFiltro) return;
    const show = !searchMode && sezioniAttendibili() && LIST_TABS.includes(currentTab);
    mgFiduciaFiltro.hidden = !show;
    if (!show) return;
    mgFiduciaFiltro.setAttribute('aria-pressed', soloNonFidate ? 'true' : 'false');
    mgFiduciaFiltro.title = soloNonFidate ? 'Mostra anche le pratiche fidate' : 'Mostra solo le pratiche non fidate';
    const c = mgFiduciaFiltro.querySelector('.mg-livello-count');
    if (c) c.textContent = dataLoaded && Array.isArray(base) ? ` ${countText(MR.contaNonFidate(base))}` : '';
  }

  function updateLivelliFiltro() {
    if (!mgLivelliFiltro) return;
    const show = currentTab === 'inbox' && !searchMode && sezioniAttendibili();
    mgLivelliFiltro.hidden = !show;
    if (!show) return;
    const n = dataLoaded ? MR.contaLivelliRicevuti(allFeedbacks, opzSezioni({ soloNonFidate })) : null;
    mgLivelliFiltro.querySelectorAll('.mg-livello-btn').forEach((b) => {
      const l = b.dataset.livello;
      b.setAttribute('aria-pressed', livelliScelti.includes(l) ? 'true' : 'false');
      const c = b.querySelector('.mg-livello-count');
      if (c) c.textContent = n ? ` ${countText(n[l])}` : '';
    });
  }

  // Filtro ⭐ della tab Archiviati: ricalcola la lista (la selezione resta).
  if (mgStarFilter) {
    mgStarFilter.addEventListener('change', () => {
      starredOnly = mgStarFilter.checked;
      renderList();
    });
  }

  // Filtro «Bloccati confermati»: attacchi e spam confermati, fuori dai Ricevuti ma ispezionabili
  // come storico.
  if (mgConfirmedFilter) {
    mgConfirmedFilter.addEventListener('change', () => {
      confirmedOnly = mgConfirmedFilter.checked;
      renderList();
    });
  }

  // Allegati immagine cifrati: byte opachi, un <img src=URL> diretto è un allegato rotto; il
  // main decifra. `error` porta il MOTIVO, `soloDestinatario` = è di un altro, non è rotto.
  const imgCache = new Map();
  async function resolveImageSrc(url) {
    if (!url) return { dataUrl: null, error: '', soloDestinatario: false };
    if (imgCache.has(url)) return imgCache.get(url);
    let dataUrl = null;
    let error = '';
    let soloDestinatario = false;
    try {
      const r = await sendToMain({ type: 'feedback_decrypt_image', url });
      if (r && r.ok && r.dataUrl) dataUrl = r.dataUrl;
      else if (r && r.error) { error = String(r.error); soloDestinatario = !!r.soloDestinatario; }
      else error = 'immagine non disponibile';
    } catch (_) {
      // rete/canale: trattala come non disponibile
      error = 'immagine non raggiungibile';
    }
    const res = { dataUrl, error, soloDestinatario };
    imgCache.set(url, res);
    return res;
  }

  // Il click apre il lightbox su `data-full`, mai sull'URL cifrato. Il motivo del fallimento
  // va nel `title`: un'immagine muta non dice se manca la chiave o se il file è corrotto.
  function resolveBubbleImages(bubble) {
    bubble.querySelectorAll('.mg-bubble-imgs img').forEach((img) => {
      const url = img.dataset.url || '';
      img.addEventListener('click', () => {
        const full = img.dataset.full;
        if (full) openLightbox(full);
      });
      resolveImageSrc(url).then(({ dataUrl, error, soloDestinatario }) => {
        img.classList.remove('mg-img-loading');
        if (dataUrl) {
          img.src = dataUrl;
          img.dataset.full = dataUrl;
        } else {
          img.classList.add('mg-img-failed');
          // «Non disponibile» fa sembrare un guasto quello che è roba di qualcun altro. E non
          // «consegnato»: da qui non sappiamo se sia mai arrivato. Resta vero solo chi lo può aprire.
          img.alt = soloDestinatario ? '(allegato riservato)' : 'immagine non disponibile';
          if (error) img.title = error;
        }
      });
    });
  }

  // Perché una pillola non si apre, DETTO PRIMA del clic: senza, quella di un allegato altrui
  // arriva identica a una che si apre. Cache url → { error, soloDestinatario } | null.
  const fileWhyCache = new Map();
  async function fileClosedReason(url) {
    if (!url) return null;
    if (fileWhyCache.has(url)) return fileWhyCache.get(url);
    let res = null;
    try {
      const r = await sendToMain({ type: 'feedback_decrypt_image', url });
      if (!r || !r.ok) {
        res = { error: String((r && r.error) || 'allegato non disponibile'), soloDestinatario: !!(r && r.soloDestinatario) };
      }
    } catch (_) {
      res = { error: 'allegato non raggiungibile', soloDestinatario: false };
    }
    fileWhyCache.set(url, res);
    return res;
  }

  function markFileClosed(a, motivo, soloDestinatario) {
    a.title = motivo || '';
    a.classList.add('mg-img-failed');
    let nota = a.querySelector('.mg-file-note');
    if (!nota) {
      nota = document.createElement('span');
      nota.className = 'mg-file-note';
      a.appendChild(nota);
    }
    nota.textContent = soloDestinatario ? ' (riservato)' : ' (non disponibile)';
  }

  // I documenti allegati si scaricano decifrati (stesso canale delle immagini) e si salvano
  // col nome originale; il motivo di un fallimento va nel `title`.
  function resolveBubbleFiles(bubble) {
    bubble.querySelectorAll('.mg-file-link').forEach((a) => {
      if (!isAdmin) {
        fileClosedReason(a.dataset.url || '').then((r) => { if (r) markFileClosed(a, r.error, r.soloDestinatario); });
      }
      a.addEventListener('click', async (ev) => {
        ev.preventDefault();
        const url = a.dataset.url || '';
        const name = a.dataset.name || 'allegato';
        const mime = a.dataset.type || 'application/octet-stream';
        a.classList.add('mg-img-loading');
        try {
          const r = await sendToMain({ type: 'feedback_decrypt_image', url, mime });
          if (r && r.ok && r.dataUrl) {
            const dl = document.createElement('a');
            dl.href = r.dataUrl;
            dl.download = name;
            document.body.appendChild(dl);
            dl.click();
            dl.remove();
          } else {
            markFileClosed(a, (r && r.error) ? String(r.error) : 'allegato non disponibile', !!(r && r.soloDestinatario));
          }
        } catch (_) {
          a.title = 'allegato non raggiungibile';
        } finally {
          a.classList.remove('mg-img-loading');
        }
      });
    });
  }

  // Esc chiude l'immagine a tutta pagina, e a schermo intero serve anche a uscire: chi dei
  // due lo prende lo decide src/content/content.js, qui si DICHIARA di averlo preso.
  function openLightbox(src) {
    mgLightboxImg.src = src;
    mgLightbox.classList.add('open');
  }
  function closeLightbox() {
    if (!mgLightbox.classList.contains('open')) return false;
    mgLightbox.classList.remove('open');
    mgLightboxImg.removeAttribute('src');
    return true;
  }
  mgLightbox.addEventListener('click', closeLightbox);
  // Esc chiude l'immagine, come ovunque in Filo. In capture: il visore è l'ultima cosa aperta
  // e sta sopra tutto, quindi l'Esc è suo prima della ricerca o di un menu aperto.
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (!closeLightbox()) return;
    e.preventDefault();
    e.stopImmediatePropagation();
  }, true);

  // Utilità date
  function formatDate(isoOrTs) {
    if (!isoOrTs) return '—';
    const d = new Date(isoOrTs);
    if (isNaN(d.getTime())) return '—';
    const dd = String(d.getDate()).padStart(2, '0');
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const yyyy = d.getFullYear();
    return `${dd}/${mm}/${yyyy}`;
  }

  function daysAgo(isoOrTs) {
    if (!isoOrTs) return '—';
    const d = new Date(isoOrTs);
    if (isNaN(d.getTime())) return '—';
    const diff = Math.round((Date.now() - d.getTime()) / 86_400_000);
    if (diff <= 0) return 'oggi';
    if (diff === 1) return 'ieri';
    return `${diff} giorni fa`;
  }

  // Priorità (1-3 pallini), solo per l'owner e solo dove serve agire: più pallini pieni = le
  // routine la affrontano prima.
  function priorityHasDots() {
    return currentTab === 'queue' || currentTab === 'waiting' || currentTab === 'inbox';
  }
  function priorityDotsHtml(fb) {
    if (!priorityHasDots()) return '';
    // Aspettano dice da quanto il lavoro è fermo; a fila accesa il posto prende il posto dei pallini (#3114).
    if (FILA && currentTab === 'waiting') return FILA.etaHtml(fb, opzSezioni());
    if (FILA && isAdmin && FILA.attiva()) return FILA.postoHtml(fb);
    const p = MR.priorityOf(fb);
    // Quanto manca in fila (SPEC-FILA § 2.10) sta nel titolo: manageFila.js lo aggiunge anche dopo, ai pallini già disegnati.
    if (FILA && isAdmin) FILA.chiedi();
    const titolo = (base) => `data-quanto-id="${esc(fb._id)}" data-titolo="${esc(base)}" title="${esc(FILA ? FILA.titolo(fb._id, base) : base)}"`;
    const dots = [1, 2, 3].map((n) => {
      const on = n <= p ? ' mg-dot--on' : '';
      if (!isAdmin) return `<span class="mg-dot mg-dot--readonly${on}" aria-label="Priorità ${n}"></span>`;
      const reset = p === n ? ' (clic per azzerare)' : '';
      return `<button type="button" class="mg-dot${on}" data-prio-id="${esc(fb._id)}" data-prio-n="${n}" ${titolo(`Priorità ${n}${reset}`)} aria-label="Priorità ${n}"></button>`;
    }).join('');
    // Mai assegnata non è lo 0 scelto (#2970): un trattino al posto dei pallini, che tornano sotto il puntatore.
    if (MR.prioritaMaiScritta(fb)) {
      return `<span class="mg-priority mg-priority--mai" data-prio="0" ${titolo('Priorità: mai assegnata')}><span class="mg-prio-trattino" aria-hidden="true">–</span>${dots}</span>`;
    }
    return `<span class="mg-priority" data-prio="${p || 0}" ${titolo(`Priorità: ${p || '—'}`)}>${dots}</span>`;
  }

  // Ri-clic sul pallino già attivo azzera la priorità. `priorityManual:true` dice al
  // backend che è una scelta dell'owner → il giudice automatico non la sovrascrive.
  async function setPriorityFromDot(id, n) {
    const fb = allFeedbacks.find((f) => f._id === id);
    if (!fb) return;
    const cur = MR.priorityOf(fb);
    const next = cur === n ? 0 : n;
    if (next === cur) return;
    const prev = fb.priority;
    fb.priority = next; // ottimistico: aggiorna subito i pallini e l'ordine
    renderList();
    try {
      const r = await sendToMain({ type: 'feedback_update', id, priority: next, priorityManual: true });
      if (!r || r.ok === false) throw new Error((r && r.error) || 'aggiornamento rifiutato');
    } catch (e) {
      fb.priority = prev; // rollback in caso di errore
      renderList();
    }
  }

  // Un solo listener per tutta la lista; il click sul pallino non deve aprire il dettaglio.
  mgList.addEventListener('click', (e) => {
    const dot = e.target.closest('.mg-dot[data-prio-id]');
    if (!dot) return;
    e.stopPropagation();
    setPriorityFromDot(dot.dataset.prioId, Number(dot.dataset.prioN));
  });
  mgList.addEventListener('click', (e) => {
    const item = e.target.closest('.mg-item');
    if (!item || e.target.closest('.mg-dot')) return;
    const fb = item.classList.contains('mg-item--result') ? null : RIGHE.voceDi(item);
    if (!fb) { if (item.dataset.id) openDetail(item.dataset.id); return; }
    const dom = e.target.closest('.mg-domanda-badge[data-domanda]');
    if (dom) { apriDomandaDelFeedback(dom.dataset.domanda, fb._id); return; }
    if (currentTab === 'waiting' && !searchMode && sezioniAttendibili() && statoLeggibile(fb)) { apriFermoSullOwner(fb); return; }
    openDetail(fb._id);
  });

  // Tasto destro sull'intestazione, col glifo ⇅ come scorciatoia GUI allo stesso menu:
  // l'azione resta scopribile senza indovinare il tasto destro. Classi in PATTERNS.md.
  const mgSortBtn = document.getElementById('mgSortBtn');
  const mgListHeadRow = document.getElementById('mgListHeadRow');
  let sortMenu = null;
  function closeSortMenu() {
    if (!sortMenu) return;
    sortMenu.remove();
    sortMenu = null;
    document.removeEventListener('mousedown', onSortOutside, true);
    document.removeEventListener('keydown', onSortKeydown, true);
    window.removeEventListener('scroll', onSortScroll, true);
    window.removeEventListener('resize', closeSortMenu);
  }
  function onSortOutside(e) {
    if (sortMenu && !sortMenu.contains(e.target)) closeSortMenu();
  }
  function onSortKeydown(e) {
    if (e.key === 'Escape') closeSortMenu();
  }
  // Il menu si chiude quando scorre l'owner, non quando la lista si riallinea
  // da sola sotto di lui, né per uno scorrimento finito prima dell'apertura (#2452, #2586).
  let scrollDelGiroAt = 0;
  let sortMenuScorso = () => true;
  function onSortScroll(e) {
    if (Date.now() - scrollDelGiroAt < 300 || !sortMenuScorso(e)) return;
    closeSortMenu();
  }
  function chooseSort(mode) {
    closeSortMenu();
    if (!SORT_MODES[mode] || mode === sortMode) return;
    sortMode = mode;
    reflectSortBtn();
    renderList();
    chrome.storage.local.set({ [SORT_MODE_KEY]: mode }).catch(() => {});
  }
  // Il glifo riflette l'ordinamento attivo (tooltip + stato «non predefinito»): a colpo d'occhio
  // si vede se la lista è riordinata.
  function reflectSortBtn() {
    if (!mgSortBtn) return;
    const modo = ordineInVigore();
    const active = modo !== 'smart';
    mgSortBtn.classList.toggle('mg-sort-btn--active', active);
    mgSortBtn.title = active
      ? `Ordinamento: ${SORT_MODES[modo]} — clic o tasto destro per cambiare`
      : 'Riordina i feedback — clic o tasto destro';
  }
  function openSortMenu(x, y) {
    const lettura = filaConPosti() && window.SN_FILA_POSTI.ordineValido(FILA.voce(), 'lettura');
    const modi = lettura ? ['lettura', 'num', 'priority', 'creator', 'smart'] : ['num', 'priority', 'creator', 'smart'];
    const modo = ordineInVigore();
    apriMenu(x, y, modi.map((mode) => ({
      testo: SORT_MODES[mode], acceso: mode === modo, radio: true, azione: () => chooseSort(mode),
    })));
  }
  // Un menu di voci nello stile dei select (PATTERNS.md); uno solo aperto per volta.
  // `spiegazione`: testo che informa sotto le voci (chi ha cambiato un modello, #3180); col testo il menu resta a voci
  // scritte, perché la griglia di una o due icone lo stringerebbe a una colonna.
  function apriMenu(x, y, voci, { spiegazione = '', elemento = null } = {}) {
    closeSortMenu();
    // Le azioni a icone come il tasto destro di Filo (#2555); un elenco di valori da scegliere (l'ordine) resta testo.
    const I = window.SN_MENU_ICONS;
    if (!spiegazione && !voci.some((v) => v.radio) && I && I.apriVoci
      && I.apriVoci({ x, y, elemento, voci: voci.map((v) => ({ label: v.testo, onClick: v.azione, nota: v.titolo || '', ...(v.verbo ? { verbo: v.verbo } : {}) })) })) return;
    const menu = document.createElement('div');
    sortMenuScorso = window.SN_MENU?.fotoDelloScorrimento?.(x, y, menu) || (() => true);
    menu.className = 'sn-select-pop mg-ctxmenu';
    menu.setAttribute('role', 'menu');
    for (const v of voci) {
      const opt = document.createElement('div');
      opt.className = 'sn-select-option';
      opt.setAttribute('role', v.radio ? 'menuitemradio' : 'menuitem');
      if (v.radio) opt.setAttribute('aria-checked', v.acceso ? 'true' : 'false');
      if (v.acceso) opt.classList.add('sn-selected');
      if (v.titolo) opt.title = v.titolo;
      // ✓ sulla voce attiva; spazio allineato sulle altre.
      opt.textContent = v.radio ? `${v.acceso ? '✓ ' : ' '}${v.testo}` : v.testo;
      // Un'azione dopo una scelta fra valori sta in un gruppo suo.
      if (!v.radio && menu.lastElementChild && menu.lastElementChild.getAttribute('role') === 'menuitemradio') opt.style.borderTop = '1px solid var(--sn-border, rgba(0,0,0,.08))';
      opt.addEventListener('click', () => { closeSortMenu(); v.azione(); });
      menu.appendChild(opt);
    }
    if (spiegazione) {
      const nota = document.createElement('div');
      nota.className = 'sn-muted mg-ctxmenu-nota';
      nota.style.cssText = 'padding:6px 10px;max-width:360px;white-space:pre-line;cursor:default;border-top:1px solid var(--sn-border, rgba(0,0,0,.08))';
      nota.textContent = spiegazione;
      menu.appendChild(nota);
    }
    document.body.appendChild(menu);
    const vw = window.innerWidth, vh = window.innerHeight;
    const w = menu.offsetWidth, h = menu.offsetHeight;
    menu.style.left = `${Math.max(4, Math.min(x, vw - w - 4))}px`;
    menu.style.top = `${Math.max(4, Math.min(y, vh - h - 4))}px`;
    sortMenu = menu;
    document.addEventListener('keydown', onSortKeydown, true);
    setTimeout(() => {
      if (sortMenu !== menu) return;
      document.addEventListener('mousedown', onSortOutside, true);
      window.addEventListener('scroll', onSortScroll, true);
      window.addEventListener('resize', closeSortMenu);
    }, 0);
  }
  // Lo stesso menu per le schede che vivono in un file loro (manageRedteam.js).
  window.SN_MANAGE_MENU = { apri: apriMenu, toast: (...a) => toast(...a) };
  // La fila (manageFila.js) disegna e scrive coi pezzi della pagina: una scelta dell'owner ridisegna subito, i numeri
  // arrivati dal server aspettano che il puntatore lasci la lista (un clic, una scheda).
  if (FILA) {
    FILA.collega({
      ridisegna: (o) => {
        if (!dataLoaded || searchMode) return;
        if (o && o.subito) renderList();
        else if (listaOccupata()) rimandaLista();
        else ridisegnaListaPresto();
      },
      admin: () => isAdmin,
      riga: (id) => allFeedbacks.find((f) => f._id === id) || null,
      numero: (fb) => FB.formatNum(fb.seq, fb.subSeq),
      conto: (n) => countText(n),
      toast: (t, k, ms, a) => toast(t, k, ms, a),
      invia: (m) => sendToMain(m),
    });
  }
  window.SN_MANAGE_FEEDBACK = { apri: (id) => apriFeedback(allFeedbacks.find((f) => f._id === String(id || ''))) };

  // Hook di test: gli spec iniettano feedback e aprono il dettaglio esercitando il VERO codice di
  // rendering. Inerte in produzione.
  window.__mgTest = {
    setData(fbs, opts) {
      // Dati finti al posto di quelli veri: l'aggiornamento continuo si ferma,
      // o al primo giro li rimpiazzerebbe con Firestore. Gli spec che vogliono
      // provarlo sostituiscono le sorgenti (setLiveSources) e chiamano pollNow,
      // oppure passano `{ dalVivo: true }` DOPO averle sostituite: allora
      // l'orologio vero resta acceso sulle sorgenti finte.
      // Fermo E bloccato: se l'avvio vero finisce DOPO l'iniezione, startLive
      // non deve ripartire e rimpiazzare i dati finti con Firestore.
      stopLive();
      live.blocca(!(opts && opts.dalVivo));
      testDataInjected = true;
      arrivate.clear();
      allFeedbacks = Array.isArray(fbs) ? fbs : [];
      // `incompleto`: come se il freno sulle pagine avesse interrotto la lettura.
      pagina.caricoIncompleto = !!(opts && opts.incompleto);
      dataLoaded = true;
      loadFailed = false;
      reindexByClient();
      domandeRileggonoLista();
      renderList();
      caricaLocali();
      if (opts && opts.dalVivo) {
        live.segnaRiuscito();
        startLive();
      }
    },
    // Il giro della pagina rilegge l'indice dei locali: gli spec non aspettano il minuto.
    caricaLocali: () => caricaLocali(),
    // Le soglie dell'orologio, accorciate: un giro vero ogni minuto farebbe
    // aspettare minuti a ogni spec.
    setLiveTiming(t) { live.tempi(t); if (t && t.pollMs) pagina.domandePollMs = t.pollMs; },
    liveArrivate() { return Array.from(arrivate); },
    // Caricamento FALLITO, su richiesta. Lo spec che verifica "niente numeri
    // inventati quando i dati non sono arrivati" si affidava al fatto che nel
    // sandbox dei test Firestore non è raggiungibile: sulla macchina di chi
    // sviluppa Filo lo è, il caricamento riesce, e quel rosso non parlava di un
    // difetto ma della rete di casa. Qui lo stato di guasto si CHIEDE, e vale
    // ovunque allo stesso modo.
    simulaCaricamentoFallito() {
      stopLive();
      live.blocca(true);
      testDataInjected = true;   // il caricamento vero, se atterra dopo, non lo annulla
      allFeedbacks = [];
      dataLoaded = false;
      loadFailed = true;
      reindexByClient();
      renderList();
    },
    // Chi la pagina chiede al giro di seguire con l'ora vera di Firestore.
    idsDaSeguire,
    // La ricarica intera che fa «Ri-valuta i non filtrati», sulla sorgente `leggiTutti` di setLiveSources.
    async ricarica() {
      testDataInjected = false;
      try { await loadData(); } finally { testDataInjected = true; }
    },
    // Una riga della lista com'è in mano alla pagina, qualunque sezione la mostri.
    riga(id) { const f = allFeedbacks.find((x) => x._id === id); return f ? { name: f.name, status: f.status } : null; },
    // Aggiornamento continuo: un giro subito (ritorna { changed }), e le
    // sorgenti finte { listVersions(opts), getMany(ids) } con cui farlo.
    // Il ridisegno in arrivo al frame dopo si fa prima di rispondere: gli spec guardano subito la lista.
    async pollNow() { const r = await refreshFromRemote({ force: true }); ridisegnaSeInArrivo(); return r; },
    // L'avviso del giro del main, come se fosse arrivato dal canale: gli spec
    // provano le due forme senza dover fingere anche l'IPC.
    async liveMessage(m) { const r = await live.applicaEsito(m); ridisegnaSeInArrivo(); return r; },
    // Quante volte la lista si è disegnata da quando la pagina è aperta.
    disegni: () => pagina.disegni,
    finisciRighe: () => RIGHE.finisci(),
    // Dopo `setData` il canale resta chiuso, o il giro vero rimpiazzerebbe i
    // dati finti. Uno spec che vuole provare il giro INTERO (main → pagina)
    // lo riapre da qui, coi dati finti già in pagina.
    resumeLive() { live.riprendi(); },
    avvisoGiro() { return pagina.avvisoGiro; },
    // Un giro di ridisegno da aggiornamento remoto, su richiesta: i test lo
    // usano per verificare che una bozza in corso lo trattenga (ritorna false).
    rerenderIfIdle(id) { const r = rerenderAfterLive(new Set([id])); ridisegnaSeInArrivo(); return r; },
    // Sorgenti finte. Chi passa solo `listVersions` ottiene un giro che fa il
    // riallineamento su quelle versioni (com'era prima del giro nel main).
    setLiveSources(src) {
      Object.assign(liveSources, src || {});
      if (src && typeof src.listVersions === 'function' && typeof src.giro !== 'function') {
        liveSources.giro = async () => ({
          ok: true,
          giro: { kind: 'reconcile', versions: await src.listVersions({ timeoutMs: 20000 }) },
        });
      }
    },
    isLiveOn() { return live.acceso(); },
    setAdmin(v) { setIsAdmin(!!v); AUTOMAZIONI.applyAutoModeGate(); },
    // Ri-legge i contatori del verificatore dalla fonte (IPC) — per i test.
    loadCaps: AUTOMAZIONI.loadCaps,
    loadClassi: FASI.loadClassi,
    // Ri-legge le scelte sulle sessioni delle routine (IPC) — per i test.
    loadSessions: AUTOMAZIONI.loadSessions,
    // Ri-legge le pause in corso degli account e della routine server (IPC) — per i test.
    loadPause: AUTOMAZIONI.loadPause,
    // Ri-legge modello e sforzo per fase (IPC) — per i test.
    loadRoleModels: FASI.loadRoleModels,
    // Ri-legge il timeout dei giudici (IPC) — usato dai test dopo lo stub.
    loadJudgeTimeout: FASI.loadJudgeTimeout,
    // Ri-legge la config dell'automatica (IPC): interruttore master, mappa dei
    // mittenti auto-approvati, lavori server — usato dai test.
    loadAutoMode: AUTOMAZIONI.loadAutoMode,
    setTab(tab) { selectTab(tab); },
    setSezione(sezione) { if (schedaPerSezione[sezione]) selectTab(schedaPerSezione[sezione]); },
    sezioneAttiva() { return sezioneAttiva; },
    apriSegnalazione(id) { fsApriSegnalazione(id); },
    // Domande finte, o { errore } per un guasto finto: il main non le rimpiazza più.
    setDomande(lista, opts) { if (DOMANDE) DOMANDE.imposta(lista, opts); },
    domandeStato() { return DOMANDE ? DOMANDE.stato() : null; },
    // Rifà la scelta d'apertura coi dati finti già in pagina; `{ comeAvvio: true }` rispetta il clic dell'utente come all'avvio.
    sceltaApertura(opts) {
      if (opts && opts.comeAvvio) { aperturaFatta = false; return sceltaApertura(); }
      return sceltaApertura({ forza: true });
    },
    livelliFiltro(livelli) {
      if (Array.isArray(livelli)) { livelliScelti = livelli.filter((l) => MR.LIVELLI_RICEVUTI.includes(l)); renderList(); }
      return livelliScelti.slice();
    },
    // «Solo non fidate»: con un booleano lo imposta, sempre ritorna com'è.
    fiduciaFiltro(v) {
      if (typeof v === 'boolean') impostaSoloNonFidate(v);
      return soloNonFidate;
    },
    // Ordinamento della lista (menu tasto destro): impostalo e rirender.
    setSortMode(mode) { if (SORT_MODES[mode]) { pagina.sortMode = mode; reflectSortBtn(); renderList(); } },
    getSortMode() { return pagina.sortMode; },
    // Ordine corrente dei numeri (#N) mostrati in lista — per asserire il sort.
    currentOrder() { return currentList.map((f) => f._id); },
    // DB3: imposta la "versione rilasciata" usata dal gate "Risolti" e rirende.
    setReleasedVersion(v) { releasedVersion = v || ''; renderList(); },
    openDetail,
    // Ricerca «a senso»: stato e trigger per gli spec.
    isSearchMode() { return searchMode; },
    runSearch(q) { return runSearch(q); },
  };

  // Modelli di supporto e registro dei modelli dei giudici (#634): manageModelli.js.
  const MODELLI = window.SN_MANAGE_MODELLI.init({
    sendToMain,
  });

  // Tab "Log": ricarica il log dei worker a OGNI apertura (non solo la prima) —
  // vogliamo vedere gli spawn nuovi dall'ultima volta. È una singola lettura di
  // documento, quindi rileggerla a ogni click è a costo trascurabile.
  document.addEventListener('mg-scheda', (e) => {
    if (e.detail.tab === 'log') loadWorkerLog();
  });

  // "Ricevuti" e "Automazioni" (le richieste da decidere) e "Log" (la traccia
  // delle decisioni passate): le fusioni si rileggono a OGNI apertura — una
  // richiesta già decisa o appena arrivata renderebbe la sezione una
  // fotografia vecchia.
  document.addEventListener('mg-scheda', (e) => {
    if (['automation', 'inbox', 'log'].includes(e.detail.tab)) FUSIONI.loadMergeApprovals();
  });

  // Scheda «Statistiche feedback» (#496, #998): manageStatistiche.js.
  const STATISTICHE = window.SN_MANAGE_STATISTICHE.init({
    FB, sendToMain, WORKER_LOG_GET, roleLabel, toast, esc, LIVE, liveSources, fsApriSegnalazione,
    get isAdmin() { return isAdmin; },
    get allFeedbacks() { return allFeedbacks; },
    get dataLoaded() { return dataLoaded; },
    get caricoIncompleto() { return pagina.caricoIncompleto; },
  });

  // Apre una segnalazione dell'elenco nella colonna di sinistra, nella sezione
  // che le compete: da un numero si arriva alla segnalazione vera, non a una
  // riga da cercare a mano.
  function fsApriSegnalazione(id) {
    const fb = allFeedbacks.find((f) => f._id === id);
    if (!fb) { toast('Questa segnalazione non è fra quelle caricate nella lista'); return; }
    // La stessa scheda della lista (manageTabFor): con tabFor un lavoro locale si apriva «In coda», dove non c'è.
    let tab = 'inbox';
    try { tab = MR.manageTabFor(fb, opzSezioni()) || 'inbox'; } catch (_) { /* senza stato leggibile si apre dai Ricevuti */ }
    mostraNelFiltro(fb);
    selectTab(tab);
    openDetail(id);
  }

  // …e a pagina ferma: il main avvisa quando l'elenco cambia (una fusione bloccata da
  // `npm run finish`, o decisa da un'altra finestra).
  if (window.filo?.onBroadcast) {
    window.filo.onBroadcast((m) => {
      if (m && m.type === MERGE_APPROVALS_CHANGED) FUSIONI.loadMergeApprovals(m);
      // Cambiate dalla chat a pagina aperta: ciò che si sta scrivendo resta (manageBozze.js).
      if (m && m.type === 'gestione_cambiata' && m.scheda === 'automation' && impostazioniAvviate) caricaImpostazioni();
    });
  }

  // Gli spec aprono e chiudono l'immagine dalla porta dell'utente, così passano anche dall'avviso
  // al main (#514).
  window.__mgTest.openLightbox = openLightbox;
  window.__mgTest.closeLightbox = closeLightbox;
  // Render diretto con voci finte, e ri-lettura via IPC per gli spec che stubbano la risposta.
  window.__mgTest.renderWorkerLog = (entries) => { renderWorkerLog(entries); pagina.logLoaded = true; };
  window.__mgTest.loadWorkerLog = loadWorkerLog;
  window.__mgTest.renderChannelLog = renderChannelLog;
  // Rilettura via IPC dopo lo stub (in test non c'è né sessione proprietario né server).
  window.__mgTest.loadMergeApprovals = async (...a) => { const r = await FUSIONI.loadMergeApprovals(...a); ridisegnaSeInArrivo(); return r; };
  // Quale forma è aperta e quali richieste di fusione la pagina ha in mano (per gli spec).
  window.__mgTest.openSidebarLivello = LIVELLI.openSidebarLivello;
  window.__mgTest.livelloAperto = () => livelloAperto;
  window.__mgTest.getFusioni = () => FUSIONI.fusioni;

  // Larghezza delle colonne: le due esterne fisse a scelta dell'utente, il dettaglio assorbe il resto. Le muovono solo
  // il trascinamento e la finestra che si stringe; le preferenze no. Regole in src/shared/paneLayout.js.
  const colonne = window.SN_PANE_LAYOUT.colonne({
    griglia: document.getElementById('mgReviewGrid'),
    chiave: (window.SN_CONST?.STORAGE_KEYS?.MANAGE_UI) || 'manageUi',
    predefinite: { leftW: 220, rightW: 280 },
    minimi: { leftW: 150, rightW: 180 },
    minCentro: 320,   // il dettaglio (la conversazione) non deve sparire
    divisore: 12,     // deve combaciare con la .mg-review in manage.html
    presa: { leftW: 6, rightW: 6 },
    classeTrascina: 'mg-divider--dragging',
    tastiera: { passo: 16 },
    menu: (x, y, voci) => apriMenu(x, y, voci),
  });
  colonne.collegaDivisori(document.getElementById('mgDividerLeft'), document.getElementById('mgDividerRight'));

  // La finestra che si rimpicciolisce ri-adatta le larghezze, o il dettaglio collasserebbe
  // sotto misure salvate più grandi dello spazio. Le preferenze NON si toccano.
  window.addEventListener('resize', colonne.applica);

  async function init() {
    // #2388 — i testi dei modelli hanno le spiegazioni al passaggio; qui non c'è una chat, solo «Copia».
    window.SN_SPIEGAZIONI?.attacca(document.body);
    // La lista è la cosa più lenta (secondi di rete): parte SUBITO, e le altre
    // letture di avvio girano mentre viaggia, invece di metterlesi davanti in
    // fila. loadData la aspetta; un errore lo raccoglie lì, non qui.
    firstListPromise = leggiTutti();
    firstListPromise.catch(() => {});
    const domandePronte = DOMANDE ? DOMANDE.carica().catch(() => {}) : Promise.resolve();
    injectSearchIcons();
    await colonne.carica();
    await refreshAuth();
    AUTOMAZIONI.applyAutoModeGate();
    // In parallelo e senza che una fallita fermi le altre (ognuna gestisce già
    // il proprio errore; allSettled è la cintura).
    impostazioniAvviate = true;
    // La lista si disegna appena è pronta (#3129): delle impostazioni le serve solo l'ordine, le altre si
    // riflettono da sé quando arrivano.
    const impostazioni = caricaImpostazioni();
    await loadSortMode();
    await loadData();
    await impostazioni;
    await domandePronte;
    sceltaApertura();
    apriDomandaDallIndirizzo();
    apriFeedbackDallIndirizzo();
    startLive();
  }

  // `#feedback=1956`: arriva dalla riga delle Novità nata da quella segnalazione.
  function apriFeedbackDallIndirizzo() {
    const m = /^#feedback=([1-9]\d{0,8}(?:\.\d{1,4})?)$/.exec(String(location.hash || ''));
    if (!m || !allFeedbacks.length) return;
    try { history.replaceState(null, '', location.pathname + location.search); } catch (_) {}
    if (!apriFeedbackDi(null, m[1]) && feedbacksColNumero(m[1]).length === 0) {
      setManageMsg(`La segnalazione #${m[1]} non è fra quelle caricate: cercala nella casella in alto.`, 'err');
    }
  }
  window.addEventListener('hashchange', apriFeedbackDallIndirizzo);

  // `#domanda=D-12`: arriva da un segno «aspetta D-12», che porta dove si risponde.
  function apriDomandaDallIndirizzo() {
    const m = /^#domanda=(D-[1-9]\d{0,8})$/.exec(String(location.hash || ''));
    if (!m) return;
    try { history.replaceState(null, '', location.pathname + location.search); } catch (_) {}
    apriDomandaDelFeedback(m[1]);
  }
  window.addEventListener('hashchange', apriDomandaDallIndirizzo);

  // Un indirizzo che nomina una scheda o una sezione la apre, come un clic (#1414: è così che arrivano i vecchi indirizzi
  // delle pagine dell'owner). Poi torna pulito: riaprendo la scheda scavalcherebbe ogni volta la scelta d'apertura.
  function apriDaIndirizzo() {
    // #906 — `#rivaluta` arriva dall'avviso dei giudici fermi: Ricevuti senza filtri, e il tasto dei non filtrati in vista.
    if (/^#rivaluta$/i.test(String(location.hash || ''))) {
      rivalutaChiesto = true;
      if (livelliScelti.length) { livelliScelti = []; renderList(); }
      selectTab('inbox');
      try { history.replaceState(history.state, '', location.pathname + location.search); } catch (_) {}
      updateReevalBar();
      return;
    }
    const tab = MR.schedaDaIndirizzo(location.hash);
    if (!tab) return;
    selectTab(tab);
    try { history.replaceState(history.state, '', location.pathname + location.search); } catch (_) {}
  }
  window.addEventListener('hashchange', apriDaIndirizzo);
  apriDaIndirizzo();

  // Un avvio rotto prima della lettura non deve lasciare le automazioni senza valori per sempre.
  const bootDone = init().catch((e) => { console.error('[manage] init:', e); }).finally(fineLetturaAutomazioni);
  // Gli spec devono poter aspettare la FINE del caricamento vero (Firestore)
  // prima di iniettare dati finti: se il caricamento atterra a metà test, li
  // sovrascrive e il test diventa rumore.
  window.__mgTest.whenReady = () => bootDone;

})();
