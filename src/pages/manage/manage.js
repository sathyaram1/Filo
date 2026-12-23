// Gestione di Filo (filo://manage/, solo owner): il cuore della pagina, cioè lista per scheda, dettaglio con la
// conversazione, caricamento e aggiornamento continuo. Le parti che non lo sono stanno nei manage*.js accanto, che
// manage.js inizializza con init(pagina) (tests/unit/manageParti.test.mjs): non si riportano qui.

(function () {
  'use strict';

  // Elementi DOM
  const mgTabs       = document.getElementById('mgTabs');
  const mgBanner     = document.getElementById('mgBanner');
  const mgSignInBtn  = document.getElementById('mgSignIn');

  const mgLavoriServer       = document.getElementById('mgLavoriServer');

  const mgLogLoading = document.getElementById('mgLogLoading');
  const mgLogDenied  = document.getElementById('mgLogDenied');
  const mgLogEmpty   = document.getElementById('mgLogEmpty');
  const mgLogList    = document.getElementById('mgLogList');
  const mgChannelSection = document.getElementById('mgChannelSection');
  const mgChannelEmpty   = document.getElementById('mgChannelEmpty');
  const mgChannelList    = document.getElementById('mgChannelList');

  const mgNoSections   = document.getElementById('mgNoSections');
  const mgListHead     = document.getElementById('mgListHead');
  const mgListLoading  = document.getElementById('mgListLoading');
  const mgList         = document.getElementById('mgList');
  const mgListEmpty    = document.getElementById('mgListEmpty');
  const mgArchiveFilter = document.getElementById('mgArchiveFilter');
  const mgStarFilter    = document.getElementById('mgStarFilter');
  const mgReevalBar     = document.getElementById('mgReevalBar');
  const mgReevalBtn     = document.getElementById('mgReevalBtn');
  const mgReevalMsg     = document.getElementById('mgReevalMsg');
  const mgConfirmedFilter = document.getElementById('mgConfirmedFilter');
  const mgAlignedBar    = document.getElementById('mgAlignedBar');
  const mgAlignedBtn    = document.getElementById('mgAlignedBtn');
  const mgAlignedMsg    = document.getElementById('mgAlignedMsg');

  const mgDetailEmpty = document.getElementById('mgDetailEmpty');
  const mgDetail      = document.getElementById('mgDetail');
  const mgDetailHead  = document.getElementById('mgDetailHead');
  const mgForme       = document.getElementById('mgForme');
  const mgClasse      = document.getElementById('mgClasse');
  const mgWorkState   = document.getElementById('mgWorkState');
  const mgAssorbite   = document.getElementById('mgAssorbite');
  const mgThread      = document.getElementById('mgThread');

  const mgSideEmpty  = document.getElementById('mgSideEmpty');
  const mgSide       = document.getElementById('mgSide');
  const mgSideTitle  = document.getElementById('mgSideTitle');
  const mgSideBody   = document.getElementById('mgSideBody');

  // La barra dell'owner: tutti i tasti in una fila e, sotto, i moduli che aprono.
  const mgOwnerBar      = document.getElementById('mgOwnerBar');

  // I pulsanti li genera renderActions() da MR.ownerActions, la tabella della gemella.
  const mgActions       = document.getElementById('mgActions');
  const mgAcceptComment = document.getElementById('mgAcceptComment');
  const mgActionsRow    = document.getElementById('mgActionsRow');
  const mgActionMsg     = document.getElementById('mgActionMsg');
  const mgOwnerMsgs     = document.getElementById('mgOwnerMsgs');
  const mgReopen        = document.getElementById('mgReopen');
  const mgReopenText    = document.getElementById('mgReopenText');
  const mgReopenCancel  = document.getElementById('mgReopenCancelBtn');
  const mgReopenConfirm = document.getElementById('mgReopenConfirmBtn');
  const mgSegnoConferma = document.getElementById('mgSegnoConferma');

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
      if (vecchia && id === selectedId) vecchia.replaceWith(allegatiRisposta.riga(id, { disabilitata: rispostaInVolo.has(id) }));
    },
    alMessaggio: (id, testo) => { if (id === selectedId) setClarifyMsg(testo, testo ? 'err' : ''); },
  });
  const allegatiRiapertura = window.SN_MG_ALLEGATI.crea({
    alCambio: () => disegnaAllegatiRiapertura(),
    alMessaggio: (id, testo) => { if (id === selectedId) setActionMsg(testo, testo ? 'err' : ''); },
  });
  // La pratica che aveva già le domande al disegno prima: il pannello si apre
  // da sé quando arrivano, non a ogni ridisegno dopo che l'owner l'ha chiuso.
  let attesaDisegnata = null;
  // Frase per chi ha segnalato: il modulo (`mgUserNote`) sta chiuso finché non
  // lo si apre col tasto della barra (`mgUserNoteToggle`).
  const mgUserNote       = document.getElementById('mgUserNote');
  const mgUserNoteToggle = document.getElementById('mgUserNoteToggle');
  const mgUserNoteText   = document.getElementById('mgUserNoteText');
  const mgUserNoteBtn    = document.getElementById('mgUserNoteBtn');
  const mgUserNoteMsg    = document.getElementById('mgUserNoteMsg');

  // I disegni delle forme vivono nel modulo condiviso.
  const FORME_SVG = window.SN_MANAGE_REVIEW.FORME_SVG;

  // Preferito ⭐ (owner-only): flag in chiaro, indipendente dallo stato.
  const mgManage     = document.getElementById('mgManage');
  const mgFiduciaBtn = document.getElementById('mgFiduciaBtn');
  const mgRadici = document.getElementById('mgRadici');
  const mgAtteseToggle = document.getElementById('mgAtteseToggle');
  const mgAttese       = document.getElementById('mgAttese');
  const mgAtteseLista  = document.getElementById('mgAtteseLista');
  const mgAtteseScrivi = document.getElementById('mgAtteseScrivi');
  const mgAtteseInput  = document.getElementById('mgAtteseInput');
  const mgAtteseAggiungi = document.getElementById('mgAtteseAggiungi');
  const mgAtteseTogliTutte = document.getElementById('mgAtteseTogliTutte');
  const mgStarBtn    = document.getElementById('mgStarBtn');
  const mgManageMsg  = document.getElementById('mgManageMsg');

  const mgSearchToggle = document.getElementById('mgSearchToggle');
  const mgSearchBar    = document.getElementById('mgSearchBar');
  const mgSearchIco    = document.getElementById('mgSearchIco');
  const mgSearchInput  = document.getElementById('mgSearchInput');
  const mgSearchMsg    = document.getElementById('mgSearchMsg');
  const mgSearchClose  = document.getElementById('mgSearchClose');

  const mgLightbox    = document.getElementById('mgLightbox');
  const mgLightboxImg = document.getElementById('mgLightboxImg');

  let isAdmin       = false;
  let allFeedbacks  = [];
  let dataLoaded    = false;    // i feedback sono arrivati davvero (vs. in corso/fallito)
  let loadFailed    = false;    // l'ultimo caricamento è fallito (≠ non ancora finito)
  let currentTab    = 'inbox';  // tab lista attiva (inbox/queue/resolved/archived)
  let currentList   = [];       // feedback della tab corrente, ordinati
  let selectedId    = null;     // ID del feedback selezionato nel pannello centrale
  // Segno di mittente pericoloso (#922): copia letta per mittente, i segni in corso di togliersi, e il
  // mittente aperto nel pannello di destra col feedback con cui chiederne il segno.
  const segniMittente = new Map();
  const segniInVolo = new Set();
  let mittenteAperto = null;
  let allByClient   = {};       // clientId → array di feedback (per il pannello mittente)
  let starredOnly   = false;    // filtro ⭐ della tab Archiviati (DB2)
  let confirmedOnly = false;    // filtro "Bloccati confermati" (attack/spam confermati)
  let releasedVersion = '';     // versione dell'app in esecuzione = ultima rilasciata (DB3)
  let firstListPromise = null;  // prima lettura della lista, avviata da init PRIMA del resto
  let testDataInjected = false; // uno spec ha iniettato la lista: il caricamento vero non la tocca più
  let searchMode    = false;      // true = la lista mostra i risultati di ricerca
  let searchSeq     = 0;          // guardia anti-race tra ricerche concorrenti
  // #903: gli aspettati che l'elenco non ha caricato, letti a parte una volta (id → riga, o { missing: true }).
  const attesiFuori = new Map();
  const attesiChiesti = new Set();
  // I compiti aspettati (#2269) non sono feedback: il loro stato viene dall'elenco dei compiti, riletto al più ogni minuto
  // perché chi li aspetta esca da «Aspettano» quando chiudono.
  const COMPITI_ATTESI_OGNI_MS = 60 * 1000;
  let compitiAttesiLettiMs = 0;
  let compitiAttesiInLettura = false;
  let atteseApertePer = '';     // la pratica su cui l'owner ha aperto la casella delle attese

  // Etichette/testi vuoto per le tab-lista (DB1).
  const TAB_LABELS = window.SN_MANAGE_REVIEW.NOMI_SCHEDE;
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
  // L'avviso che spiega l'assenza delle sezioni porta il tasto che carica la chiave (#1042, manageChiave.js).
  const CHIAVE = window.SN_MG_CHIAVE.crea({ el: mgNoSections, invia: (m) => sendToMain(m), ricarica: () => loadData() });

  const FB  = window.SN_FEEDBACK;
  const MR  = window.SN_MANAGE_REVIEW;
  const ATT = window.SN_FB_ATTESE;
  const TH  = window.SN_FEEDBACK_THREAD;
  const SRCH = window.SN_MANAGE_SEARCH;
  const DOMANDE = window.SN_MG_DOMANDE;

  // ── Sezioni (SPEC-DOMANDE §2.1) ───────────────────────────────────────────
  const mgSezioni = document.getElementById('mgSezioni');
  const mgLivelliFiltro = document.getElementById('mgLivelliFiltro');
  const SEZIONE_KEY = 'filo_manage_sezione';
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
  const mgDomandeFiduciaFiltro = document.getElementById('mgDomandeFiduciaFiltro');
  const DOMANDE_TABS = (MR.SEZIONI.find((s) => s.id === 'domande') || { schede: [] }).schede;
  const SORT_MODE_KEY = 'filo_manage_sort';

  // Icona d'autore: qui solo la resa visiva, la classificazione sta in TH.authorKind. Le tre
  // automazioni restano separate: conta se un ritrovamento nasce esplorando o verificando.
  const AUTHOR_META = {
    owner:    { icon: '👑', label: 'Owner' },
    user:     { icon: '👤', label: 'Utente' },
    filo:     { icon: '🧵', label: 'Filo (per conto di un utente)' },
    prober:   { icon: '🔍', label: 'Claude (esplorazione)' },
    worker:   { icon: '🔧', label: 'Claude (sviluppo)' },
    verifier: { icon: '🧪', label: 'Claude (verifica)' },
    // I rilievi rimasti fuori dal giro di correzione (feedback #561:
    // esterni al lavoro, o interni messi da parte dal bilancio), aperti dal
    // server uno per rilievo, figli #N.k, a priorità 1 (#2269): categoria
    // propria, così leggendo la coda si vede che nasce da una verifica, non da
    // un'esplorazione.
    residuo:  { icon: '🧹', label: 'Claude (rilievi derivati da una verifica)' },
    // Sessione locale: Claude in chat con l'owner, sulla sua macchina. Icona
    // "computer" perché è l'unica delle istanze che lavora DAVANTI a lui: le
    // altre girano da sole, questa nasce da una conversazione.
    local:    { icon: '💻', label: 'Claude (sessione locale)' },
    // Lo apre il server quando una versione non si costruisce (#1002): non è Claude, ed è lavoro che ferma le uscite.
    costruzione: { icon: '🏗️', label: 'Allarme della pubblicazione' },
    claude:   { icon: '🤖', label: 'Claude (ruolo non indicato)' },
  };
  // Dal feedback, non dal clientId: un nome riservato senza prova è un utente come gli altri (#912).
  function authorKindOf(fb) {
    return (TH && TH.authorKind) ? TH.authorKind(fb || {}) : 'user';
  }
  // Quello che Filo manda dalla copia dell'owner porta la sua prova (#953): l'etichetta lo dice, la categoria no.
  const PER_CONTO_OWNER = {
    owner: { icon: AUTHOR_META.owner.icon, label: 'Owner (scritto da Filo)' },
    filo:  { icon: AUTHOR_META.filo.icon, label: 'Filo (per conto dell\'owner)' },
  };
  function authorMetaOf(fb) {
    const kind = authorKindOf(fb);
    if (PER_CONTO_OWNER[kind] && TH && TH.filoPerConto && TH.filoPerConto(fb || {}) === 'owner') return PER_CONTO_OWNER[kind];
    return AUTHOR_META[kind] || AUTHOR_META.user;
  }
  function authorIconHtml(fb) {
    const m = authorMetaOf(fb);
    return `<span class="mg-item-author" title="Scritto da: ${esc(m.label)}" aria-label="Scritto da ${esc(m.label)}">${m.icon}</span>`;
  }
  // Etichetta del mittente. Solo per gli utenti si mostra un pezzo di identificativo: è l'unica
  // cosa che li distingue; altrove sarebbe rumore.
  function senderLabel(fb) {
    const kind = authorKindOf(fb);
    const m = authorMetaOf(fb);
    if (kind !== 'user') return `${m.icon} ${m.label}`;
    // Senza il nome riservato che si era dato: ne mostrerebbe la firma.
    const id = String((fb && fb.clientId) || '').trim().replace(/^(non-provato:)?(owner|routine|agent|local):/i, '');
    const short = id.slice(0, 8);
    return short ? `${m.icon} ${m.label} · ${short}…` : `${m.icon} ${m.label}`;
  }

  // 'smart' = ordine predefinito per-tab; gli altri sono override globali dal tasto destro.
  const SORT_MODES = {
    smart:    'Ordine predefinito',
    num:      'Per numero (recenti prima)',
    priority: 'Per priorità',
    creator:  'Per creatore',
    // Solo fra i «fuori dalla fila» della Fila (#3114): l'ordine del giro di lettura. Altrove vale il predefinito.
    lettura:  'Per prossimo letto',
  };
  let sortMode = 'smart';
  const FILA = window.SN_MANAGE_FILA;
  // La Fila a fila accesa, col selettore dei posti (#3114).
  const filaConPosti = () => !!FILA && FILA.attiva() && currentTab === 'queue' && !searchMode && sezioniAttendibili();

  // Chiave per l'ordinamento per numero: seq.subSeq (#12.3 → 12003). Senza numero → in fondo.
  function seqKey(fb) {
    const s = Number(fb && fb.seq);
    if (!Number.isFinite(s)) return -Infinity;
    const sub = Number(fb && fb.subSeq) || 0;
    return s * 1000 + Math.min(999, Math.max(0, sub));
  }
  // Rango di categoria per l'ordinamento "per creatore" (raggruppa gli autori
  // dello stesso tipo, poi per clientId così lo stesso mittente resta unito).
  // Le automazioni restano raggruppate fra loro (e fra owner/utente e Filo, come
  // prima); dentro il gruppo l'ordine va dal lavoro sul codice all'esplorazione.
  // Ordine "per creatore": prima le persone (owner, utenti), poi le istanze di
  // Claude — la sessione locale in testa, perché è quella che lavora insieme
  // all'owner — e in fondo Filo che scrive per conto di un utente.
  const AUTHOR_RANK = { owner: 0, user: 1, local: 2, worker: 3, verifier: 4, residuo: 5, prober: 6, costruzione: 7, claude: 8, filo: 9 };
  // Applica l'override di ordinamento scelto dall'owner. `list` arriva GIÀ
  // ordinata col criterio predefinito della tab: in 'smart' la lasciamo intatta.
  // `sort` è stabile → a parità di chiave si conserva l'ordine predefinito.
  // L'ordine che vale adesso: «per prossimo letto» c'è solo fuori dalla fila; altrove la scelta resta ricordata ma vale
  // il predefinito, e il tasto dell'ordine dice quello.
  function ordineInVigore() {
    if (sortMode !== 'lettura') return sortMode;
    return filaConPosti() && window.SN_FILA_POSTI.ordineValido(FILA.voce(), sortMode) ? sortMode : 'smart';
  }
  function applySortMode(list) {
    const modo = ordineInVigore();
    if (modo === 'smart' || modo === 'lettura') return list;
    const { ordinaPer } = window.SN_MEMO_GESTIONE;
    if (sortMode === 'num') return ordinaPer(list, seqKey, (a, b) => b - a);
    if (sortMode === 'priority') return ordinaPer(list, MR.priorityOf, (a, b) => b - a);
    if (sortMode === 'creator') {
      return ordinaPer(list, (fb) => ({ rango: AUTHOR_RANK[authorKindOf(fb)] ?? 99, chi: senderKeyOf(fb) }),
        (a, b) => (a.rango - b.rango) || a.chi.localeCompare(b.chi));
    }
    return list.slice();
  }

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
    // tornava indietro (patterns/vai-a-guardare-in-quellaltro-posto-quel-posto.md).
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

  // Tab «Log»: gli ultimi worker spawnati. Fonte config/automation.workerLog, scritto dal
  // server al rilascio di ogni biglietto; sola lettura via main (owner-gated).
  const WORKER_LOG_GET = (window.SN_MSG?.MSG?.WORKER_LOG_GET) || 'worker_log_get';
  // Il ruolo detto all'owner, mai l'id grezzo: la traduzione sta in mergeApprovals.etichettaRuolo, che serve anche la pagina da browser (#555).
  function roleLabel(role) {
    const UI = window.SN_MERGE_APPROVALS;
    return (UI && UI.etichettaRuolo(role)) || String(role || '').trim() || 'Sconosciuto';
  }
  let logLoaded  = false;   // true dopo il primo caricamento riuscito
  let logLoading = false;

  // Tempo trascorso «umano»: uno spawn recente si misura in minuti, non in «oggi».
  function timeAgo(iso) {
    if (!iso) return '—';
    const t = new Date(iso).getTime();
    if (isNaN(t)) return '—';
    const s = Math.max(0, Math.round((Date.now() - t) / 1000));
    if (s < 45) return 'adesso';
    const m = Math.round(s / 60);
    if (m < 60) return `${m} min fa`;
    const h = Math.round(m / 60);
    if (h < 24) return h === 1 ? '1 ora fa' : `${h} ore fa`;
    const d = Math.round(h / 24);
    return d === 1 ? 'ieri' : `${d} giorni fa`;
  }
  function formatDateTime(iso) {
    if (!iso) return '';
    const d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    const p = (n) => String(n).padStart(2, '0');
    return `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()} ${p(d.getHours())}:${p(d.getMinutes())}`;
  }

  function setLogView(which) {
    // which ∈ 'loading' | 'denied' | 'empty' | 'list'
    if (mgLogLoading) mgLogLoading.hidden = which !== 'loading';
    if (mgLogDenied)  mgLogDenied.hidden  = which !== 'denied';
    if (mgLogEmpty)   mgLogEmpty.hidden   = which !== 'empty';
    if (mgLogList)    mgLogList.hidden     = which !== 'list';
  }

  function renderWorkerLog(entries) {
    if (!mgLogList) return;
    const list = Array.isArray(entries) ? entries : [];
    if (!list.length) { setLogView('empty'); mgLogList.innerHTML = ''; return; }
    mgLogList.innerHTML = list.map((e) => {
      const role = roleLabel(e && e.role);
      // Il server scrive già «#500», le righe vecchie il numero nudo: un cancelletto solo in ogni caso (#512).
      const n = String((e && e.num) || '').trim().replace(/^#+/, '');
      const num  = n ? ` · #${esc(n)}` : '';
      const rel  = timeAgo(e && e.startedAt);
      const abs  = formatDateTime(e && e.startedAt);
      return `<li class="mg-log-row" title="${esc(abs)}">`
        + `<span class="mg-log-role">${esc(role)}</span>`
        + `<span class="mg-log-when">${esc(rel)}${num}</span>`
        + (abs ? `<span class="mg-log-abs">${esc(abs)}</span>` : '')
        + `</li>`;
    }).join('');
    setLogView('list');
  }

  async function loadWorkerLog() {
    if (logLoading) return;
    logLoading = true;
    if (!isAdmin) { setLogView('denied'); logLoading = false; return; }
    setLogView('loading');
    try {
      const r = await sendToMain({ type: WORKER_LOG_GET });
      if (!r || r.ok === false) {
        // Non-admin o sessione scaduta lato main → sezione riservata.
        setLogView('denied');
        logLoading = false;
        return;
      }
      renderWorkerLog(r.entries || []);
      logLoaded = true;
    } catch (err) {
      console.error('[manage] caricamento log worker fallito:', err);
      setLogView('empty');
    }
    loadChannelLog();
    logLoading = false;
  }

  // Canale autenticato delle routine: rifiuti e confronti vivono in collezioni che nessun
  // client legge, si passa dalla callable owner-only. Registri vuoti → blocco nascosto.
  const ROUTINE_LOG_GET = (window.SN_MSG?.MSG?.ROUTINE_LOG_GET) || 'routine_log_get';
  const FIDUCIA_SEGNA = (window.SN_MSG?.MSG?.FIDUCIA_SEGNA) || 'fiducia_segna';
  const FIDUCIA_DICHIARA = (window.SN_MSG?.MSG?.FIDUCIA_DICHIARA) || 'fiducia_dichiara';
  const FIDUCIA_RADICI = (window.SN_MSG?.MSG?.FIDUCIA_RADICI) || 'fiducia_radici';
  const MERGE_APPROVALS_CHANGED = (window.SN_MSG?.MSG?.MERGE_APPROVALS_CHANGED) || 'merge_approvals_changed';
  const FEEDBACK_SENDER_FLAG = (window.SN_MSG?.MSG?.FEEDBACK_SENDER_FLAG) || 'feedback_sender_flag';

  // Perché una richiesta è stata respinta: la frase, col dettaglio del server accanto, sta in MR.testoRifiuto (#773.2).
  // Il numero del feedback viene subito dopo il motivo: da qui si deve leggere chi è fermo (#1653).
  const numDiRifiuto = (r) => { const n = String((r && r.num) || '').trim().replace(/^#+/, ''); return n ? ` · #${n}` : ''; };
  // Un blocco L5 su un lavoro che si fonde lo stesso (fidato o pre-approvato) si registra soltanto: non è un fermo.
  const bloccoCheSiFonde = (r) => String(r && r.reason) === 'l5_blocked'
    && (r.siFonde === true || /si fonde e si registra/.test(String(r.detail || '')));
  const rigaBloccoRegistrato = (r) => ({
    at: r && r.at,
    kind: 'l5reg',
    label: 'Registrato',
    text: `controlli di sicurezza scattati, ${/^pre-approvata/.test(String(r.detail || '')) ? 'pre-approvata dall’owner' : 'lavoro fidato'}: la fusione prosegue`
      + `${numDiRifiuto(r)}${r.slug ? ` · ${r.slug}` : ''}`,
  });

  // Le richieste di fusione senza gli unit sul risultato (#958): una per una, e in cima un avviso quando il server
  // le giudica frequenti. Una prova che manca sempre non protegge niente, e nessuno se ne accorgerebbe.
  function righeSenzaProva(prove) {
    const righe = Array.isArray(prove && prove.righe) ? prove.righe : [];
    return righe.filter((p) => p && (p.esito === 'non_provata' || p.esito === 'assente')).map((p) => {
      const s = p.storia || {};
      const clone = s.superficiale ? (s.intera ? ' · clone poco profondo, storia scaricata tutta' : ' · clone poco profondo') : '';
      return {
        at: p.at,
        kind: 'noprova',
        label: 'Senza prova',
        text: `${p.via === 'locale' ? 'fusione locale' : 'routine'}${p.slug ? ` ${p.slug}` : ''}${p.branch ? ` · ${p.branch}` : ''}`
          + ` · ${p.esito === 'assente' ? 'strumenti senza la prova degli unit' : (p.motivo || 'prova non riuscita')}${clone}`,
      };
    });
  }

  function avvisoSenzaProva(prove) {
    const r = prove && prove.riepilogo;
    if (!r || !r.frequente) return '';
    return `<li class="mg-log-row mg-log-row--avviso">`
      + `<span class="mg-log-role mg-log-role--deny">Senza prova</span>`
      + `<span class="mg-log-when">${esc(`${r.senzaProva} delle ultime ${r.ultime} richieste di fusione sono partite senza gli unit sul risultato`)}</span>`
      + `</li>`;
  }

  // Una sessione uscita per lasciare il posto all'altra voce (#1652): chi, quale lavoro ha lasciato, per quale.
  function righePostiLasciati(posti) {
    const lavoro = (w) => `${(w && w.num) || '—'} (${roleLabel(w && w.role)}, p${Number(w && w.priority) || 0})`;
    return (Array.isArray(posti) ? posti : []).map((p) => {
      const per = Array.isArray(p && p.perIl) ? p.perIl : [];
      const altri = Number(p && p.altriInAttesa) || per.length;
      return {
        at: p && p.at,
        kind: 'cmp',
        label: 'Posto lasciato',
        text: `${lavoro(p && p.lasciato)} lasciato alla routine ${p && p.altraVoce === 'server' ? 'server' : 'normale'} per ${per.map(lavoro).join(', ') || '—'}`
          + `${altri > per.length ? ` e altri ${altri - per.length}` : ''}${p && p.slug ? ` · ${p.slug}` : ''}`,
      };
    });
  }

  // Chi ha letto schede e testi dei feedback dal cloud, o ne ha scritto una scheda (#1785). Solo le più recenti: tante
  // letture non devono spingere fuori dall'elenco i rifiuti, che sono il segnale da vedere.
  const LETTURE_IN_ELENCO = 10;
  function righeLetture(letture) {
    return (Array.isArray(letture) ? letture : []).slice(0, LETTURE_IN_ELENCO).map((l) => {
      const numeri = (Array.isArray(l && l.numeri) ? l.numeri : []).map((n) => `#${String(n).replace(/^#+/, '')}`);
      const quanti = Math.max(Number(l && l.quanti) || 0, numeri.length);
      const cosa = l && l.op === 'scheda' ? 'scheda scritta' : l && l.testi ? 'testi letti' : l && l.schede ? 'schede lette' : 'indice letto';
      const quali = l && l.aperti ? `tutti gli aperti (${quanti})` : `${numeri.slice(0, 8).join(', ')}${quanti > 8 ? ` e altri ${quanti - 8}` : ''}`;
      return {
        at: l && l.at,
        kind: 'cmp',
        label: 'Lettura',
        text: `${cosa}: ${quali || '—'}${l && l.slug ? ` · ${l.slug}` : ''}${l && l.role && l.role !== l.slug ? ` · ${roleLabel(l.role)}` : ''}`,
      };
    });
  }

  function renderChannelLog(rejections, comparisons, prove = null, posti = null, letture = null) {
    if (!mgChannelSection || !mgChannelList) return;
    const rows = righeSenzaProva(prove).concat(righePostiLasciati(posti), righeLetture(letture));
    for (const r of (Array.isArray(rejections) ? rejections : [])) {
      if (bloccoCheSiFonde(r)) { rows.push(rigaBloccoRegistrato(r)); continue; }
      const t = MR.testoRifiuto(r);
      rows.push({
        at: r && r.at,
        kind: 'deny',
        label: 'Respinto',
        text: `${t.frase}${numDiRifiuto(r)}`
          + `${r && r.slug ? ` · ${r.slug}` : ''}${r && r.action ? ` · ${r.action}` : ''}`,
        dettaglio: t.dettaglio,
      });
    }
    for (const c of (Array.isArray(comparisons) ? comparisons : [])) {
      const git = (c && c.git) || {};
      const srv = (c && c.server) || {};
      rows.push({
        at: c && c.at,
        kind: 'cmp',
        label: c && c.same ? 'Accordo' : 'Scelte diverse',
        text: c && c.same
          ? `${roleLabel(git.role)}${git.num ? ` · ${git.num}` : ''}`
          : `routine: ${roleLabel(git.role)}${git.num ? ` ${git.num}` : ''}`
            + ` — server: ${roleLabel(srv.role)}${srv.num ? ` ${srv.num}` : ''}`
            + (c && c.serverBlindToBranchState ? ' (il server non vede ancora lo stato dei rami)' : ''),
      });
    }
    if (!rows.length) {
      mgChannelSection.hidden = false;
      if (mgChannelEmpty) mgChannelEmpty.hidden = false;
      mgChannelList.hidden = true;
      mgChannelList.innerHTML = '';
      return;
    }
    rows.sort((a, b) => String(b.at || '').localeCompare(String(a.at || '')));
    mgChannelList.innerHTML = avvisoSenzaProva(prove) + rows.slice(0, 60).map((row) => {
      const abs = formatDateTime(row.at);
      const cls = row.kind === 'deny' ? ' mg-log-role--deny' : '';
      return `<li class="mg-log-row" title="${esc(abs)}">`
        + `<span class="mg-log-role${cls}">${esc(row.label)}</span>`
        + `<span class="mg-log-when">${esc(row.text)}${row.dettaglio ? `<span class="mg-log-dettaglio">${esc(row.dettaglio)}</span>` : ''}</span>`
        + (abs ? `<span class="mg-log-abs">${esc(timeAgo(row.at))}</span>` : '')
        + `</li>`;
    }).join('');
    if (mgChannelEmpty) mgChannelEmpty.hidden = true;
    mgChannelList.hidden = false;
    mgChannelSection.hidden = false;
  }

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
      apriBozza: (img) => apriBozza(img),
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
      img.addEventListener('click', () => {
        const full = img.dataset.full;
        if (full) openLightbox(full);
      });
      caricaImmagine(img);
    });
  }
  function caricaImmagine(img) {
    return resolveImageSrc(img.dataset.url || '').then(({ dataUrl, error, soloDestinatario }) => {
      img.classList.remove('mg-img-loading');
      if (dataUrl) {
        img.src = dataUrl;
        img.dataset.full = dataUrl;
        return true;
      }
      img.classList.add('mg-img-failed');
      // «Non disponibile» fa sembrare un guasto quello che è roba di qualcun altro. E non
      // «consegnato»: da qui non sappiamo se sia mai arrivato. Resta vero solo chi lo può aprire.
      img.alt = soloDestinatario ? '(allegato riservato)' : 'immagine non disponibile';
      if (error) img.title = error;
      return false;
    });
  }

  // La bozza di un'opzione (#2124): senza, l'owner non ha su cosa scegliere, quindi una che non arriva si riprova col clic.
  function apriBozza(img) {
    const nome = img.alt;
    const carica = () => caricaImmagine(img).then((ok) => {
      if (!ok) img.alt = img.title = 'La bozza non si è caricata: clic per riprovare';
    });
    img.addEventListener('click', () => {
      if (img.dataset.full) { openLightbox(img.dataset.full); return; }
      if (!img.classList.contains('mg-img-failed')) return;
      imgCache.delete(img.dataset.url);
      img.classList.replace('mg-img-failed', 'mg-img-loading');
      img.alt = nome;
      img.removeAttribute('title');
      carica();
    });
    carica();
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
  function apriMenu(x, y, voci, { spiegazione = '' } = {}) {
    closeSortMenu();
    // Le azioni a icone come il tasto destro di Filo (#2555); un elenco di valori da scegliere (l'ordine) resta testo.
    const I = window.SN_MENU_ICONS;
    if (!spiegazione && !voci.some((v) => v.radio) && I && I.apriVoci
      && I.apriVoci({ x, y, voci: voci.map((v) => ({ label: v.testo, onClick: v.azione, nota: v.titolo || '', ...(v.verbo ? { verbo: v.verbo } : {}) })) })) return;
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
  window.SN_MANAGE_MENU = { apri: apriMenu };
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
  // Lo stesso cammino del tasto nel dettaglio (applyAction), che scrive solo la pratica aperta: l'esito si legge lì.
  function approvaDalMenu(fb, azione) {
    if (selectedId !== fb._id) openDetail(fb._id);
    applyAction(azione, null);
  }

  // Tasto destro su una scheda: quello che si fa su una pratica senza aprirla (#908).
  mgList.addEventListener('contextmenu', (e) => {
    const item = e.target.closest('.mg-item[data-id]');
    const fb = item && allFeedbacks.find((f) => f._id === item.dataset.id);
    if (!fb) return;
    e.preventDefault();
    const num = FB.formatNum(fb.seq, fb.subSeq);
    const voci = [{ testo: 'Apri', azione: () => openDetail(fb._id) }];
    const domandaId = MR.aspettaDomanda(fb);
    if (domandaId) {
      voci.push({ testo: `Rispondi alla domanda ${domandaId}`, titolo: 'Si risponde in un posto solo: la domanda, con le sue opzioni.', azione: () => apriDomandaDelFeedback(domandaId, fb._id) });
    }
    if (isAdmin && ATT) {
      if (!MR.praticaChiusa(fb, opzSezioni())) {
        voci.push({ testo: '⏳ Aspetta un altro feedback…', titolo: 'Nessuna routine lo prende finché quello non è fuso.', azione: () => apriCasellaAttese(fb._id) });
      }
      if (ATT.atteseDi(fb).length) {
        voci.push({
          testo: '⏳ Non aspettare più', titolo: testoStatiAttese(ATT.statiDelleAttese(fb, trovaAtteso)),
          azione: () => { if (selectedId !== fb._id) openDetail(fb._id); accodaAttese(fb._id, togliTutte); },
        });
      }
    }
    // Il posto nella fila (#3114): gli stessi spostamenti del trascinamento sulle voci della Fila.
    if (isAdmin && FILA && sezioniAttendibili() && !MR.praticaChiusa(fb, opzSezioni())) voci.push(...FILA.vociMenu(fb));
    // Solo sul rombo azzurro, come nel dettaglio: lì è l'unica uscita (#1575).
    const lavoroLocale = isAdmin ? MR.ownerActionFor(fb, 'accept_local', opzSezioni()) : null;
    if (lavoroLocale) {
      voci.push({ testo: lavoroLocale.label, titolo: titoloLavoroLocale(fb), azione: () => approvaDalMenu(fb, lavoroLocale) });
    }
    const fidatoInCoda = isAdmin && MR.fidatoEInCoda(fb, opzSezioni());
    if (fidatoInCoda) {
      voci.push({ testo: '🤝 Fidato e in coda', verbo: 'trust', titolo: TITOLO_FIDATO_IN_CODA, azione: () => fidatoEInCodaGesto(fb._id) });
    }
    // «Fidato e in coda» è già il «Segna fidato» di questa pratica (#3225): due voci per lo stesso gesto no.
    if (isAdmin && !fidatoInCoda && MR.fiduciaCheck(fb).ok) {
      voci.push({ testo: '🤝 Segna fidato', titolo: titoloFiducia(fb), azione: () => { if (selectedId !== fb._id) openDetail(fb._id); impostaFiducia(fb._id, true); } });
    }
    if (isAdmin && MR.fiduciaTogliCheck(fb).ok) {
      voci.push({ testo: '🤝 Togli fiducia', titolo: titoloTogliFiducia(fb), azione: () => { if (selectedId !== fb._id) openDetail(fb._id); impostaFiducia(fb._id, false); } });
    }
    if (num) {
      voci.push({
        testo: `Copia #${num}`,
        // Solo le pratiche fidate o approvate da te si legano a un lavoro locale: per le altre il numero serve a parlarne.
        titolo: (MR.isFidato(fb) || MR.isLocalApproved(fb)) ? 'Il numero con cui parlarne, anche a npm run finish -- --feedback' : 'Il numero con cui parlarne',
        azione: () => { navigator.clipboard.writeText(`#${num}`).then(() => setManageMsg(`#${num} copiato.`, 'ok'), () => {}); },
      });
    }
    apriMenu(e.clientX, e.clientY, voci);
  });

  // Tasto destro ovunque sull'intestazione della lista → menu di ordinamento.
  if (mgListHeadRow) {
    mgListHeadRow.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      openSortMenu(e.clientX, e.clientY);
    });
  }
  if (mgSortBtn) {
    mgSortBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const r = mgSortBtn.getBoundingClientRect();
      openSortMenu(r.left, r.bottom + 4);
    });
    mgSortBtn.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        const r = mgSortBtn.getBoundingClientRect();
        openSortMenu(r.left, r.bottom + 4);
      }
    });
  }
  async function loadSortMode() {
    try {
      const data = await chrome.storage.local.get(SORT_MODE_KEY);
      const v = data && data[SORT_MODE_KEY];
      if (v && SORT_MODES[v]) sortMode = v;
    } catch (_) { /* ripiego sull'ordine predefinito */ }
    reflectSortBtn();
  }

  // Solo le quattro schede che ELENCANO: altrove un numero non direbbe nulla. Dato non
  // arrivato → nessun numero; al tetto diventano «(24+)», minimi e non totali.
  function loadHitCap() {
    return caricoIncompleto;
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

  // Mostra o nasconde le quattro schede-lista e l'avviso che ne spiega l'assenza; le altre
  // quattro non dipendono dallo stato e restano raggiungibili. True se si possono disegnare.
  function mostraSezioni() {
    const ok = sezioniAttendibili();
    CHIAVE.mostra(!ok);
    aggiornaSchedeVisibili();
    return ok;
  }
  // «(24)» o «(24+)» secondo il tetto: una sola regola per barra, intestazione e ricerca.
  function countText(n) {
    return FB.countLabel(n, loadHitCap());
  }

  // `n === null` (dato non ancora arrivato, o ricerca non ancora fatta) → solo il nome.
  function setListHead(label, n) {
    if (!mgListHead) return;
    mgListHead.textContent = (n === null || n === undefined)
      ? label
      : `${label} ${countText(n)}`;
    testaIncompleta = n !== null && n !== undefined && loadHitCap();
    aggiornaSegnoFerma();
  }

  // Il suggerimento dell'intestazione lo scrive solo questa: ridisegnando il conteggio si perdeva l'avviso del giro
  // appena messo (#676).
  let testaIncompleta = false;
  let avvisoGiro = '';
  function scriviTitoloTesta(ferma) {
    if (!mgListHead) return;
    const parti = [ferma || (testaIncompleta ? FB.COUNT_INCOMPLETE_HINT : ''), avvisoGiro ? `Aggiornamento: ${avvisoGiro}` : ''].filter(Boolean);
    if (parti.length) mgListHead.title = parti.join('\n');
    else mgListHead.removeAttribute('title');
  }

  function updateTabCounts() {
    // Sezioni non disegnabili: non c'è niente da numerare. Uscire QUI evita di
    // lasciare "(3) (0) (0) (0)" appiccicato ai bottoni nascosti, pronto a
    // ricomparire al primo dato leggibile che non passa da renderList.
    updateSezioniCounts();
    updateLivelliFiltro();
    if (!sezioniAttendibili()) return;
    const counts = dataLoaded
      ? MR.manageTabCounts(allFeedbacks, opzSezioni({ starredOnly, confirmedOnly, livelli: livelliScelti, soloNonFidate }))
      : null;
    const capped = counts ? loadHitCap() : false;
    // Una sezione che ha ricevuto schede mentre si guardava altro lo dice.
    const conArrivi = new Set();
    for (const fb of arrivate.size ? allFeedbacks : []) {
      if (arrivate.has(String(fb._id))) conArrivi.add(sezioneDi(fb));
    }
    for (const tab of LIST_TABS) {
      const btn = mgTabs.querySelector(`.mg-tab[data-tab="${tab}"]`);
      if (!btn) continue;
      btn.classList.toggle('mg-tab--arrivi', conArrivi.has(tab));
      btn.textContent = counts ? `${TAB_LABELS[tab] || tab} ` : (TAB_LABELS[tab] || tab);
      if (capped) btn.title = FB.COUNT_INCOMPLETE_HINT;
      else btn.removeAttribute('title');
      if (!counts) continue;
      const badge = document.createElement('span');
      badge.className = 'mg-tab-count';
      badge.textContent = countText(counts[tab]);
      btn.appendChild(badge);
    }
  }

  // Domande e le sue schede: un numero solo con le domande lette davvero (patterns/una-barra-di-sezioni-dice-quante-cose-contiene-ogni-sezione.md).
  const DOMANDE_LABELS = {
    domande: 'Da rispondere', 'domande-smistamento': 'In smistamento', 'domande-lavoro': 'In lavorazione',
    'domande-automatiche': 'Risposte automatiche', 'domande-archivio': 'Archivio',
  };
  function updateSezioniCounts() {
    if (!mgSezioni) return;
    const scrivi = (sez, testo, titolo) => {
      const b = mgSezioni.querySelector(`.mg-sezione[data-sezione="${sez}"]`);
      const c = b && b.querySelector('.mg-sezione-count');
      if (!c) return null;
      c.textContent = testo;
      if (titolo) b.title = titolo; else b.removeAttribute('title');
      return b;
    };
    const d = DOMANDE ? DOMANDE.stato() : null;
    const nd = d && d.lette ? MR.contaDomande(d.domande) : null;
    // Le cose da fare si contano a parte da quelle da decidere (#2229): «(2 · 1 da fare)», «(1 da fare)», «(2)».
    const daRispondere = (lista) => {
      const n = MR.contaDaRispondere(lista);
      const testo = n.daFare ? [n.daDecidere ? String(n.daDecidere) : '', `${n.daFare} da fare`].filter(Boolean).join(' · ') : String(n.daDecidere);
      const titolo = n.daFare ? `${n.daDecidere} da decidere, ${n.daFare} da fare` : `${n.daDecidere} da rispondere`;
      return { testo, titolo };
    };
    const rd = nd ? daRispondere(d.domande) : null;
    const bd = scrivi('domande', rd ? `(${rd.testo})` : '',
      rd ? `${rd.titolo}${d.aggiornamento ? ' · l’ultimo aggiornamento non è riuscito' : ''}` : '');
    if (bd) bd.classList.toggle('mg-sezione--urgente', !!(nd && MR.bloccanteAperta(d.domande)));
    // Le schede contano quello che mostrano, col filtro della fiducia; la sezione, come Feedback, a filtro spento.
    const nt = nd && soloNonFidate ? MR.contaDomande(MR.filtraFiducia(d.domande, true)) : nd;
    for (const tab of DOMANDE_TABS) {
      const btn = mgTabs.querySelector(`.mg-tab[data-tab="${tab}"]`);
      if (!btn) continue;
      btn.textContent = nd ? `${DOMANDE_LABELS[tab]} ` : DOMANDE_LABELS[tab];
      if (!nd) continue;
      const badge = document.createElement('span');
      badge.className = 'mg-tab-count';
      // Oltre il tetto dell'elenco le chiuse sono solo le più recenti: il numero è un minimo.
      if (tab === 'domande') {
        const rt = daRispondere(soloNonFidate ? MR.filtraFiducia(d.domande, true) : d.domande);
        badge.textContent = `(${rt.testo})`;
        btn.title = rt.titolo;
      } else badge.textContent = `(${nt[tab]}${d.altre && (tab === 'domande-archivio' || tab === 'domande-automatiche') ? '+' : ''})`;
      btn.appendChild(badge);
    }

    // Feedback = quello che aspetta l'owner, a filtro spento: i Ricevuti e i lavori fermi su di lui (Aspettano, #3114).
    const leggibili = dataLoaded && sezioniAttendibili();
    const ricevuti = leggibili ? MR.listForManageTab(allFeedbacks, 'inbox', opzSezioni()).length : null;
    const aspettano = leggibili ? MR.listForManageTab(allFeedbacks, 'waiting', opzSezioni()).length : null;
    const bf = scrivi('feedback', ricevuti === null ? '' : countText(ricevuti + aspettano),
      ricevuti === null ? '' : `${ricevuti} nei Ricevuti, ${aspettano} in Aspettano${loadHitCap() ? ` · ${FB.COUNT_INCOMPLETE_HINT}` : ''}`);
    if (bf) bf.classList.toggle('mg-sezione--arrivi', sezioneAttiva !== 'feedback'
      && allFeedbacks.some((fb) => arrivate.has(String(fb._id))));

    // Routine: le fusioni senza segnalazione che aspettano il via libera in Automazioni. Zero non si scrive:
    // la sezione non è vuota, contiene le automazioni.
    const orfane = FUSIONI.fusioniOk && dataLoaded ? FUSIONI.fusioniOrfane().filter((r) => !r.used).length : 0;
    scrivi('routine', orfane ? `(${orfane})` : '', orfane ? `${orfane} fusioni aspettano il tuo via libera in Automazioni` : '');
    const tabAuto = mgTabs.querySelector('.mg-tab[data-tab="automation"]');
    if (tabAuto) {
      tabAuto.textContent = orfane ? `${TAB_LABELS.automation || 'Automazioni'} ` : (TAB_LABELS.automation || 'Automazioni');
      if (orfane) {
        const badge = document.createElement('span');
        badge.className = 'mg-tab-count';
        badge.textContent = `(${orfane})`;
        tabAuto.appendChild(badge);
        tabAuto.title = `${orfane} fusioni aspettano il tuo via libera`;
      } else tabAuto.removeAttribute('title');
    }

    // Dove porta il numero di ogni sezione (patterns/una-barra-di-sezioni-dice-quante-cose-contiene-ogni-sezione.md):
    // dove stanno le cose contate; la scheda ricordata se è già una di quelle, o se il numero è zero.
    const ricordata = (sez, tra) => (tra.includes(schedaPerSezione[sez]) ? schedaPerSezione[sez] : tra[0]);
    const contate = [ricevuti ? 'inbox' : '', aspettano ? 'waiting' : ''].filter(Boolean);
    schedaDelNumero = {
      domande: rd && rd.testo !== '0' ? 'domande' : '',
      feedback: contate.length ? ricordata('feedback', contate) : '',
      routine: orfane ? 'automation' : '',
    };
  }

  // ── Rendering colonna sinistra ────────────────────────────────────────────
  let disegni = 0;
  function renderList() {
    annullaRidisegno();
    nuovoPassaggio();
    disegni++;
    mgListLoading.hidden = true;
    mgListEmpty.textContent = TAB_EMPTY[currentTab] || 'Nessun feedback.';
    // L'ordine in vigore dipende da scheda e voce della Fila: il tasto lo ridice a ogni disegno.
    reflectSortBtn();

    // Stato illeggibile → niente sezioni: un elenco solo, i più recenti in cima, come la gemella.
    // Nome e filtri di sezione qui non si possono applicare.
    const sezioni = mostraSezioni();
    if (!sezioni) {
      if (mgArchiveFilter) mgArchiveFilter.hidden = true;
      if (FILA) FILA.mostraSelettore(false);
      aggiornaFiltroFiducia(null);
      currentList = applySortMode(window.SN_MEMO_GESTIONE.piuRecentiPrima(allFeedbacks));
      mgListEmpty.textContent = TAB_EMPTY.inbox;
      setListHead(SENZA_SEZIONI_LABEL, dataLoaded ? currentList.length : null);
      updateTabCounts();
      renderListBody();
      FUSIONI.renderFusioniOrfane();
      return;
    }

    // Il filtro ⭐ esiste solo nella tab Archiviati (DB2).
    const isArchived = currentTab === 'archived';
    if (mgArchiveFilter) mgArchiveFilter.hidden = !isArchived;

    // Sottoinsieme della tab corrente, ordinato (logica pura condivisa). La fiducia si filtra dopo con la stessa
    // funzione che conta le schede: la lista di prima serve al numero sul suo tasto.
    let base;
    if (isArchived) {
      // OFF = solo i feedback `archived`; ON = tutti i preferiti ⭐ (ogni stato).
      // Il filtro "Bloccati confermati" (solo attacchi/spam confermati) è dentro
      // listArchiveTab: la stessa funzione conta la scheda, così il numero non
      // può discostarsi dalla lista.
      base = MR.listArchiveTab(allFeedbacks, opzSezioni({ starredOnly, confirmedOnly }));
      mgListEmpty.textContent = confirmedOnly
        ? 'Nessun attacco o spam confermato.'
        : starredOnly
          ? 'Nessun feedback preferito.'
          : (TAB_EMPTY.archived || 'Nessun feedback archiviato.');
    } else {
      // DB3: passa la versione rilasciata così "Risolti" contiene solo i fix
      // davvero in produzione; i done-ma-non-ancora-spediti restano in "In coda".
      // Macchina a stati: la tab deriva SOLO dallo status (la modalità
      // automatica non è più una lente sulle liste).
      base = MR.listForManageTab(allFeedbacks, currentTab, opzSezioni({ livelli: livelliScelti }));
      if (currentTab === 'inbox' && livelliScelti.length) {
        mgListEmpty.textContent = `Nessun feedback fermo a ${livelliScelti.slice().sort().map((l) => l.toUpperCase()).join(' o ')}.`;
      }
    }
    currentList = MR.filtraFiducia(base, soloNonFidate);
    if (soloNonFidate && base.length && !currentList.length) mgListEmpty.textContent = 'Qui sono tutte fidate.';
    aggiornaFiltroFiducia(base);

    // La Fila a fila accesa mostra un posto alla volta (#3114): il selettore conta le righe di ogni posto, la testa
    // dice il nome di quello scelto.
    const conPosti = isAdmin && filaConPosti();
    if (FILA) FILA.mostraSelettore(conPosti);
    let nomeVoce = '';
    if (conPosti) {
      const v = FILA.vista(currentList, ordineInVigore());
      currentList = v.lista;
      nomeVoce = v.nome;
      mgListEmpty.textContent = v.vuota;
    }

    // Override di ordinamento scelto dall'owner dal menu contestuale (tasto
    // destro sull'intestazione). In 'smart' resta l'ordine predefinito sopra.
    currentList = applySortMode(currentList);

    // Una fusione ferma È una decisione dell'owner: sale in cima con QUALSIASI
    // ordinamento. Fatto prima dell'ordinamento, «per numero» la rimandava a
    // metà lista e una pratica appena fermata non si vedeva arrivare.
    // In Aspettano ogni riga aspetta l'owner: lì vale solo l'età (#3114).
    if (currentTab !== 'waiting') currentList = pinFusioniFerme(currentList);

    // #495: quante ne contiene ogni scheda, senza doverle aprire. L'ordinamento
    // non cambia il numero, quindi si può contare qui.
    updateTabCounts();
    if (conPosti) setListHead(nomeVoce, null);
    else setListHead(TAB_LABELS[currentTab] || '', dataLoaded ? currentList.length : null);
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
    if (loadHitCap() && dataLoaded) {
      mgListEmpty.textContent = `${mgListEmpty.textContent} ${FB.COUNT_INCOMPLETE_HINT}`;
    }

    // Solo nei Ricevuti, quando c'è almeno un feedback bianco (panel parziale) da ri-valutare.
    updateReevalBar();
    // È QUI che l'owner mette in coda in blocco i blu (scrive `todo` su ciascuno).
    updateAlignedBar();
    updateFidatiBar();

    // Dato non arrivato: il riquadro vuoto non può dire «qui non c'è niente», perché non lo
    // sappiamo. È la cautela dei numeri (#495) applicata alle parole.
    if (!dataLoaded) {
      mgListEmpty.textContent = loadFailed
        ? 'Errore nel caricamento dei feedback.'
        : 'Caricamento dei feedback…';
    }

    // Prima del disegno: in un contenitore nascosto le righe non si misurano.
    const vuota = currentList.length === 0;
    mgList.hidden = vuota;
    mgListEmpty.hidden = !vuota;
    // Anche vuota si disegna: in un contenitore nascosto non resta la riga vecchia.
    RIGHE.disegna(currentList, {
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
    const manutentore = leggibile ? MR.attesaDelManutentore(fb, opzSezioni()) : null;
    const bloccoL5 = leggibile ? MR.classifyBlock(fb) : null;
    // Il fermo che decide il manutentore non è un blocco per l'owner: niente bordo rosso (#3139).
    const cl = manutentore || (bloccoL5 && bloccoL5.reason === 'l5' && fusione && !ferma) ? null : bloccoL5;
    const num = FB.formatNum(fb.seq, fb.subSeq);
    const title = fb.name || FB.fallbackName(fb.text) || '(senza titolo)';
    // Allineato (tutti i giudici d'accordo, nessun blocco) → bordo BLU.
    const aligned = leggibile && !cl && MR.isAligned(fb);
    // In lavorazione la riga ha una seconda linea col passaggio dell'iter e se un'istanza ci lavora ORA.
    const progress = (leggibile && (currentTab === 'queue' || currentTab === 'waiting')) ? MR.workProgress(fb) : null;
    const arrivata = arrivate.has(String(fb._id));
    const classi = 'mg-item'
      + (fb._id === selectedId ? ' mg-item--selected' : '')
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
    const rowHtml = `
        ${authorIconHtml(fb)}
        ${num ? `<span class="mg-item-num">#${esc(num)}</span>` : ''}
        ${leggibile ? segnoFermataHtml(fb) : ''}
        <span class="mg-item-title">${esc(title)}</span>
        ${manutentore ? manutentoreBadgeHtml(fb, manutentore) : fusione ? `<span class="mg-fusione-badge${ferma ? '' : ' mg-fusione-badge--quieta'}" data-stato="${esc(fusione.stato)}" title="${esc(fusione.titolo)}">${esc(fusione.etichetta)}</span>` : ''}
        ${leggibile ? '' : statePublicHtml(fb)}
        ${localBadgeHtml(fb)}
        ${leggibile ? ritiratoBadgeHtml(fb) : ''}
        ${attesaBadgeHtml(fb)}
        ${leggibile ? domandaBadgeHtml(fb) : ''}
        ${priorityDotsHtml(fb)}
        ${fiduciaSegnoHtml(fb)}
      `;
    // Un lavoro server in coda fermo «resta locale» (#2258) non ha iter, ma il suo fermo si dice lo stesso.
    const html = progress || (leggibile && fermoRestaLocale(fb, progress))
      ? `<div class="mg-item-row">${rowHtml}</div>${workStateHtml(progress, fb)}`
      : rowHtml;
    return { classi, bordo, titolo, html };
  }

  // Fermo su un gesto del manutentore, fidato dall'owner (#3139): da quanto, e sotto il puntatore perché non tocca a te.
  function manutentoreBadgeHtml(fb, m) {
    const s = MR.segnoFermata(fb, opzSezioni());
    return `<span class="mg-fusione-badge mg-fusione-badge--quieta" data-stato="manutentore" title="${esc((s && s.testo) || '')}">${esc(MR.attesaManutentoreText(m.dalMs))}</span>`;
  }

  // «Aspetta una domanda» (SPEC-DOMANDE §3.8): il lavoro fermo sta In coda, e il segno porta dove si risponde.
  function domandaBadgeHtml(fb) {
    const id = MR.aspettaDomanda(fb);
    if (!id) return '';
    // Fermo in coda su una domanda (#1577): il motivo è lei, non lo stato.
    const ferme = MR.domandeBloccantiDi(fb);
    const motivo = ferme.includes(id) ? '' : MR.reasonText(MR.normalizeStatus(fb).statusReason);
    const titolo = ferme.includes(id)
      ? `Nessuna routine lo prende finché non rispondi ${ferme.length > 1 ? `alle domande ${ferme.join(', ')}` : `alla domanda ${id}`}: apri ${id}`
      : `Aspetta la tua risposta alla domanda ${id}${motivo ? ` (${motivo})` : ''}: aprila`;
    return `<button type="button" class="mg-domanda-badge" data-domanda="${esc(id)}" title="${esc(titolo)}" aria-label="${esc(titolo)}">aspetta ${esc(id)}</button>`;
  }

  // Aspettano (#3114): un clic apre quello che il lavoro aspetta, la domanda o l'approvazione col suo pannello.
  function apriFermoSullOwner(fb) {
    const fermo = MR.fermoSullOwner(fb, opzSezioni());
    if (fermo === 'domanda') { apriDomandaDelFeedback(MR.aspettaDomanda(fb), fb._id); return; }
    openDetail(fb._id);
    const livello = fermo === 'L4' || fermo === 'L5' ? fermo.toLowerCase() : '';
    const ora = allFeedbacks.find((f) => f._id === fb._id) || fb;
    if (livello && MR.livelloPer(ora, livello, FUSIONI.opzioniLivelli(ora))) LIVELLI.openSidebarLivello(ora, livello);
  }

  // La domanda si apre nella sua sezione; se non si trova si apre il feedback, che lo dice, invece di non fare niente.
  async function apriDomandaDelFeedback(id, feedbackId) {
    const ok = !!DOMANDE && typeof DOMANDE.apriDomanda === 'function' && await DOMANDE.apriDomanda(id);
    if (ok) return;
    if (feedbackId && selectedId !== feedbackId) openDetail(feedbackId);
    setManageMsg(`La domanda ${id} non si apre adesso: riprova fra poco, o cercala nella sezione Domande.`, 'err');
  }

  // Il segno dei Ricevuti (D93): la forma del livello che ha fermato la pratica, il motivo sotto il puntatore.
  function segnoFermataHtml(fb) {
    const s = MR.segnoFermata(fb, opzSezioni());
    if (!s || !FORME_SVG[s.forma]) return '';
    const cls = 'mg-segno-fermata' + (s.classe ? ` mg-forma--${s.classe}` : ' mg-segno-fermata--vuoto');
    return `<span class="${cls}" data-forma="${esc(s.forma)}" data-livello="${esc(s.livello)}" title="${esc(s.testo)}" aria-label="${esc(s.testo)}" role="img">`
      + `<svg viewBox="0 0 16 16" aria-hidden="true"><path d="${FORME_SVG[s.forma]}"/></svg></span>`;
  }

  // Aperta/Chiusa: quello che si sa di una segnalazione il cui stato fine è
  // cifrato. Viene dall'enum grossolano in chiaro (`statusPublic`), lo stesso
  // che guarda la ricompensa; le parole le sceglie il modulo condiviso, così la
  // gemella non ne usa altre. Se manca anche quello non si scrive niente: una
  // riga vuota è meglio di un'etichetta inventata.
  function statePublicHtml(fb) {
    const label = MR.publicStateLabel(fb);
    if (!label) return '';
    return `<span class="mg-state" title="${esc(`Stato: ${label} — ${MR.PUBLIC_STATE_HINT}`)}">${esc(label)}</span>`;
  }

  // Il segno non sposta di scheda (#1575): l'etichetta lo dice in ogni scheda, o sembrerebbe un lavoro delle routine.
  function localBadgeHtml(fb) {
    if (!MR.isLocalOnly(fb)) return '';
    return `<span class="mg-local-badge" title="${esc(localSignText(fb))}">server</span>`;
  }
  // Fra gli archiviati, quello che ha tolto la sessione che l'ha aperto non sembra una tua scelta (#3137).
  function ritiratoBadgeHtml(fb) {
    if (!MR.isRitirato(fb)) return '';
    return `<span class="mg-local-badge mg-ritirato-badge" title="${esc(`${MR.reasonText('ritirato').replace(/^./, (c) => c.toUpperCase())}, non da te`)}">ritirato</span>`;
  }
  // Lo scudo della fiducia (#1575): pieno se fidata, vuoto e tratteggiato se no; il colore lo ripete il bordo destro.
  function fiduciaSegnoHtml(x, segno) {
    const s = segno || MR.segnoFiducia(x);
    return `<span class="mg-fiducia-segno mg-fiducia-segno--${s.classe}" title="${esc(s.testo)}" aria-label="${esc(s.parola)}" role="img">`
      + `<svg viewBox="0 0 16 16" aria-hidden="true"><path d="${FORME_SVG.scudo}"/></svg></span>`;
  }
  // Le attese che segue il server: gli unit sulla fusione (#1207); per un lavoro server la suite di filo-security, il PC (#1159).
  const ATTESE_SERVER = Object.freeze({
    unit: ['Unit sulla fusione', 'Verifica e controllo di sicurezza sono passati: il server fa girare in GitHub gli unit test sul ramo fuso con main di adesso, e con l’esito verde lo porta al cancello e su main. Ricontrolla da solo ogni cinque minuti.'],
    pc: ['Pronto: aspetta il PC', 'Il cancello non può portare il ramo su main di filo-security: il lavoro aspetta il tuo PC. Lo porta su main npm run orchestra -- fusioni-server, che parte anche con avvia, prima la parte dell’app e poi quella del server.'],
    suite: ['Aspetta le prove del server', 'Il cancello porta su main la parte dell’app e poi il ramo di filo-security quando la suite di GitHub è verde su quel commit. Riprova da solo ogni dieci minuti.'],
  });
  function localSignText(fb) {
    const m = fb && fb.localOnly;
    if (!m) return '';
    const quando = Number(m.at) > 0 ? ` il ${formatDateTime(new Date(Number(m.at)).toISOString())}` : '';
    const aperto = !MR.praticaChiusa(fb, opzSezioni());
    // Le routine prendono un lavoro server solo fidato (#2217): a uno non fidato la riga non promette niente.
    const cosa = aperto && !MR.isFidato(fb) ? 'Lavoro server non fidato: nessuna routine lo prende finché non lo segni fidato.'
      : aperto ? 'Lavoro server. Lo prendono le routine se in Automazioni i lavori server sono accesi, altrimenti una sessione locale.'
      : MR.isPrivateLocalWork(fb) ? 'Era un lavoro server: per questo non sta nella bacheca pubblica.'
        : 'Era un lavoro server: la sua scheda resta nella bacheca pubblica, per chi l’ha mandato.';
    const a = MR.isLocalApproved(fb) ? fb.localApproval : null;
    const si = a ? ` Approvato come lavoro server da ${chiHaMessoIlSegno(a.by)}${Number(a.at) > 0 ? ` il ${formatDateTime(new Date(Number(a.at)).toISOString())}` : ''}.` : '';
    return `${cosa} Segno messo da ${chiHaMessoIlSegno(m.by)}${quando}.${si}`;
  }
  // Una sessione firma il segno col suo mittente (`local:claude`), l'owner con l'email: il mittente si legge come in testata.
  function chiHaMessoIlSegno(by) {
    const s = String(by || '').trim();
    if (s === 'owner') return AUTHOR_META.owner.label;
    if (/^[a-z]+:/i.test(s) && TH && TH.authorKind) {
      const m = AUTHOR_META[TH.authorKind(s)];
      if (m) return m.label;
    }
    return s;
  }

  // ── Riga di stato della lavorazione (card pinnate + dettaglio) ────────────
  // Il segno «resta locale» lo scrive il server nel suo indice, fuori dalle schede (#2826): si legge all'apertura e a
  // ogni giro della lista, e si ridisegna solo se cambia. Senza indice (server di prima) vale il segno sulla scheda.
  const LOCALI_GET = (window.SN_MSG?.MSG?.ROUTINE_LOCALI_GET) || 'routine_locali_get';
  let localiLetti = null;
  let localiTick = 0;
  function conSegnoLocale(fb) {
    if (!fb || !localiLetti) return fb;
    return Object.assign({}, fb, { restaLocale: localiLetti[fb._id] || null });
  }
  async function caricaLocali() {
    if (!isAdmin) return;
    const nato = ++localiTick;
    let r = null;
    try { r = await sendToMain({ type: LOCALI_GET }); } catch (_) { return; }
    // Una lettura fallita tiene quello che si sapeva: un fermo non sparisce per un guasto di rete.
    if (nato !== localiTick || !r || !r.ok) return;
    const nuovi = r.lavori && typeof r.lavori === 'object' ? r.lavori : null;
    if (JSON.stringify(nuovi) === JSON.stringify(localiLetti)) return;
    localiLetti = nuovi;
    if (!dataLoaded) return;
    renderList();
    ridisegnaDettaglioAperto();
  }

  // Traduce l'avanzamento (MR.workProgress) in una riga leggibile: i tre
  // passaggi dell'iter come spunte (✓ fatto · ● in corso · ○ da fare) e se
  // un'istanza ci sta lavorando in questo momento.
  // Il segno lo ripulisce solo un giro che rivaluta il lavoro fra i pronti: fuori dai pronti per altro (lavori server
  // spenti, una domanda bloccante, attesi non fusi, un'istanza al lavoro) vale quel motivo, non il fermo (#2036.1).
  // Una regola sola per riga, dettaglio e «Dichiara fidato com'è» (#2258); un lavoro in coda non ha iter (progress null).
  function fermoRestaLocale(fb, progress = fb && statoLeggibile(fb) ? MR.workProgress(fb) : null) {
    if (!fb || (progress && progress.active)) return null;
    const fermo = MR.restaLocale(conSegnoLocale(fb), { lavoriServer: !!(mgLavoriServer && mgLavoriServer.checked) });
    if (!fermo || MR.domandeBloccantiDi(fb).includes(MR.aspettaDomanda(fb)) || (ATT && ATT.aspettaAncora(fb, trovaAtteso))) return null;
    return fermo;
  }

  function workStateHtml(progress, fb) {
    // Un lavoro server passato aspetta il cancello, GitHub o il PC (#1159); coi lavori server alle routine, un fidato
    // segue il loro iter.
    const quale = fb ? MR.attesaServer(fb) : '';
    const attesa = ATTESE_SERVER[quale];
    if (attesa && quale === 'unit' && FILA) return `<div class="mg-item-state">${FILA.fusioneHtml(fb, attesa)}</div>`;
    if (attesa) {
      return `<div class="mg-item-state"><span class="mg-work-idle mg-attesa-server" title="${esc(attesa[1])}">${esc(attesa[0])}</span></div>`;
    }
    const fermo = fermoRestaLocale(fb, progress);
    if (fermo) {
      const dal = fermo.atMs ? ` Visto così il ${formatDateTime(new Date(fermo.atMs).toISOString())}.` : '';
      const cause = fermo.cause.length ? ` Perché: ${fermo.cause.join('; ')}.` : '';
      const perche = `Nessuna routine lo prende: il suo biglietto nascerebbe non fidato (${fermo.motivi.join(', ')}).${cause} Per farlo ripartire serve un gesto. ${fermo.sblocchi.join(' ')}${dal}`;
      return `<div class="mg-item-state"><span class="mg-work-idle mg-attesa-server" title="${esc(perche)}">Fermo: resta locale</span></div>`;
    }
    // Un lavoro locale non ha l'iter delle routine né il loro rientro in coda: lo porta avanti una sessione.
    if (fb && MR.isLocalOnly(fb) && !(mgLavoriServer && mgLavoriServer.checked && MR.isFidato(fb))) {
      const dove = progress.status === 'working' ? 'In lavorazione' : 'In verifica';
      return `<div class="mg-item-state"><span class="mg-work-idle">${dove} in una sessione locale</span></div>`;
    }
    const marks = { done: '✓', current: '●', pending: '○' };
    const steps = progress.steps.map((s) =>
      `<span class="mg-step mg-step--${s.state}" title="${esc(s.label)}: ${
        s.state === 'done' ? 'fatto' : s.state === 'current' ? 'in corso' : 'da fare'
      }">${marks[s.state]} ${esc(s.label)}</span>`
    ).join('<span class="mg-step-sep">·</span>');
    // Quando nessuno sta lavorando, la riga deve dire una cosa VERA. Scriveva
    // "in attesa di ripresa" per una ripresa che il sistema non sapeva fare: i
    // feedback fermi in implementazione non li raccoglieva più nessuno, e due
    // sono rimasti lì per giorni. Adesso il server li rimette in coda da solo, e
    // "sta lavorando ora" si legge dal battito, non dall'ora trascorsa dalla
    // presa in carico — con quella, ogni lavorazione più lunga di un'ora veniva
    // dichiarata morta mentre era viva.
    //
    // Nessun tempo promesso: il momento del rientro dipende da quando il ramo si
    // è fermato, e una riga che dice "fra un'ora" sarebbe di nuovo una cosa non
    // vera.
    // Chi aspetta altri feedback non lo prende nessuno finché non sono fusi: né un verificatore né il rientro in coda.
    const aspetta = !!(ATT && fb && ATT.aspettaAncora(fb, trovaAtteso));
    // Così chi è fermo su una domanda bloccante (#1577): riparte alla risposta.
    const ferme = fb && MR.domandeBloccantiDi(fb).includes(MR.aspettaDomanda(fb)) ? MR.domandeBloccantiDi(fb) : [];
    const who = progress.active
      ? `<span class="mg-work-live"><i></i>Un'istanza ci sta lavorando ora</span>`
      : `<span class="mg-work-idle">${
          ferme.length
            ? esc(`Nessuna istanza al lavoro: riparte quando rispondi a ${ferme.join(', ')}`)
            : aspetta
            ? 'Nessuna istanza al lavoro: riparte quando quelli che aspetta sono fusi'
            : progress.current.key === 'impl'
            ? 'Nessuna istanza al lavoro: rientra in coda da solo'
            : 'Nessuna istanza al lavoro: in attesa di un verificatore'
        }</span>`;
    return `<div class="mg-item-state">${steps}${who}</div>`;
  }

  // Un feedback è «non filtrato» (bianco) quando il panel dei giudici è rimasto parziale; il
  // bottone ne ri-prova solo i giudici mancanti.
  function isUnfiltered(fb) {
    // Su una cifrata «non filtrato» la macchina se lo inventa: la segnalazione finirebbe fra
    // quelle da rimandare ai giudici, crediti spesi su una pratica forse già chiusa.
    if (!statoLeggibile(fb)) return false;
    const cl = MR.classifyBlock(fb);
    return !!(cl && cl.reason === 'unfiltered');
  }
  // Le due barre agiscono solo su quello che si vede: col filtro della fiducia acceso, sulle non fidate.
  function unfilteredFeedbacks() {
    return MR.filtraFiducia(allFeedbacks, soloNonFidate).filter(isUnfiltered);
  }
  function setReevalMsg(text, kind) {
    if (!mgReevalMsg) return;
    mgReevalMsg.textContent = text || '';
    mgReevalMsg.className = 'mg-reeval-msg' + (kind ? ` mg-${kind}` : '');
  }
  // Le due barre agiscono su pratiche ferme ai giudici (L2): col filtro che le nasconde agirebbero su ciò che non si vede.
  function l2Visibili() {
    return !livelliScelti.length || livelliScelti.includes('l2');
  }

  function updateReevalBar() {
    if (!mgReevalBar) return;
    // Senza il criterio ogni segnalazione cifrata ricadrebbe fra i bianchi, e la barra offrirebbe
    // di ri-giudicare anche i chiusi.
    const whites = sezioniAttendibili() ? unfilteredFeedbacks() : [];
    // Solo l'owner, solo nei Ricevuti (dove vivono i bianchi), solo se ce n'è.
    const show = isAdmin && currentTab === 'inbox' && l2Visibili() && whites.length > 0;
    mgReevalBar.hidden = !show;
    if (show && mgReevalBtn) mgReevalBtn.textContent = `Ri-valuta i non filtrati (${whites.length})`;
    if (rivalutaChiesto && dataLoaded) {
      rivalutaChiesto = false;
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
    return MR.filtraFiducia(allFeedbacks, soloNonFidate && !tutti).filter((f) => statoLeggibile(f) && MR.isAligned(f) && !MR.chiedeFiduciaPerLaCoda(f));
  }
  function updateAlignedBar() {
    if (!mgAlignedBar) return;
    const blues = alignedFeedbacks();
    const show = isAdmin && currentTab === 'inbox' && l2Visibili() && blues.length > 0;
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
  // Quello che il server ha appena scritto, detto subito dalla pagina: la rilettura porterà lo stesso. Chi aspettava
  // la fiducia per il server è ripartito nello stesso gesto, come lavoro server (#1358). Una per scheda e blocco.
  function fiduciaScritta(fb, fidato, r) {
    const esito = r || {};
    fb.fiducia = esito.fiducia === 'fidato' || esito.fiducia === 'non_fidato' ? esito.fiducia : (fidato ? 'fidato' : 'non_fidato');
    RAD.invalida();
    fb.fiduciaDa = { by: 'owner', at: Date.now() };
    fb.fidatoDallOwner = fidato && fb.fiducia === 'fidato';
    if (esito.rimessoInCoda) Object.assign(fb, { status: 'todo', statusReason: '', localOnly: { by: 'owner', at: Date.now() } });
    // Dai Ricevuti fidato vuol dire in coda, nello stesso gesto (#2617, #3225).
    if (esito.inCoda) Object.assign(fb, { status: 'todo', statusReason: '' });
  }
  function nonFidatiInLista() {
    return (currentList || []).filter((fb) => {
      if (!fb || !fb._id) return false;
      const c = MR.fiduciaCheck(fb);
      return c.ok && !c.segnalato;
    });
  }
  function fuoriDalBlocco() {
    const s = (currentList || []).filter((fb) => fb && fb._id && MR.fiduciaCheck(fb).segnalato).length;
    if (!s) return '';
    return s === 1
      ? '1 segnalato come attacco, spam o file sospetto resta fuori: guardalo e segnalo dalla sua scheda.'
      : `${s} segnalati come attacco, spam o file sospetto restano fuori: guardali e segnali dalla loro scheda.`;
  }
  function updateFidatiBar() {
    if (!mgFidatiBar || !mgFidatiBtn) return;
    const n = nonFidatiInLista().length;
    const show = isAdmin && soloNonFidate && !searchMode && (n > 0 || fidatiInCorso || !!(mgFidatiMsg && mgFidatiMsg.textContent));
    mgFidatiBar.hidden = !show;
    if (fidatiInCorso) return;
    if (!n) { annullaConfermaFidati(); mgFidatiBtn.hidden = true; return; }
    mgFidatiBtn.hidden = false;
    mgFidatiBtn.textContent = fidatiConferma ? `Confermi? Sono ${n}` : `Segna fidati tutti (${n})`;
    mgFidatiBtn.title = fidatiConferma ? 'Clicca di nuovo per segnarli fidati' : 'Segna fidati i feedback di questa lista: chiede conferma';
  }
  function annullaConfermaFidati() {
    if (fidatiConferma) clearTimeout(fidatiConferma);
    fidatiConferma = null;
  }
  async function segnaFidatiInBlocco() {
    const lista = nonFidatiInLista();
    if (!lista.length || fidatiInCorso) return;
    if (!fidatiConferma) {
      if (mgFidatiMsg) mgFidatiMsg.textContent = fuoriDalBlocco();
      // La conferma cade dove è caduto il primo clic: il tasto non cambia misura (PATTERNS: conferma sul posto). La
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
    const r = await sendToMain({ type: FIDUCIA_SEGNA_BLOCCO, feedbackIds: lista.map((fb) => fb._id) })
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
    for (const e of Array.isArray(r.esiti) ? r.esiti : []) {
      const fb = perId.get(e && e.feedbackId);
      if (!fb) continue;
      if (!e.ok) { falliti.push(e); continue; }
      fiduciaScritta(fb, true, e);
      fatti += 1;
      if (e.rimessoInCoda) ripartiti += 1;
    }
    if (mgFidatiMsg) {
      const coda = ripartiti ? `, ${ripartiti === 1 ? '1 è ripartito' : `${ripartiti} sono ripartiti`} nella ${TAB_LABELS.queue} come lavoro server` : '';
      const fuori = fuoriDalBlocco();
      mgFidatiMsg.textContent = (falliti.length
        ? `${fatti} segnati fidati${coda}, ${falliti.length} no: ${String(falliti[0].error || 'rifiutato dal server').replace(/[.\s]+$/, '')}.`
        : `${fatti} segnati fidati${coda}.`) + (fuori ? ` ${fuori}` : '');
    }
    if (ripartiti && selectedId && perId.has(selectedId)) openDetail(selectedId, { ridisegno: true });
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
      const { outcome, recovered, errorKind } = MR.classifyReevalResult(r);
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
        if (wasteStreak >= MR.REEVAL_WASTE_LIMIT) { stopped = 'nofix'; break; }
      }
      // 'noop' (niente da fare): non spende crediti, prosegui.
    }

    // Causa specifica (credito/chiave/modelli/timeout): vince sul generico, così l'owner sa cosa
    // sistemare.
    const hint = MR.reevalErrorHint(lastErrorKind);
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

  // Ricerca «a senso»: un modello ordina i feedback per pertinenza; se manca o risponde male
  // si ripiega sulle parole, la ricerca non si rompe mai. Logica pura in SN_MANAGE_SEARCH.
  function toggleSearchIcon(on) {
    if (!mgSearchToggle) return;
    mgSearchToggle.classList.toggle('mg-search-toggle--active', on);
    mgSearchToggle.setAttribute('aria-expanded', on ? 'true' : 'false');
  }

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
    // La ricerca cerca fra tutte: il filtro della fiducia non la tocca, quindi non si offre.
    if (mgFiduciaFiltro) mgFiduciaFiltro.hidden = true;
    if (mgReevalBar)     mgReevalBar.hidden = true;
    if (mgAlignedBar)    mgAlignedBar.hidden = true;
    if (FILA) FILA.mostraSelettore(false);
  }

  function openSearch() {
    searchMode = true;
    if (mgSearchBar) mgSearchBar.hidden = false;
    toggleSearchIcon(true);
    setSearchMsg('', null);
    // Un invito finché non si cerca davvero: nessun numero, non c'è niente da contare (#495).
    setListHead('Ricerca', null);
    hideTabBars();
    mgListLoading.hidden = true;
    mgList.hidden = true;
    RIGHE.ferma();
    annullaRidisegno();
    mgList.innerHTML = '';
    mgListEmpty.hidden = false;
    mgListEmpty.textContent = 'Scrivi cosa cerchi e premi Invio.';
    if (mgSearchInput) { try { mgSearchInput.focus(); } catch (_) {} }
  }

  // keepList=true quando è il chiamante a ridisegnare subito: evita un doppio renderList.
  function closeSearch(opts) {
    const keepList = !!(opts && opts.keepList);
    searchSeq++;               // invalida ricerche eventualmente in volo
    stopClassify();
    searchMode = false;
    if (mgSearchBar) mgSearchBar.hidden = true;
    if (mgSearchInput) mgSearchInput.value = '';
    toggleSearchIcon(false);
    setSearchMsg('', null);
    showClassifyProgress(null);
    if (!keepList) renderList();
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
    const candidates = SRCH.classifierOrder(SRCH.buildCandidates(allFeedbacks, max, testi), query);
    let r = null;
    try { r = await sendToMain({ type: CLASSIFY_MSG, op: 'start', query, candidates }); } catch (_) { r = null; }
    const superata = () => my !== searchSeq || !searchMode;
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
      item.className = 'mg-item mg-item--result';
      item.dataset.id = fb._id;
      item.innerHTML = `
        ${authorIconHtml(fb)}
        ${num ? `<span class="mg-item-num">#${esc(num)}</span>` : ''}
        <span class="mg-item-title">${esc(title)}</span>
        ${fiduciaSegnoHtml(fb)}
      `;
      resultCards.set(fb._id, item);
    }
    const num = FB.formatNum(fb.seq, fb.subSeq);
    const title = fb.name || FB.fallbackName(fb.text) || '(senza titolo)';
    const p = Number(res.p);
    const reason = String(res.reason || '').trim()
      || (Number.isFinite(p) ? `pertinenza ${Math.round(p * 100)}%` : '');
    item.title = (num ? `#${num} · ` : '') + title + (reason ? ` — ${reason}` : '');
    item.classList.toggle('mg-item--selected', fb._id === selectedId);
    // La card resta, la fiducia può cambiare mentre la si guarda: il segno si riscrive al suo posto.
    const classe = MR.segnoFiducia(fb).classe;
    item.classList.toggle('mg-fiducia--fidata', classe === 'fidata');
    item.classList.toggle('mg-fiducia--nonfidata', classe !== 'fidata');
    const scudo = item.querySelector('.mg-fiducia-segno');
    if (scudo && !scudo.classList.contains(`mg-fiducia-segno--${classe}`)) scudo.outerHTML = fiduciaSegnoHtml(fb);
    return item;
  }

  // Disegna i risultati (ordinati per pertinenza) al posto della lista. `reason`
  // (il perché è pertinente) vive nel tooltip, non nel colore del bordo.
  // `running`: il classificatore sta ancora leggendo, e i risultati sono quelli trovati finora.
  function renderSearchResults(results, opts) {
    const fallback = !!(opts && opts.fallback);
    const running = !!(opts && opts.running);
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
      if (fb) cards.push(resultCard(fb, res));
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

  async function runSearch(rawQuery) {
    if (!searchMode || !SRCH) return;
    const query = String(rawQuery || '').trim();
    if (!query) {
      // Campo svuotato: torna all'invito — e il numero se ne va con i risultati.
      searchSeq++;
      stopClassify();
      showClassifyProgress(null);
      setListHead('Ricerca', null);
      mgList.hidden = true; mgList.innerHTML = '';
      resultCards = new Map();
      mgListEmpty.hidden = false; mgListEmpty.textContent = 'Scrivi cosa cerchi e premi Invio.';
      setSearchMsg('', null);
      return;
    }
    const my = ++searchSeq;
    stopClassify();
    showClassifyProgress(null);
    if (!allFeedbacks.length) {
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
    const leggere = allFeedbacks.filter((f) => f && f._ridotta).map((f) => f._id);
    let testi = null;
    try { testi = await FB.cercaNelMain(leggere, query); } catch (e) {
      console.warn('[manage] ricerca nei testi interi non riuscita:', e?.message || e);
    }
    if (my !== searchSeq || !searchMode) return;
    const cls = await classifySearch(query, my, testi);
    if (my !== searchSeq || !searchMode) return;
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

    const candidates = SRCH.buildCandidates(allFeedbacks, 0, testi);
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
    if (my !== searchSeq || !searchMode) return;

    if (ranked) {
      renderSearchResults(ranked, {
        fallback: false,
        motivo: notaClassificatore ? `${notaClassificatore}Li ha ordinati il modello della ricerca.` : '',
      });
    } else {
      // Ripiego per parole: la ricerca trova comunque qualcosa.
      renderSearchResults(SRCH.keywordSearch(allFeedbacks, query, testi), {
        fallback: true, motivo: `${notaClassificatore}${motivo}`.trim(),
      });
    }
  }

  if (mgSearchToggle) {
    mgSearchToggle.addEventListener('click', () => {
      if (searchMode) { closeSearch(); return; }
      // I risultati prendono il posto della lista dei feedback: da un'altra scheda si torna lì prima di cercare.
      if (!LIST_TABS.includes(schedaPerSezione[sezioneAttiva])) {
        const lista = LIST_TABS.includes(schedaPerSezione.feedback) ? schedaPerSezione.feedback : 'inbox';
        selectTab(lista);
      }
      openSearch();
    });
  }
  if (mgSearchClose) mgSearchClose.addEventListener('click', () => closeSearch());
  if (mgSearchInput) {
    mgSearchInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); runSearch(mgSearchInput.value); }
      else if (e.key === 'Escape') { e.preventDefault(); closeSearch(); }
    });
  }
  // Esc chiude la ricerca anche col focus fuori dal campo. Idempotente.
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && searchMode && (!mgSearchInput || document.activeElement !== mgSearchInput)) {
      closeSearch();
    }
  });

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
    const riga = allFeedbacks.find((f) => f._id === key);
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
      if (isAdmin && rows.length > 0) {
        try {
          const r = await sendToMain({ type: 'feedback_decrypt_fields', list: rows });
          if (r && r.ok && Array.isArray(r.list)) { rows = r.list; decifrato = true; }
        } catch (_) { /* come al caricamento: valori cifrati piuttosto che niente */ }
      }
      const pieno = rows[0];
      if (!pieno) { segnaDettaglioMancato(key, 'sparito'); return null; }
      // La riga può essere cambiata nel frattempo (giro dal vivo): si tiene
      // quella, completata — non si riporta indietro lo stato appena letto.
      const i = allFeedbacks.findIndex((f) => f._id === key);
      if (i < 0) return null;
      const { _proiezione, _dettaglioMancato, _dettaglioVecchio, ...resto } = allFeedbacks[i];
      // Della riga si tiene quello che un ELENCO sa: lo stato appena riletto
      // vince su quello di prima. I campi del dettaglio no: quelli qui sono la
      // copia vecchia, e rimetterli sopra il documento appena arrivato
      // cancellerebbe proprio il turno nuovo che si stava aspettando.
      for (const campo of (FB.CAMPI_DETTAGLIO || [])) delete resto[campo];
      // Un documento rimasto cifrato non è il testo intero: la riga leggera resta, e il suo intero lo dà il main.
      if (decifrato) window.SN_RIGHE_RIDOTTE.senzaEstratti(resto);
      allFeedbacks[i] = { ...pieno, ...resto };
      nuovoPassaggio();
      reindexByClient();
      return allFeedbacks[i];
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
        .then(([intera]) => window.SN_RIGHE_RIDOTTE.completa(allFeedbacks.find((f) => f._id === key), intera))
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
    const riga = allFeedbacks.find((f) => f._id === key);
    if (!riga) return;
    delete riga._dettaglioMancato;
    // Risponde il tasto, non un ridisegno: ridisegnare adesso cancellerebbe
    // una bozza in corso, che è il danno già visto su questo pannello.
    if (btn) { btn.disabled = true; btn.textContent = 'Riprovo…'; }
    completaDettaglio(key)
      .catch((e) => console.warn('[manage] dettaglio non completato:', e?.message || e))
      .finally(() => { if (selectedId === key) ridisegnaRispettandoLaBozza(key); });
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
    const riga = allFeedbacks.find((f) => f._id === key);
    if (!riga || !dettaglioDaRileggere(riga)) return riga || null;
    try { await completaDettaglio(key); } catch (_) { /* sotto: una riga non riletta è un no */ }
    const dopo = allFeedbacks.find((f) => f._id === key) || null;
    // La lettura non è riuscita. Tornare la riga com'è la farebbe passare per
    // «questo feedback non ha altro», e chi appende la risposta o il motivo
    // della riapertura scriverebbe il suo testo AL POSTO del report. Meglio
    // niente: chi chiama lo dice.
    return dettaglioDaRileggere(dopo) ? null : dopo;
  }

  // ── Rendering pannello centrale ───────────────────────────────────────────
  // `opts.ridisegno` = questo non è l'owner che apre una segnalazione, è il
  // pannello che si ridipinge da solo (un aggiornamento arrivato da remoto).
  // La differenza conta per la frase: una sezione che l'owner ha aperto non
  // deve richiudersi da sé mentre lui la sta guardando.
  function openDetail(id, opts) {
    const ridisegno = !!(opts && opts.ridisegno && id === selectedId);
    // La frase nella casella e non ancora partita parte ADESSO, finché `selectedId` è quello di
    // prima: un istante dopo finirebbe sul feedback sbagliato.
    if (!ridisegno) salvaFraseAutomatico();
    // Cambiando segnalazione il pannello di destra riparte da zero: la forma scelta era di un'altra
    // pratica. Su un ridisegno resta dov'era.
    if (!ridisegno) livelloAperto = null;
    selectedId = id;
    // Aperta dall'owner: l'arrivo l'ha visto.
    const eraArrivata = !ridisegno && arrivate.delete(String(id));

    document.querySelectorAll('.mg-item').forEach((el) => {
      el.classList.toggle('mg-item--selected', el.dataset.id === id);
      if (el.dataset.id === id) el.classList.remove('mg-item--arrivata');
    });
    if (eraArrivata) updateTabCounts();

    const fb = allFeedbacks.find((f) => f._id === id);
    if (!fb) return;

    // Aperto da un elenco proiettato: il resto arriva adesso e il pannello si
    // ridisegna da sé. Nel frattempo quello che c'è si vede già, e la parte
    // che manca lo dice invece di sembrare vuota.
    // Una lettura già fallita riparte solo dal «Riprova»: altrimenti tornare
    // sulla stessa segnalazione la ricomprava a ogni clic, senza fine.
    if (fb._ridotta && !ridisegno) rimettiIntero(id).then((si) => { if (si && selectedId === id) ridisegnaRispettandoLaBozza(id); });
    if (dettaglioDaRileggere(fb) && !fb._dettaglioMancato && !ridisegnoAtteso.has(id)) {
      ridisegnoAtteso.add(id);
      completaDettaglio(id)
        .catch((e) => console.warn('[manage] dettaglio non completato:', e?.message || e))
        // Anche quando non è arrivato: è il ridisegno che lo fa dire.
        .finally(() => { ridisegnoAtteso.delete(id); if (selectedId === id) ridisegnaRispettandoLaBozza(id); });
    }

    mgDetailEmpty.hidden = true;
    mgDetail.hidden = false;

    // Tutto ciò che il pannello dice partendo dallo stato passa da qui: la regola della barra delle
    // sezioni, un gradino più in dentro.
    const leggibile = statoLeggibile(fb);

    const clientId = fb.clientId || 'anonimo';
    const dateStr  = formatDate(fb.createdAt);
    // Chi ha scritto, in chiaro (#443): l'identificativo grezzo diceva
    // "filo:chat" dove serviva leggere "Filo, per conto di un utente". Resta
    // ispezionabile passandoci sopra e nel pannello del mittente.
    mgDetailHead.innerHTML = `Da <a class="mg-sender-link" id="senderLink" href="#" data-client="${esc(clientId)}" title="${esc(clientId)}">${esc(senderLabel(fb))}</a> il ${dateStr}<div class="mg-segno" id="mgSegnoTestata" hidden></div>`;
    document.getElementById('senderLink').addEventListener('click', (e) => {
      e.preventDefault();
      LIVELLI.openSidebarSender(senderKeyOf(fb));
    });
    leggiSegno(fb);

    LIVELLI.renderLivelliRow(fb);

    // Solo per i feedback nell'iter; stessi contenuti della card pinnata in lista.
    if (mgWorkState) {
      const progress = leggibile ? MR.workProgress(fb) : null;
      const mostra = !!progress || (leggibile && !!fermoRestaLocale(fb, progress));
      mgWorkState.hidden = !mostra;
      mgWorkState.innerHTML = mostra ? workStateHtml(progress, fb) : '';
      if (mostra) aggiungiDichiara(fb);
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
    if (mgOwnerBar) mgOwnerBar.hidden = !isAdmin;

    // La frase parte CHIUSA su ogni segnalazione: si scrive una volta sola, e da aperta mangia
    // una fetta di dettaglio. Su un ridisegno resta com'era.
    if (mgUserNote) {
      const restaAperta = ridisegno && !mgUserNote.hidden;
      if (!restaAperta) collassaFrase();
      mgUserNoteText.value = String(fb.userNote || '');
      riflettiFrase(mgUserNoteText.value);
      // Il valore con cui la riga è stata riempita: una bozza è ciò che differisce.
      mgUserNoteText.dataset.saved = mgUserNoteText.value;
      userNoteToccata = false;
      // Il salvataggio di un ALTRO feedback può essere in volo: il bottone è uno solo, e spegnerlo
      // qui bloccherebbe una scrittura che non c'entra.
      mgUserNoteBtn.disabled = false;
      setUserNoteMsg('', '');
    }

    mgManage.hidden = !isAdmin;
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
    if (ridisegno && livelloAperto) {
      FUSIONI.quandoPannelloLibero(() => {
        if (selectedId !== fb._id || !livelloAperto) return;
        riapriPannelloLivello(allFeedbacks.find((f) => f._id === fb._id) || fb);
      });
    } else if (attesaDisegnata && !domandeGiaDisegnate) LIVELLI.openSidebarLivello(fb, 'l3');
    else closeSidebar();
  }

  function riapriPannelloLivello(fb) {
    const scrolls = [mgSideBody, mgSide].map((el) => (el ? el.scrollTop : 0));
    if (livelloAperto === 'l2' && giudiceAperto != null) LIVELLI.openSidebarJudge(fb, giudiceAperto);
    else LIVELLI.openSidebarLivello(fb, livelloAperto);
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
  }

  // ── «💻 Lavoro server» sul rombo azzurro (#913, #1575) ────────────────────
  // Il segno a mano non c'è più: lo mette il server quando chi lavora lo chiede (#1358). Resta l'uscita dei rombi
  // azzurri nati prima, dove il sì dell'owner vale anche alla fusione: un segnalato si guarda prima.
  const TITOLO_LAVORO_LOCALE = `Diventa un lavoro server e torna nella ${TAB_LABELS.queue}. Lo lavorano le routine se in Automazioni i lavori server sono accesi, altrimenti una sessione. La fusione non aspetta il tuo sì.`;
  function titoloLavoroLocale(fb) {
    const c = MR.localApprovalCheck(fb, { releasedVersion, fusioni: FUSIONI.fusioni });
    return c.segnalato ? `${TITOLO_LAVORO_LOCALE} Attenzione: ${c.segnalato}, guardalo prima.` : TITOLO_LAVORO_LOCALE;
  }

  // ── «Segna fidato» (#1148) ────────────────────────────────────────────────
  // Al posto di «Fondi senza chiedermelo» e di «È mio»: vale PRIMA del lavoro. Lo scrive il server, mai la pagina;
  // non pulisce un ramo né le note già scritte da una sessione sporca (SPEC-DOMANDE.md §1.5).
  const TITOLO_FIDUCIA = 'L’hai letto e ti fidi: i giudici non servono più, il lavoro passa davanti a pari priorità, e un lavoro scritto solo da sessioni pulite si fonde senza chiederti il via libera.';
  const TITOLO_ADOTTA = 'È fidato perché l’ha aperto il manutentore. Se lo segni tu, anche i controlli e le fusioni che toccano le sue guardie li decide lui, senza chiederti niente.';
  function titoloFiducia(fb) {
    const c = MR.fiduciaCheck(fb);
    if (c.adotta) return TITOLO_ADOTTA;
    if (c.segnalato) return `${TITOLO_FIDUCIA} Attenzione: ${c.segnalato}, guardalo prima.`;
    // Dai Ricevuti il server lo mette anche in coda (#3225).
    return MR.schedaDiStato(fb, opzSezioni()) === 'inbox' ? `${TITOLO_FIDUCIA} Dai Ricevuti lo mette anche nella ${TAB_LABELS.queue}.` : TITOLO_FIDUCIA;
  }
  // Premuto: da dove viene la fiducia, e che un clic la toglie (se si può mettere si può togliere).
  const TITOLO_TOGLI_FIDUCIA = 'Un clic la toglie: quello che nasce da qui torna a passare dai giudici, e la fusione a chiederti il via libera.';
  function titoloTogliFiducia(fb) {
    return `${MR.fiduciaText(fb)} ${TITOLO_TOGLI_FIDUCIA}`;
  }
  function reflectFiducia(fb) {
    if (!mgFiduciaBtn) return;
    // Fidato dal manutentore: il tasto offre il sì dell'owner; la fiducia si toglie dal tasto destro.
    const on = MR.isFidato(fb) && !MR.fiduciaCheck(fb).adotta;
    const c = on ? MR.fiduciaTogliCheck(fb) : MR.fiduciaCheck(fb);
    // Dove c'è «Fidato e in coda» quel tasto è il suo «Segna fidato» (#3225): un tasto solo per lo stesso gesto.
    mgFiduciaBtn.hidden = !isAdmin || !c.ok || (!on && !!MR.fidatoEInCoda(fb, opzSezioni()));
    mgFiduciaBtn.disabled = false;
    mgFiduciaBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
    mgFiduciaBtn.textContent = on ? '🤝 Fidato' : mgFiduciaBtn.dataset.larga;
    mgFiduciaBtn.title = on ? titoloTogliFiducia(fb) : titoloFiducia(fb);
    reflectRadici(fb);
  }

  // ── Le radici della fiducia (#1918, SPEC-DOMANDE.md §1.8) ─────────────────
  // Accanto a «Segna fidato»: i testi esterni da cui discende la pratica. Il timbro va sulla radice, una volta, e il
  // server ricalcola tutto ciò che la porta. Le dice solo il server (i timbri non li legge un client).
  const radiciLette = new Map();
  const RAD = window.SN_MANAGE_RADICI;
  const etichettaRadice = (x) => RAD.etichetta(x);
  function disegnaRadici(fb, lista) {
    RAD.disegna(mgRadici, lista, (x) => timbraRadice(fb, x));
  }
  async function reflectRadici(fb) {
    if (!mgRadici) return;
    if (!isAdmin || !fb || !mgFiduciaBtn || mgFiduciaBtn.hidden) { mgRadici.hidden = true; return; }
    const id = fb._id;
    // Valgono finché non cambia la fiducia della pratica né arriva un timbro, da qui o dalle Domande.
    const gia = radiciLette.get(id);
    if (gia && gia.firma === RAD.firma(id, fb.fiducia)) { disegnaRadici(fb, gia.lista); return; }
    mgRadici.hidden = true;
    const r = await sendToMain({ type: FIDUCIA_RADICI, feedbackId: id }).catch(() => null);
    // Un server di prima non le sa dire: il cartellino non c'è, il tasto resta.
    if (!r || r.ok === false || !Array.isArray(r.radici)) return;
    radiciLette.set(id, { firma: RAD.firma(id, r.fiducia), lista: r.radici });
    if (selectedId !== id) return;
    // Un timbro dato altrove può averla resa fidata (o tolta): la pagina lo dice subito, la rilettura porterà lo stesso.
    const ora = allFeedbacks.find((f) => f._id === id) || fb;
    if (MR.isFidato(ora) !== (r.fiducia === 'fidato')) {
      ora.fiducia = r.fiducia;
      reflectFiducia(ora);
      renderList();
      updateTabCounts();
      return;
    }
    disegnaRadici(ora, r.radici);
  }
  async function timbraRadice(fb, x) {
    if (!x || x.timbrabile === false) return;
    const togli = x.timbrata === true;
    const nome = etichettaRadice(x);
    for (const b of mgRadici ? mgRadici.querySelectorAll('.mg-radice') : []) b.disabled = true;
    setManageMsg(togli ? `Tolgo il timbro a «${nome}»…` : `Timbro «${nome}»…`, '');
    try {
      const r = await sendToMain(Object.assign({ type: FIDUCIA_SEGNA, radice: x.radice }, togli ? { fidato: false } : {}));
      if (!r || r.ok === false) throw new Error((r && r.error) || 'il server non ha risposto');
      const n = Object.values(r.cambiati || {}).reduce((a, v) => a + (Number(v) || 0), 0);
      // Il ricalcolo tocca altre pratiche e domande: le radici lette prima non valgono più, e la lista si rilegge.
      RAD.invalida();
      setManageMsg(`${togli ? `Timbro tolto a «${nome}»` : `«${nome}» timbrata`}: ${n === 1 ? 'una cosa ha cambiato fiducia' : `${n} cose hanno cambiato fiducia`}.`, 'ok');
    } catch (e) {
      setManageMsg(`${togli ? 'Timbro non tolto' : 'Non timbrata'}: ${e.message || 'Errore'}`, 'err');
    } finally {
      if (selectedId === fb._id) reflectRadici(allFeedbacks.find((f) => f._id === fb._id) || fb);
    }
  }
  async function impostaFiducia(id, valore) {
    const fb = allFeedbacks.find((f) => f._id === id);
    if (!fb || !(valore ? MR.fiduciaCheck(fb) : MR.fiduciaTogliCheck(fb)).ok) return;
    const num = FB.formatNum(fb.seq, fb.subSeq);
    const chi = num ? ` (#${num})` : '';
    if (selectedId === id && mgFiduciaBtn) mgFiduciaBtn.disabled = true;
    setManageMsg(valore ? 'Lo segno fidato…' : 'Tolgo la fiducia…', '');
    try {
      const r = await sendToMain(valore ? { type: FIDUCIA_SEGNA, feedbackId: id } : { type: FIDUCIA_SEGNA, feedbackId: id, fidato: false });
      if (!r || r.ok === false) throw new Error((r && r.error) || 'il server non ha risposto');
      const ora = allFeedbacks.find((f) => f._id === id) || fb;
      fiduciaScritta(ora, valore, r);
      if (selectedId === id) { if (r.rimessoInCoda || r.inCoda) openDetail(id, { ridisegno: true }); else reflectManage(ora); }
      renderList();
      updateTabCounts();
      // Il server può dire di no anche al sì dell'owner: una radice che nessun timbro toglie la tiene non fidata.
      if (valore && ora.fiducia !== 'fidato') {
        setManageMsg(`Resta non fidato${chi}: porta una radice che nessun timbro toglie, la vedi qui sotto.`, 'err');
        return;
      }
      setManageMsg(valore
        ? (r.rimessoInCoda ? `Da ora${chi} è fidato, ed è ripartito nella ${TAB_LABELS.queue} come lavoro server.`
          : r.inCoda ? `Da ora${chi} è fidato, ed è nella ${TAB_LABELS.queue}.` : `Da ora${chi} è fidato.`)
        : `Da ora${chi} non è più fidato: quello che nasce da qui passa dai giudici, e la fusione chiede il tuo sì.`, 'ok');
    } catch (e) {
      setManageMsg(`${valore ? 'Non segnato fidato' : 'Fiducia non tolta'}${chi}: ${e.message || 'Errore'}`, 'err');
    } finally {
      if (mgFiduciaBtn) mgFiduciaBtn.disabled = false;
    }
  }
  if (mgFiduciaBtn) {
    mgFiduciaBtn.addEventListener('click', () => {
      if (selectedId) impostaFiducia(selectedId, mgFiduciaBtn.getAttribute('aria-pressed') !== 'true');
    });
  }

  // ── «Dichiara fidato com'è» (#2258) ───────────────────────────────────────
  // Un lavoro server fermo perché il suo biglietto nascerebbe sporco: l'owner, letti ramo e note, li dichiara fidati.
  // Prima il server dice cosa toglierebbe, poi la conferma rimanda quello che l'owner ha visto: se è cambiato, rifiuta.
  const TITOLO_DICHIARA = 'Ramo e note di questo lavoro diventano fidati così come sono, a tuo nome: il lavoro riparte al giro dopo. La fiducia del feedback non cambia.';
  function aggiungiDichiara(fb) {
    if (!isAdmin || !mgWorkState || !fermoRestaLocale(fb)) return;
    const posto = document.createElement('div');
    posto.className = 'mg-dichiara';
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'mg-star-btn mg-fiducia-btn';
    btn.id = 'mgDichiaraBtn';
    btn.textContent = '🤝 Dichiara fidato com’è';
    btn.title = TITOLO_DICHIARA;
    btn.addEventListener('click', () => guardaDichiara(fb._id, posto, btn));
    posto.appendChild(btn);
    mgWorkState.appendChild(posto);
  }
  // Si dichiara fidato dopo averlo letto: ogni ramo apre le sue modifiche rispetto a main.
  const CONFRONTO_DICHIARA = { app: 'https://github.com/sathyaram1/Filo/compare/', server: 'https://github.com/sathyaram1/filo-security/compare/' };
  function modificheDelRamo(repo, ramo) {
    const r = String(ramo || '');
    if (!CONFRONTO_DICHIARA[repo] || !/^[A-Za-z0-9._/-]{1,200}$/.test(r) || r.includes('..')) return '';
    return `${CONFRONTO_DICHIARA[repo]}main...${r.split('/').map(encodeURIComponent).join('/')}`;
  }
  function righeDichiara(r, ramo) {
    const dove = { app: 'Ramo dell’app', server: 'Ramo del server' };
    const righe = (r.rami || []).map((x) => {
      const nome = esc(dove[x.repo] || x.repo);
      const url = modificheDelRamo(x.repo, ramo);
      const testa = url ? `<a href="${esc(url)}" target="_blank" rel="noopener" title="Le modifiche rispetto a main">${nome}</a>` : nome;
      return `${testa}, all’ultimo commit ${esc(String(x.punta || '').slice(0, 7))}: ${esc(x.motivo || 'non pulito')}`;
    });
    const n = Number(r.stato) || 0;
    // Quando e da chi: l'owner trova fra le note quelle da leggere senza rileggerle tutte.
    const chi = (ruolo) => (ruolo === 'unito' ? 'da un feedback unito' : ruolo ? roleLabel(ruolo) : '');
    const scritti = (r.scritti || []).map((s) => [chi(s.ruolo), formatDateTime(s.at)].filter(Boolean).join(' ')).filter(Boolean);
    if (n) righe.push(esc(`${n === 1 ? 'Uno scritto' : `${n} scritti`} di biglietti non fidati fra note e critiche`) + (scritti.length ? `: ${esc(scritti.join('; '))}` : ''));
    return righe;
  }
  async function guardaDichiara(id, posto, btn) {
    btn.disabled = true;
    setManageMsg('Guardo cosa tiene sporco il lavoro…', '');
    const r = await sendToMain({ type: FIDUCIA_DICHIARA, feedbackId: id, prova: true }).catch((e) => ({ ok: false, error: e.message }));
    btn.disabled = false;
    if (selectedId !== id || !posto.isConnected) return;
    if (!r || r.ok === false) { setManageMsg(`Non riesco a guardarlo: ${(r && r.error) || 'il server non ha risposto'}`, 'err'); return; }
    if (r.niente) {
      const fermo = fermoRestaLocale(allFeedbacks.find((f) => f._id === id));
      setManageMsg(`Ramo e note sono già puliti: lo tiene fermo altro${fermo ? ` (${fermo.motivi.join(', ')})` : ''}.`, 'ok');
      return;
    }
    setManageMsg('', '');
    posto.innerHTML = `<div class="mg-dichiara-cosa">Diventano fidati così come sono:<ul>${righeDichiara(r, (allFeedbacks.find((f) => f._id === id) || {}).branch).map((x) => `<li>${x}</li>`).join('')}</ul></div>
      <div class="mg-dichiara-tasti"><button type="button" class="mg-star-btn mg-fiducia-btn" id="mgDichiaraSi">Li ho letti: dichiara fidati</button>
      <button type="button" class="mg-star-btn" id="mgDichiaraNo">Annulla</button></div>`;
    const si = posto.querySelector('#mgDichiaraSi');
    posto.querySelector('#mgDichiaraNo').addEventListener('click', () => {
      const fb = allFeedbacks.find((f) => f._id === id);
      posto.remove();
      if (fb) aggiungiDichiara(fb);
    });
    si.addEventListener('click', () => confermaDichiara(id, r.visto, si));
    si.focus();
  }
  async function confermaDichiara(id, visto, si) {
    const fb = allFeedbacks.find((f) => f._id === id);
    const num = fb ? FB.formatNum(fb.seq, fb.subSeq) : '';
    const chi = num ? ` di #${num}` : '';
    si.disabled = true;
    setManageMsg('Lo dichiaro fidato…', '');
    const r = await sendToMain({ type: FIDUCIA_DICHIARA, feedbackId: id, visto }).catch((e) => ({ ok: false, error: e.message }));
    if (!r || r.ok === false) {
      si.disabled = false;
      setManageMsg(`Non dichiarato fidato: ${(r && r.error) || 'il server non ha risposto'}`, 'err');
      return;
    }
    // Il server ha tolto il segno: la rilettura porterà lo stesso, intanto la pagina lo dice subito.
    if (fb) fb.restaLocale = null;
    if (localiLetti && localiLetti[id]) localiLetti = Object.assign({}, localiLetti, { [id]: null });
    if (selectedId === id) openDetail(id, { ridisegno: true });
    renderList();
    updateTabCounts();
    setManageMsg(`Ramo e note del lavoro${chi} sono fidati: riparte al prossimo giro, se non lo ferma altro.`, 'ok');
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
  // Gli aspettati più vecchi della finestra caricata: una lettura, poi la lista si ridisegna con il loro stato.
  function caricaAttesiFuori() {
    if (!ATT || !isAdmin || !dataLoaded) return;
    const mancano = [];
    const compiti = new Set();
    for (const fb of allFeedbacks) {
      for (const w of ATT.atteseDi(fb)) {
        if (ATT.eCompito(w.id)) { compiti.add(w.id); continue; }
        if (attesiChiesti.has(w.id) || feedbackConId(w.id)) continue;
        attesiChiesti.add(w.id);
        mancano.push(w.id);
      }
    }
    if (compiti.size) caricaCompitiAttesi(compiti);
    if (!mancano.length) return;
    (async () => {
      let righe = await FB.getMany(mancano, { fields: FB.CAMPI_LISTA, timeoutMs: 20000 });
      if (righe.length) {
        const r = await sendToMain({ type: 'feedback_decrypt_fields', list: righe });
        if (r && r.ok && Array.isArray(r.list)) righe = r.list;
      }
      for (const r of righe) attesiFuori.set(r._id, r);
      for (const id of mancano) if (!attesiFuori.has(id)) attesiFuori.set(id, { _id: id, missing: true });
      ridisegnaListaPresto();
      const aperto = selectedId && allFeedbacks.find((f) => f._id === selectedId);
      if (aperto) reflectAttese(aperto);
    })().catch(() => { /* restano «stato non letto»: chi li aspetta resta fra quelli che aspettano, come per la coda */ });
  }

  // Aperto se l'elenco dei compiti aperti lo porta, chiuso altrimenti: la regola della coda (un compito chiuso scioglie
  // l'attesa, qualunque esito). Su un errore restano «stato non letto», e chi li aspetta resta fra quelli che aspettano.
  function caricaCompitiAttesi(ids) {
    if (compitiAttesiInLettura) return;
    const nuovi = [...ids].some((id) => !attesiChiesti.has(id));
    if (!nuovi && Date.now() - compitiAttesiLettiMs < COMPITI_ATTESI_OGNI_MS) return;
    for (const id of ids) attesiChiesti.add(id);
    compitiAttesiInLettura = true;
    (async () => {
      const r = await sendToMain({ type: (window.SN_MSG && window.SN_MSG.MSG && window.SN_MSG.MSG.COMPITI_ELENCO) || 'compiti_elenco' });
      compitiAttesiLettiMs = Date.now();
      if (!r || !r.ok || !Array.isArray(r.aperti)) return;
      const aperti = new Set(r.aperti.map((c) => String((c && c.id) || '')));
      let cambiati = false;
      for (const id of ids) {
        const status = aperti.has(id) ? 'todo' : 'done';
        if ((attesiFuori.get(id) || {}).status === status) continue;
        attesiFuori.set(id, { _id: id, compito: true, status });
        cambiati = true;
      }
      if (!cambiati) return;
      ridisegnaListaPresto();
      const aperto = selectedId && allFeedbacks.find((f) => f._id === selectedId);
      if (aperto) reflectAttese(aperto);
    })().catch(() => {}).finally(() => { compitiAttesiInLettura = false; });
  }

  function numeroDi(doc) {
    return doc ? FB.formatNum(doc.seq, doc.subSeq) : '';
  }
  function statoAttesaTesto(w) {
    if (ATT.eCompito(w.id)) return w.stato === ATT.STATO.APERTO ? 'aperto' : w.stato === ATT.STATO.FUSO ? 'chiuso' : ATT.ETICHETTA[w.stato] || w.stato;
    if (w.stato !== ATT.STATO.APERTO) return ATT.ETICHETTA[w.stato] || w.stato;
    const doc = trovaAtteso(w.id);
    return (doc && MR.doveStaAtteso(doc, opzSezioni())) || ATT.ETICHETTA.aperto;
  }
  function testoStatiAttese(stati) {
    return `Aspetta ${stati.map((w) => `${ATT.etichetta(w)} (${statoAttesaTesto(w)})`).join(', ')}. `
      + 'Finché non sono tutti fusi nessuna routine lo prende.';
  }
  function attesaBadgeHtml(fb) {
    if (!ATT) return '';
    const stati = ATT.statiDelleAttese(fb, trovaAtteso);
    const aperte = stati.filter((w) => w.stato !== ATT.STATO.FUSO);
    if (!aperte.length) return '';
    return `<span class="mg-attesa-badge" title="${esc(testoStatiAttese(stati))}">⏳ ${esc(aperte.map(ATT.etichetta).join(' '))}</span>`;
  }

  function reflectAttese(fb) {
    if (!mgAtteseToggle || !mgAttese || !ATT) return;
    const stati = ATT.statiDelleAttese(fb, trovaAtteso);
    const chiusa = MR.praticaChiusa(fb, opzSezioni());
    mgAtteseToggle.hidden = !isAdmin || (chiusa && !stati.length);
    mgAtteseToggle.disabled = false;
    mgAtteseToggle.textContent = !stati.length ? '⏳ Aspetta'
      : stati.length <= 3 ? `⏳ Aspetta ${ATT.testoAttese(stati)}` : `⏳ Aspetta ${stati.length} feedback`;
    mgAtteseToggle.classList.toggle('mg-attese-piena', stati.some((w) => w.stato !== ATT.STATO.FUSO));
    mgAtteseToggle.title = stati.length ? testoStatiAttese(stati)
      : 'Fallo aspettare un altro feedback: nessuna routine lo prende finché quello non è fuso.';
    const mostra = isAdmin && (stati.length > 0 || atteseApertePer === fb._id);
    mgAttese.hidden = !mostra;
    mgAtteseToggle.setAttribute('aria-expanded', mostra ? 'true' : 'false');
    if (mgAtteseScrivi) mgAtteseScrivi.hidden = chiusa;
    if (mgAtteseTogliTutte) mgAtteseTogliTutte.hidden = stati.length < 2;
    mgAtteseLista.innerHTML = stati.map((w) => {
      const nota = statoAttesaTesto(w);
      const apribile = allFeedbacks.some((f) => f._id === w.id);
      return `<li class="mg-attesa mg-attesa--${esc(w.stato)}" data-id="${esc(w.id)}">`
        + `<button type="button" class="mg-attesa-num" data-azione="apri" ${apribile ? `title="Apri ${esc(ATT.etichetta(w))}"` : 'disabled'}>${esc(ATT.etichetta(w))}</button>`
        + `<span class="mg-attesa-stato">${esc(nota)}</span>`
        + (chiusa ? '' : `<button type="button" class="mg-attesa-togli" data-azione="togli" title="Non aspettare più ${esc(ATT.etichetta(w))}" aria-label="Non aspettare più ${esc(ATT.etichetta(w))}">×</button>`)
        + '</li>';
    }).join('');
  }

  // Il gesto «togli tutte» toglie quelle che la pagina mostra: un'attesa scritta intanto da altri resta (#1756.1).
  const togliTutte = (fb) => ({ togli: ATT.atteseDi(fb).map((w) => w.id) });

  // Si manda il gesto, non l'elenco: il main lo applica alle attese di adesso, che la pagina può vedere in ritardo.
  async function scriviAttese(id, gesto) {
    const fb = allFeedbacks.find((f) => f._id === id);
    if (!fb || !ATT) return false;
    const num = numeroDi(fb);
    const chi = num ? `#${num}` : 'Il feedback';
    const aggiungi = (gesto && gesto.aggiungi) || [];
    const togli = (gesto && gesto.togli) || [];
    const vuoto = !aggiungi.length && ATT.atteseDi(fb).every((w) => togli.includes(w.id));
    for (const b of [mgAtteseToggle, mgAtteseAggiungi, mgAtteseTogliTutte]) if (b) b.disabled = true;
    setManageMsg(vuoto ? 'Tolgo le attese…' : 'Scrivo le attese…', '');
    try {
      const r = await sendToMain(Object.assign({ type: 'feedback_update', id },
        aggiungi.length ? { waitsAggiungi: aggiungi.join(', ') } : { waitsTogli: togli }));
      if (!r || r.ok === false) throw new Error((r && r.error) || 'aggiornamento rifiutato');
      fb.waitsFor = Array.isArray(r.waitsFor) && r.waitsFor.length ? r.waitsFor : undefined;
      // Si chiude solo se non ne resta nessuna: una scritta intanto da altri, e mai vista qui, resta da guardare.
      if (!fb.waitsFor && atteseApertePer === id) atteseApertePer = '';
      else if (fb.waitsFor) atteseApertePer = id;
      renderList();
      if (selectedId === id) reflectAttese(fb);
      // Nel lavoro (Fila) l'attesa trattiene le routine; nei Ricevuti aspetta comunque l'owner.
      const nelLavoro = MR.schedaDiStato(fb, opzSezioni()) === 'queue' && ATT.aspettaAncora(fb, trovaAtteso);
      setManageMsg(fb.waitsFor
        ? `Da ora ${chi} aspetta ${ATT.testoAttese(fb.waitsFor)}${nelLavoro ? ': nessuna routine lo prende finché non sono tutti fusi.' : '.'}`
        : `${chi} non aspetta più niente.`, 'ok');
      return true;
    } catch (e) {
      setManageMsg(`Attese non scritte: ${e.message || 'Errore'}`, 'err');
      return false;
    } finally {
      for (const b of [mgAtteseToggle, mgAtteseAggiungi, mgAtteseTogliTutte]) if (b) b.disabled = false;
    }
  }

  // Una scrittura alla volta, e ciascuna calcola il gesto solo quando tocca a lei: «togli tutte» toglie anche quelle
  // aggiunte dal gesto in volo prima di lei.
  let codaAttese = Promise.resolve();
  function accodaAttese(id, calcola) {
    const giro = codaAttese.then(() => {
      const fb = allFeedbacks.find((f) => f._id === id);
      return fb ? scriviAttese(id, calcola(fb)) : false;
    });
    codaAttese = giro.catch(() => false);
    return giro;
  }

  function apriCasellaAttese(id) {
    if (selectedId !== id) openDetail(id);
    atteseApertePer = id;
    const fb = allFeedbacks.find((f) => f._id === id);
    if (fb) reflectAttese(fb);
    if (mgAtteseInput && mgAttese && !mgAttese.hidden) mgAtteseInput.focus();
  }
  async function aggiungiAttese() {
    const fb = selectedId && allFeedbacks.find((f) => f._id === selectedId);
    if (!fb || !mgAtteseInput) return;
    const nuovi = ATT.leggiNumeri(mgAtteseInput.value);
    if (!nuovi.ok) { setManageMsg(`Attese non scritte: ${nuovi.motivo}.`, 'err'); return; }
    if (!nuovi.numeri.length) { mgAtteseInput.focus(); return; }
    // Il campo si libera subito per il numero dopo; a un rifiuto torna il testo, se nel frattempo non se n'è scritto altro.
    const testo = mgAtteseInput.value;
    mgAtteseInput.value = '';
    const ok = await accodaAttese(fb._id, () => ({ aggiungi: nuovi.numeri }));
    if (!ok && !mgAtteseInput.value) mgAtteseInput.value = testo;
  }
  if (mgAtteseToggle) {
    mgAtteseToggle.addEventListener('click', () => {
      const fb = selectedId && allFeedbacks.find((f) => f._id === selectedId);
      if (!fb) return;
      // Con le attese la casella resta aperta (lo stato di ciascuna è quello che si viene a guardare): il tasto porta lì.
      if (mgAttese.hidden || ATT.atteseDi(fb).length) { apriCasellaAttese(fb._id); return; }
      atteseApertePer = '';
      reflectAttese(fb);
    });
  }
  if (mgAtteseAggiungi) mgAtteseAggiungi.addEventListener('click', () => { aggiungiAttese(); });
  if (mgAtteseInput) {
    mgAtteseInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); aggiungiAttese(); }
      if (e.key === 'Escape' && !mgAtteseInput.value) {
        const fb = selectedId && allFeedbacks.find((f) => f._id === selectedId);
        atteseApertePer = '';
        if (fb) reflectAttese(fb);
      }
    });
  }
  if (mgAtteseTogliTutte) {
    mgAtteseTogliTutte.addEventListener('click', () => { if (selectedId) accodaAttese(selectedId, togliTutte); });
  }
  if (mgAtteseLista) {
    mgAtteseLista.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-azione]');
      const li = btn && btn.closest('.mg-attesa[data-id]');
      const fb = li && selectedId && allFeedbacks.find((f) => f._id === selectedId);
      if (!fb) return;
      if (btn.dataset.azione === 'apri') { openFromAttesa(li.dataset.id); return; }
      const via = li.dataset.id;
      accodaAttese(fb._id, () => ({ togli: [via] }));
    });
  }
  // Dall'attesa alla pratica aspettata, nella sua sezione.
  function openFromAttesa(id) {
    const altro = allFeedbacks.find((f) => f._id === id);
    if (!altro) return;
    const tab = sezioneDi(altro);
    if (tab && tab !== currentTab) selectTab(tab);
    openDetail(id);
  }

  // Il pacchetto mostra gli originali che ha assorbito, che dalle liste escono (#2270); un assorbito il suo pacchetto.
  function reflectAssorbite(fb) {
    if (!mgAssorbite) return;
    const lista = document.getElementById('mgAssorbiteLista');
    const titolo = document.getElementById('mgAssorbiteTitolo');
    const voci = MR.assorbitiDi(fb, allFeedbacks);
    const dentro = MR.assorbito(fb, allFeedbacks);
    const pacchetto = dentro ? allFeedbacks.find((f) => f._id === fb.unitoIn) : null;
    const chip = (id, num, nome, presente) => `<li class="mg-attesa" data-id="${esc(id)}">`
      + `<button type="button" class="mg-attesa-num" data-azione="apri" ${presente ? `title="Apri ${esc(num)}"` : 'disabled title="Non è fra quelli letti"'}>${esc(num)}</button>`
      + (nome ? `<span class="mg-attesa-titolo" title="${esc(nome)}">${esc(nome)}</span>` : '')
      + '</li>';
    if (voci.length) {
      titolo.textContent = voci.length === 1 ? 'Unisce' : `Unisce ${voci.length} segnalazioni`;
      lista.innerHTML = voci.map((v) => chip(v.id, v.num, v.titolo, v.presente)).join('');
    } else if (pacchetto) {
      titolo.textContent = 'Assorbita nel pacchetto';
      lista.innerHTML = chip(pacchetto._id, `#${FB.formatNum(pacchetto.seq, pacchetto.subSeq)}`, pacchetto.name || '', true);
    }
    mgAssorbite.hidden = !voci.length && !pacchetto;
  }
  if (mgAssorbite) {
    mgAssorbite.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-azione="apri"]');
      const li = btn && !btn.disabled && btn.closest('.mg-attesa[data-id]');
      if (li) openFromAttesa(li.dataset.id);
    });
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
    chiudiRiapertura();
    chiudiConfermaSegno();
    setActionMsg('', '');
    mgActionsRow.querySelectorAll('button').forEach((b) => b.remove());
    const azioni = (isAdmin && fb) ? MR.ownerActions(fb, opzSezioni()) : [];
    // Chi aspetta una domanda si sblocca rispondendo lì: è la prima azione, e la sola strada per farlo ripartire.
    const domandaId = (isAdmin && fb) ? MR.aspettaDomanda(fb) : '';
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
      mgAcceptComment.value = '';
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
    // Su un non fidato di una sessione locale l'owner fa sempre i due gesti: qui uno, primo e pieno; «→ In coda» resta.
    if (isAdmin && MR.fidatoEInCoda(fb, opzSezioni())) {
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
    mgAcceptComment.addEventListener('input', () => { if (correzioneArmata && mgAcceptComment.value.trim()) disarmaCorrezione(); });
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
    if (!selectedId || !action) return { ok: false, motivo: 'nessun feedback aperto' };
    const id = selectedId;
    const fb = allFeedbacks.find((f) => f._id === id);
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
    if (selectedId !== id) { setActionsBusy(false); return { ok: false, motivo: 'hai aperto un altro feedback prima che partisse' }; }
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
      if (selectedId !== id) { renderList(); return { ok: true }; }
      // La segnalazione cambia sezione: chiudi il dettaglio e ricalcola la lista.
      selectedId = null;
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
      if (selectedId === id) setActionMsg(e.message || 'Errore', 'err');
      return { ok: false, motivo: e.message || 'errore' };
    }
  }

  // «Fidato e in coda» (#3140): Segna fidato e poi «→ In coda», i due cammini di sempre. Se il secondo non va resta
  // fidato, e il messaggio dice che non è in coda e perché.
  const TITOLO_FIDATO_IN_CODA = 'Segna fidato e mette in coda';
  async function fidatoEInCodaGesto(id) {
    const fb = allFeedbacks.find((f) => f._id === id);
    if (!fb || !isAdmin || azioniInVolo || !MR.fidatoEInCoda(fb, opzSezioni())) return;
    const num = FB.formatNum(fb.seq, fb.subSeq);
    const chi = num ? ` (#${num})` : '';
    const dove = (testo, tono) => { if (selectedId === id) setActionMsg(testo, tono); else setManageMsg(testo, tono); };
    setActionsBusy(true);
    dove('Lo segno fidato…', '');
    let r;
    try {
      r = await sendToMain({ type: FIDUCIA_SEGNA, feedbackId: id });
      if (!r || r.ok === false) throw new Error((r && r.error) || 'il server non ha risposto');
    } catch (e) {
      setActionsBusy(false);
      dove(`Non segnato fidato${chi}, quindi nemmeno messo in coda: ${e.message || 'Errore'}`, 'err');
      return;
    }
    const ora = allFeedbacks.find((f) => f._id === id) || fb;
    fiduciaScritta(ora, true, r);
    setActionsBusy(false);
    renderList();
    updateTabCounts();
    if (ora.fiducia !== 'fidato') {
      if (selectedId === id) { reflectManage(ora); renderActions(ora); }
      dove(`Resta non fidato${chi}: porta una radice che nessun timbro toglie, la vedi qui sotto. Non l’ho messo in coda.`, 'err');
      return;
    }
    // Il server l'ha già messo in coda con la fiducia (#2617): il secondo gesto non serve.
    if (r.rimessoInCoda || r.inCoda) {
      if (selectedId === id) openDetail(id, { ridisegno: true });
      toast(`Da ora${chi} è fidato, ed è nella ${TAB_LABELS.queue}.`, 'ok');
      return;
    }
    if (selectedId !== id) openDetail(id);
    reflectManage(ora);
    renderActions(ora);
    const coda = MR.ownerActionFor(ora, 'accept', opzSezioni());
    const verso = `→ ${TAB_LABELS.queue}`;
    const esito = coda ? await applyAction(coda, null, null) : { ok: false, motivo: `questa scheda non offre più «${verso}»` };
    if (esito.ok) { toast(`Da ora${chi} è fidato, ed è nella ${TAB_LABELS.queue}.`, 'ok'); return; }
    dove(`È fidato${chi}, ma non è entrato nella ${TAB_LABELS.queue}: ${esito.motivo}. Riprova con «${verso}».`, 'err');
  }

  // Riapertura di un fix già uscito. Come la gemella: chiede COSA manca e lo appende alla
  // conversazione come turno dell'utente, così il report di chi ci ha lavorato resta leggibile.
  function chiudiRiapertura() {
    if (!mgReopen) return;
    mgReopen.hidden = true;
    if (mgReopenText) mgReopenText.value = '';
    if (mgReopen.dataset.per) allegatiRiapertura.svuota(mgReopen.dataset.per);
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
    const fb = allFeedbacks.find((f) => f._id === selectedId);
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
    const atts = per === selectedId ? allegatiRiapertura.di(per) : [];
    // La conversazione su cui si appende va letta PRIMA: dall'elenco arriva
    // senza note, e appenderci sopra il motivo le cancellerebbe.
    const fb = await feedbackCompleto(selectedId);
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
    mgReopenText.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') { e.preventDefault(); chiudiRiapertura(); }
      else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); confermaRiapertura(); }
    });
  }

  // ── Segno di mittente pericoloso (#922) ───────────────────────────────────
  // Lo tiene il server: qui c'è la copia letta, per mittente. Toglierlo è un gesto suo, con una conferma che
  // dice cosa cambia; approvare non lo tocca (il perché sta accanto a MR.FRASE_SEGNO_ERRATO).
  // Un segno può arrivare mentre la pagina è aperta (un attacco nuovo): la copia si rilegge dopo due minuti.
  const SEGNO_VALIDO_MS = 2 * 60 * 1000;

  // Senza un mittente leggibile due feedback non si possono dire dello stesso: la copia resta del feedback.
  function chiaveSegno(fb) {
    const c = String((fb && fb.clientId) || '').trim();
    if (!c || MR.valueUnreadable(c)) return 'fb:' + String((fb && fb._id) || '');
    return 'm:' + chiaveServerMittente(fb);
  }
  function segnoDi(fb) { return fb ? segniMittente.get(chiaveSegno(fb)) || null : null; }
  function segnoAttivo(fb) { const s = segnoDi(fb); return !!(s && s.flagged); }

  function leggiSegno(fb, opts) {
    if (!isAdmin || !fb || !fb._id) return;
    const k = chiaveSegno(fb);
    const prima = segniMittente.get(k);
    if (prima && prima.leggo) return;
    if (prima && prima.letto && !(opts && opts.forza) && Date.now() - prima.letto < SEGNO_VALIDO_MS) return;
    const inizio = Date.now();
    segniMittente.set(k, Object.assign({}, prima, { leggo: true }));
    sendToMain({ type: FEEDBACK_SENDER_FLAG, feedbackId: fb._id, action: 'read' })
      .catch((e) => ({ ok: false, error: e?.message || String(e) }))
      .then((r) => {
        const ora = segniMittente.get(k) || {};
        // Un segno tolto mentre questa lettura era in volo vale più di lei.
        if (ora.scritto && ora.scritto > inizio) { segniMittente.set(k, Object.assign({}, ora, { leggo: false })); return; }
        if (r && r.ok !== false) {
          segniMittente.set(k, { flagged: !!r.flagged, reason: r.reason || '', flaggedAt: r.flaggedAt || '',
            clearedAt: r.clearedAt || '', letto: Date.now() });
        } else if (r && (r.code === 'not_admin' || r.code === 'forbidden')) {
          // Il main non ci riconosce come owner: non c'è niente da dire, e niente da ritentare a ogni apertura.
          segniMittente.set(k, { letto: Date.now() });
        } else {
          // Una lettura fallita non cancella quella buona di prima: la tiene, e alla prossima apertura riprova.
          const vecchio = ora.letto ? ora : {};
          segniMittente.set(k, Object.assign({}, vecchio, { leggo: false, letto: 0, errore: (r && r.error) || 'Lettura non riuscita.' }));
        }
        disegnaSegno();
      });
  }

  // La riga che dice il segno, in dati: la usano la testata e il pannello del mittente.
  function rigaSegno(s) {
    if (!s) return null;
    if (s.flagged) {
      const motivo = MR.motivoSegnoText(s.reason);
      const quando = s.flaggedAt ? formatDate(s.flaggedAt) : '';
      const testo = `⚑ Mittente segnato come pericoloso${motivo ? `: ${motivo}` : ''}${quando && quando !== '—' ? ` · dal ${quando}` : ''}`;
      // In testata il motivo lungo si accorcia a due righe: qui sopra resta intero.
      return { tipo: 'segnato', testo, titolo: `${testo}\nFinché il segno resta, ogni suo feedback si ferma al filtro d’ingresso.` };
    }
    if (s.clearedAt) {
      const motivo = MR.motivoSegnoText(s.reason);
      return { tipo: 'tolto', testo: `Segno tolto il ${formatDate(s.clearedAt)}`, titolo: motivo ? `Era: ${motivo}` : '' };
    }
    if (s.errore) return { tipo: 'errore', testo: 'Segno del mittente non letto', titolo: s.errore };
    return null;
  }

  function nodoRigaSegno(riga, fb) {
    const el = document.createElement('span');
    el.className = `mg-segno-testo mg-segno--${riga.tipo}`;
    el.textContent = riga.testo;
    if (riga.titolo) el.title = riga.titolo;
    if (riga.tipo !== 'errore') return el;
    const wrap = document.createElement('span');
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'mg-segno-riprova';
    btn.textContent = 'Riprova';
    btn.addEventListener('click', () => { btn.disabled = true; leggiSegno(fb, { forza: true }); });
    wrap.append(el, btn);
    return wrap;
  }

  function disegnaSegnoTestata(fb) {
    const el = document.getElementById('mgSegnoTestata');
    if (!el) return;
    const riga = (isAdmin && fb) ? rigaSegno(segnoDi(fb)) : null;
    el.replaceChildren(...(riga ? [nodoRigaSegno(riga, fb)] : []));
    el.hidden = !riga;
  }

  // Accanto all'approvazione, e solo su un feedback fermato proprio dal segno che c'è ancora.
  function aggiornaBottoneSegno(fb) {
    if (!mgActionsRow) return;
    const esiste = mgActionsRow.querySelector('#mgSegnoBtn');
    const serve = !!(isAdmin && fb && !mgActions.hidden && MR.fermatoDalSegno(fb) && segnoAttivo(fb));
    if (!serve) {
      if (esiste) esiste.remove();
      chiudiConfermaSegno();
      return;
    }
    if (esiste) return;
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'sn-btn sn-btn-secondary';
    b.id = 'mgSegnoBtn';
    b.textContent = 'Il segno era un errore';
    b.title = 'Toglie il segno a chi l’ha mandato. Approvare da solo non lo toglie.';
    b.addEventListener('click', apriConfermaSegno);
    const accept = mgActionsRow.querySelector('[data-action-key="accept"]');
    if (accept) accept.after(b); else mgActionsRow.appendChild(b);
  }

  function disegnaSegno() {
    const fb = selectedId ? allFeedbacks.find((f) => f._id === selectedId) : null;
    disegnaSegnoTestata(fb);
    aggiornaBottoneSegno(fb);
    disegnaSegnoMittente();
  }

  async function togliSegno(fbId) {
    const fb = allFeedbacks.find((f) => f._id === fbId);
    if (!fb) return { ok: false, error: 'Questo feedback non è più in pagina.' };
    const k = chiaveSegno(fb);
    if (segniInVolo.has(k)) return { ok: false, error: 'Sto già togliendo questo segno.' };
    segniInVolo.add(k);
    let r;
    try {
      r = await sendToMain({ type: FEEDBACK_SENDER_FLAG, feedbackId: fb._id, action: 'clear', conferma: MR.FRASE_SEGNO_ERRATO });
    } catch (e) {
      r = { ok: false, error: e?.message || String(e) };
    } finally {
      segniInVolo.delete(k);
    }
    if (!r || r.ok === false) return { ok: false, error: (r && r.error) || 'Il server non ha tolto il segno.' };
    const prima = segniMittente.get(k) || {};
    segniMittente.set(k, {
      flagged: !!r.flagged, reason: r.reason || prima.reason || '', flaggedAt: r.flaggedAt || prima.flaggedAt || '',
      clearedAt: r.clearedAt || '', letto: Date.now(), scritto: Date.now(),
    });
    disegnaSegno();
    return { ok: true };
  }

  const DOMANDA_SEGNO = 'Togli il segno a questo mittente? Da adesso i suoi feedback passano dai giudici come quelli di '
    + 'tutti. Quelli già arrivati restano dove sono.';

  // La conferma, una sola per le due strade (dettaglio e pannello del mittente).
  function boxConfermaSegno(fbId, { onNo, onEsito }) {
    const frag = document.createDocumentFragment();
    const domanda = document.createElement('div');
    domanda.className = 'mg-segno-domanda';
    domanda.textContent = DOMANDA_SEGNO;
    const riga = document.createElement('div');
    riga.className = 'mg-actions-row';
    const no = document.createElement('button');
    no.type = 'button';
    no.className = 'sn-btn sn-btn-secondary mg-segno-no';
    no.textContent = 'Annulla';
    const si = document.createElement('button');
    si.type = 'button';
    si.className = 'sn-btn mg-segno-si';
    si.textContent = 'Togli il segno';
    no.addEventListener('click', onNo);
    si.addEventListener('click', async () => {
      si.disabled = true; no.disabled = true;
      si.textContent = 'Tolgo il segno…';
      const r = await togliSegno(fbId);
      si.disabled = false; no.disabled = false;
      si.textContent = 'Togli il segno';
      onEsito(r);
    });
    riga.append(no, si);
    frag.append(domanda, riga);
    return frag;
  }

  function chiudiConfermaSegno() {
    if (!mgSegnoConferma) return;
    mgSegnoConferma.hidden = true;
    mgSegnoConferma.replaceChildren();
  }

  function apriConfermaSegno() {
    if (!mgSegnoConferma || !selectedId) return;
    const id = selectedId;
    setActionMsg('', '');
    mgSegnoConferma.replaceChildren(boxConfermaSegno(id, {
      onNo: chiudiConfermaSegno,
      onEsito: (r) => {
        if (selectedId !== id) {
          toast(r.ok ? 'Segno tolto.' : `Il segno resta: ${r.error}`, r.ok ? 'ok' : 'err');
          return;
        }
        chiudiConfermaSegno();
        if (r.ok) setActionMsg('Segno tolto: i prossimi feedback di questo mittente passano dai giudici.', 'ok');
        else setActionMsg(`Il segno resta: ${r.error}`, 'err');
      },
    }));
    mgSegnoConferma.hidden = false;
    const no = mgSegnoConferma.querySelector('.mg-segno-no');
    if (no) no.focus();
  }
  if (mgSegnoConferma) {
    mgSegnoConferma.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') { e.preventDefault(); chiudiConfermaSegno(); }
    });
  }

  // Il pannello del mittente: stessa riga della testata, stesso gesto, stessa conferma.
  function disegnaSegnoMittente() {
    const el = document.getElementById('mgSideSegno');
    if (!el || !mittenteAperto) return;
    // Una conferma aperta non si ridisegna sotto le mani: il suo esito ridisegna da sé.
    if (el.querySelector('.mg-segno-conferma:not([hidden])')) return;
    const fb = allFeedbacks.find((f) => f._id === mittenteAperto.fbId) || null;
    const riga = (isAdmin && fb) ? rigaSegno(segnoDi(fb)) : null;
    el.replaceChildren();
    el.hidden = !riga;
    if (!riga) return;
    el.appendChild(nodoRigaSegno(riga, fb));
    if (!segnoAttivo(fb)) return;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'sn-btn sn-btn-secondary mg-segno-btn';
    btn.id = 'mgSideSegnoBtn';
    btn.textContent = 'Il segno era un errore';
    btn.title = 'Toglie il segno a questo mittente.';
    const conferma = document.createElement('div');
    conferma.className = 'mg-segno-conferma';
    conferma.hidden = true;
    const esito = document.createElement('span');
    esito.className = 'mg-action-msg';
    esito.setAttribute('role', 'status');
    const chiudi = () => { conferma.hidden = true; conferma.replaceChildren(); btn.hidden = false; };
    btn.addEventListener('click', () => {
      esito.textContent = '';
      conferma.replaceChildren(boxConfermaSegno(fb._id, {
        onNo: chiudi,
        onEsito: (r) => {
          chiudi();
          if (r.ok) { disegnaSegnoMittente(); toast('Segno tolto: i prossimi feedback di questo mittente passano dai giudici.', 'ok'); return; }
          esito.className = 'mg-action-msg mg-err';
          esito.textContent = `Il segno resta: ${r.error}`;
        },
      }));
      conferma.hidden = false;
      btn.hidden = true;
      const no = conferma.querySelector('.mg-segno-no');
      if (no) no.focus();
    });
    conferma.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.preventDefault(); chiudi(); } });
    el.append(btn, conferma, esito);
  }

  function setManageMsg(text, kind) {
    mgManageMsg.textContent = text || '';
    mgManageMsg.className = 'mg-action-msg' + (kind ? ` mg-${kind}` : '');
    riflettiMessaggiOwner();
  }

  // `starred` è indipendente dallo stato: l'owner può parcheggiare qualunque feedback. Compare
  // nel filtro ⭐ degli Archiviati.
  async function toggleStarred() {
    if (!selectedId) return;
    const id = selectedId;
    const fb = allFeedbacks.find((f) => f._id === id);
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
      if (selectedId !== id) { if (currentTab === 'archived' && starredOnly) renderList(); return; }
      reflectManage(fb);
      setManageMsg(next ? 'Aggiunto ai preferiti.' : 'Rimosso dai preferiti.', 'ok');
      // Se il filtro ⭐ è attivo, un feedback de-preferito deve sparire dalla lista.
      if (currentTab === 'archived' && starredOnly) renderList();
    } catch (e) {
      // Come il ramo di successo: se il pannello è passato a un altro feedback, l'errore di questo
      // non ci va scritto sopra.
      if (selectedId !== id) return;
      setManageMsg(e.message || 'Errore', 'err');
    } finally {
      mgStarBtn.disabled = false;
    }
  }

  mgStarBtn.addEventListener('click', toggleStarred);

  // La casella della risposta e il rombo verde della fila nascono dalla stessa domanda.
  function rispostaOfferta(fb) {
    return !!(isAdmin && fb && statoLeggibile(fb) && MR.aspettaRisposta(fb));
  }
  function scriviBozzaRisposta(casella) {
    if (!selectedId) return;
    const v = casella.value || '';
    if (v) bozzeRisposta.set(selectedId, v); else bozzeRisposta.delete(selectedId);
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
    if (!selectedId) return;
    const id = selectedId;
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
      if (selectedId !== id) { renderList(); return; }
      // Il feedback non è più in chiarimento: esce dalla tab Ricevuti.
      selectedId = null;
      mgDetail.hidden = true;
      mgDetailEmpty.hidden = false;
      collassaFrase();
      if (mgOwnerBar) mgOwnerBar.hidden = true;
      closeSidebar();
      renderList();
    } catch (e) {
      if (selectedId !== id) return;
      setClarifyMsg(e.message || 'Errore nell\'invio', 'err');
    } finally {
      rispostaInVolo.delete(id);
      bottoneRisposta();
    }
  }

  // Il tasto è uno solo e segue la pratica che il pannello mostra ADESSO.
  function bottoneRisposta() {
    const b = document.getElementById('mgSideRispostaBtn');
    if (b) b.disabled = rispostaInVolo.has(selectedId);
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

  // La casella ricorda se l'owner ci ha messo mano dopo l'ultimo invio (allora comanda lui) e
  // quale invio è l'ultimo partito: le risposte tornano in ordine diverso.
  let userNoteToccata = false;
  // Uno per feedback: due salvataggi su feedback diversi sono indipendenti, due sullo stesso
  // si scavalcano e comanda il più recente SPEDITO, non quello che risponde per ultimo.
  const userNoteInvii = new Map();
  // L'ultimo testo SPEDITO, per feedback: «è cambiato qualcosa?» fatta sul valore memorizzato
  // risponde «Nessuna modifica» a chi rimette la riga di prima, che resta ritirata.
  const userNoteSpedito = new Map();
  // Dopo una scrittura fallita non si sa cosa ci sia a destinazione: si marca IGNOTO, che non
  // combacia con niente, così il salvataggio dopo riparte.
  const FRASE_IGNOTA = Symbol('frase ignota');

  // Il modulo della frase sta chiuso finché non lo si chiede: è un testo che si scrive una
  // volta sola. Aprendolo il cursore ci finisce dentro: chi preme quel tasto vuole scrivere.
  function mostraFrase(aperta) {
    if (!mgUserNote) return;
    mgUserNote.hidden = !aperta;
    if (mgUserNoteToggle) mgUserNoteToggle.setAttribute('aria-expanded', aperta ? 'true' : 'false');
    if (aperta && mgUserNoteText) mgUserNoteText.focus();
  }
  function collassaFrase() { mostraFrase(false); }

  // Da chiusa, la sezione non direbbe che una frase c'è già: il tasto se lo tiene addosso
  // (pallino + bordo) e la mostra intera nell'hover.
  function riflettiFrase(frase) {
    if (!mgUserNoteToggle) return;
    const t = MR.tastoFrase(frase);
    mgUserNoteToggle.classList.toggle('mg-usernote-piena', t.piena);
    mgUserNoteToggle.title = t.titolo;
  }

  if (mgUserNoteToggle) {
    mgUserNoteToggle.addEventListener('click', () => {
      mostraFrase(!!(mgUserNote && mgUserNote.hidden));
    });
  }

  function setUserNoteMsg(text, kind) {
    if (!mgUserNoteMsg) return;
    mgUserNoteMsg.textContent = text || '';
    mgUserNoteMsg.className = 'mg-action-msg' + (kind ? ` mg-${kind}` : '');
    // Il salvataggio può fallire a sezione già richiusa, e un errore lì non lo legge nessuno.
    if (kind === 'err') mostraFrase(true);
  }

  // Salva SOLO la frase: non tocca la conversazione, quindi si scrive anche col report
  // illeggibile. True = a destinazione c'è quello che l'owner ha scritto; false = fallita.
  async function saveUserNote(opts) {
    const muto = !!(opts && opts.muto);
    if (!selectedId) return true;
    const id = selectedId;
    const fb = allFeedbacks.find((f) => f._id === id);
    const frase = (mgUserNoteText.value || '').trim().slice(0, 500);
    const gia = userNoteSpedito.has(id) ? userNoteSpedito.get(id) : String((fb && fb.userNote) || '');
    if (gia === frase) { if (!muto) setUserNoteMsg('Nessuna modifica', ''); return true; }

    // Da qui la casella è «partita»: se l'owner ci rimette mano, quello che scrive vince sulla
    // risposta che arriverà.
    userNoteToccata = false;
    const mio = (userNoteInvii.get(id) || 0) + 1;
    userNoteInvii.set(id, mio);
    userNoteSpedito.set(id, frase);

    mgUserNoteBtn.disabled = true;
    setUserNoteMsg('Salvataggio…', '');
    try {
      const r = await sendToMain({ type: 'feedback_update', id, userNote: frase });
      if (!r || r.ok === false) throw new Error((r && r.error) || 'aggiornamento rifiutato');
      // L'ORDINE DI QUESTE TRE GUARDIE È IL PUNTO. 1) Una risposta superata da un salvataggio più
      // recente non tocca niente, o farebbe ricomparire parole già sostituite.
      if (mio !== userNoteInvii.get(id)) return true;
      // 2) Il dato si aggiorna SEMPRE, anche se intanto l'owner è passato a un altro feedback:
      // la scrittura è riuscita davvero, e rientrando deve trovare quello che ha salvato.
      if (fb) fb.userNote = frase;
      userNoteSpedito.delete(id);
      // Un'unita del pacchetto rimasta senza frase: il prossimo salvataggio la rimanda invece di dire «Nessuna modifica».
      if (r.unite && r.unite.fallite.length) userNoteSpedito.set(id, FRASE_IGNOTA);
      // 3) La SCHERMATA si tocca solo se è ancora quella di questo feedback, o il salvataggio
      // dopo manderebbe il messaggio di uno al mittente dell'altro.
      if (selectedId !== id) return true;
      // La casella si riallinea solo se l'owner non ci ha messo mano dopo l'invio, o gli cancella
      // la correzione sotto le dita. Confrontare col testo inviato non basta: è già ridipinta.
      if (!userNoteToccata) {
        mgUserNoteText.value = frase;
        // Quello che c'è a destinazione È quello che si vede: senza, la casella resta «in bozza»
        // per sempre e ogni aggiornamento su questa segnalazione viene trattenuto.
        mgUserNoteText.dataset.saved = frase;
      }
      // Il tasto porta il segno di quello che c'è a destinazione: da chiuso è l'unico posto dove si
      // vede che una frase esiste.
      riflettiFrase(frase);
      const unite = r.unite || { aggiornate: [], fallite: [] };
      const nums = (l) => l.map((x) => (x.num ? `#${x.num}` : '')).filter(Boolean).join(', ');
      if (unite.fallite.length) setUserNoteMsg(`Salvata, ma non sulle unite ${nums(unite.fallite) || 'del pacchetto'}: riprova`, 'err');
      else setUserNoteMsg(unite.aggiornate.length ? `Salvata, anche su ${nums(unite.aggiornate.map((num) => ({ num })))}` : (frase ? 'Salvata' : 'Frase rimossa'), 'ok');
      renderThread(fb);
      return true;
    } catch (e) {
      // Superata da un invio più recente: comanda quello, ed è quello a dire se è arrivata.
      if (mio !== userNoteInvii.get(id)) return true;
      // Non è arrivato, e una precedente potrebbe esserci: da qui non sappiamo cosa ci sia. Va
      // marcato SEMPRE, anche guardando un altro feedback, o il salvataggio dopo si perde.
      userNoteSpedito.set(id, FRASE_IGNOTA);
      if (selectedId === id) setUserNoteMsg(e.message || 'Errore nel salvataggio', 'err');
      return false;
    } finally {
      mgUserNoteBtn.disabled = false;
    }
  }

  // La frase si salva da sola: mentre si scrive, dopo una pausa, e al blur. Col solo tasto,
  // ridipingere il pannello buttava via senza dirlo l'unica riga che il mittente leggerà.
  const FRASE_PAUSA_MS = 1500;
  // L'ultimo salvataggio partito, e COSA portava: chi deve sapere se la frase è
  // a destinazione (un'azione di stato, il tasto premuto un istante dopo che la
  // casella ha perso il fuoco) aspetta questo invece di spedirlo una seconda
  // volta.
  let userNoteInVolo = null;
  let userNoteInVoloTesto = null;

  function fraseInCasella() {
    return mgUserNoteText ? (mgUserNoteText.value || '').trim().slice(0, 500) : '';
  }
  // C'è qualcosa da spedire? La domanda si fa su quello che è PARTITO, non su quello che la
  // pagina ricorda: finché la risposta non torna, un ripensamento verrebbe inghiottito.
  function bozzaFrase() {
    if (!mgUserNoteText || !selectedId) return false;
    const fb = allFeedbacks.find((f) => f._id === selectedId);
    const gia = userNoteSpedito.has(selectedId)
      ? userNoteSpedito.get(selectedId)
      : String((fb && fb.userNote) || '');
    return gia !== fraseInCasella();
  }
  // Pausa, Ctrl da solo, cambio e chiusura della scheda: le uscite le ascolta la regola condivisa delle caselle.
  const caselleFrase = window.SN_CASELLE.crea();
  caselleFrase.registra('frase', () => { salvaFraseAutomatico(); });
  function annullaSalvataggioProgrammato() {
    caselleFrase.spedita('frase');
  }
  // Salva ORA, se non è già a destinazione. Ritorna la promessa dell'esito, così chi deve
  // proseguire può aspettarla.
  function salvaFraseSubito(opts) {
    annullaSalvataggioProgrammato();
    const testo = fraseInCasella();
    // Già partito con ESATTAMENTE questo testo: si aspetta quello, non se ne manda un altro.
    if (userNoteInVolo && userNoteInVoloTesto === testo) return userNoteInVolo;
    if (!bozzaFrase()) return userNoteInVolo || Promise.resolve(true);
    const mia = saveUserNote(opts);
    userNoteInVolo = mia;
    userNoteInVoloTesto = testo;
    // Solo se è ancora la mia: un salvataggio più recente ha già preso il posto.
    mia.finally(() => {
      if (userNoteInVolo === mia) { userNoteInVolo = null; userNoteInVoloTesto = null; }
    });
    return mia;
  }
  // Il salvataggio automatico tocca solo quello che l'owner ha scritto lui: senza la guardia,
  // aprire due segnalazioni di fila riscriverebbe una frase che nessuno ha toccato.
  function salvaFraseAutomatico() {
    // Una scrittura fallita lascia la frase IGNOTA: lì si riprova comunque, o «la frase è al
    // sicuro?» risponderebbe di sì su una riga mai arrivata.
    const ignota = !!selectedId && userNoteSpedito.get(selectedId) === FRASE_IGNOTA;
    if (!userNoteToccata && !ignota) return userNoteInVolo || Promise.resolve(true);
    return salvaFraseSubito({ muto: true });
  }
  // Aspetta sia il salvataggio già partito sia quello che parte adesso.
  async function fraseAlSicuro() {
    const giaPartito = userNoteInVolo;                 // preso PRIMA: salvaFraseSubito lo sostituisce
    const nuovo = salvaFraseAutomatico();
    const esiti = await Promise.all([giaPartito || true, nuovo]);
    return esiti.every(Boolean);
  }

  // Il tasto e Invio restano la strada esplicita, e rispondono sempre.
  function salvaFraseAMano() {
    annullaSalvataggioProgrammato();
    // Premuto un istante dopo la perdita di fuoco: quel salvataggio è già in volo con lo stesso
    // testo, e l'esito lo scrive lui.
    if (userNoteInVolo && userNoteInVoloTesto === fraseInCasella()) return;
    if (!bozzaFrase()) {
      // Niente da spedire perché a destinazione c'è già questa riga: è quello che l'owner vuole
      // sapere premendo il tasto.
      const testo = fraseInCasella();
      // L'esito appena scritto dal salvataggio automatico (partito lasciando la casella) dice anche le unite: resta.
      if (testo && /^Salvata/.test(mgUserNoteMsg.textContent || '') && /mg-ok/.test(mgUserNoteMsg.className)) return;
      setUserNoteMsg(testo ? 'Salvata' : 'Nessuna frase', 'ok');
      return;
    }
    salvaFraseSubito();
  }
  if (mgUserNoteBtn) mgUserNoteBtn.addEventListener('click', salvaFraseAMano);
  if (mgUserNoteText) {
    mgUserNoteText.addEventListener('input', (e) => {
      userNoteToccata = true;
      caselleFrase.cambiato('frase', e, { pausa: FRASE_PAUSA_MS });
    });
    mgUserNoteText.addEventListener('blur', () => { salvaFraseAutomatico(); });
    mgUserNoteText.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); salvaFraseAMano(); }
      // Un Esc chiude una cosa sola: senza fermarlo, chiuderebbe anche la ricerca aperta. Il blur salva.
      else if (e.key === 'Escape' && !e.isComposing) {
        e.preventDefault();
        e.stopPropagation();
        collassaFrase();
        if (mgUserNoteToggle) mgUserNoteToggle.focus();
      }
    });
  }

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

  // Quale forma guarda il pannello: serve a ridisegnarlo a ogni aggiornamento e a segnarla.
  let livelloAperto = null;
  // Quale cerchio dei giudici è aperto, quando livelloAperto è 'l2': serve a riaprire lo stesso
  // giudice su un ridisegno.
  let giudiceAperto = null;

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
    get azioniInVolo() { return azioniInVolo; },
    get livelloAperto() { return livelloAperto; },
    get giudiceAperto() { return giudiceAperto; },
    set giudiceAperto(v) { giudiceAperto = v; },
    get refreshFromRemote() { return refreshFromRemote; },
  });

  // Verdetto di un dato giudice (per nome) su un feedback, o null se mancante.
  function verdictByName(fb, name) {
    const v = (fb && fb.pipeline && Array.isArray(fb.pipeline.verdicts)) ? fb.pipeline.verdicts : [];
    return v.find((x) => x && x.judge === name) || null;
  }

  // `side` decide il lato, `who` è l'etichetta sopra il testo, `bodyHtml` è GIÀ escapato dal
  // chiamante.
  function appendBubble(side, who, bodyHtml, attachments) {
    const b = document.createElement('div');
    b.className = `mg-bubble mg-bubble--${side}`;
    let html = `<div class="mg-bubble-who">${esc(who)}</div>`;
    html += `<div class="mg-bubble-body">${bodyHtml}</div>`;
    const atts = Array.isArray(attachments) ? attachments : [];
    const imgs = atts.filter((a) => a && a.kind !== 'file' && a.url);
    const files = atts.filter((a) => a && a.kind === 'file' && a.url);
    if (imgs.length) {
      html += `<div class="mg-bubble-imgs">`;
      for (const a of imgs) {
        // Nessun src iniziale: l'URL punta a byte CIFRATI. Il main lo decifra e resolveBubbleImages
        // riempie src col data URL.
        html += `<img class="mg-img-loading" alt="allegato" data-url="${esc(a.url)}" loading="lazy">`;
      }
      html += `</div>`;
    }
    for (const f of files) {
      // Niente href diretto: l'URL punta a byte CIFRATI. Il click chiede al main di scaricare e
      // decifrare, e salva col nome vero.
      html += `<div class="mg-bubble-file"><a href="#" class="mg-file-link" data-url="${esc(f.url)}" data-name="${esc(f.name || 'allegato')}" data-type="${esc(f.type || '')}">📎 ${esc(f.name || 'allegato')}</a></div>`;
    }
    b.innerHTML = html;
    resolveBubbleImages(b);
    resolveBubbleFiles(b);
    mgThread.appendChild(b);
    return b;
  }

  // Un riassunto è «completo» se finisce con una punteggiatura di chiusura: il backend tronca
  // filoSummary a metà frase, e lì si ripiega sul parere ricostruito dai verdetti.
  function isCompleteSummary(s) {
    const t = String(s || '').trim();
    if (!t) return false;
    return /[.!?…»)\]"'’”:]$/.test(t);
  }

  // Ricostruito dai verdetti completi: ogni giudice porta classe + ragionamento. '' se non c'è
  // nessun verdetto con ragionamento.
  function filoOpinionFromVerdicts(fb) {
    const p = (fb && fb.pipeline) || {};
    const verdicts = Array.isArray(p.verdicts) ? p.verdicts : [];
    const detto = (v) => MR.dettoDelGiudice(v, '\n');
    const withReason = verdicts.filter((v) => v && detto(v));
    if (!withReason.length) return '';
    const letters = ['A', 'B', 'C', 'D', 'E'];
    // All'owner il modello reale, ai non-owner l'etichetta posizionale anonima: la pagina è
    // owner-only, ma la regola di anonimizzazione dei pallini resta la stessa.
    return withReason.map((v, i) => {
      const model = v.model || v.judgeModel;
      const who = (isAdmin && model) ? String(model) : `Giudice ${letters[i] || i + 1}`;
      const cls = v.class ? ` — ${v.class}` : '';
      return `<strong>${esc(who)}${esc(cls)}</strong>\n${esc(detto(v))}`;
    }).join('\n\n');
  }

  // Le note lunghe della lavorazione si mostrano ripiegate, l'inizio visibile e un tocco per aprirle (#559):
  // una critica di duecento righe non deve nascondere il turno dopo. Aperte e chiuse sopravvivono ai ridisegni.
  const NOTA_RIGHE_MAX = 24;
  let noteAperte = { id: null, chiavi: new Set() };

  function righeStimate(testo) {
    return String(testo || '').split('\n').reduce((n, riga) => n + Math.max(1, Math.ceil(riga.length / 100)), 0);
  }

  function ripiegaNota(bolla, chiave) {
    const corpo = bolla.querySelector('.mg-bubble-body');
    const tasto = document.createElement('button');
    tasto.type = 'button';
    tasto.className = 'mg-bubble-apri';
    corpo.after(tasto);
    const mostra = (aperta) => {
      bolla.classList.toggle('mg-bubble--ripiegata', !aperta);
      tasto.setAttribute('aria-expanded', String(aperta));
      tasto.textContent = aperta ? 'Riduci' : 'Mostra tutto';
      if (aperta) noteAperte.chiavi.add(chiave);
      else noteAperte.chiavi.delete(chiave);
    };
    tasto.addEventListener('click', () => {
      const apri = bolla.classList.contains('mg-bubble--ripiegata');
      mostra(apri);
      // Richiusa dal fondo di una nota lunga, la bolla tornerebbe fuori vista: la si riporta sotto gli occhi.
      if (!apri) bolla.scrollIntoView({ block: 'nearest' });
    });
    corpo.addEventListener('click', (e) => {
      if (!bolla.classList.contains('mg-bubble--ripiegata')) return;
      if (e.target.closest('a') || String(window.getSelection() || '')) return;
      mostra(true);
    });
    mostra(noteAperte.chiavi.has(chiave));
  }

  // La conversazione COMPLETA del feedback, un turno per bolla: segnalazione
  // originale → parere di Filo (giudici) → commento dell'owner alla revisione →
  // tutti i turni della lavorazione (report delle istanze, esiti del verifier,
  // risposte dell'owner) parsati dalle note col modulo condiviso dei thread.
  function renderThread(fb) {
    mgThread.innerHTML = '';
    const TH = window.SN_FEEDBACK_THREAD;

    // Bolla 1: la segnalazione originale (+ allegati piatti images[] e files[]).
    // I file non-immagine (log, pdf, txt caricati dal tester col box feedback)
    // vivono nel campo piatto files[] ({ name, url, type }): senza mapparli qui
    // l'allegato del tester era invisibile nella dashboard unificata (la vecchia
    // pagina feedback li mostra — parità tra superfici equivalenti).
    const fromModel = TH ? TH.isFromModel(fb) : false;
    const imgs = (Array.isArray(fb.images) ? fb.images : []).map((url) => ({ kind: 'img', url }));
    const files = (Array.isArray(fb.files) ? fb.files : [])
      .filter((f) => f && typeof f.url === 'string' && f.url)
      .map((f) => ({ kind: 'file', url: f.url, name: f.name, type: f.type }));
    // L'autore dalla stessa regola della testata, o le due righe dello stesso dettaglio si contraddicono.
    // Versione ed errori partiti col feedback (#2117), ripiegati sotto il testo: servono a chi lo lavora, non a chi lo legge.
    const diagnosi = typeof fb.diagnosi === 'string' && fb.diagnosi.trim()
      ? `<details class="mg-diagnosi"><summary>Versione ed errori recenti</summary><pre>${esc(fb.diagnosi)}</pre></details>` : '';
    appendBubble(fromModel ? 'model' : 'user', authorMetaOf(fb).label, esc(fb.text || '') + diagnosi, imgs.concat(files));

    // filoSummary può arrivare troncato: si ripiega sul parere dai verdetti (vedi
    // isCompleteSummary), per non mostrare né una frase spezzata né un falso «nessun parere».
    const summary = (fb.pipeline && fb.pipeline.filoSummary)
      ? String(fb.pipeline.filoSummary).trim() : '';
    let opinionHtml;
    if (summary && isCompleteSummary(summary)) {
      opinionHtml = esc(summary);
    } else {
      const fromVerdicts = filoOpinionFromVerdicts(fb);
      if (fromVerdicts) opinionHtml = fromVerdicts;         // parere completo dai giudici
      else if (summary) opinionHtml = esc(summary);          // troncato ma è l'unica cosa che c'è
      // #908, #914: lavoro locale, sessione per le routine e routine, col mittente provato, i giudici li saltano.
      else if (MR.judgesSkippedText(fb)) opinionHtml = `<em>${esc(MR.judgesSkippedText(fb))}</em>`;
      // "non ha ANCORA un parere" si legge come "sta arrivando": vero solo
      // finché la segnalazione aspetta una decisione. Su una già decisa (un
      // attacco confermato, un fix chiuso) quella parola diceva il falso — e su
      // una cifrata è la macchina a inventarsi che aspetta, perché la sezione
      // qui non si legge. Senza il criterio si dice solo il fatto: nessun
      // verdetto è mai arrivato, punto. La gemella quella frase non la scrive.
      else if (statoLeggibile(fb) && MR.schedaDiStato(fb, opzSezioni()) === 'inbox') {
        opinionHtml = '<em>Filo non ha ancora un parere su questo feedback (giudici non attivi).</em>';
      } else {
        opinionHtml = '<em>I giudici non hanno mai valutato questo feedback.</em>';
      }
    }
    appendBubble('model', 'Filo', opinionHtml);

    // LA DECISIONE dell'owner in revisione, col commento se c'è: senza, una conferma non
    // commentata non lascia traccia. I campi viaggiano cifrati: senza chiave si tace.
    const decisione = MR.valueUnreadable(fb.reviewDecision) ? '' : String(fb.reviewDecision || '').trim();
    const commento = MR.valueUnreadable(fb.reviewComment) ? '' : String(fb.reviewComment || '').trim();
    const DECISION_TEXT = {
      accepted: 'Approvata: rimessa in coda di lavorazione.',
      rejected: 'Blocco confermato.',
    };
    if (DECISION_TEXT[decisione] || commento) {
      const when = (fb.reviewedAt && !MR.valueUnreadable(fb.reviewedAt)) ? ` — ${formatDate(fb.reviewedAt)}` : '';
      const corpo = [DECISION_TEXT[decisione] || '', commento].filter(Boolean).map(esc).join('\n');
      appendBubble('user', `Tu (revisione${when})`, corpo);
    }

    // Il resto del documento sta arrivando (l'elenco è una proiezione): finché
    // non c'è, la conversazione non si dichiara vuota — direbbe il falso
    // proprio su un feedback lavorato.
    // La lettura del resto non è tornata. Lo si dice e si offre di riprovare,
    // che sia una conversazione mai arrivata o una copia rimasta indietro: in
    // tutti e due i casi quello che si vede non è quello che c'è sul server.
    function appendRiprovaDettaglio() {
      const vecchia = !FB.soloLista(fb);
      appendBubble('model', 'Filo', `<em>${fb._dettaglioMancato === 'sparito'
        ? 'Il resto di questa segnalazione non è arrivato: sul server non c&#39;è più.'
        : (vecchia
          ? 'Questa conversazione è quella di prima: l&#39;aggiornamento non è arrivato, controlla la connessione.'
          : 'Il resto di questa segnalazione non è arrivato: controlla la connessione.')}</em>`);
      const riga = document.createElement('div');
      riga.className = 'mg-actions-row';
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'sn-btn sn-btn-secondary';
      btn.id = 'mgRiprovaDettaglio';
      btn.textContent = '↻ Riprova';
      btn.addEventListener('click', () => riprovaDettaglio(fb._id, btn));
      riga.appendChild(btn);
      mgThread.appendChild(riga);
    }

    if (FB.soloLista(fb)) {
      // Senza questo il pannello restava su «Caricamento…» a tempo
      // indeterminato: è la stessa cura della gemella, che dice e offre Riprova.
      if (fb._dettaglioMancato) appendRiprovaDettaglio();
      else appendBubble('model', 'Filo', '<em>Caricamento della conversazione…</em>');
      appendFraseBubble(fb);
      return;
    }

    // Turni della lavorazione: le note contengono i report delle istanze che
    // hanno implementato, gli esiti del controllo funzionalità e le risposte
    // dell'owner ai chiarimenti, in ordine. Il parser condiviso li separa.
    const notes = String(fb.notes || '');
    // Report illeggibile su questo computer: al posto del blob si dice perché.
    if (TH && TH.reportUnreadable && TH.reportUnreadable(notes)) {
      appendBubble('model', 'Filo', esc('Il report della lavorazione è cifrato e questo computer non ha la chiave privata per leggerlo.'));
      appendFraseBubble(fb);
      if (fb._dettaglioMancato) appendRiprovaDettaglio();
      return;
    }
    if (!TH) {
      // Fallback senza parser: mostra il blob intero come un turno unico.
      if (notes.trim()) appendBubble('model', 'Filo (lavorazione)', esc(notes));
      appendFraseBubble(fb);
      if (fb._dettaglioMancato) appendRiprovaDettaglio();
      return;
    }
    if (noteAperte.id !== fb._id) noteAperte = { id: fb._id, chiavi: new Set() };
    const turni = TH.splitNotes(notes);
    const bolle = [];
    turni.forEach((seg, i) => {
      const when = seg.ts ? ` — ${seg.ts}` : '';
      const who = seg.role === 'user' ? `Tu${when}` : `Filo (lavorazione${when})`;
      const corpo = seg.role === 'user' ? esc(seg.body) : LIVELLI.markdownHtml(seg.body);
      const b = appendBubble(seg.role === 'user' ? 'user' : 'model', who, corpo, seg.attachments);
      if (seg.role !== 'user') LIVELLI.collegaNumeri(b.querySelector('.mg-bubble-body') || b, fb._id);
      bolle.push(b);
      const chiave = `${i}:${seg.body.length}`;
      // L'ultima nota è quella che si legge: resta aperta, e resta aperta anche quando un turno nuovo
      // arriva mentre la si legge (niente che si richiude da solo).
      if (i === turni.length - 1) noteAperte.chiavi.add(chiave);
      else if (righeStimate(seg.body) > NOTA_RIGHE_MAX) ripiegaNota(b, chiave);
    });
    segnaFiduciaNote(fb, notes, bolle);
    appendFraseBubble(fb);
    // La copia che si sta leggendo è rimasta indietro e il tentativo di
    // rileggerla non è tornato: si dice in coda alla conversazione, dove
    // l'owner sta già guardando.
    if (fb._dettaglioMancato) appendRiprovaDettaglio();
  }

  // Le impronte si calcolano dopo il disegno; una bolla che un ridisegno ha già tolto non si segna.
  function segnaFiduciaNote(fb, notes, bolle) {
    window.SN_FEEDBACK_THREAD.fiduciaDelleNote(notes, fb[window.SN_FEEDBACK_THREAD.CAMPO_NOTE_FIDATE]).then((turni) => {
      turni.forEach((t, i) => {
        const who = bolle[i] && bolle[i].isConnected ? bolle[i].querySelector('.mg-bubble-who') : null;
        if (who) who.insertAdjacentHTML('beforeend', fiduciaSegnoHtml(null, MR.segnoFiduciaNota(t.fidata)));
      });
    }).catch(() => {});
  }

  // La riga che leggerà chi ha segnalato è l'ULTIMO turno: l'unica cosa che il mittente vede
  // alla chiusura, in chiaro anche quando il resto non si legge.
  function appendFraseBubble(fb) {
    const frase = String((fb && fb.userNote) || '').trim();
    if (!frase) return;
    appendBubble('model', 'Filo (per chi ha segnalato)', esc(frase));
  }

  // Pannello laterale
  function openSidebar(title, html) {
    mittenteAperto = null;
    mgSideEmpty.hidden = true;
    mgSide.hidden = false;
    mgSideTitle.textContent = title;
    mgSideBody.innerHTML = html;
  }

  function closeSidebar() {
    mittenteAperto = null;
    mgSide.hidden = true;
    mgSideEmpty.hidden = false;
    mgSideTitle.textContent = '';
    mgSideBody.innerHTML = '';
    livelloAperto = null;
    giudiceAperto = null;
    if (mgForme) mgForme.querySelectorAll('.mg-forma--scelta')
      .forEach((el) => el.classList.remove('mg-forma--scelta'));
    if (mgClasse) mgClasse.classList.remove('mg-classe--scelta');
  }

  // Segna quale forma guarda il pannello: con cinque forme in fila non si saprebbe più quale si
  // era premuta.
  function segnaForma(key) {
    livelloAperto = key || null;
    if (mgClasse) mgClasse.classList.toggle('mg-classe--scelta', livelloAperto === 'consegna');
    if (!mgForme) return;
    mgForme.querySelectorAll('.mg-forma').forEach((el) => {
      el.classList.toggle('mg-forma--scelta', el.dataset.livello === livelloAperto);
    });
  }

  // Toast discreto in basso a destra: l'esito di un'azione deve arrivare anche
  // se nel frattempo l'owner ha chiuso il pannello o cambiato scheda.
  // Tempi in avvisiTempo.js: in scala con le Preferenze, fermi col puntatore sopra.
  const mgToastTempi = window.SN_AVVISI.orologio();
  let mgToastTempo = null;
  function nascondiToast(el) {
    if (mgToastTempo) mgToastTempo.annulla();
    mgToastTempo = null;
    el.classList.remove('show');
    mgToastTempi.lascia(el);
  }
  // `azione` ({ testo, fai }): un tasto nell'avviso, come «Annulla» dopo uno spostamento di posto (#3114).
  function toast(text, kind, ms, azione) {
    let el = document.getElementById('mgToast');
    if (!el) {
      el = document.createElement('div');
      el.id = 'mgToast';
      el.className = 'mg-toast';
      el.setAttribute('role', 'status');
      el.addEventListener('click', () => {
        const sel = document.getSelection();
        if (sel && !sel.isCollapsed && el.contains(sel.anchorNode)) return;
        nascondiToast(el);
      });
      mgToastTempi.segui(el);
      window.SN_AVVISI.chiudibile(el, () => nascondiToast(el));
      document.body.appendChild(el);
    }
    el.textContent = String(text || '');
    el.dataset.kind = kind || '';
    if (kind === 'err') globalThis.SN_MOTO.errore();
    if (azione && typeof azione.fai === 'function') {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'sn-btn mg-toast-azione';
      b.textContent = String(azione.testo || 'Annulla');
      b.addEventListener('click', (e) => { e.stopPropagation(); nascondiToast(el); azione.fai(); });
      el.appendChild(b);
    }
    void el.offsetWidth;
    el.classList.add('show');
    if (mgToastTempo) mgToastTempo.annulla();
    // Le frasi degli esiti sono lunghe: quattro secondi e mezzo per leggerle,
    // di più quando chi chiama ne mette insieme più d'una.
    mgToastTempo = mgToastTempi.avvia(window.SN_AVVISI.durata(Math.max(4500, Number(ms) || 0), { testo: el.textContent }), () => nascondiToast(el));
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

  async function loadData() {
    // Una ricarica (Ri-valuta, riprova) lascia lista e dettaglio dove sono finché arrivano i dati nuovi (#1332).
    const ricarica = dataLoaded && !loadFailed;
    if (!ricarica) {
      mgListLoading.textContent = 'Caricamento…';
      mgListLoading.hidden = false;
      mgList.hidden = true;
      mgListEmpty.hidden = true;
    }

    // DB3: la versione in esecuzione è per definizione l'ultima rilasciata (l'owner gira una
    // build pubblicata). Si legge dal recap aggiornamento, che il main calcola.
    if (!releasedVersion) {
      try {
        const r = await sendToMain({ type: 'get_update_recap' });
        if (r && r.current) releasedVersion = r.current;
      } catch (_) { /* gate inattivo: senza versione, done→Risolti come prima */ }
    }
    if (testDataInjected) return;

    try {
      // TUTTI i feedback, a pagine, solo i campi della lista (#676): un
      // feedback vecchio che torna nei Ricevuti deve esserci. La prima lettura
      // parte all'apertura (init) e qui la si aspetta soltanto.
      const pending = firstListPromise;
      firstListPromise = null;
      const letti = await (pending || leggiTutti());
      const fresh = letti.rows;
      if (!testDataInjected) caricoIncompleto = !letti.complete;
      // Nel frattempo uno spec ha iniettato dati finti? Quelli vincono: la
      // lista vera arrivata dopo non li sovrascrive (era una gara persa a caso,
      // e più il caricamento è veloce più spesso la si perdeva).
      if (testDataInjected) return;
      allFeedbacks = ricarica ? LIVE.ricarica(allFeedbacks, fresh) : fresh;
      dataLoaded = true;
      caricaLocali();
      loadFailed = false;
    } catch (err) {
      if (testDataInjected) return;
      // Una ricarica non riuscita lascia quello che c'era, e lo dice.
      if (ricarica) {
        console.error('[manage] ricarica non riuscita:', err);
        setManageMsg('Lista non ricaricata: resta quella di prima, si riallinea da sola al prossimo giro.', 'err');
        return;
      }
      // Il guasto va RICORDATO, non scritto una volta sola: il primo click su una scheda rirende
      // il riquadro, e senza il flag ci scriverebbe «Nessun feedback» al posto di un guasto.
      loadFailed = true;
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
    if (!selectedId || closeDetailIfGone()) return;
    ridisegnaRispettandoLaBozza(selectedId);
  }

  // Indice per mittente (il pannello laterale lo usa). Si rifà a ogni
  // caricamento e a ogni giro di aggiornamento.
  // Chiave del mittente = la stessa del server: chi copia il clientId dell'owner senza prova sta in un gruppo suo.
  function chiaveServerMittente(fb) {
    return (MR.effectiveClientId ? MR.effectiveClientId(fb) : String((fb && fb.clientId) || '')) || '__anon__';
  }
  // Il pannello tiene a parte anche ciò che Filo manda con la prova dell'owner, non con gli estranei dello stesso
  // nome (#953). Il prefisso è su ogni chiave: nessun clientId scelto apposta entra in quel gruppo.
  function senderKeyOf(fb) {
    const perOwner = authorKindOf(fb) === 'filo' && !!(TH && TH.filoPerConto) && TH.filoPerConto(fb || {}) === 'owner';
    return (perOwner ? 'owner|' : 'm|') + chiaveServerMittente(fb);
  }
  function mittenteDaChiave(key) {
    const s = String(key || '');
    return s.slice(s.indexOf('|') + 1);
  }
  function reindexByClient() {
    allByClient = {};
    for (const fb of allFeedbacks) {
      const c = senderKeyOf(fb);
      if (!allByClient[c]) allByClient[c] = [];
      allByClient[c].push(fb);
    }
  }

  // ── Aggiornamento continuo ────────────────────────────────────────────────
  // Solo mentre qualcuno guarda: patterns/dati-che-cambiano-altrove-cloud-si-chiede-la-versione.md. Il giro
  // della pagina sta in SN_FEEDBACK_LIVE_PAGINA; qui solo gli agganci.
  const LIVE = window.SN_FEEDBACK_LIVE;
  // Sorgenti sostituibili dagli spec (che non hanno Firestore); `giro` lo mette il modulo (il main).
  const liveSources = {
    // Il giro dal vivo rilegge le RIGHE: stessa proiezione del caricamento.
    getMany: (ids) => FB.getMany(ids, { fields: FB.CAMPI_LISTA, timeoutMs: 20000 }),
    // Il documento intero, per il feedback che l'owner ha aperto. Col tempo
    // massimo: una richiesta appesa terrebbe il pannello su «Caricamento…» e
    // dietro di sé tutti i tasti che scrivono sulla conversazione.
    getDettagli: (ids) => FB.getMany(ids, { timeoutMs: 20000 }),
    leggiTutti: () => FB.listAllPaged({ fields: FB.CAMPI_LISTA, lista: true }),
  };
  const live = window.SN_FEEDBACK_LIVE_PAGINA.crea({
    nome: 'manage',
    invia: sendToMain,
    sorgenti: liveSources,
    pronta: () => dataLoaded,
    carica: () => loadData(),
    righe: () => allFeedbacks,
    sostituisci: (lista) => { allFeedbacks = lista; reindexByClient(); domandeRileggonoLista(); },
    decifra: () => isAdmin,
    sezioneDi: (fb) => sezioneDi(fb),
    ridisegna: ({ ids, righe, removed }) => {
      rerenderAfterLive(ids);
      STATISTICHE.fsSegueLive(righe, removed).catch(() => {});
      caricaLocali();
    },
    senzaNovita: ({ giro }) => {
      // L'indice dei locali cambia senza che cambi una scheda: si rilegge a ogni giro.
      caricaLocali();
      // Niente di nuovo, ma una scheda sparita in un giro precedente (tenuta
      // aperta per una bozza) può chiudersi ora che la bozza non c'è più.
      closeDetailIfGone();
      // Il registro delle routine può essere cresciuto lo stesso: le
      // statistiche seguono anche questo giro (feedback #496).
      if (giro && live.inVista()) STATISTICHE.fsSegueLive([], []).catch(() => {});
    },
    rileggiFusioni: () => { if (isAdmin) FUSIONI.loadMergeApprovals(null, { dalGiro: true }); },
    avvisi: (testo) => segnaAvvisoGiro(testo),
    segno: () => { aggiornaSegnoFerma(); domandeDalVivo(); },
    quandoInVista: () => domandeDalVivo(),
  });

  // Anche le domande cambiano sul server: col ritmo del giro dal vivo, e solo in vista, se ne rileggono le cambiate.
  // Senza, contatore e segno di una bloccante restavano quelli dell'apertura.
  let domandePollMs = (window.SN_FEEDBACK_LIVE && window.SN_FEEDBACK_LIVE.POLL_MS) || 60000;
  let domandeChiesteAt = Date.now();
  function domandeDalVivo() {
    if (!DOMANDE || !live.acceso() || !live.inVista()) return;
    const s = DOMANDE.stato();
    if (s.nonDisponibile || s.soloOwner || Date.now() - domandeChiesteAt < domandePollMs) return;
    domandeChiesteAt = Date.now();
    DOMANDE.carica();
  }
  // Arrivate in una sezione mentre la pagina era aperta: con un ordinamento a
  // scelta possono finire a metà lista, e senza un segno l'arrivo non si vede.
  const arrivate = live.arrivate;
  const refreshFromRemote = (opts) => live.giro(opts);
  const startLive = () => live.start();
  const stopLive = () => live.stop();
  const aggiornaSeguiti = () => live.aggiornaSeguiti();

  // Un originale assorbito in un pacchetto non sta in nessuna scheda (#2270): si apre dove si è.
  function sezioneDi(fb) {
    if (!sezioniAttendibili() || !statoLeggibile(fb) || MR.assorbito(fb, allFeedbacks)) return null;
    return MR.manageTabFor(fb, opzSezioni());
  }

  function segnaArrivi(prima, fresh) {
    live.segnaArrivi(prima, fresh);
  }

  // «Ferma» si dice solo a chi guarda, e solo dopo più giri mancati.
  function aggiornaSegnoFerma() {
    if (!mgListHead) return;
    const ferma = live.ferma();
    mgListHead.classList.toggle('mg-list-head--ferma', ferma);
    scriviTitoloTesta(ferma
      ? `Lista ferma alle ${formatDateTime(new Date(live.okAt()).toISOString())}: il server non risponde, riprovo da solo.`
      : '');
  }

  // L'owner sta scrivendo nel pannello? Allora non si ridisegna sotto le sue dita: i dati si
  // fondono lo stesso e il pannello si aggiorna al giro dopo.
  function detailBeingEdited() {
    if (!mgDetail) return false;
    const el = document.activeElement;
    if (el && mgDetail.contains(el)) {
      const tag = String(el.tagName || '').toLowerCase();
      if (tag === 'textarea' || tag === 'input' || tag === 'select' || el.isContentEditable) return true;
    }
    // Una bozza lasciata in una casella vale quanto il cursore dentro: ridisegnare la butterebbe
    // via.
    for (const box of mgDetail.querySelectorAll('textarea')) {
      if (!box.hidden && box.offsetParent !== null && String(box.value || '').trim()) return true;
    }
    // La riga della frase parte già piena col valore salvato: è una bozza solo se differisce.
    // Vale anche a sezione CHIUSA, o un ridisegno cancellerebbe quello che l'owner ha scritto.
    if (mgUserNote && mgUserNoteText) {
      if (String(mgUserNoteText.value || '') !== String(mgUserNoteText.dataset.saved || '')) return true;
    }
    // La risposta scritta nel pannello del rombo (#1033) sta fuori dal dettaglio, ma è sua.
    const rispostaLaterale = document.getElementById('mgSideRispostaText');
    if (rispostaLaterale && (el === rispostaLaterale || String(rispostaLaterale.value || '').trim())) return true;
    // Una conferma del segno aperta (#922): ridisegnare la chiuderebbe mentre l'owner la legge.
    if (mgSegnoConferma && !mgSegnoConferma.hidden && mgSegnoConferma.offsetParent !== null) return true;
    if (document.querySelector('#mgSideSegno .mg-segno-conferma:not([hidden])')) return true;
    return false;
  }

  // ── Un ridisegno non porta via quello che l'owner sta scrivendo ──────────
  //
  // Ridisegnare il pannello RIEMPIE le sue caselle col feedback: motivo della
  // riapertura, risposta al chiarimento, commento della revisione, frase per
  // chi ha segnalato. Su una bozza in corso vuol dire cancellarla, e la
  // scrittura che parte dopo legge la casella ormai vuota: la segnalazione si
  // riapre senza il motivo, e nessun errore lo dice. Quindi un ridisegno
  // aspetta che la bozza non ci sia più, e allora riparte — senza il rinvio
  // resterebbe in eterno sulla riga «Caricamento della conversazione…».
  let ridisegnoRimandato = null;
  function ridisegnaRispettandoLaBozza(id) {
    if (selectedId !== id) { ridisegnoRimandato = null; return; }
    if (detailBeingEdited()) { ridisegnoRimandato = id; return; }
    ridisegnoRimandato = null;
    openDetail(id, { ridisegno: true });
  }
  function riprendiRidisegnoRimandato() {
    if (ridisegnoRimandato === null) return;
    ridisegnaRispettandoLaBozza(ridisegnoRimandato);
  }
  {
    // `focusout` arriva mentre il fuoco è ancora sul campo che lo perde: il
    // rinvio di un giro fa trovare a detailBeingEdited() la situazione vera.
    // Anche il pannello: la risposta alle domande si scrive lì.
    const piuTardi = () => setTimeout(riprendiRidisegnoRimandato, 0);
    for (const el of [mgDetail, mgSide]) {
      if (!el) continue;
      el.addEventListener('input', piuTardi);
      el.addEventListener('focusout', piuTardi);
    }
  }

  // La scheda aperta non è più in pagina: il pannello non può mostrare un
  // feedback che non c'è. Si chiude (senza toccare una bozza in corso: quella
  // resta finché l'owner non la svuota, e al giro dopo si chiude).
  function closeDetailIfGone() {
    if (!selectedId || allFeedbacks.some((f) => f._id === selectedId)) return false;
    if (detailBeingEdited()) return true;
    selectedId = null;
    mgDetail.hidden = true;
    mgDetailEmpty.hidden = false;
    return true;
  }

  const puntatoreLista = window.SN_FEEDBACK_LIVE_PAGINA.seguiPuntatore(mgList, { quandoLibera: () => riprendiLista() });
  function listaOccupata() {
    return puntatoreLista.occupata();
  }
  let listaIndietro = false;
  function rimandaLista() {
    listaIndietro = true;
    puntatoreLista.rimanda();
  }
  // Il puntatore che esce dalla lista chiama qui ogni volta: senza niente in sospeso non c'è niente da ridisegnare.
  function riprendiLista() {
    if (!dataLoaded || searchMode || !listaIndietro) return;
    if (listaOccupata()) { rimandaLista(); return; }
    puntatoreLista.annulla();
    ridisegnaListaAlSuoPosto();
  }
  function listaCheScorre() {
    return [mgList, mgList && mgList.parentElement]
      .find((el) => el && el.scrollHeight > el.clientHeight) || null;
  }
  function ridisegnaListaAlSuoPosto() {
    if (!mgList) { renderList(); return; }
    window.SN_FEEDBACK_LIVE_PAGINA.alSuoPosto({ lista: mgList, voci: '.mg-item', scorre: listaCheScorre }, () => {
      scrollDelGiroAt = Date.now();
      renderList();
    });
  }

  // I ridisegni che nessuno ha chiesto con un gesto (giro dal vivo, fusioni, attese, fila) si sommano in uno solo al
  // frame dopo (#3413). Fuori vista i frame non arrivano: il timer fa da rete. Un disegno intero li assorbe.
  let ridisegnoInArrivo = null;
  function annullaRidisegno() {
    listaIndietro = false;
    if (!ridisegnoInArrivo) return;
    cancelAnimationFrame(ridisegnoInArrivo.frame);
    clearTimeout(ridisegnoInArrivo.timer);
    ridisegnoInArrivo = null;
  }
  function ridisegnaListaPresto() {
    if (ridisegnoInArrivo || searchMode) return;
    const via = () => { annullaRidisegno(); if (dataLoaded && !searchMode) ridisegnaListaAlSuoPosto(); };
    ridisegnoInArrivo = { via, frame: requestAnimationFrame(via), timer: setTimeout(via, 80) };
  }
  function ridisegnaSeInArrivo() {
    if (ridisegnoInArrivo) ridisegnoInArrivo.via();
  }

  // Ridisegna la lista senza perdere lo scorrimento né la selezione. In
  // ricerca la lista mostra i risultati: quelli restano, i dati sotto sono
  // comunque aggiornati (il dettaglio li legge da lì).
  // Ritorna true se il DETTAGLIO è stato ridisegnato davvero: serve ai test per
  // distinguere "trattenuto da una bozza in corso" da "non c'era niente da
  // ridisegnare". I chiamanti veri il valore lo ignorano.
  function rerenderAfterLive(touched) {
    if (!dataLoaded) return false;
    // Una riga cambiata altrove può aver cambiato la fila: i posti si rileggono (#3114).
    if (FILA && isAdmin && FILA.attiva() && touched && touched.size) FILA.chiedi({ forza: true });
    if (!searchMode) {
      if (listaOccupata()) rimandaLista();
      else ridisegnaListaPresto();
    }
    if (!selectedId || closeDetailIfGone()) return false;
    if (touched.has(selectedId) && !detailBeingEdited()) {
      // Ridisegno, non una nuova apertura: la sezione della frase resta come l'ha lasciata l'owner.
      openDetail(selectedId, { ridisegno: true });
      return true;
    }
    return false;
  }

  // ── Il giro dei cambiati (#676) ───────────────────────────────────────────
  // Vive nel main, uno per tutte le pagine iscritte: regola in
  // patterns/chi-guarda-in-continuo-chiede-cosa-e-cambiato.md.

  // Avvisi del giro (freno sulle pagine, tetto dei seguiti, registro
  // illeggibile): si dicono sull'intestazione della lista, non si tacciono.
  function segnaAvvisoGiro(testo) {
    avvisoGiro = testo || '';
    if (!mgListHead) return;
    mgListHead.classList.toggle('mg-list-head--avviso', !!avvisoGiro);
    aggiornaSegnoFerma();
  }

  // Chi la pagina chiede al giro di seguire con l'ora vera di Firestore (la regola sta nel modulo).
  function idsDaSeguire() {
    return live.seguiti();
  }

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
      caricoIncompleto = !!(opts && opts.incompleto);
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
    setLiveTiming(t) { live.tempi(t); if (t && t.pollMs) domandePollMs = t.pollMs; },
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
    disegni: () => disegni,
    finisciRighe: () => RIGHE.finisci(),
    // Dopo `setData` il canale resta chiuso, o il giro vero rimpiazzerebbe i
    // dati finti. Uno spec che vuole provare il giro INTERO (main → pagina)
    // lo riapre da qui, coi dati finti già in pagina.
    resumeLive() { live.riprendi(); },
    avvisoGiro() { return avvisoGiro; },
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
    setSortMode(mode) { if (SORT_MODES[mode]) { sortMode = mode; reflectSortBtn(); renderList(); } },
    getSortMode() { return sortMode; },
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
    get caricoIncompleto() { return caricoIncompleto; },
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
  window.__mgTest.renderWorkerLog = (entries) => { renderWorkerLog(entries); logLoaded = true; };
  window.__mgTest.loadWorkerLog = loadWorkerLog;
  window.__mgTest.renderChannelLog = renderChannelLog;
  // Rilettura via IPC dopo lo stub (in test non c'è né sessione proprietario né server).
  window.__mgTest.loadMergeApprovals = async (...a) => { const r = await FUSIONI.loadMergeApprovals(...a); ridisegnaSeInArrivo(); return r; };
  // Quale forma è aperta e quali richieste di fusione la pagina ha in mano (per gli spec).
  window.__mgTest.openSidebarLivello = LIVELLI.openSidebarLivello;
  window.__mgTest.livelloAperto = () => livelloAperto;
  window.__mgTest.getFusioni = () => FUSIONI.fusioni;

  // Icone iniettate da JS così restano nel tema di Filo (SVG outline, currentColor) invece di un
  // glifo emoji.
  function injectSearchIcons() {
    const ICONS = window.SN_ICONS;
    if (!ICONS || !ICONS.search) return;
    if (mgSearchToggle) mgSearchToggle.innerHTML = ICONS.search(18);
    if (mgSearchIco)    mgSearchIco.innerHTML = ICONS.search(16);
  }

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
