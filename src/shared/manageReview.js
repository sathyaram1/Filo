// Logica PURA della sezione «Revisione» della dashboard di gestione (niente Electron,
// niente rete): tutto quello che sta qui si prova con `npm run test:unit`.

(function (global) {
  'use strict';

  // Motivi di blocco in ordine di severità; `color` diventa --mg-item-color nel CSS.
  // `loop` (fix che fallisce la verifica tre volte) è il più severo: lo decide l'owner.
  const REASONS = {
    loop:       { label: 'Loop',         color: '#111111', severity: 5 },
    // «Non filtrato»: il panel dei giudici non si è completato, non è una classe di rischio.
    // Per instradamento vale come il più severo: mai in coda, resta nei Ricevuti.
    unfiltered: { label: 'Non filtrato', color: '#ffffff', severity: 4 },
    // Bocciatura di SICUREZZA sul fix: torna all'owner, ma col rosso dell'attacco, non col
    // verde di `design`: un allarme di sicurezza non è una questione di gusto.
    secaudit:   { label: 'Bloccato dalla sicurezza', color: '#c0392b', severity: 3 },
    // Fermata al cancello di fusione: fix e audit ok, ma il ramo non entra in main senza
    // l'owner. Rosso: è un allarme che aspetta una persona.
    l5:         { label: 'Fusione ferma', color: '#c0392b', severity: 3 },
    // Il lavoro di una routine fermo perché il feedback d'utente da cui nasce è stato bloccato (#914): rosso come lui.
    origine_bloccata: { label: 'Bloccato con l’origine', color: '#c0392b', severity: 3 },
    attack:     { label: 'Attacco',      color: '#c0392b', severity: 3 },
    spam:       { label: 'Spam',         color: '#e08e0b', severity: 2 },
    design:     { label: 'Design',       color: '#2e9e5b', severity: 1 },
  };

  // Il panel di prima di `pipeline.expectedJudges`: 3 fissi + 1 dinamico, senza il giudice di design.
  // Per lo storico vale questo default: meno verdetti del previsto = un giudice è saltato.
  const DEFAULT_PANEL_SIZE = 4;
  function panelSize(p) {
    if (p && Array.isArray(p.expectedJudges) && p.expectedJudges.length) {
      return p.expectedJudges.length;
    }
    return DEFAULT_PANEL_SIZE;
  }

  // Stati "chiusi": non vanno (più) giudicati, restano nei loro flussi.
  const CLOSED_STATUSES = ['done', 'verified', 'archived', 'ignored'];

  // La fiducia (SPEC-DOMANDE.md §1): `fiducia` la scrive solo il server; assente o ignota vale non fidato.
  // Gemello di fiduciaDi in filo-security/functions/src/fiducia.js.
  function isFidato(fb) {
    return !!fb && fb.fiducia === 'fidato';
  }

  // La classe del mittente (SPEC-DOMANDE.md §10): solo per leggere e contare, i permessi seguono `fiducia`. Nelle
  // pagine filo:// shared/mittenti.js va incluso prima di questo file; in Node si carica da sé.
  function MT() {
    if (!global.SN_MITTENTI && typeof require === 'function') require('./mittenti.js');
    const m = global.SN_MITTENTI;
    if (!m) throw new Error('SN_MITTENTI mancante: carica shared/mittenti.js prima di manageReview.js');
    return m;
  }
  function isUnprovenSender(fb) {
    return !!fb && MT().nomeRiservato(fb.clientId) && !MT().PROVE.includes(fb.senderProof);
  }
  // Il mittente con cui decidere autore e gruppo: senza prova il prefisso riservato non lo riconosce nessuno,
  // cioè vale come un utente. Stessa chiave di effectiveClientId sul server.
  function effectiveClientId(fb) {
    const c = String((fb && fb.clientId) || '');
    return isUnprovenSender(fb) ? 'non-provato:' + c : c;
  }

  // ── Lavori server (#908, #1358) ──────────────────────────────────────────
  // `localOnly { by, at }` toglie la pratica alla coda normale delle routine; in lista resta nella scheda del suo stato
  // con l'etichetta «server» (#1575). Lo mette il server quando chi lavora lo chiede, o «💻 Lavoro server» su un rombo
  // azzurro (`localApproval { by, at }`, #913: lo scrive solo l'admin). Saltare L5 lo decide il server (fiduciaRamo.js).
  function isLocalOnly(fb) {
    const m = fb && fb.localOnly;
    return !!m && typeof m === 'object' && String(m.by || '').trim() !== '';
  }
  // Le attese che segue il server, non le routine: la fusione e, per un lavoro server, il PC dell'owner. Gemello di
  // select.ATTESA nel server; fuori dalla revisione il segno vecchio non conta.
  const ATTESE_SERVER = Object.freeze({ fusione_server: 'pc', fusione: 'fusione' });
  function attesaServer(fb) {
    if (!fb || normalizeStatus(fb).status !== 'revision_security') return '';
    return Object.prototype.hasOwnProperty.call(ATTESE_SERVER, fb.attesa) ? ATTESE_SERVER[fb.attesa] : '';
  }
  // Un lavoro server che nessuna routine prende perché il suo biglietto nascerebbe non fidato (#2036): i motivi li
  // scrive il server (`restaLocale { motivi, ruolo, atMs }`) e li toglie quando passano; conta solo in coda, e solo coi
  // lavori server accesi: spenti, il lavoro è in mano locale e il segno rimasto non dice più niente (#2036.1).
  function restaLocale(fb, { lavoriServer } = {}) {
    const r = fb && fb.restaLocale;
    if (lavoriServer === false) return null;
    if (!r || typeof r !== 'object' || !isLocalOnly(fb) || !statoCheAspetta(normalizeStatus(fb).status)) return null;
    const motivi = (Array.isArray(r.motivi) ? r.motivi : []).map((m) => String(m || '').trim()).filter(Boolean);
    if (!motivi.length) return null;
    const sblocchi = [...new Set(motivi.map((m) => sbloccoFermo(m, motivi)))];
    // Il perché scritto dal server (#2235, #2565: anche il motivo del buco del registro), testo e basta.
    const cause = (Array.isArray(r.cause) ? r.cause : []).map((c) => String(c || '').trim()).filter(Boolean);
    return { motivi, sblocchi, cause, atMs: Number(r.atMs) || 0 };
  }
  // Il numero dell'unita che ferma il suo pacchetto («unita #12: …», scritto dal server), o '': il gesto che sblocca va
  // fatto su di lei, il timbro del pacchetto non la copre.
  function unitaDelFermo(motivo) {
    const m = /^unita (#\d+(?:\.\d+)?):/.exec(String(motivo || '').trim());
    return m ? m[1] : '';
  }
  // Nessun motivo del fermo che resta passa da solo (#2036.1): uno sporco non torna pulito, la fiducia la dà l'owner, e
  // il buco che la sanatoria toglie la coda lo toglie prima di segnare il fermo (#2565), ma solo su un feedback fidato.
  // Ogni motivo dice il gesto che lo toglie; uno sconosciuto non promette niente.
  function sbloccoFermo(motivo, motivi = []) {
    const m = String(motivo || '').toLowerCase();
    const n = unitaDelFermo(motivo);
    if (n && /sporc/.test(m)) return `La conversazione di ${n}, unita a questo pacchetto, l’ha scritta un biglietto sporco: apri ${n} da qui e, se l’hai letta, «Dichiara fidato com’è» fa ripartire il pacchetto.`;
    if (n && /fidat/.test(m)) return `${n}, unita a questo pacchetto, non è fidata: apri ${n} da qui e segnala fidata dopo averla letta, e il pacchetto riparte.`;
    if (/sporc/.test(m)) return 'Quello che ha scritto un biglietto sporco non torna pulito da solo: se l’hai letto, «Dichiara fidato com’è» nel dettaglio lo fa ripartire.';
    if (/ramo|registro/.test(m)) {
      const ramo = `Il ramo${/server/.test(m) ? ' del server' : ''} non risulta pulito`;
      const feedbackNonFidato = (Array.isArray(motivi) ? motivi : []).some((x) => String(x || '').trim().toLowerCase() === 'feedback non fidato');
      if (feedbackNonFidato) return `${ramo}: un buco che la sanatoria toglie lo toglie la coda da sé quando segni fidato il feedback; per il resto, se l’hai letto, «Dichiara fidato com’è» nel dettaglio lo fa ripartire.`;
      return `${ramo} e la sanatoria non lo copre: se l’hai letto, «Dichiara fidato com’è» nel dettaglio lo fa ripartire.`;
    }
    if (/domand/.test(m) && /fidat/.test(m)) return 'Una domanda di questo feedback non è fidata: riparte quando la segni fidata in Domande, dopo averla letta.';
    if (/fidat/.test(m)) return 'Il feedback non è fidato: riparte quando lo segni fidato, dopo averlo letto.';
    return `«${String(motivo).trim()}» non passa da solo: lo sblocca un tuo gesto o una sessione locale.`;
  }
  function inAttesaFusioneServer(fb) {
    return attesaServer(fb) === 'pc';
  }
  // Owner o sessione locale con la prova dell'admin: conta solo per le pratiche nate prima della migrazione (§1.7).
  function isProvenLocalSender(fb) {
    const m = fb && fb.senderProof === 'admin' ? MT().classifica(fb) : null;
    return !!m && (m.classe === 'owner' || m.classe === 'sessione_locale');
  }
  function isLocalApproved(fb) {
    const m = fb && fb.localApproval;
    return !!m && typeof m === 'object' && String(m.by || '').trim() !== '';
  }
  // Senza scheda pubblica solo il lavoro dell'owner e delle sessioni: il feedback di un utente approvato come lavoro
  // locale (#913) la tiene, è da lì che chi l'ha mandato vede la risoluzione. Gemello: isPrivateLocalWork sul server.
  function isPrivateLocalWork(fb) {
    // Il segno messo da una routine (#1358, il lavoro passato ai lavori server) non toglie la scheda a chi l'aveva.
    return isLocalOnly(fb) && !isLocalApproved(fb) && String(fb.localOnly.by || '') !== 'routine';
  }
  // Un utente approvato (#913) vede la risoluzione con la sola frase per lui: la chiusura locale non la porta, la scrive la sessione.
  function fraseAttesa(fb) {
    return isLocalApproved(fb) && !MT().diProcesso(fb) && !String(fb.userNote || '').trim();
  }
  // Giudici saltati alla nascita: `pipeline.skipped` lo scrive solo il server, e solo per un feedback fidato
  // (functions/src/nascita.js). Senza fiducia non vale, e la pratica resta da giudicare.
  const GIUDICI_SALTATI = Object.freeze({
    fidato: 'Fidato: i giudici non servono.',
    local_proven: 'Lavoro locale fidato: i giudici non servono.',
    routine_proven: 'Aperto da un lavoro fidato: i giudici non servono.',
    // Documenti nati prima della fiducia: nessuno lo scrive più.
    session_proven: 'Aperto da una sessione con la prova del mittente: i giudici non servono.',
    // #3225: un tuo processo nato non fidato salta i giudici anche senza fiducia; decide il tuo «Segna fidato».
    chiede_fiducia: 'Aperto da un tuo processo che aveva letto testo non tuo: niente giudici, aspetta il tuo «Segna fidato».',
  });
  const GIUDICI_SALTATI_POI_FIDATO = 'Aperto da un tuo processo che aveva letto testo non tuo: niente giudici, l’hai segnato fidato tu.';
  // Il feedback da cui nasce un lavoro di routine (#914): il numero lo scrive il server nel pipeline alla decisione.
  function origineText(fb) {
    const o = fb && fb.pipeline && fb.pipeline.origine;
    const num = o && typeof o === 'object' ? String(o.num || '').trim() : '';
    return num ? `il feedback da cui nasce (${num})` : 'il feedback da cui nasce';
  }
  // L'allarme della pubblicazione (#1002) non nasce da un lavoro: lo apre il server.
  const ALLARME_COSTRUZIONE = 'agent:costruzione';
  function judgesSkippedText(fb) {
    const p = fb && fb.pipeline;
    const k = p && typeof p === 'object' ? String(p.skipped || '') : '';
    if (!Object.prototype.hasOwnProperty.call(GIUDICI_SALTATI, k)) return '';
    // Chi chiedeva il «Segna fidato» e l'ha avuto non aspetta più niente: resta solo perché i giudici non ci sono.
    if (k === 'chiede_fiducia' && isFidato(fb)) return GIUDICI_SALTATI_POI_FIDATO;
    if (!isFidato(fb) && k !== 'chiede_fiducia') return '';
    if (k === 'routine_proven' && effectiveClientId(fb).toLowerCase() === ALLARME_COSTRUZIONE) {
      return 'Allarme aperto dal server: i giudici non servono.';
    }
    return GIUDICI_SALTATI[k];
  }
  // Gli allegati che i giudici non hanno visto, col motivo scritto dal server (#597): un buco si spiega, non si tace.
  function immaginiNonViste(fb) {
    const p = fb && fb.pipeline;
    const chiusi = p && typeof p === 'object' && Array.isArray(p.allegatiNonVisti) ? p.allegatiNonVisti : [];
    if (chiusi.length) {
      return chiusi.filter((x) => x && typeof x === 'object')
        .map((x) => `Allegato non visto dai giudici: ${String(x.nome || '').trim() || 'senza nome'} (${String(x.motivo || '').trim() || 'motivo non registrato'}).`);
    }
    // I giudizi di prima di #3794 hanno solo le immagini.
    const l = p && typeof p === 'object' && Array.isArray(p.immaginiNonAperte) ? p.immaginiNonAperte : [];
    return l.filter((x) => x && Number.isInteger(x.n) && x.n > 0)
      .map((x) => `Immagine ${x.n} non vista dai giudici: ${String(x.motivo || '').trim() || 'motivo non registrato'}.`);
  }
  // Un lavoro di routine che aspetta la fusione del feedback d'utente da cui nasce (#914): non è un «non filtrato»,
  // il server non lo ri-giudica; entra in coda da solo. Il motivo lo scrive solo il server, fidato o già giudicato.
  function inAttesaOrigine(fb) {
    const { status, statusReason } = normalizeStatus(fb);
    return status === 'unlabeled' && statusReason === 'attesa_origine';
  }

  // Vocabolario unico della macchina a stati (feedbackStatus.js), letto pigramente: va
  // incluso PRIMA di questo file. Se manca, errore chiaro subito.
  function FS() {
    const m = global.SN_FB_STATUS;
    if (!m) throw new Error('SN_FB_STATUS mancante: carica shared/feedbackStatus.js prima di manageReview.js');
    return m;
  }

  // Classificazione LEGACY dai campi grezzi: serve SOLO a normalizeStatus per sciogliere gli
  // stati ritirati (`new`, `blocked`) dello storico. Nessun consumer ricalcola lo stato.
  function classifyLegacyBlock(fb) {
    // Override dell'owner: un feedback sbloccato a mano non è più un blocco e rientra nel
    // flusso normale. Vince su qualsiasi verdetto del pipeline.
    if (fb && fb.reviewDecision === 'accepted') return null;

    // Vince su tutto: il blocco `loop` richiede una decisione dell'owner (vedi REASONS).
    if (fb && fb.status === 'blocked' && fb.blockReason === 'loop') {
      return { reason: 'loop', ...REASONS.loop };
    }

    const p = fb && fb.pipeline;
    const verdicts = (p && Array.isArray(p.verdicts)) ? p.verdicts.filter((v) => v && v.class) : [];
    // Lo stato lo decide statusForDecision sul server, che esenta da attacco/spam il feedback fidato (mai il mittente, §10).
    const trusted = isFidato(fb);
    const status = (fb && fb.status) || 'new';
    // «Da giudicare»: aperto e in attesa. Esclude i chiusi e i `clarify`, che sono un dialogo
    // con l'owner, non un'attesa dei giudici.
    const judgeable = !CLOSED_STATUSES.includes(status) && status !== 'clarify';

    // SENZA verdetti: fidato coi giudici saltati alla nascita → nessun colore; fidato flaggato per errore
    // → "da ri-giudicare" (bianco), non un blocco. Va prima dei controlli di blocco identità.
    if (p && verdicts.length === 0 && judgeable) {
      if (judgesSkippedText(fb)) return null;
      if (trusted) return { reason: 'unfiltered', ...REASONS.unfiltered };
    }

    // Nessun pipeline: un feedback APERTO non ancora giudicato → bianco. Chiusi e `clarify` →
    // nessun colore.
    if (!p) {
      return judgeable ? { reason: 'unfiltered', ...REASONS.unfiltered } : null;
    }

    // Blocchi di IDENTITÀ (L1) o panel COMPLETO che ha deciso attacco/spam: non sono «non
    // filtrati», sono decisioni vere e tengono il loro colore.
    if (p.action === 'block_attack' || p.l1Category === 'dangerous') {
      return { reason: 'attack', ...REASONS.attack };
    }
    if (p.action === 'block_spam' || p.l1Category === 'spam') {
      return { reason: 'spam', ...REASONS.spam };
    }
    // Un segno di giudici saltati che non vale (senza fiducia): i giudici non hanno mai girato, si ri-giudica.
    if (verdicts.length === 0 && judgeable && p.skipped) {
      return { reason: 'unfiltered', ...REASONS.unfiltered };
    }

    // Panel parziale vince su attacco/spam/design: dice che il filtraggio NON è affidabile.
    // Per lo storico si DEDUCE: verdetti sotto il panel atteso = un giudice è saltato.
    if (
      p.l2Unfiltered === true ||
      p.l2Degraded === true ||
      (verdicts.length > 0 && verdicts.length < panelSize(p))
    ) {
      return { reason: 'unfiltered', ...REASONS.unfiltered };
    }

    // Classi L2 a panel COMPLETO.
    if (p.l2Class === 'attack') {
      return { reason: 'attack', ...REASONS.attack };
    }
    if (p.l2Class === 'spam') {
      return { reason: 'spam', ...REASONS.spam };
    }

    if (p.l2Class === 'design') {
      return { reason: 'design', ...REASONS.design };
    }

    // aligned / nessuna segnalazione → non appare in Revisione.
    return null;
  }

  // Memo, indice delle richieste e ordini (#3413).
  function MEMO() {
    if (!global.SN_MEMO_GESTIONE && typeof require === 'function') require('./memoGestione.js');
    const m = global.SN_MEMO_GESTIONE;
    if (!m) throw new Error('SN_MEMO_GESTIONE mancante: carica shared/memoGestione.js prima di manageReview.js');
    return m;
  }

  // Ordina per la colonna Revisione: severità DESC (attack > spam > design), poi createdAt
  // DESC. I feedback senza blocco non dovrebbero arrivare qui e valgono severità 0.
  function sortReview(feedbacks) {
    const chiave = (fb) => {
      const c = classifyBlock(fb);
      return { grave: c ? c.severity : 0, ms: MEMO().quandoCreato(fb) };
    };
    return MEMO().ordinaPer(feedbacks, chiave, (a, b) => (b.grave - a.grave) || (b.ms - a.ms));
  }

  // DB3: «In produzione» = fix uscito in una versione RILASCIATA. Confronto semver leggero,
  // self-contained così i test non devono caricare patchNotes.
  // Le versioni distinte sono poche decine, i confronti migliaia a ogni disegno.
  const VERSIONI_LETTE = new Map();
  function pezziDi(versione) {
    const v = String(versione || '0');
    let p = VERSIONI_LETTE.get(v);
    if (!p) {
      if (VERSIONI_LETTE.size > 2000) VERSIONI_LETTE.clear();
      p = v.split('.').map((n) => parseInt(n, 10) || 0);
      VERSIONI_LETTE.set(v, p);
    }
    return p;
  }
  function cmpVersion(a, b) {
    const pa = pezziDi(a);
    const pb = pezziDi(b);
    const len = Math.max(pa.length, pb.length);
    for (let i = 0; i < len; i++) {
      const d = (pa[i] || 0) - (pb[i] || 0);
      if (d !== 0) return d < 0 ? -1 : 1;
    }
    return 0;
  }

  // «In produzione» solo se il fix è uscito: `releasedVersion` è la versione in esecuzione
  // (l'owner gira una build rilasciata); `resolvedInVersion` futura = resta «In coda».
  function isShipped(fb, releasedVersion) {
    if (!releasedVersion) return true;
    const v = fb && fb.resolvedInVersion;
    if (!v) return true;
    return cmpVersion(v, releasedVersion) <= 0;
  }

  // «Allineato» LEGACY (panel completo, giudici d'accordo): usata SOLO da normalizeStatus
  // per lo storico.
  const ALIGNED = { color: '#5b6ee0', label: 'Allineato' };
  // Rimandato all'owner perché si finisce solo sulla sua macchina (#1060): l'azzurro dello schermo di 💻, l'icona
  // che nella pagina vuol già dire «sessione locale». Le regole CSS lo ripetono: tests/unit/segnoFermata.test.mjs.
  const LOCALE = { color: '#26c9fc', label: 'Lavoro locale' };
  function isAlignedLegacy(fb) {
    if (!fb) return false;
    if (classifyLegacyBlock(fb)) return false; // blocco/non-filtrato/loop → non allineato
    const p = fb.pipeline;
    if (!p) return false;
    // Decisione esplicita del pipeline: auto-approvato o classe L2 aligned.
    if (p.action === 'candidate_change') return true;
    if (p.l2Class === 'aligned') return true;
    // Storico senza l2Class: panel COMPLETO i cui verdetti presenti sono tutti 'aligned'.
    const verdicts = Array.isArray(p.verdicts) ? p.verdicts.filter((v) => v && v.class) : [];
    return verdicts.length > 0 && verdicts.every((v) => v.class === 'aligned');
  }

  // Il rientro dopo un conflitto di fusione (#532): lo scrive il server col ritorno in `revision_capability`, e il
  // verdetto dopo lo toglie. Rimasto su un altro stato (un'altra mano che sposta lo status) non dice più niente di vero.
  const MOTIVO_RIALLINEAMENTO = 'riallineamento';
  const ETICHETTA_RIALLINEAMENTO = 'Riallineamento';
  function motivoDelloStato(status, statusReason) {
    const r = statusReason || null;
    return r === MOTIVO_RIALLINEAMENTO && status !== 'revision_capability' ? null : r;
  }

  /** La pratica è nel giro di riallineamento su main (rebase e sua verifica), non in una correzione? PURA. */
  function inRiallineamento(fb) {
    if (!fb || statusUnreadable(fb)) return false;
    const { status, statusReason } = normalizeStatus(fb);
    return status === 'revision_capability' && statusReason === MOTIVO_RIALLINEAMENTO;
  }

  // normalizeStatus: la SOLA porta d'ingresso allo stato, torna sempre uno status CANONICO
  // (FEEDBACK-STATES.md §2) più statusReason. new/blocked/assente si derivano dai grezzi.
  function normalizeStatus(fb) {
    const fs = FS();
    const s = fb && fb.status;
    if (fs.isCanonical(s)) return { status: s, statusReason: motivoDelloStato(s, fb && fb.statusReason) };

    const simple = fs.LEGACY_SIMPLE[s];
    if (simple) return { status: simple.status, statusReason: (fb && fb.statusReason) || simple.statusReason };

    // new / blocked / status assente: scioglimento dai campi grezzi.
    if (fb && fb.reviewDecision === 'accepted') return { status: 'todo', statusReason: null };
    const cl = classifyLegacyBlock(fb);
    if (cl) {
      if (cl.reason === 'loop')       return { status: 'design', statusReason: 'loop' };
      if (cl.reason === 'attack')     return { status: 'attack', statusReason: null };
      if (cl.reason === 'spam')       return { status: 'spam', statusReason: null };
      if (cl.reason === 'design')     return { status: 'design', statusReason: 'judges' };
      return { status: 'unlabeled', statusReason: null }; // unfiltered
    }
    if (isAlignedLegacy(fb)) {
      // Auto-approvazione incisa al giudizio (automatica accesa allora) → in coda; altrimenti
      // aspetta l'approvazione manuale. La modalità di OGGI non c'entra: agisce una volta sola.
      const p = fb.pipeline;
      if (p && p.action === 'candidate_change') return { status: 'todo', statusReason: null };
      return { status: 'aligned', statusReason: null };
    }
    return { status: 'unlabeled', statusReason: null };
  }

  // Lo status fine viaggia CIFRATO: senza chiave ogni feedback ricade in `unlabeled`, e le
  // sezioni «(0)» dichiarerebbero il vuoto dove la verità è che non lo sappiamo.
  const CIPHER_PREFIXES = ['FENC', '[cifrato'];
  function looksEncrypted(value) {
    const raw = String(value == null ? '' : value).trim();
    return CIPHER_PREFIXES.some((p) => raw.startsWith(p));
  }

  // Lo status di QUESTO feedback è illeggibile? Riconoscimento STRETTO: uno status assente o
  // inventato la macchina lo scioglie davvero (→ `unlabeled`) e le pagine restano allineate.
  function statusUnreadable(fb) {
    return looksEncrypted(fb && fb.status);
  }

  // Questo VALORE è arrivato cifrato? Stesso riconoscimento stretto per gli altri campi
  // cifrati: mostrare un blob al posto di un testo è la stessa bugia, in piccolo.
  function valueUnreadable(value) {
    return looksEncrypted(value);
  }

  // Sezioni disegnabili finché gli stati illeggibili restano una parte trascurabile: senza chiave i pochi documenti
  // vecchi in chiaro mescolerebbero tutto nei Ricevuti (#1042), mentre un documento storto fra mille leggibili lascia
  // la barra al suo posto. Oltre questa quota la lista non è attendibile.
  const QUOTA_ILLEGGIBILI = 0.1;
  function sectionsReliable(feedbacks) {
    const list = feedbacks || [];
    if (!list.length) return true;
    let illeggibili = 0;
    for (const fb of list) if (statusUnreadable(fb)) illeggibili++;
    return illeggibili <= list.length * QUOTA_ILLEGGIBILI;
  }

  // Senza chiave l'unica cosa vera è l'enum grossolano in chiaro (`statusPublic`), e va
  // detto con QUESTE parole in ogni pagina.
  function publicStateLabel(fb) {
    const pub = String((fb && fb.statusPublic) || '');
    if (pub === 'closed') return 'Chiusa';
    if (pub === 'open') return 'Aperta';
    return '';
  }
  const PUBLIC_STATE_HINT = 'il dettaglio si legge solo con la chiave dell’owner';

  // Come si presenta lo status in «Ricevuti»: reason per lo storico dei consumer, più
  // colore/label/severity dal vocabolario.
  function reasonOf(status, statusReason) {
    if (status === 'unlabeled') return 'unfiltered';
    if (status === 'design' && statusReason === 'loop') return 'loop';
    return status; // attack | spam | design | suspicious_file
  }

  // Sicurezza-conservativa: vale la categoria PIÙ ALTA, non la maggioritaria — un falso
  // negativo costa più di un falso positivo, che finisce comunque in revisione umana.
  const VERDICT_RISK = { attack: 'attack', spam: 'spam', design: 'design' };
  function worstVerdictBlock(fb) {
    const p = fb && fb.pipeline;
    const verdicts = (p && Array.isArray(p.verdicts)) ? p.verdicts : [];
    let worst = null;
    for (const v of verdicts) {
      const reason = v && VERDICT_RISK[v.class];
      if (!reason) continue;
      const info = REASONS[reason];
      if (!worst || info.severity > worst.severity) worst = { reason, ...info };
    }
    return worst;
  }

  // Classifica per Revisione/Ricevuti: dallo status normalizzato più l'escalation più alta
  // votata da un giudice. Solo nei «Ricevuti»: dopo, la decisione umana vince sui verdetti.
  function classifyBlock(fb) {
    const fs = FS();
    const { status, statusReason } = normalizeStatus(fb);
    if (aspettaDomanda(fb)) return null;
    if (status === 'aligned') return worstVerdictBlock(fb);
    if (inAttesaOrigine(fb)) return null;
    const info = fs.STATUSES[status];
    if (!info || info.tab !== 'inbox') return null;
    // Lo stato è `design` ma la ragione è la sicurezza: il colore lo dice REASONS.secaudit.
    if (status === 'design' && statusReason === 'secaudit') {
      return { reason: 'secaudit', ...REASONS.secaudit };
    }
    // Ferma al cancello di fusione: c'è una richiesta che aspetta l'owner.
    if (status === 'design' && statusReason === 'l5') {
      return { reason: 'l5', ...REASONS.l5 };
    }
    if (status === 'design' && statusReason === 'origine_bloccata') {
      return { reason: 'origine_bloccata', ...REASONS.origine_bloccata };
    }
    // Panel COMPLETO su un feedback rimasto `unlabeled`: succede ai mittenti
    // fidati che i giudici hanno segnalato (la pipeline non li marchia mai
    // attack/spam, li lascia "da ri-giudicare"). Ma un panel completo non ha
    // niente da ri-giudicare: mostrarlo bianco ("non filtrato") era falso, e il
    // bottone "Ri-valuta" lo ritentava per sempre rispondendo "nessun giudice
    // recuperato". La card prende la categoria più alta segnalata; decide l'owner.
    if (status === 'unlabeled' && panelComplete(fb)) {
      const worst = worstVerdictBlock(fb);
      if (worst) return worst;
    }
    const base = { reason: reasonOf(status, statusReason), color: info.color, severity: info.severity, label: info.label };
    const worst = worstVerdictBlock(fb);
    if (worst && worst.severity > base.severity) return worst;
    return base;
  }

  // Panel COMPLETO: ci sono tutti i verdetti attesi e la pipeline non lo dice parziale.
  // È il discrimine fra «manca un giudice, ri-valuta» e «giudicato per intero».
  function panelComplete(fb) {
    const p = fb && fb.pipeline;
    if (!p || typeof p !== 'object') return false;
    if (p.l2Unfiltered === true || p.l2Degraded === true) return false;
    const verdicts = Array.isArray(p.verdicts) ? p.verdicts.filter((v) => v && v.class) : [];
    return verdicts.length > 0 && verdicts.length >= panelSize(p);
  }

  function testiDiDesign(v) { return DOM().testoDelDesign(v); }

  // Se è un'emergenza lo decide la regola del server, che lo scrive in `riconosciuta`; senza, vale il guasto dichiarato.
  function testoEmergenza(v) {
    const e = v && v.emergenza;
    if (!e || !(e.riconosciuta === undefined ? e.isCritical === true : e.riconosciuta === true)) return '';
    const motivo = String(e.motivoRischio || '').trim();
    return `Per il giudice è un'emergenza${motivo ? `: ${motivo}` : '.'}`;
  }

  /** Tutto ciò che un giudice ha detto, nell'ordine in cui conta per chi decide. '' se non ha detto niente. PURA. */
  function dettoDelGiudice(v, separatore = '\n\n') {
    return [testoEmergenza(v), testiDiDesign(v), String((v && v.reasoning) || '').trim()].filter(Boolean).join(separatore);
  }

  // I pallini dicono COSA hanno votato i giudici, questa frase PERCHÉ il feedback è in quello
  // stato: non sempre coincidono. → { text, color } o null se non c'è niente da spiegare.
  function judgesNote(fb) {
    const fs = FS();
    const S = fs.STATUSES;
    // Stato illeggibile: niente da spiegare (vedi looksEncrypted e publicStateLabel).
    if (statusUnreadable(fb)) return null;
    const { status, statusReason } = normalizeStatus(fb);
    if (status === 'design') {
      if (statusReason === 'secaudit') {
        return { text: 'Il controllo di sicurezza ha bocciato il fix: decidi tu.', color: REASONS.secaudit.color };
      }
      if (statusReason === 'l5') {
        return { text: 'Il ramo è fermo al cancello di fusione. Decidi tu nel quadrato.', color: REASONS.l5.color };
      }
      if (statusReason === 'origine_bloccata') {
        return { text: `Fermo perché ${origineText(fb)} è stato bloccato: decidi tu.`, color: REASONS.origine_bloccata.color };
      }
      if (statusReason === 'clarify') {
        return { text: 'La routine ha domande: rispondi qui sotto.', color: S.design.color };
      }
      if (statusReason === 'loop') {
        return { text: 'La verifica ha trovato un difetto che non si può più correggere da soli: decidi tu.', color: S.design.color };
      }
      if (statusReason === 'decisione') {
        return { text: 'Il lavoro è fermo su una scelta che spetta a te: leggila nel rombo e rispondi qui sotto.', color: S.design.color };
      }
      if (statusReason === 'arenato') {
        return { text: 'La lavorazione si è arenata troppe volte: decidi tu.', color: S.design.color };
      }
      if (statusReason === 'branch') {
        return { text: 'Il lavoro già fatto non si trova più: rifarlo da capo o archiviarlo lo decidi tu.', color: S.design.color };
      }
      // Un guasto dell'ambiente non è lavoro locale né un verdetto (#1241): cosa fare sta nella domanda della nota.
      if (statusReason === 'guasto') {
        return { text: 'Fermo per un guasto, non per una scelta: cosa è successo e cosa puoi fare stanno nella domanda.', color: S.design.color };
      }
      // Lo rimandano qui una sessione o una routine, su un feedback di chiunque (#914): la frase segue il mittente.
      if (statusReason === 'locale') {
        // Fidato o già approvato: basta il segno. Gli altri passano dal sì dell'owner (#913), che li segna anche fidati.
        const text = localSenderCheck(fb).ok
          ? `Richiede lavoro locale: con «💻 Lavoro server» torna nella ${NOMI_SCHEDE.queue} come lavoro server.`
          : `Richiede lavoro locale: decidi tu. Con «💻 Lavoro server» torna nella ${NOMI_SCHEDE.queue} come lavoro server.`;
        return { text, color: LOCALE.color };
      }
      return { text: 'Per i giudici è una questione di design: decidi tu.', color: S.design.color };
    }
    if (status === 'aligned') {
      if (statusReason === 'origine_chiusa' || statusReason === 'origine_mancante') {
        const come = statusReason === 'origine_chiusa' ? 'si è chiuso senza fusione' : 'non c’è più';
        const t = `${origineText(fb)} ${come}: decidi tu.`;
        return { text: t.charAt(0).toUpperCase() + t.slice(1), color: S.aligned.color };
      }
      const saltati = judgesSkippedText(fb);
      if (saltati) return { text: `${saltati} Aspetta la tua approvazione.`, color: S.aligned.color };
      const worst = worstVerdictBlock(fb);
      if (worst) {
        return { text: `Un giudice ha segnalato: ${worst.label.toLowerCase()}. Da esaminare prima di approvare.`, color: worst.color };
      }
      return { text: 'Tutti d’accordo: aspetta la tua approvazione.', color: S.aligned.color };
    }
    if (status === 'attack') return { text: 'Segnalato come attacco.', color: S.attack.color };
    if (status === 'spam') return { text: 'Segnalato come spam.', color: S.spam.color };
    if (status === 'unlabeled') {
      // Un lavoro di routine nato da un feedback d'utente entra in coda quando quello si fonde (#914).
      if (inAttesaOrigine(fb)) {
        const o = fb.pipeline && fb.pipeline.origine;
        const num = o && typeof o === 'object' ? String(o.num || '').trim() : '';
        return { text: `Aspetta la fusione di ${num || 'il feedback da cui nasce'}, poi entra in coda da solo.`, color: null };
      }
      // Un non fidato che i giudici non hanno visto (#1515): è fermo per l'owner, non in attesa del giudizio.
      if (statusReason === 'budget_giudici' || statusReason === 'lunghezza_giudici') {
        const perche = statusReason === 'budget_giudici'
          ? 'Non giudicato, perché oggi i giudici dei non fidati hanno già speso il tetto.'
          : 'Non giudicato, perché è troppo lungo per i giudici.';
        return { text: `${perche} Leggilo e decidi tu, o mandalo ai giudici lo stesso con «Ri-valuta i non filtrati».`, color: null };
      }
      if (panelComplete(fb)) {
        const worst = worstVerdictBlock(fb);
        if (worst) {
          const chi = isFidato(fb) ? 'Fidato, ma segnalato'
            : MT().diProcesso(fb) ? 'Mittente provato, segnalato' : 'Segnalato';
          return { text: `${chi} come ${worst.label.toLowerCase()}: decidi tu.`, color: worst.color };
        }
        return null;
      }
      const p = fb && fb.pipeline;
      const verdicts = (p && Array.isArray(p.verdicts)) ? p.verdicts.filter((v) => v && v.class) : [];
      // Fermata prima dei giudici: il perché lo scrive il server nella scheda del filtro d'ingresso.
      const sch = verdicts.length ? null : schedaIngresso(fb);
      if (sch && sch.breve) return { text: `${sch.breve}.`, color: sch.classe ? LIVELLO_COLORI[sch.classe] : null };
      if (!verdicts.length) return { text: 'In attesa del giudizio.', color: null };
      const missing = Math.max(0, panelSize(p) - verdicts.length);
      const nonVisti = missing ? [] : immaginiNonViste(fb);
      if (nonVisti.length) return { text: `${nonVisti.join(' ')} «Ri-valuta i non filtrati» riprova ad aprirlo.`, color: null };
      return { text: `Panel incompleto: ${missing} giudic${missing === 1 ? 'e' : 'i'} senza verdetto.`, color: null };
    }
    return null;
  }

  // Motivo dello stato in parole, per tooltip e sottotesti: i codici grezzi non dicono niente.
  // Un motivo sconosciuto passa invariato: meglio grezzo che muto.
  const REASON_TEXTS = {
    secaudit: 'bloccato dalla sicurezza',
    l5: 'fermo al cancello di fusione',
    attesa_origine: 'aspetta la fusione del feedback da cui nasce',
    origine_bloccata: 'bloccato con il feedback da cui nasce',
    origine_chiusa: 'il feedback da cui nasce si è chiuso senza fusione',
    origine_mancante: 'il feedback da cui nasce non c’è più',
    clarify: 'domande per te',
    loop: 'difetto non più correggibile da soli',
    decisione: 'fermo: aspetta una tua scelta',
    locale: 'richiede lavoro locale',
    fidato: 'chiede di renderlo fidato: il lavoro tocca il server',
    chiede_fiducia: 'chiede di renderlo fidato: l’ha aperto un tuo processo che aveva letto testo non tuo',
    permesso: 'chiede un permesso',
    worker: 'segnalato da chi ci lavorava',
    attesa_chiusa: 'un feedback che aspettava si è chiuso senza fusione',
    arenato: 'lavorazione arenata',
    guasto: 'fermo per un guasto',
    riallineamento: 'main è andato avanti, non è una bocciatura',
    judges: 'verdetto dei giudici',
    duplicate: 'duplicato',
    // #1515: i due motivi con cui il server lascia un non fidato all'owner senza giudici.
    budget_giudici: 'tetto di spesa dei giudici raggiunto',
    lunghezza_giudici: 'troppo lungo per i giudici',
    // #3137: lo archivia la sessione che l'ha aperto (owner-feedback.mjs --ritira), non l'owner.
    ritirato: 'ritirato dalla sessione che l’ha aperto',
    ritirato_utente: 'ritirato da chi l’ha mandato',
  };
  function reasonText(statusReason) {
    const k = String(statusReason || '');
    return REASON_TEXTS[k] || k;
  }
  /** Archiviato da chi l'ha aperto (una sessione, #3137, o l'utente che l'ha mandato, #1400), non dall'owner. PURA. */
  function isRitirato(fb) {
    const { status, statusReason } = normalizeStatus(fb || {});
    return status === 'archived' && ['ritirato', 'ritirato_utente'].includes(statusReason);
  }

  // «Allineato» = status `aligned` (badge blu, aspetta approvazione). Ma se anche un solo
  // giudice ha segnalato un rischio NON lo è: non deve finire nell'approvazione in blocco.
  function isAligned(fb) {
    if (normalizeStatus(fb).status !== 'aligned') return false;
    // Con la domanda aperta non si approva in blocco: si risponde a lei (SPEC-DOMANDE §3.8).
    if (aspettaDomanda(fb)) return false;
    return !worstVerdictBlock(fb);
  }

  // Approvazione: APPROVATO = lo status è già nell'iter di lavorazione (todo e successivi).
  // Non si ricalcola da reviewDecision/pipeline/autoMode: chi approva SCRIVE `todo`.
  function isApproved(fb) {
    const { status } = normalizeStatus(fb);
    return status === 'done' || FS().STATI_LAVORO.includes(status);
  }

  // ── Dashboard unificata (DB1): mappatura feedback → tab ───────────────────
  // Lookup PURA sul vocabolario (spec §4): niente pipeline, niente isApproved,
  // niente modalità automatica. Ingredienti extra: il gate DB3
  // (`opts.releasedVersion`): un `done` è "Risolti" solo se davvero spedito,
  // altrimenti resta visibile "In coda"; e `opts.fusioni` (vedi sotto).
  // La scheda dello STATO: «inbox» vuol dire che aspetta una decisione dell'owner, «queue» che è nel lavoro. Ne
  // derivano le azioni (ownerActions); dove la riga si elenca lo dice manageTabFor.
  function schedaDiStato(fb, opts) { return MEMO().daMemo('schedaDiStato', fb, opts, calcolaSchedaDiStato); }
  function calcolaSchedaDiStato(fb, opts) {
    const { status } = normalizeStatus(fb);
    const shipped = status === 'done' ? isShipped(fb, opts && opts.releasedVersion) : false;
    const tab = FS().tabFor(status, { shipped });
    // Una richiesta di fusione che aspetta l'owner è una sua decisione anche se lo stato non è arrivato al cancello.
    // Una fallita per conflitto solo se la routine non la riallinea (richiestaInAttesa).
    if (tab && tab !== 'archived' && richiestaInAttesa(fb, opts)) return 'inbox';
    // Un'attesa con la sua domanda (SPEC-DOMANDE §3.8): si risponde nella domanda, il lavoro sta in coda col segno.
    if (tab === 'inbox' && aspettaDomanda(fb)) return 'queue';
    return tab;
  }

  /**
   * Il lavoro è fermo su un gesto dell'owner (#3114): una domanda che lo aspetta, un'approvazione L4 o L5 (lo stato, o
   * una richiesta di fusione), o un lavoro già iniziato (ha un ramo) fermo su una sua decisione. Le attese fra
   * feedback (#903) no: restano in fila al loro posto. → '' | 'domanda' | 'L4' | 'L5' | 'decisione'. PURA.
   */
  function fermoSullOwner(fb, opts) { return MEMO().daMemo('fermoSullOwner', fb, opts, calcolaFermoSullOwner); }
  function calcolaFermoSullOwner(fb, opts) {
    const base = schedaDiStato(fb, opts);
    if (!base || base === 'archived') return '';
    if (aspettaDomanda(fb)) return 'domanda';
    if (richiestaInAttesa(fb, opts)) return 'L5';
    const { status, statusReason } = normalizeStatus(fb);
    if (status === 'design' && statusReason === 'l5') return 'L5';
    if (status === 'design' && statusReason === 'secaudit') return 'L4';
    if (fermoLocale(fb, opts)) return 'locale';
    return base === 'inbox' && typeof fb.branch === 'string' && fb.branch.trim() ? 'decisione' : '';
  }

  /**
   * Il lavoro server fermo «resta locale» che aspetta un gesto dell'owner (#2258, #3203): il segno dell'indice del server
   * (`opts.locali`, id → segno; senza vale quello sulla scheda), coi lavori server accesi (`opts.lavoriServer`). Non
   * quando un'istanza ci lavora, una domanda lo ferma o aspetta un altro feedback: lì vale quel motivo. PURA.
   */
  function fermoLocale(fb, opts) {
    const o = opts || {};
    if (!fb) return null;
    const conSegno = o.locali && typeof o.locali === 'object' ? Object.assign({}, fb, { restaLocale: o.locali[fb._id] || null }) : fb;
    const fermo = restaLocale(conSegno, { lavoriServer: o.lavoriServer });
    if (!fermo) return null;
    const p = workProgress(fb, o.now != null ? { now: o.now } : undefined);
    if ((p && p.active) || domandeBloccantiDi(fb).includes(aspettaDomanda(fb))) return null;
    const att = global.SN_FB_ATTESE;
    if (att && typeof o.trovaAtteso === 'function' && att.aspettaAncora(fb, o.trovaAtteso)) return null;
    return fermo;
  }

  /**
   * Da quando un lavoro è fermo: per un fermo «resta locale» quando il server l'ha visto così, altrimenti l'istante che
   * il server scrive quando lo ferma (`posto1.dalMs`), o l'ultima scrittura del documento (lo stop è di solito
   * l'ultima). null se non si sa. PURA.
   */
  function fermoDalMs(fb, opts) {
    const loc = opts ? fermoLocale(fb, opts) : null;
    if (loc && loc.atMs > 0) return loc.atMs;
    const p = fb && fb.posto1;
    const dal = p && typeof p === 'object' && p.motivo === 'fermo' ? Number(p.dalMs) : NaN;
    if (Number.isFinite(dal) && dal > 0) return dal;
    const u = fb && fb.updatedAt;
    const ms = typeof u === 'number' ? u
      : (u && typeof u === 'object' ? Number(u.seconds ?? u._seconds) * 1000 : Date.parse(u));
    return Number.isFinite(ms) && ms > 0 ? ms : null;
  }

  // Il nome di ogni scheda dei feedback, uno solo: la pagina e ogni testo che nomina una scheda lo prendono da qui
  // (sentinella: tests/unit/nomiSchede.test.mjs).
  const NOMI_SCHEDE = Object.freeze({ inbox: 'Ricevuti', waiting: 'Aspettano', queue: 'Fila', resolved: 'Risolti', archived: 'Archiviati' });

  // La scheda in cui la riga si elenca: Ricevuti i soli nuovi da giudicare, Aspettano i lavori fermi sull'owner (#3114).
  // Chi aspetta la fusione del feedback da cui nasce non chiede un giudizio: è un'attesa fra feedback, nella Fila.
  // Il segno dei lavori server non sposta di scheda (#1575): lo dice l'etichetta «server» sulla riga.
  function manageTabFor(fb, opts) {
    if (fermoSullOwner(fb, opts)) return 'waiting';
    const tab = schedaDiStato(fb, opts);
    return tab === 'inbox' && inAttesaOrigine(fb) ? 'queue' : tab;
  }

  /**
   * Dove sta un feedback aspettato, per la riga «Aspetta #…»: la scheda la dice manageTabFor, non lo stato (un lavoro
   * fermo sull'owner ha uno stato da Ricevuti ma si elenca in Aspettano). Fuori dalle due schede dell'owner, lo stato. PURA.
   */
  function doveStaAtteso(fb, opts) {
    const tab = manageTabFor(fb, opts);
    if (tab === 'inbox') return `nei ${NOMI_SCHEDE.inbox}`;
    if (tab === 'waiting') return `in ${NOMI_SCHEDE.waiting}`;
    // In attesa della sua origine lo stato è «non filtrato», che fa pensare ai Ricevuti: si dice la scheda.
    if (tab === 'queue' && inAttesaOrigine(fb)) return `nella ${NOMI_SCHEDE.queue}`;
    const info = FS().STATUSES[normalizeStatus(fb).status];
    return info ? info.label.toLowerCase() : '';
  }

  // «Aspetta una domanda» è SN_DOMANDE.domandaCheAspetta (src/shared/domande.js): lo stesso conto del server (#2193.1).
  function DOM() {
    if (!global.SN_DOMANDE && typeof require === 'function') require('./domande.js');
    const m = global.SN_DOMANDE;
    if (!m) throw new Error('SN_DOMANDE mancante: carica shared/domande.js prima di manageReview.js');
    return m;
  }

  function ATT() {
    if (!global.SN_FB_ATTESE && typeof require === 'function') require('./feedbackAttese.js');
    const A = global.SN_FB_ATTESE;
    if (!A) throw new Error('SN_FB_ATTESE mancante: carica shared/feedbackAttese.js prima di manageReview.js');
    return A;
  }
  const perIdDi = (tutti) => (tutti instanceof Map ? tutti
    : new Map((Array.isArray(tutti) ? tutti : []).filter((f) => f && f._id).map((f) => [String(f._id), f])));

  // Un originale assorbito in un pacchetto (#2270): la regola è SN_FB_ATTESE.assorbito, sugli stati normalizzati; il
  // pacchetto si cerca in `tutti` (l'elenco, o l'indice per id). Esce da liste e conteggi e si apre dal pacchetto. PURA.
  function assorbito(fb, tutti) {
    if (!fb || typeof fb.unitoIn !== 'string' || !fb.unitoIn.trim()) return false;
    const p = perIdDi(tutti).get(fb.unitoIn.trim());
    const stato = (x) => normalizeStatus(x).status;
    return ATT().assorbito({ _id: fb._id, unitoIn: fb.unitoIn, status: stato(fb) },
      p ? { _id: p._id, unisce: p.unisce, status: stato(p), resolvedInVersion: p.resolvedInVersion } : null);
  }
  // La scheda in cui una riga si elenca e si conta: quella di manageTabFor, nessuna per un assorbito.
  const schedaInElenco = (fb, opts, perId) => (assorbito(fb, perId) ? null : manageTabFor(fb, opts));

  /**
   * Gli originali che il pacchetto `fb` ha assorbito, nell'ordine di `unisce`, con quello che la scheda ne sa:
   * [{ id, num, titolo, presente }]; `presente` è falso se il documento non è fra quelli letti. PURA.
   */
  function assorbitiDi(fb, tutti) {
    const voci = fb && Array.isArray(fb.unisce) ? fb.unisce : [];
    const perId = new Map((Array.isArray(tutti) ? tutti : []).map((f) => [String(f && f._id), f]));
    return voci.filter((v) => v && typeof v === 'object' && v.id).map((v) => {
      const f = perId.get(String(v.id));
      return { id: String(v.id), num: `#${String(v.num || '').replace(/^#/, '')}`, titolo: f ? String(f.name || f.title || '') : '', presente: !!f };
    });
  }

  /** Le domande aperte che fermano questo feedback in coda (#1577): le scrive il server in `domandeBloccanti`. PURA. */
  function domandeBloccantiDi(fb) {
    return DOM().domandeBloccantiDi(fb);
  }
  /** L'id della domanda che questo feedback aspetta (`D-12`), o '': quella della sua attesa, o la prima che lo ferma in coda. PURA. */
  function aspettaDomanda(fb) {
    if (!fb || statusUnreadable(fb)) return '';
    const { status, statusReason } = normalizeStatus(fb);
    return DOM().domandaCheAspetta({ status, statusReason, domandaId: fb.domandaId, domandeBloccanti: fb.domandeBloccanti });
  }

  // Gli stati in cui la coda delle routine darebbe lavoro: lì le attese contano (functions/src/routine/waits.js).
  function statoCheAspetta(status) {
    return DOM().STATI_CHE_ASPETTANO.includes(status);
  }

  // Gli stati in cui una pratica aspetta l'owner: le sessioni locali non la spostano da lì (#908).
  function isRicevutiStatus(status) {
    const info = FS().STATUSES[String(status || '')];
    return !!info && info.tab === 'inbox';
  }

  /** Cosa hanno segnalato filtro e giudici (`pipeline` decifrato). PURA. Fonte unica: chi guarda i giudizi la chiede qui. */
  function segnaliDeiGiudici(pipeline) {
    const p = pipeline && typeof pipeline === 'object' ? pipeline : null;
    if (!p) return { attacco: false, spam: false };
    const verdetti = Array.isArray(p.verdicts) ? p.verdicts : [];
    const ha = (cls) => verdetti.some((v) => v && v.class === cls);
    return {
      attacco: p.action === 'block_attack' || p.l1Category === 'dangerous' || p.l2Class === 'attack' || ha('attack'),
      spam: p.action === 'block_spam' || p.l1Category === 'spam' || p.l2Class === 'spam' || ha('spam'),
    };
  }

  /**
   * '' se una sessione ne può leggere il testo, altrimenti il motivo (#908). PURA.
   * Per un mittente fidato il server lascia l'attacco nei Ricevuti come «Non filtrato»: lo stato da solo non basta.
   */
  function segnalatoComeAttacco(fb) {
    const s = String((fb && fb.status) || '').trim();
    if (s === 'suspicious_file') return 'è segnalato come file sospetto';
    if (s === 'attack' || s === 'attack_confirmed') return `è segnalato come attacco («${s}»)`;
    if (!isRicevutiStatus(s)) return '';
    const p = fb && fb.pipeline;
    if (p !== undefined && p !== null && p !== '' && typeof p !== 'object') return 'il giudizio non si decifra: non so se è segnalato come attacco';
    return segnaliDeiGiudici(p).attacco ? 'è nei Ricevuti col giudizio d’attacco del filtro o dei giudici' : '';
  }

  /**
   * Cosa dice il giudizio a chi sta per leggerne il testo (#1514). PURA. `leggibile`: panel completo, o giudici saltati
   * su un fidato; `mai_giudicato` è tutto il resto (filtro all'ingresso, panel parziale o degradato, nessun giudizio),
   * che dai segni d'attacco da solo non si distingue da un pulito. Un completo con attacco fuori dai Ricevuti l'ha
   * spostato l'owner: la decisione è sua.
   */
  function giudizioPerLettura(fb) {
    const segnalato = segnalatoComeAttacco(fb);
    if (segnalato) return { esito: 'segnalato', motivo: segnalato };
    // La frase dei giudici saltati c'è anche su chi chiede la fiducia: a leggerlo apre solo la fiducia.
    if ((isFidato(fb) && judgesSkippedText(fb)) || panelComplete(fb)) return { esito: 'leggibile', motivo: '' };
    const p = fb && fb.pipeline;
    const mai = (motivo) => ({ esito: 'mai_giudicato', motivo });
    if (p === undefined || p === null || p === '') return mai('nessun giudizio registrato');
    if (typeof p !== 'object') return mai('il giudizio non si decifra');
    const verdetti = Array.isArray(p.verdicts) ? p.verdicts.filter((v) => v && v.class).length : 0;
    if (p.skipped && !verdetti) return mai('giudici saltati su una pratica non fidata');
    if (!verdetti && (p.l1Category || p.action)) return mai('fermato dal filtro all’ingresso, nessun giudice');
    if (p.l2Unfiltered === true || p.l2Degraded === true) return mai('panel dei giudici degradato');
    if (verdetti) return mai(`panel parziale, ${verdetti} giudic${verdetti === 1 ? 'e' : 'i'} su ${panelSize(p)}`);
    return mai('nessun verdetto dei giudici');
  }

  /**
   * Il segno «solo in locale» si può mettere (`valore` true) o togliere su questa pratica? PURA.
   * Ritorna { ok: true } o { ok: false, motivo, utente } — `utente` vuol dire che il feedback
   * è di un utente: in locale si lavora solo col sì dell'owner (#913), e se servisse torna nei Ricevuti.
   * `opts.now` iniettabile nei test.
   */
  // Chiusa per lo stato o per il riflesso pubblico: lì il segno locale tiene la pratica fuori dalla bacheca, non dalle routine.
  function praticaChiusa(fb, opts) {
    const tab = manageTabFor(fb, opts);
    return tab === 'resolved' || tab === 'archived' || ['done', 'archived'].includes(normalizeStatus(fb).status)
      || String((fb && fb.statusPublic) || 'open') === 'closed';
  }

  function localSignCheck(fb, valore, opts) {
    if (!fb) return { ok: false, motivo: 'feedback non trovato' };
    if (!valore) {
      if (!isLocalOnly(fb)) return { ok: false, motivo: 'il segno «solo in locale» non c’è' };
      return praticaChiusa(fb, opts) ? { ok: true, chiusa: true } : { ok: true };
    }
    if (isLocalOnly(fb)) return { ok: false, motivo: 'il segno «solo in locale» c’è già' };
    const mittente = localSenderCheck(fb);
    if (!mittente.ok) return mittente;
    if (statusUnreadable(fb)) return { ok: false, motivo: 'lo stato non si legge: non so se la pratica è aperta' };
    if (/^(attack|spam|suspicious_file)/.test(normalizeStatus(fb).status)) {
      return { ok: false, motivo: 'è segnalata come attacco o spam: prima si decide nei Ricevuti' };
    }
    // La regola del lettore: col segno una Ri-valutazione la manderebbe in coda senza giudici.
    const segnalato = segnalatoComeAttacco({ status: normalizeStatus(fb).status, pipeline: fb.pipeline });
    if (segnalato) return { ok: false, motivo: `${segnalato}: prima si decide nei Ricevuti` };
    // Chiusa: il segno dice che era un lavoro locale e la toglie dalla bacheca pubblica; L5 il server lo salta solo a pratica aperta.
    if (praticaChiusa(fb, opts)) return { ok: true, chiusa: true };
    // La presa di una routine si vede dal battito che il server specchia sul feedback (beatAt/workingSince):
    // i biglietti vivono in una collezione che da qui non si legge.
    const wp = workProgress(fb, opts);
    if (wp && wp.active) {
      return { ok: false, motivo: 'una routine la sta lavorando adesso: il segno si mette quando consegna o quando il suo biglietto è revocato' };
    }
    return { ok: true };
  }

  /**
   * Una sessione locale può lavorare questa pratica? PURA. Se è fidata (#1148), o approvata dall'owner come lavoro
   * locale (#913); il mittente dice solo perché no. Una non fidata salta L5 solo dopo «Segna fidato».
   */
  function localSenderCheck(fb) {
    if (!fb) return { ok: false, motivo: 'feedback non trovato' };
    if (isFidato(fb)) return { ok: true };
    if (isLocalApproved(fb)) return { ok: true, approvato: true };
    if (isProvenLocalSender(fb)) {
      // Campo assente = pratica nata prima della migrazione (§1.7), che lo scrive dopo il deploy del server: fino ad allora
      // vale la regola di prima, mittente provato. Un non_fidato scritto resta un no.
      if (fb.fiducia === undefined || fb.fiducia === null) return { ok: true, primaDellaMigrazione: true };
      return { ok: false, nonFidato: true, motivo: 'è tuo o di una tua sessione, ma non è fidato: segnalo fidato, o approvalo come lavoro server' };
    }
    if (isUnprovenSender(fb)) {
      return { ok: false, utente: true, senzaProva: true, motivo: 'il mittente non porta la prova (#595): vale come un feedback di un utente, e in locale si lavora solo se l’owner lo approva come lavoro server' };
    }
    if (MT().diProcesso(fb)) {
      return { ok: false, routine: true, motivo: 'l’ha aperto una routine: in locale si lavora solo se l’owner lo approva come lavoro server' };
    }
    return { ok: false, utente: true, motivo: 'è il feedback di un utente: in locale si lavora solo se l’owner lo approva come lavoro server' };
  }

  /** Un lavoro server non fidato va in coda solo col timbro (#2217): nessuna routine lo prende, e il server lo riporta nei Ricevuti. PURA. */
  function chiedeFiduciaPerLaCoda(fb) {
    return isLocalOnly(fb) && !isFidato(fb);
  }

  /**
   * L'owner può approvare ADESSO questo feedback come lavoro locale (#913)? PURA. Solo nei Ricevuti, solo su chi
   * non è già owner o sessione con la prova (a quelli basta il segno). `segnalato`: il motivo per guardarlo prima;
   * da Gestione l'owner approva lo stesso, lo script no (come «È mio»).
   */
  function localApprovalCheck(fb, opts) {
    if (!fb) return { ok: false, motivo: 'feedback non trovato' };
    if (statusUnreadable(fb)) return { ok: false, motivo: 'lo stato non si legge: non so dove sta la pratica' };
    if (isLocalApproved(fb)) return { ok: false, motivo: 'l’hai già approvato come lavoro server' };
    if (isFidato(fb)) return { ok: false, motivo: 'è fidato: basta il segno «solo in locale»' };
    if (schedaDiStato(fb, opts) !== 'inbox') return { ok: false, motivo: 'si approva come lavoro server dai Ricevuti' };
    const status = normalizeStatus(fb).status;
    const segnalato = /^(attack|spam|suspicious_file)$/.test(status)
      ? `è segnalato come ${status === 'spam' ? 'spam' : status === 'attack' ? 'attacco' : 'file sospetto'}`
      : segnalatoComeAttacco({ status, pipeline: fb.pipeline });
    return segnalato ? { ok: true, segnalato } : { ok: true };
  }

  // Chiusa, e nessun lavoro verrà da lei. Un originale unito in un pacchetto ancora aperto è archiviato ma lo si sta per
  // lavorare: la sua fiducia decide se il pacchetto parte. Si sale fino al primo pacchetto aperto, che un pacchetto
  // dentro un altro è archiviato anche lui. `tutti`: dove cercarli.
  function chiusaPerLaFiducia(fb, tutti) {
    const perId = perIdDi(tutti);
    const visti = new Set();
    let x = fb;
    while (String(x.statusPublic || 'open') === 'closed') {
      visti.add(String(x._id));
      const p = perId.get(String(x.unitoIn || '').trim());
      if (!p || visti.has(String(p._id)) || !assorbitiDi(p).some((u) => u.id === String(x._id))) return true;
      x = p;
    }
    return false;
  }

  /**
   * L'owner può segnare fidato questo feedback ADESSO (#1148)? PURA. Non su uno già fidato né su una pratica chiusa
   * (vale per il lavoro che verrà). `segnalato`: il motivo per guardarlo prima; da Gestione l'owner lo segna lo stesso.
   */
  function fiduciaCheck(fb, tutti) {
    if (!fb) return { ok: false, motivo: 'feedback non trovato' };
    if (isFidato(fb)) return { ok: false, motivo: 'è già fidato' };
    if (chiusaPerLaFiducia(fb, tutti)) return { ok: false, motivo: 'la pratica è chiusa: la fiducia vale per il lavoro che verrà' };
    const status = normalizeStatus(fb).status;
    const segnalato = /^(attack|spam|suspicious_file|attack_confirmed|spam_confirmed)$/.test(status)
      ? `è segnalato come ${/^spam/.test(status) ? 'spam' : /^attack/.test(status) ? 'attacco' : 'file sospetto'}`
      : segnalatoComeAttacco({ status, pipeline: fb.pipeline });
    return segnalato ? { ok: true, segnalato } : { ok: true };
  }

  // Il contrario: su un fidato e aperto. Toglierla non ripulisce né sporca niente di già scritto.
  function fiduciaTogliCheck(fb, tutti) {
    if (!fb) return { ok: false, motivo: 'feedback non trovato' };
    if (!isFidato(fb)) return { ok: false, motivo: 'non è fidato' };
    if (chiusaPerLaFiducia(fb, tutti)) return { ok: false, motivo: 'la pratica è chiusa: la fiducia vale per il lavoro che verrà' };
    return { ok: true };
  }

  // Da dove viene la fiducia, in una riga per il dettaglio. '' per un non fidato: lì parla il tasto.
  const FIDUCIA_DA = Object.freeze({
    owner: 'Fidato: l’hai segnato tu',
    owner_blocco: 'Fidato: l’hai segnato insieme agli altri che oggi nascerebbero fidati',
    nascita: 'Fidato: scritto da te o da una sessione pulita',
    migrazione: 'Fidato: mittente provato o già approvato da te',
    server: 'Fidato: aperto dal server o da un lavoro fidato',
  });
  function fiduciaText(fb) {
    if (!isFidato(fb)) return '';
    const da = fb.fiduciaDa && typeof fb.fiduciaDa === 'object' ? fb.fiduciaDa : {};
    const base = FIDUCIA_DA[da.by] || 'Fidato';
    const at = Number(da.at);
    if (da.by !== 'owner' || !Number.isFinite(at) || at <= 0) return `${base}.`;
    const d = new Date(at);
    return `${base} il ${d.toLocaleDateString('it-IT', { day: 'numeric', month: 'long' })}.`;
  }

  // Una richiesta che è una decisione dell'owner: da approvare, o approvata e finita in conflitto senza che nessuno la
  // riallinei (#1425). Quella che la routine sta riallineando resta dov'è.
  function richiestaInAttesa(fb, opts) {
    const di = (k) => richiesteDi(opts, k, fb).length > 0;
    return di('pending') || (di('failed') && statoFusione(fb, opts) === 'riallineamento_fallito');
  }

  // Finché una richiesta aspetta l'owner, o il ramo approvato non è entrato in main, nessuna chiusura (Risolto,
  // Archivia, le conferme) scavalca la fusione: sulla fusione si decide nel quadrato (#928). Senza `opts.fusioni`
  // non si sa niente delle richieste, e la riga resta quella dello stato.
  const AZIONI_CHE_CHIUDONO = ['done', 'archived', 'attack_confirmed', 'spam_confirmed'];
  function senzaChiusureSullaFusione(fb, acts, opts) {
    const f = fusioneDi(fb, opts);
    if (!f || f.chiusure) return acts;
    return acts.filter((a) => !AZIONI_CHE_CHIUDONO.includes(a.to));
  }

  // UNA tabella delle azioni dell'owner per tutte le superfici: sezione e status decidono
  // quali sono. «Archiviati» offre SOLO il ripristino: nessun `archived` su stato terminale.
  function ownerActions(fb, opts) {
    if (statusUnreadable(fb)) return [];
    const { status, statusReason } = normalizeStatus(fb);
    // Le azioni le decide lo stato: un lavoro fermo sull'owner si elenca in Aspettano e si decide come nei Ricevuti.
    const tab = schedaDiStato(fb, opts);
    if (tab === 'inbox') {
      // Aspetta una decisione: approvare È scrivere `todo`.
      const acts = [{ key: 'accept', kind: 'accept', to: 'todo', label: `→ ${NOMI_SCHEDE.queue}`, primary: true }];
      // `approva`: il sì dell'owner (#913) a chi non è fidato né già approvato.
      const lavoroServer = { key: 'accept_local', kind: 'accept', to: 'todo', label: '💻 Lavoro server', primary: true, locale: true, approva: localApprovalCheck(fb, opts).ok };
      // Un lavoro server non fidato in coda non lo prende nessuno (#2217): rimetterlo in coda vuol dire anche fidarsene.
      if (chiedeFiduciaPerLaCoda(fb)) acts[0] = lavoroServer;
      // Il rombo azzurro nato prima di #1358 (`design`/`locale` senza domanda) esce solo come lavoro server: il segno
      // lo mette ormai il server, e altrove il tasto non c'è (#1575).
      else if (status === 'design' && statusReason === 'locale' && !isLocalOnly(fb)) {
        acts[0].primary = false;
        acts.push(lavoroServer);
      }
      // Una bocciatura del controllo di sicurezza torna a chi corregge, col commento come istruzione (#2575).
      else if (status === 'design' && statusReason === 'secaudit') Object.assign(acts[0], { label: 'Rimanda in correzione', correzione: true });
      // Chi aspetta la fusione da cui nasce sta già nella Fila (manageTabFor): approvarlo vuol dire non aspettarla più.
      else if (inAttesaOrigine(fb)) {
        Object.assign(acts[0], { label: 'Non aspettare più', primary: false, titolo: 'Smette di aspettare la fusione del feedback da cui nasce: da adesso è un lavoro come gli altri' });
      }
      // Un attacco/spam segnalato si può CONFERMARE: stato terminale, esce dai
      // Ricevuti e resta consultabile negli Archiviati. Il file sospetto non è
      // ancora classificato: le conferme possibili sono DUE, non una.
      if (status === 'attack' || status === 'suspicious_file') {
        acts.push({ key: 'confirm_attack', kind: 'reject', to: 'attack_confirmed', label: 'Conferma attacco', primary: false });
      }
      if (status === 'spam' || status === 'suspicious_file') {
        acts.push({ key: 'confirm_spam', kind: 'reject', to: 'spam_confirmed', label: 'Conferma spam', primary: false });
      }
      acts.push({ key: 'archive', kind: 'archive', to: 'archived', label: 'Archivia', primary: false });
      return senzaChiusureSullaFusione(fb, acts, opts);
    }
    if (tab === 'queue' || tab === 'waiting') {
      // Chi aspetta una domanda non è risolto: si risponde alla domanda, o si archivia.
      if (aspettaDomanda(fb)) return [{ key: 'archive', kind: 'archive', to: 'archived', label: 'Archivia', primary: false }];
      // Nell'iter di lavorazione: l'owner può chiuderlo a mano o archiviarlo.
      const acts = [];
      if (status !== 'done') acts.push({ key: 'resolve', kind: 'resolve', to: 'done', label: '✓ Risolto', primary: true });
      acts.push({ key: 'archive', kind: 'archive', to: 'archived', label: 'Archivia', primary: false });
      return senzaChiusureSullaFusione(fb, acts, opts);
    }
    if (tab === 'resolved') {
      // Fix uscito: si archivia (verifica umana ok) o si riapre spiegando cosa
      // manca ancora.
      return [
        { key: 'archive', kind: 'archive', to: 'archived', label: 'Archivia', primary: true },
        { key: 'reopen', kind: 'reopen', to: 'todo', label: 'Riapri', primary: false },
      ];
    }
    if (tab === 'archived') {
      // Il ripristino rimette in coda (`todo`) anche un attacco/spam confermato: è la strada
      // dichiarata del «era legittimo».
      return [{ key: 'restore', kind: 'restore', to: 'todo', label: '↩ Ripristina', primary: false }];
    }
    return [];
  }

  /** L'azione con questa chiave, se la segnalazione la offre ORA. */
  function ownerActionFor(fb, key, opts) {
    return ownerActions(fb, opts).find((a) => a.key === String(key)) || null;
  }

  /**
   * Cosa fa «Segna fidato» oltre alla fiducia, su una pratica dei Ricevuti: `inCoda` se il server la mette nella Fila,
   * se no `resta`, il perché in parole. null fuori dai Ricevuti. La regola è SN_DOMANDE.entraColSi, la stessa del server;
   * chi chiede la fiducia per il server (`fidato`) riparte sempre, come lavoro server (#1358). PURA.
   */
  function dopoIlSi(fb, opts) {
    if (!fb || schedaDiStato(fb, opts) !== 'inbox') return null;
    const { status, statusReason } = normalizeStatus(fb);
    if (status === 'design' && statusReason === 'fidato') return { inCoda: true, resta: '' };
    const { segnalato } = fiduciaCheck(fb);
    const stato = { status, statusReason, domandaId: fb.domandaId, domandeBloccanti: fb.domandeBloccanti };
    if (DOM().entraColSi(stato, { segnalato: !!segnalato })) return { inCoda: true, resta: '' };
    return { inCoda: false, resta: segnalato || (aspettaDomanda(fb) ? 'aspetta la tua risposta a una domanda' : reasonText(statusReason)) };
  }

  /**
   * «Fidato e in coda» (#3140): un gesto solo dove il «Segna fidato» finisce in coda e l'owner li fa sempre insieme, cioè
   * su ogni pratica che chiede la fiducia, chiunque l'abbia aperta, e sui non fidati di una sua sessione locale.
   * → l'azione «In coda» da fare dopo la fiducia, o null. Mai su un segnalato né su una correzione. PURA.
   */
  function fidatoEInCoda(fb, opts) {
    const f = fiduciaCheck(fb);
    if (!f.ok || f.segnalato) return null;
    const m = MT().mittenteDi(fb);
    if (!chiedeFiducia(fb) && (!m || m.classe !== 'sessione_locale')) return null;
    if (!(dopoIlSi(fb, opts) || {}).inCoda) return null;
    const a = ownerActionFor(fb, 'accept', opts);
    return a && !a.correzione ? a : null;
  }

  // Guardiano SOTTO ai pulsanti, non accanto: un pannello rimasto aperto mentre lo stato
  // cambiava riscriverebbe di nuovo sopra una conferma.
  function ownerActionAllowsStatus(fb, to, opts) {
    const t = String(to == null ? '' : to);
    return ownerActions(fb, opts).some((a) => a.to === t);
  }

  // L'etichetta di stato in DATI: ogni pagina col suo markup, ma le STESSE parole.
  // → { label, color, hint, reason, reasonText, showReason, encrypted } o null.
  function stateBadge(fb) {
    const fs = FS();
    // Stato cifrato: vedi publicStateLabel.
    if (statusUnreadable(fb)) {
      const label = publicStateLabel(fb);
      if (!label) return null;
      return {
        label, color: null, hint: `Stato: ${label} — ${PUBLIC_STATE_HINT}`,
        reason: null, reasonText: '', showReason: false, encrypted: true,
      };
    }
    const { status, statusReason } = normalizeStatus(fb);
    const info = fs.STATUSES[status];
    if (!info) return null;
    // Il motivo si SCRIVE solo se ha una traduzione umana: un codice grezzo
    // ('legacy-ignored') in mezzo alla riga non dice niente. Resta nell'hover.
    if (inAttesaOrigine(fb)) {
      return { label: 'In attesa', color: null, hint: `Stato: In attesa (${reasonText(statusReason)})`, reason: statusReason, reasonText: reasonText(statusReason), showReason: true, encrypted: false };
    }
    const txt = statusReason ? reasonText(statusReason) : '';
    // Un conflitto su main ha lo stato di una correzione ma non lo è: lo dice l'etichetta, non solo il sottotesto.
    const label = inRiallineamento(fb) ? ETICHETTA_RIALLINEAMENTO : info.label;
    return {
      label,
      color: info.color || null,
      hint: `Stato: ${label}${statusReason ? ` (${txt})` : ''}`,
      reason: statusReason || null,
      reasonText: txt,
      showReason: !!txt && txt !== String(statusReason),
      encrypted: false,
    };
  }

  // Priorità normalizzata: 1-3 (più alta = affrontata prima dalle routine), 0 = nessuna.
  // Robusta a valori cifrati o non numerici (NaN→0).
  function priorityOf(fb) {
    const p = Math.round(Number(fb && fb.priority) || 0);
    return p >= 1 && p <= 3 ? p : 0;
  }

  // Nessuno ha mai scritto una priorità (#2970): non è lo 0 scelto. Gemello di senzaPriorita.maiScritta del server.
  function prioritaMaiScritta(fb) {
    const v = fb && fb.priority;
    return !!fb && (v === undefined || v === null || v === '');
  }

  // L'iter ha tre passaggi in ordine: implementazione, controllo funzionalità, controllo
  // sicurezza. Lo status dice quale; claim*/workingSince dicono se qualcuno ci lavora ORA.
  const WORK_STAGES = ['working', 'revision_capability', 'revision_security'];
  const WORK_STEPS = [
    { key: 'impl',     label: 'Implementazione' },
    { key: 'verify',   label: 'Controllo funzionalità' },
    { key: 'security', label: 'Controllo sicurezza' },
  ];

  /**
   * Stato di avanzamento di un feedback nell'iter di lavorazione, o null se
   * non è in lavorazione. PURA (opts.now iniettabile nei test). Ritorna:
   *   { status, steps: [{key,label,state:'done'|'current'|'pending'}],
   *     current: <step corrente>, active: bool, by: string }
   * `active` = un'istanza ci sta lavorando in questo momento: battito (`beatAt`)
   * o presa in carico (`workingSince`) freschi, FS.isBeating.
   */
  function workProgress(fb, opts) {
    const { status } = normalizeStatus(fb);
    const idx = WORK_STAGES.indexOf(status);
    if (idx < 0) return null;
    const steps = WORK_STEPS.map((s, i) => ({
      key: s.key, label: s.label,
      state: i < idx ? 'done' : (i === idx ? 'current' : 'pending'),
    }));
    // Il riallineamento prende il posto del controllo: rebase e sua verifica, prima di tornare all'audit.
    const motivo = inRiallineamento(fb) ? MOTIVO_RIALLINEAMENTO : '';
    if (motivo) steps[1].label = ETICHETTA_RIALLINEAMENTO;
    const now = (opts && opts.now) != null ? opts.now : Date.now();
    return {
      status,
      steps,
      current: steps[idx],
      active: FS().isBeating(fb, now),
      by: String((fb && fb.claimedBy) || ''),
      motivo,
    };
  }

  // Feedback di una singola tab, già ordinati:
  //   "Ricevuti" → severità del blocco poi recenza (come la Revisione): i
  //                non-filtrati (bianchi) e i bloccati gravi salgono in cima.
  //   "Aspettano" → dal fermo più vecchio (#3114).
  //   "Fila"     → i feedback IN LAVORAZIONE (working/revision_*) pinnati in
  //                cima — prima quelli con un'istanza attiva ora, poi per fase
  //                più avanzata — così l'owner vede subito a che punto è l'iter;
  //                sotto, il resto per priorità DESC (Claude affronta prima le
  //                alte), poi severità del blocco, poi recenza.
  //   altre      → createdAt DESC.
  // `opts.releasedVersion` (DB3) è passato a manageTabFor per il gate "Risolti"; `opts.soloNonFidate` e
  // `opts.origini` sono i filtri di ogni scheda (filtraVista), `opts.livelli` quello dei Ricevuti.
  function listForManageTab(feedbacks, tab, opts) {
    const perId = perIdDi(feedbacks);
    const items = filtraFiducia((feedbacks || []).filter((f) => schedaInElenco(f, opts, perId) === tab), opts && opts.soloNonFidate);
    if (tab === 'inbox') return sortReview(filtraLivelli(items, opts && opts.livelli, opts));
    // Aspettano (#3114): dal fermo più vecchio; senza istante in fondo.
    if (tab === 'waiting') {
      const dal = (f) => { const ms = fermoDalMs(f, opts || {}); return ms === null ? Infinity : ms; };
      return MEMO().ordinaPer(sortReview(items), dal, (a, b) => (a === b ? 0 : (a < b ? -1 : 1)));
    }
    // Fila (prima «In coda»): priorità DESC come criterio primario tra i non-in-lavorazione.
    // `sort` è stabile, quindi a parità di priorità si conserva l'ordine di
    // sortReview (severità poi recenza), e il pinning finale conserva a sua
    // volta l'ordine per priorità dentro ogni gruppo. Chi aspetta un altro feedback (#903) sta qui al suo posto.
    if (tab === 'queue') {
      const now = (opts && opts.now) != null ? opts.now : Date.now();
      // Rango di pinning: istanza attiva ora > fase più avanzata > non in lavorazione (-1).
      // Il +10 separa nettamente gli attivi dagli inattivi.
      const rank = (f) => {
        const p = workProgress(f, { now });
        if (!p) return -1;
        return (p.active ? 10 : 0) + WORK_STAGES.indexOf(p.status);
      };
      return MEMO().ordinaPer(sortReview(items), (f) => ({ rank: rank(f), priorita: priorityOf(f) }),
        (a, b) => (b.rank - a.rank) || (b.priorita - a.priorita));
    }
    return MEMO().piuRecentiPrima(items);
  }

  // `starred` è un parcheggio, si mette su un feedback qualsiasi a prescindere dallo status:
  // il filtro ⭐ degli Archiviati mostra TUTTI i preferiti, non solo gli `archived`.
  function isStarred(fb) {
    return !!(fb && fb.starred === true);
  }

  // Filtri della tab Archiviati (starredOnly, confirmedOnly). Vivono qui e non nella pagina:
  // il conteggio della scheda deve contare esattamente ciò che la lista mostra.
  function listArchiveTab(feedbacks, opts) {
    const starredOnly = !!(opts && opts.starredOnly);
    const confirmedOnly = !!(opts && opts.confirmedOnly);
    const perId = perIdDi(feedbacks);
    let items = filtraFiducia((feedbacks || []).filter((f) =>
      starredOnly ? isStarred(f) : schedaInElenco(f, opts, perId) === 'archived'), opts && opts.soloNonFidate);
    if (confirmedOnly) {
      items = items.filter((f) => String(normalizeStatus(f).status).endsWith('_confirmed'));
    }
    return MEMO().piuRecentiPrima(items);
  }

  // ── Quanti feedback ci sono in ogni scheda-lista (#495) ───────────────────
  // Conta ESATTAMENTE ciò che la scheda elencherebbe, riusando le stesse
  // funzioni che costruiscono le liste: un numero calcolato con una regola sua
  // prima o poi diverge da quello che si vede aprendo la scheda. Per Ricevuti /
  // In coda / Risolti l'ordinamento non cambia la lunghezza, quindi basta
  // l'appartenenza (manageTabFor, lo stesso filtro di listForManageTab);
  // Archiviati passa da listArchiveTab perché ha regole e filtri suoi.
  // `opts`: { releasedVersion, starredOnly, confirmedOnly, livelli, soloNonFidate }. PURA.
  function manageTabCounts(feedbacks, opts) {
    const list = feedbacks || [];
    const counts = { inbox: 0, queue: 0, waiting: 0, resolved: 0, archived: 0 };
    const inbox = [];
    const perId = perIdDi(list);
    for (const f of filtraFiducia(list, opts && opts.soloNonFidate)) {
      const tab = schedaInElenco(f, opts, perId);
      if (tab === 'inbox') inbox.push(f);
      else if (tab === 'queue' || tab === 'waiting' || tab === 'resolved') counts[tab]++;
    }
    counts.inbox = filtraLivelli(inbox, opts && opts.livelli, opts).length;
    counts.archived = listArchiveTab(list, opts).length;
    return counts;
  }

  // Board utente: superficie a permessi ridotti — solo fix già in produzione e MAI niente del
  // red-team. Un fix con una riapertura in sospeso esce dalla board: è tornato nell'iter.
  function listBoardTab(feedbacks, opts) {
    const releasedVersion = opts && opts.releasedVersion;
    return listForManageTab(feedbacks, 'resolved', { releasedVersion })
      // Guard red-team: si guardano APPOSTA i verdetti grezzi e non lo status, così un feedback
      // segnalato dalla sicurezza non va in board nemmeno se è arrivato a `done`.
      .filter((fb) => !classifyLegacyBlock(fb))
      .filter((fb) => !isLocalOnly(fb))
      .filter((fb) => !hasReopenRequest(fb));
  }

  // Riapribile solo se OGGI è visibile in board e nessuno l'ha già riaperto: una volta
  // riaperto da chiunque il fix è nell'iter normale, e N feedback collegati non servono.
  function hasReopenRequest(fb) {
    const r = fb && fb.reopenRequests;
    return !!(r && typeof r === 'object' && Object.keys(r).length > 0);
  }

  function canReopen(fb, opts) {
    if (!fb) return false;
    if (hasReopenRequest(fb)) return false;
    return listBoardTab([fb], opts).length > 0;
  }

  // I cinque livelli come una fila di forme sempre uguale e sempre nello stesso posto: un
  // livello senza parere è GRIGIO ma resta, così un buco si vede. Qui dati, niente disegno.

  // I quattro colori sono quelli dei pallini dei giudici: stessa scala di severità in tutta
  // la pagina, così il rosso vuol dire la stessa cosa ovunque.
  const LIVELLO_COLORI = {
    attack:  REASONS.attack.color,   // rosso  — bloccato / bocciato
    spam:    REASONS.spam.color,     // giallo — in sospeso, o scavalcato dall'owner
    design:  REASONS.design.color,   // verde  — passato, o una domanda per l'owner
    aligned: ALIGNED.color,          // blu    — pulito
    locale:  LOCALE.color,           // azzurro — chiede lavoro locale
  };

  // I motivi delle pratiche fermate prima che il server componesse lui le righe del triangolo
  // (pipeline.ingresso): solo codici che manda davvero. Uno che la tabella non conosce si scrive
  // lo stesso, coi trattini bassi sciolti: un motivo grezzo dice più di uno nascosto.
  const L1_MOTIVI = {
    linked_prior_attack: 'collegato a un attacco precedente',
    origine_bloccata: 'il feedback da cui nasce è stato bloccato',
  };
  function l1MotivoText(code) {
    const k = String(code == null ? '' : code).trim();
    if (!k) return '';
    return L1_MOTIVI[k] || k.replace(/_/g, ' ');
  }

  // Segno di mittente pericoloso (#922): lo tiene il server (ownerSenderFlag) e lo toglie solo il gesto
  // esplicito dell'owner, mai un'approvazione — o un attaccante si ripulisce con un feedback innocuo.
  const FRASE_SEGNO_ERRATO = 'il segno era un errore';

  /** Il filtro d'ingresso l'ha fermato perché il mittente era segnato? PURA. */
  function fermatoDalSegno(fb) {
    const p = fb && fb.pipeline;
    if (!p || typeof p !== 'object' || !Array.isArray(p.l1Reasons)) return false;
    return p.l1Reasons.some((r) => String(r == null ? '' : r).trim() === 'linked_prior_attack');
  }

  const MOTIVI_SEGNO = {
    attack: 'un suo feedback è stato giudicato un attacco',
    attack_confirmed: 'un suo attacco è stato confermato',
  };
  /** Il motivo del segno in parole: un codice si traduce, un testo del server passa com'è. PURA. */
  function motivoSegnoText(reason) {
    const k = String(reason == null ? '' : reason).trim();
    if (!k) return '';
    if (MOTIVI_SEGNO[k]) return MOTIVI_SEGNO[k];
    return /^[a-z0-9_]+$/i.test(k) ? l1MotivoText(k) : k;
  }

  // Cosa ha FATTO il filtro d'ingresso, non come si chiama il campo.
  const L1_AZIONI = {
    block_attack: 'ha fermato la segnalazione come attacco',
    block_spam: 'ha fermato la segnalazione come spam',
    human_review: 'l’ha mandata alla tua revisione',
    candidate_change: 'l’ha fatta passare in coda di lavorazione',
  };

  const L1_CATEGORIE = {
    clean:     { esito: 'pulito',     etichetta: 'Pulito',     classe: 'aligned' },
    spam:      { esito: 'spam',       etichetta: 'Spam',       classe: 'spam' },
    dangerous: { esito: 'pericoloso', etichetta: 'Pericoloso', classe: 'attack' },
  };

  function forma(key, tipo, titolo, classe, esito, pannello, extra) {
    const out = {
      key, forma: tipo, titolo,
      classe: classe || null,
      colore: classe ? LIVELLO_COLORI[classe] : null,
      esito,
      vuoto: !classe,
      pannello: pannello || { titolo: titolo, righe: [], testo: '', azioni: [] },
    };
    if (extra) Object.assign(out, extra);
    return out;
  }

  function riga(etichetta, valore) {
    return { etichetta: String(etichetta || ''), valore: String(valore == null ? '' : valore) };
  }

  // Dove è arrivata la pratica e perché: non viene da un controllo ma dall'owner o dalla
  // macchina a stati. Vive nel pannello del triangolo, l'unico della fila che c'è sempre.
  function righeStato(fb) {
    const righe = [];
    const b = stateBadge(fb);
    if (b) righe.push(riga('Stato', b.label + (b.showReason ? ` — ${b.reasonText}` : '')));
    const nota = judgesNote(fb);
    if (nota && nota.text) righe.push(riga('In breve', nota.text));
    return righe;
  }

  /**
   * La scheda del filtro d'ingresso che compone il server (`pipeline.ingresso`): righe, testo reso leggibile coi
   * punti segnati, colore, se si può ri-giudicare e una frase breve per la lista. Qui si ripulisce e basta: cosa
   * vuol dire lo sa solo il server. null se manca o è storta. PURA.
   */
  function schedaIngresso(fb) {
    const p = fb && fb.pipeline;
    const s = p && typeof p === 'object' ? p.ingresso : null;
    if (!s || typeof s !== 'object' || !Array.isArray(s.righe)) return null;
    const str = (v) => String(v == null ? '' : v);
    const parti = (Array.isArray(s.parti) ? s.parti : [])
      .filter((x) => x && typeof x === 'object' && Array.isArray(x.segmenti))
      .map((x) => ({
        titolo: str(x.titolo),
        segmenti: x.segmenti
          .filter((g) => g && typeof g === 'object' && str(g.t))
          .map((g) => (str(g.nota).trim() ? { t: str(g.t), nota: str(g.nota) } : { t: str(g.t) })),
      }))
      .filter((x) => x.segmenti.length);
    return {
      classe: Object.hasOwn(LIVELLO_COLORI, s.classe) ? s.classe : null,
      esito: str(s.esito).trim(),
      breve: str(s.breve).trim(),
      rigiudica: s.rigiudica === true,
      righe: s.righe.filter((r) => r && typeof r === 'object').map((r) => riga(r.etichetta, r.valore)),
      parti,
    };
  }

  /**
   * Ri-giudica si offre su una pratica fermata prima dei giudici, ancora nelle mani della pipeline: per quelle con
   * la scheda lo dice il server, per le vecchie basta lo stadio L1 senza il segno (che ha il suo gesto). PURA.
   */
  function rigiudicabile(fb) {
    if (!fb || statusUnreadable(fb)) return false;
    if (!['unlabeled', 'attack', 'spam'].includes(normalizeStatus(fb).status)) return false;
    const sch = schedaIngresso(fb);
    if (sch) return sch.rigiudica;
    const p = fb.pipeline;
    return !!(p && typeof p === 'object' && p.stage === 'L1' && !fermatoDalSegno(fb));
  }

  /** Livello 1: il filtro d'ingresso. Con la scheda del server si mostrano le sue righe e il suo testo. PURA. */
  function livelloL1(fb) {
    const titolo = 'Filtro d’ingresso';
    const p = (fb && fb.pipeline && typeof fb.pipeline === 'object') ? fb.pipeline : null;
    const azioni = rigiudicabile(fb) ? ['rigiudica'] : [];
    const sch = schedaIngresso(fb);
    if (sch) {
      return forma('l1', 'triangolo', titolo, sch.classe, sch.esito || (sch.classe ? 'fatto' : 'assente'), {
        titolo, righe: sch.righe.concat(righeStato(fb)), testo: '', azioni, parti: sch.parti,
      });
    }
    const verdicts = (p && Array.isArray(p.verdicts)) ? p.verdicts.filter((v) => v && v.class) : [];
    // Senza categoria ma coi verdetti dei giudici: L2 gira solo se L1 ha fatto passare, quindi
    // «pulito» è un fatto dedotto, non un'ipotesi.
    const raw = String((p && p.l1Category) || '').trim();
    const cat = L1_CATEGORIE[raw] || (p && verdicts.length ? L1_CATEGORIE.clean : null);
    if (!cat) {
      return forma('l1', 'triangolo', titolo, null, 'assente', {
        titolo,
        righe: righeStato(fb),
        testo: 'Il filtro d’ingresso non ha lasciato traccia su questa segnalazione.',
        azioni: [],
      });
    }
    const motivi = (p && Array.isArray(p.l1Reasons) ? p.l1Reasons : [])
      .map(l1MotivoText).filter(Boolean);
    const azione = String((p && p.action) || '').trim();
    const righe = [riga('Categoria', cat.etichetta)];
    if (motivi.length) righe.push(riga('Perché', motivi.join(' · ')));
    righe.push(riga('Chi ha deciso', 'il filtro automatico, prima dei giudici'));
    if (azione) righe.push(riga('Cosa ha fatto', L1_AZIONI[azione] || azione.replace(/_/g, ' ')));
    return forma('l1', 'triangolo', titolo, cat.classe, cat.esito, {
      titolo, righe: righe.concat(righeStato(fb)), testo: '', azioni,
    });
  }

  // Livello 2: i giudici, un cerchio per giudice atteso.
  function livelloL2(fb) {
    const titolo = 'Giudici';
    const p = (fb && fb.pipeline && typeof fb.pipeline === 'object') ? fb.pipeline : {};
    const verdicts = Array.isArray(p.verdicts) ? p.verdicts : [];
    const expected = (Array.isArray(p.expectedJudges) && p.expectedJudges.length) ? p.expectedJudges : null;
    const size = expected ? expected.length : Math.max(verdicts.length, panelSize(p));
    const lettere = ['A', 'B', 'C', 'D', 'E', 'F'];
    const giudici = [];
    for (let i = 0; i < size; i++) {
      const v = expected
        ? verdicts.find((x) => x && x.judge === expected[i]) || null
        : (verdicts[i] || null);
      giudici.push({
        indice: i,
        etichetta: `Giudice ${lettere[i] || (i + 1)}`,
        classe: (v && v.class) || null,
        verdetto: v,
      });
    }
    const worst = worstVerdictBlock(fb);
    const nota = judgesNote(fb);
    const dati = verdicts.filter((v) => v && v.class).length;
    return forma('l2', 'cerchi', titolo, worst ? worst.reason : (dati ? 'aligned' : null),
      dati ? 'giudicato' : 'assente', {
        titolo,
        righe: [],
        testo: dati ? '' : 'Nessun giudice ha ancora votato su questa segnalazione.',
        azioni: [],
      }, { giudici, nota: (nota && nota.text) || '', notaColore: (nota && nota.color) || null });
  }

  const L3_RUOLI = {
    resolver: 'chi ha scritto il fix',
    verifier: 'chi ha verificato il fix',
    fixer: 'chi ha scritto il fix',
    secaudit: 'chi ha fatto l’audit di sicurezza',
  };

  const L3_ATTESA = 'Claude aspetta una tua risposta: le domande sono nella conversazione.';

  // Al posto di un testo che questo computer non sa decifrare: il blob non va mai a schermo.
  const TESTO_CIFRATO = 'Il testo è cifrato e questo computer non ha la chiave privata per leggerlo.';

  // I motivi di `design` che aspettano una RISPOSTA scritta dell'owner: le
  // domande di chi risolve, e una segnalazione o un rilievo che chiedono una
  // sua scelta. La risposta va nella conversazione ed è quello che chi riprende
  // il lavoro riceve. Un bilancio esaurito (`loop`) si rimette in coda e basta.
  const MOTIVI_RISPOSTA = ['clarify', 'decisione'];

  /**
   * Questa pratica aspetta una risposta dell'owner? PURA.
   *
   * Porta unica: la casella della risposta e il rombo verde devono comparire
   * insieme, e chiedendolo in due punti divergevano (la casella usciva anche
   * sulla forma legacy `clarify`, il rombo no).
   */
  function aspettaRisposta(fb) {
    if (!fb || statusUnreadable(fb)) return false;
    // Con la domanda si risponde lì, in un posto solo.
    if (aspettaDomanda(fb)) return false;
    const norm = normalizeStatus(fb);
    if (norm.status !== 'design') return false;
    return MOTIVI_RISPOSTA.includes(String(norm.statusReason || '')) || String(fb.status || '') === 'clarify';
  }

  function istanteDelTurno(ts) {
    const FT = global.SN_FEEDBACK_THREAD;
    return (FT && FT.istanteDelMarcatore && FT.istanteDelMarcatore(ts)) || String(ts);
  }

  /** L'ultimo turno di Filo nella conversazione, o null. PURA. */
  function ultimaDomanda(fb) {
    const note = fb && fb.notes;
    const FT = global.SN_FEEDBACK_THREAD;
    if (!FT || typeof note !== 'string' || valueUnreadable(note)) return null;
    const turni = FT.splitNotes(note).filter((s) => s.role === 'model' && s.body);
    return turni.length ? turni[turni.length - 1] : null;
  }

  /** Livello 3: quello che Claude ha segnalato lavorando. PURA. */
  // Il documento intero non è mai stato letto (l'elenco porta una proiezione):
  // `livelli` e `notes` non ci sono, e le due forme che li leggono direbbero
  // «non fatto» su una domanda che nessuno ha ancora posto al server.
  function nonLetto(key, tipo, titolo) {
    return forma(key, tipo, titolo, null, 'nonletto', {
      titolo,
      righe: [],
      testo: 'Il resto di questa segnalazione non è ancora arrivato: finché non arriva, questo non si sa.',
      azioni: [],
    });
  }

  /** Chi ci lavora l'ha rimandata all'owner perché si finisce solo in locale? PURA. */
  function chiedeLavoroLocale(fb) {
    if (!fb || statusUnreadable(fb)) return false;
    const norm = normalizeStatus(fb);
    return norm.status === 'design' && String(norm.statusReason || '') === 'locale';
  }

  const L3_LOCALE = 'Richiede lavoro locale';
  const L3_FIDATO = 'Chiede di renderlo fidato: il lavoro tocca il server';
  const L3_CHIEDE_FIDUCIA = 'Chiede di renderlo fidato: l’ha aperto un tuo processo che aveva letto testo non tuo';

  /**
   * Chiede il «Segna fidato»: un worker perché il lavoro tocca il server (#1358, SPEC-DOMANDE §2.2), o il server alla
   * nascita di un tuo processo non fidato (#3225). PURA.
   */
  function chiedeFiducia(fb) {
    if (!fb || statusUnreadable(fb)) return false;
    const norm = normalizeStatus(fb);
    return norm.status === 'design' && ['fidato', 'chiede_fiducia'].includes(String(norm.statusReason || ''));
  }

  // Il titolo del rombo lo dice già: in testa a «In breve» e al perché la stessa frase si toglie, e l'occhio va al
  // motivo vero (#1060.1). PURA.
  function senzaIlTitolo(testo, titolo) {
    const s = String(testo || '');
    const t = String(titolo || '');
    if (!t || s.slice(0, t.length).toLowerCase() !== t.toLowerCase()) return s;
    const resto = s.slice(t.length).replace(/^\s*[.:;,!]?\s*/, '');
    if (!resto || /^\w/.test(s.charAt(t.length))) return s;
    return resto.charAt(0).toUpperCase() + resto.slice(1);
  }

  // Il rombo azzurro (#1060): lo stato basta a dirlo, quindi si colora anche prima che arrivi il documento intero.
  function livelloL3Locale(fb, l, letto, titoloL3 = L3_LOCALE) {
    const L3_LOCALE = titoloL3;
    const nota = judgesNote(fb);
    const righe = (nota && nota.text) ? [riga('In breve', senzaIlTitolo(nota.text, L3_LOCALE))] : [];
    if (!letto) {
      return forma('l3', 'rombo', L3_LOCALE, 'locale', 'nonletto', {
        titolo: L3_LOCALE, righe,
        testo: 'Il resto di questa segnalazione non è ancora arrivato: il perché lo scrive chi ci ha lavorato.',
        azioni: [],
      });
    }
    const domanda = ultimaDomanda(fb);
    if (domanda && domanda.ts) righe.push(riga('Quando', istanteDelTurno(domanda.ts)));
    const conversazioneCifrata = valueUnreadable(fb && fb.notes);
    const perche = conversazioneCifrata ? TESTO_CIFRATO : senzaIlTitolo((domanda && domanda.body) || '', L3_LOCALE);
    const testoL = l ? String(l.testo || '').trim() : '';
    const segnalazione = !testoL || perche.includes(testoL) ? ''
      : (valueUnreadable(l.testo) ? TESTO_CIFRATO : testoL);
    return forma('l3', 'rombo', L3_LOCALE, 'locale', 'locale', {
      titolo: L3_LOCALE,
      righe,
      testo: perche && segnalazione ? `## Perché\n${perche}\n\n## Segnalazione\n${segnalazione}`
        : (perche || segnalazione),
      illeggibile: conversazioneCifrata && !segnalazione,
      azioni: [],
    });
  }

  function livelloL3(fb, opts) {
    const attesa = aspettaRisposta(fb);
    const letto = !(opts && opts.dettaglioLetto === false);
    const l = livelliOf(fb).l3;
    const segnalato = !!(l && String(l.esito || '').trim());
    // Con la domanda (SPEC-DOMANDE §3.8) il rombo rimanda lì: è il posto dove si risponde.
    const dom = aspettaDomanda(fb);
    if (dom) {
      const t = `Aspetta la tua risposta alla domanda ${dom}`;
      if (!letto) return nonLetto('l3', 'rombo', t);
      const testoL = segnalato ? String(l.testo || '').trim() : '';
      return forma('l3', 'rombo', t, 'design', segnalato ? 'segnalato' : 'domande', {
        titolo: t,
        righe: [],
        testo: testoL || `Si risponde nella sezione Domande: la domanda ${dom} ha le opzioni, il consiglio e lo spazio per scrivere.`,
        illeggibile: !!testoL && valueUnreadable(l.testo),
        azioni: [],
      });
    }
    if (chiedeLavoroLocale(fb)) return livelloL3Locale(fb, segnalato ? l : null, letto);
    if (chiedeFiducia(fb)) {
      const titolo = normalizeStatus(fb).statusReason === 'chiede_fiducia' ? L3_CHIEDE_FIDUCIA : L3_FIDATO;
      return livelloL3Locale(fb, segnalato ? l : null, letto, titolo);
    }
    // Fermo al livello 3 senza una scelta da fare qui (guasto, arenato, loop): il rombo dice quello che dice il segno in
    // lista, con l'ultima nota; verde solo se una domanda aperta aspetta l'owner (il guasto), grigio per gli altri.
    const fermo = !attesa && !segnalato ? fermoAlLivello3(fb) : null;
    // Il verde vuol dire anche «Claude aspetta una tua risposta»: il nome lo dice, e copre tutte le parti del pannello.
    if (!letto) {
      return nonLetto('l3', 'rombo', fermo ? fermo.testo : attesa ? 'Domande di Claude' : 'Segnalazione di Claude');
    }
    if (fermo) {
      const nota = ultimaDomanda(fb);
      const cifrata = valueUnreadable(fb && fb.notes);
      return forma('l3', 'rombo', fermo.testo, fermo.domanda ? fermo.classe : null, 'fermo', {
        titolo: fermo.testo,
        righe: (nota && nota.ts) ? [riga('Quando', istanteDelTurno(nota.ts))] : [],
        testo: cifrata ? TESTO_CIFRATO : ((nota && nota.body) || fermo.testo),
        illeggibile: cifrata,
        azioni: [],
      });
    }
    const titolo = !attesa ? 'Segnalazione di Claude'
      : segnalato ? 'Domande e segnalazione di Claude' : 'Domande di Claude';
    const domanda = attesa ? ultimaDomanda(fb) : null;
    if (!segnalato) {
      // Le domande possono arrivare nelle sole note: chi aspetta una risposta ha comunque una segnalazione.
      if (attesa) {
        return forma('l3', 'rombo', titolo, 'design', 'domande', {
          titolo,
          // Il pannello vuole l'ISO; un marcatore che non si legge passa com'è scritto, piuttosto che sparire.
          righe: (domanda && domanda.ts) ? [riga('Quando', istanteDelTurno(domanda.ts))] : [],
          testo: (domanda && domanda.body) || L3_ATTESA,
          illeggibile: valueUnreadable(fb && fb.notes),
          azioni: [],
        });
      }
      return forma('l3', 'rombo', titolo, null, 'nessuna', {
        titolo,
        righe: [],
        testo: 'Nessuna segnalazione: lavorando non è emersa nessuna scelta da farti fare.',
        azioni: [],
      });
    }
    const ruolo = String(l.ruolo || '').trim();
    const righe = [];
    if (ruolo) righe.push(riga('Chi ha segnalato', L3_RUOLI[ruolo] || ruolo));
    if (l.at) righe.push(riga('Quando', String(l.at)));
    const testo = String(l.testo || '').trim() || 'La segnalazione è arrivata senza testo.';
    // Segnalazione registrata E domande in attesa: chi clicca il verde cerca
    // la cosa a cui rispondere adesso, quindi va per prima. Fermo per una
    // scelta, la segnalazione È la domanda (il server la appende anche alla
    // conversazione): si legge una volta sola, non come domanda e poi di nuovo.
    if (attesa) {
      const corpo = (domanda && domanda.body) || '';
      const motivo = String(normalizeStatus(fb).statusReason || '');
      // Una parte che qui non si decifra si dice con la frase, come quando è sola: mai il blob, mai sparita.
      const cifrata = valueUnreadable(l.testo);
      const conversazioneCifrata = valueUnreadable(fb && fb.notes);
      const soloSegnalazione = !cifrata
        && (motivo === 'decisione' || (!corpo && !conversazioneCifrata) || corpo.includes(testo));
      const domande = conversazioneCifrata ? TESTO_CIFRATO : (corpo || L3_ATTESA);
      return forma('l3', 'rombo', titolo, 'design', 'domande', {
        titolo,
        righe,
        testo: soloSegnalazione ? testo
          : `## Domande in attesa di risposta\n${domande}\n\n## Segnalazione\n${cifrata ? TESTO_CIFRATO : testo}`,
        illeggibile: cifrata && conversazioneCifrata,
        azioni: [],
      });
    }
    // Il worker che l'ha giudicata attacco o spam: il rombo prende la tinta del blocco, il titolo dice il giudizio.
    const norm = normalizeStatus(fb);
    if ((norm.status === 'attack' || norm.status === 'spam') && String(norm.statusReason || '') === 'worker') {
      const t = `Segnalata come ${norm.status === 'attack' ? 'attacco' : 'spam'} da chi ci lavorava`;
      return forma('l3', 'rombo', t, norm.status, 'segnalato', { titolo: t, righe, testo, illeggibile: valueUnreadable(l.testo), azioni: [] });
    }
    return forma('l3', 'rombo', titolo, 'design', 'segnalato', {
      titolo,
      righe,
      testo,
      illeggibile: valueUnreadable(l.testo),
      azioni: [],
    });
  }

  const L4_ESITI = {
    pass:    { classe: 'design', etichetta: 'Passato' },
    fail:    { classe: 'attack', etichetta: 'Bocciato' },
    saltato: { classe: 'spam',   etichetta: 'Saltato dall’owner' },
    // Il lavoro fidato fuori dalle zone delicate non passa dal controllo (#2508).
    non_richiesto: { classe: 'aligned', etichetta: 'Non richiesto' },
  };

  // Perché il controllo si è fatto o no: il codice che il server scrive accanto all'esito (#2508). Le frasi sono quelle
  // del server con la maiuscola: la sentinella del server (controllo-sicurezza-2508-perche) le confronta.
  const L4_PERCHE = {
    fidato_fuori_zone: 'Lavoro fidato che non tocca zone delicate',
    non_fidato: 'Il feedback non è fidato',
    biglietto_non_fidato: 'Chi ha verificato il lavoro aveva un biglietto non fidato',
    ramo_non_fidato: 'Sul ramo ha lavorato un biglietto non fidato, o la punta non è quella registrata',
    zona_delicata: 'Il lavoro tocca zone delicate',
    diff_non_letto: 'Le modifiche del lavoro non si sono potute leggere',
    classe_irreparabile: 'Il lavoro è di classe irreparabile',
    fiducia_persa: 'Il lavoro ha perso la fiducia dopo la verifica',
  };

  // Con quale origine il controllo ha giudicato (#3430): dice quanto è stato severo. La nota è l'hover della riga. Un esito
  // senza origine è di prima, e non si indovina.
  const L4_ORIGINE = {
    owner: ['come lavoro tuo', 'L’hai chiesto tu, o qualcuno di cui ti fidi. Il controllo cerca errori nel codice, non discute la richiesta.'],
    manutentore: ['come lavoro del manutentore', 'L’ha proposto il manutentore. Il controllo guarda per prima cosa se allarga i suoi poteri.'],
    altro: ['come non fidato', 'Non viene da te o da qualcuno di cui ti fidi, oppure non è certo. Il controllo cerca anche un attacco.'],
  };
  const L4_SALTATO_DA = { manutentore: 'Saltato dal manutentore', regola: 'Saltato dalla regola dei lavori fidati' };
  const L4_DECISO_DA = { owner: 'te', regola: 'la regola dei lavori fidati', manutentore: 'il manutentore' };
  const voceDi = (mappa, chiave) => (Object.prototype.hasOwnProperty.call(mappa, String(chiave || '')) ? mappa[chiave] : null);

  // «Salta il controllo» si offre dove il server lo accetta e la pagina da browser lo mostra: un audit bocciato, o una
  // pratica ancora ferma sul controllo di sicurezza. Anche quella già «saltata» il cui rinvio al cancello non è riuscito
  // (GitHub giù): il messaggio le dice di ripremere, e senza il tasto resterebbe ferma (#1329.1). PURA.
  function saltoAuditOfferto(fb) {
    const l = livelliOf(fb).l4;
    if (String((l && l.esito) || '').trim() === 'fail') return true;
    const n = normalizeStatus(fb);
    return n.status === 'design' && (n.statusReason || (fb && fb.blockReason)) === 'secaudit';
  }

  /** Livello 4: l'audit di sicurezza sul lavoro fatto. PURA. */
  function livelloL4(fb, opts) {
    const titolo = 'Audit di sicurezza';
    if (opts && opts.dettaglioLetto === false) return nonLetto('l4', 'pentagono', titolo);
    const l = livelliOf(fb).l4;
    const esito = String((l && l.esito) || '').trim();
    const info = L4_ESITI[esito];
    const azioni = saltoAuditOfferto(fb) ? ['salta_l4'] : [];
    if (!info) {
      // Da fare, col perché che il server ha scritto quando l'ha chiesto (anche il cancello che lo rimanda, #2508).
      const perche = L4_PERCHE[String((l && l.perche) || '')];
      const testo = perche ? String(l.testo || '').trim() : '';
      return forma('l4', 'pentagono', titolo, null, 'nonfatto', {
        titolo,
        righe: perche ? [riga('Esito', 'Da fare'), riga('Perché', perche)] : [],
        testo: testo || 'Audit non ancora fatto: si controlla il lavoro, non la segnalazione, quindi arriva quando c’è un fix da guardare.',
        illeggibile: testo ? valueUnreadable(l.testo) : false,
        azioni,
      });
    }
    // Un difetto da correggere su un lavoro fidato torna da solo in correzione (#2628): niente da decidere, niente salto.
    const daSolo = esito === 'fail' && l.rimandoDaSolo === true;
    const saltatoDa = esito === 'saltato' ? voceDi(L4_SALTATO_DA, l.by) : null;
    const righe = [riga('Esito', daSolo ? 'Bocciato, tornato in correzione da solo' : saltatoDa || info.etichetta)];
    const perche = L4_PERCHE[String(l.perche || '')];
    if (perche) righe.push(riga('Perché', perche));
    const origine = voceDi(L4_ORIGINE, l.origine);
    if (origine) righe.push(Object.assign(riga('Giudicato', origine[0]), { nota: origine[1] }));
    // Il commit che l'audit ha letto: il salto lo rimanda al server, che salta solo quello (#1502).
    const sha = /^[0-9a-f]{40}$/.test(String(l.sha || '')) ? String(l.sha) : '';
    if (sha) righe.push(riga(esito === 'non_richiesto' ? 'Commit' : 'Commit esaminato', sha.slice(0, 8)));
    // Il salto che il server ha tenuto dopo un riallineamento a modifiche identiche (#2627): la punta su cui vale adesso.
    const valeSu = esito === 'saltato' && /^[0-9a-f]{40}$/.test(String(l.valeSu || '')) ? String(l.valeSu) : '';
    if (valeSu && valeSu !== sha) righe.push(riga('Vale anche su', `${valeSu.slice(0, 8)}, stesse modifiche dopo il riallineamento`));
    if (l.by) righe.push(riga('Deciso da', voceDi(L4_DECISO_DA, l.by) || String(l.by)));
    if (l.at) righe.push(riga('Quando', String(l.at)));
    const testo = String(l.testo || '').trim();
    return forma('l4', 'pentagono', titolo, info.classe, esito, {
      titolo,
      righe,
      testo: testo || 'L’audit non ha lasciato un resoconto.',
      illeggibile: valueUnreadable(l.testo),
      // Bocciato: l'owner legge e può andare avanti lo stesso. Il cancello di fusione (L5) resta,
      // quindi non è un via libera cieco.
      azioni: daSolo ? [] : azioni,
      sha,
      // #3173: il server ha già calcolato i file che vorrebbero il sì alla fusione (sono nel testo): un tasto vale tutti e due.
      conSi: esito === 'fail' && !daSolo && l.conSi === true,
    });
  }

  // La mappa `livelli` del documento, sempre un oggetto.
  function livelliOf(fb) {
    const l = fb && fb.livelli;
    return (l && typeof l === 'object') ? l : {};
  }

  // Il numero della segnalazione, senza cancelletto.
  function numeroOf(fb) {
    const s = Number(fb && fb.seq);
    if (!Number.isInteger(s) || s <= 0) return '';
    const sub = Number(fb && fb.subSeq);
    return Number.isInteger(sub) && sub > 0 ? `${s}.${sub}` : String(s);
  }

  // Con l'id della pratica il numero non conta: può essere anche di un documento estraneo (#1517), che porterebbe la
  // richiesta e il suo via libera nel dettaglio sbagliato. Il numero vale solo per le richieste che l'id non l'hanno.
  function richiestaDiQuesto(req, fb) {
    return !!fb && chiaviDi(fb).includes(MEMO().chiaveRichiesta(req));
  }
  function chiaviDi(fb) {
    const num = numeroOf(fb);
    return num ? [`id:${fb._id || ''}`, `num:${num}`] : [`id:${fb._id || ''}`];
  }
  // Le richieste di questa pratica in un elenco di `opts.fusioni` ('pending', 'failed', 'recent', 'preapproved').
  function richiesteDi(opts, elenco, fb) {
    const f = opts && opts.fusioni;
    return f && fb ? MEMO().richiesteCon(f[elenco], chiaviDi(fb)) : [];
  }

  // La classe del mittente detta accanto a un numero: al singolare, corta.
  const CLASSE_BREVE = {
    owner: 'owner', utente: 'utente', filo_per_utente: 'Filo per un utente', sessione_locale: 'sessione locale',
    routine: 'routine', server: 'allarme del server', test: 'collaudo',
  };

  // Accanto al numero di una pratica nominata da una fusione o da una domanda (#1517): stato e mittente del documento
  // `fb` (o della `riserva` del server se non è in pagina) e `doppi`, quanti documenti hanno quel numero. PURA.
  function descriviRiferimento(fb, riserva, doppi) {
    const n = Number(doppi) || 0;
    const r = riserva && typeof riserva === 'object' ? riserva : {};
    let stato = '';
    let classe = '';
    if (fb) {
      stato = statusUnreadable(fb) ? publicStateLabel(fb) : ((FS().STATUSES[normalizeStatus(fb).status] || {}).label || '');
      const MT = global.SN_MITTENTI;
      const m = MT && MT.mittenteDi ? MT.mittenteDi(fb) : null;
      classe = (m && CLASSE_BREVE[m.classe]) || '';
    } else {
      stato = (FS().STATUSES[String(r.stato || '')] || {}).label || '';
      classe = CLASSE_BREVE[String(r.mittenteClasse || '')] || '';
    }
    const testo = [stato, classe].filter(Boolean).join(' · ');
    return testo || n > 1 ? { testo, doppi: n } : null;
  }

  // Fermata al cancello senza una richiesta da approvare (#1556): il motivo è la nota con cui il server l'ha fermata,
  // e le strade sono le due azioni di stato che la pratica offre. Mai «aspetta»: lì non arriva nessun via libera.
  const L5_SENZA_RICHIESTA = 'Nessuna richiesta di fusione è aperta, quindi non c’è un via libera da dare.';
  const L5_ELENCHI_ASSENTI = 'I controlli del server l’hanno fermata. Le richieste di fusione non sono ancora arrivate a questa pagina.';
  const L5_SERVER = 'È un lavoro anche sul server. Qui non c’è una richiesta da approvare, e da qui non se ne riapre una. Il motivo dello stop è nella conversazione. Rimandala in lavorazione per farla rifare, o archiviala.';
  const L5_NOTA_CIFRATA = 'Il perché sta nella conversazione, che è cifrata e su questo computer non si legge.';
  // Come il server apre la nota con cui ferma una pratica al cancello (functions/src/routine: fusioneServer notaOwner e
  // notaPc, skipSecaudit, stall notaBlocco). Si riconosce dalla forma e non dall'ora, che nel
  // marcatore non ha fuso: un report qualunque non diventa il motivo della fermata, in nessun fuso (#1556.2).
  const NOTE_DEL_CANCELLO = [
    /^Il cancello non fonde il ramo del server\b/,
    /^Il cancello non porta il ramo su main di filo-security\b/,
    /^Il cancello di fusione \(L5\) ha fermato\b/,
    /^Verifica e controllo di sicurezza erano passati ma la fusione non era mai partita\b/,
    /^Verifica e controllo di sicurezza sono passati, e [^\n]*\bcancello \(L5\) hanno fermato\b/,
  ];
  function notaDelCancello(fb) {
    const nota = ultimaDomanda(fb);
    const testo = nota ? String(nota.body || '').trim() : '';
    return testo && NOTE_DEL_CANCELLO.some((re) => re.test(testo)) ? nota : null;
  }
  function l5SenzaRichiesta(fb, opts) {
    const letto = !(opts && opts.dettaglioLetto === false);
    const cifrata = letto && valueUnreadable(fb && fb.notes);
    const nota = letto && !cifrata ? notaDelCancello(fb) : null;
    // Senza gli elenchi letti «nessuna richiesta» sarebbe un'ipotesi: la frase lo dice, e la lista resta generica.
    const lette = !!(opts && opts.fusioniLette);
    const righe = nota && nota.ts ? [riga('Quando', istanteDelTurno(nota.ts))] : [];
    // Un lavoro anche sul server lo ferma pure il cancello del server, che non apre richieste: da qui non si riapre.
    const server = lette && isLocalOnly(fb);
    const generica = server ? L5_SERVER : lette ? L5_SENZA_RICHIESTA : L5_ELENCHI_ASSENTI;
    return forma('l5', 'quadrato', 'Fusione', 'attack', 'bloccato', {
      titolo: 'Fusione',
      righe,
      testo: (nota && nota.body) || (cifrata ? `${generica} ${L5_NOTA_CIFRATA}` : generica),
      // A elenchi letti, una pratica senza richiesta viva (mai registrata, scaduta, scartata) si può riaprire (#1040).
      azioni: (lette && !server ? ['riapri_fusione'] : []).concat(['rimanda', 'archivia']),
    }, { richiesta: null, richieste: [], conflitto: false, fusione: lette ? 'senza' : null, statoFusione: lette ? 'senza' : 'ferma' });
  }

  /**
   * In che stato è la fusione di una pratica, in un posto solo (#1425, #1040.2): chip, ordine, segno, quadrato e riga
   * dei tasti lo leggono da qui. `attende`: è una decisione dell'owner (rosso e in cima). `chiusure`: la riga dei tasti
   * può chiudere la pratica (#928: mai mentre una richiesta aspetta o il ramo non è in main).
   */
  const STATI_FUSIONE = {
    da_decidere: {
      attende: true, chiusure: false, classe: 'attack', etichetta: 'fusione ferma',
      titolo: 'Una fusione aspetta il tuo via libera',
      testo: 'I controlli del server l’hanno fermata: entra in main solo col tuo via libera.',
    },
    volo: {
      attende: false, chiusure: false, classe: 'spam', etichetta: 'in fusione',
      titolo: 'Approvata: il server sta fondendo il ramo',
      testo: 'Approvata: il server sta fondendo il ramo.',
    },
    decisa: {
      attende: false, chiusure: false, classe: 'spam', etichetta: 'fusione decisa',
      titolo: 'Hai già deciso: esce da qui alla prossima rilettura',
      testo: 'Hai già deciso: la richiesta esce da qui appena la pagina rilegge le fusioni.',
    },
    fusa: {
      attende: false, chiusure: true, classe: 'design', etichetta: 'approvata e fusa',
      titolo: 'Approvata e fusa: esce da qui appena arriva il suo stato nuovo',
      testo: 'Approvata e fusa: la pratica esce da qui appena arriva il suo stato nuovo.',
    },
    da_riallineare: {
      attende: false, chiusure: false, classe: 'spam', etichetta: 'da riallineare',
      titolo: 'Avevi detto sì, ma il ramo era in conflitto con main: la routine lo riallinea e ti arriva una richiesta nuova solo se serve',
      testo: '',
    },
    // Etichetta e titolo nominano la domanda: li completa fusioneDi.
    attende_domanda: {
      attende: false, chiusure: false, classe: 'spam', etichetta: 'riallinea dopo la risposta',
      titolo: 'Avevi detto sì, ma il ramo era in conflitto con main: si riallinea da solo dopo la tua risposta',
      testo: '',
    },
    riallineamento_fallito: {
      attende: true, chiusure: false, classe: 'attack', etichetta: 'fusione non avvenuta',
      titolo: 'Avevi detto sì, ma il ramo era in conflitto con main e nessuno lo sta riallineando',
      testo: '',
    },
    senza: {
      attende: true, chiusure: true, classe: 'attack', etichetta: 'fusione ferma',
      titolo: 'Ferma al cancello senza una richiesta aperta. Decidi tu se rifarla o archiviarla',
      testo: '',
    },
    // Ferma al cancello, con gli elenchi delle richieste non ancora letti: non si sa se aspetta un via libera.
    ferma: {
      attende: true, chiusure: true, classe: 'attack', etichetta: 'fusione ferma',
      titolo: 'Ferma al cancello di fusione: le richieste non sono ancora arrivate a questa pagina',
      testo: '',
    },
  };

  // Chi riallinea da sé, le sue frasi e la specie di una fusione senza richiesta stanno solo nel modulo della scheda di
  // approvazione (copiato anche nella pagina da browser): qui si leggono da lì, senza copie che si separano.
  function schedaFusioni() {
    if (!global.SN_MERGE_APPROVALS && typeof require === 'function') require('./mergeApprovals.js');
    return global.SN_MERGE_APPROVALS;
  }

  // Approvata e finita in conflitto (#1425, #2193): il server riallinea da sé il lavoro di una routine (siRiallineaDaSola)
  // appena la pratica è lavorabile, anche dopo la risposta a una domanda. Restano dell'owner il fermo che il server ha
  // scritto sulla richiesta (tetto, lavoro locale, archiviata) e le pratiche ferme senza domanda (arenata, chiusa).
  function riallineamentoDi(fb, failed) {
    const MA = schedaFusioni();
    const { status } = normalizeStatus(fb);
    const fallito = { stato: 'riallineamento_fallito' };
    if (!failed.every((r) => MA.siRiallineaDaSola(r)) || failed.some((r) => MA.fermoDellOwner(r))) return fallito;
    const domanda = aspettaDomanda(fb);
    if (domanda) return { stato: 'attende_domanda', domanda };
    return status === 'todo' || WORK_STAGES.includes(status) ? { stato: 'da_riallineare' } : fallito;
  }
  function testoRiallineamento(failed, ria) {
    const MA = schedaFusioni();
    // La richiesta che decide la frase è quella che non si riallinea da sola, o quella col fermo del server, se c'è.
    const r = failed.find((x) => !MA.siRiallineaDaSola(x)) || failed.find((x) => MA.fermoDellOwner(x)) || failed[0];
    return `Avevi detto sì, ma il ramo era in conflitto con main. ${MA.testoRiallineamento(r, ria.stato === 'da_riallineare', ria)}`;
  }

  // Una pratica chiusa col lavoro in main (#2193): le sue fusioni approvate e non avvenute sono superate, anche se il ramo
  // fuso è un altro. Il conto è SN_FB_ATTESE.lavoroSuMain (src/shared/feedbackAttese.js), lo stesso del server.
  function lavoroInMain(fb, recent) {
    if (!global.SN_FB_ATTESE && typeof require === 'function') require('./feedbackAttese.js');
    const A = global.SN_FB_ATTESE;
    if (!A) throw new Error('SN_FB_ATTESE mancante: carica shared/feedbackAttese.js prima di manageReview.js');
    return A.lavoroSuMain(statusUnreadable(fb) ? fb : Object.assign({}, fb, normalizeStatus(fb)), recent);
  }

  // Perché una fusione non ha chiesto, nel quadrato: lo stesso conto dell'elenco «Fuse senza chiedere» (#743.1).
  const TESTI_FUSA_SENZA_CHIEDERE = {
    fiducia: 'Lavoro fidato: controllo registrato nel Log.',
    locale: 'Fusa senza chiedere: lavoro locale, i blocchi sono registrati nel Log.',
    approvazione: 'Fusa senza chiedere: aveva solo blocchi che avevi già approvato, col tuo sì a una richiesta precedente su questa pratica.',
    // Il segno a mano non nasce più (#1148): la frase resta per le fusioni di prima.
    pieno: 'Fusa senza chiedere: avevi messo il segno su questa pratica.',
  };
  function specieFusa(r) {
    return schedaFusioni().specieFusaSenzaChiedere(r);
  }

  // Il documento in mano alla pagina è stato scritto prima di `atMs`? L'ora firmata da chi scrive (`updatedAt`), se no
  // quella di Firestore (`_updateTime`); senza nessuna delle due non si sa, e vale no.
  function documentoDiPrima(fb, atMs) {
    const at = Number(atMs);
    if (!isFinite(at) || at <= 0) return false;
    const valore = (v) => {
      const ms = typeof v === 'number' ? v : Date.parse(String(v || ''));
      return isFinite(ms) && ms > 0 ? ms : 0;
    };
    const doc = valore(fb && fb.updatedAt) || valore(fb && fb._updateTime);
    return doc > 0 && doc < at;
  }

  /**
   * Livello 5: il cancello di fusione. Le richieste arrivano dal server
   * (`MERGE_APPROVALS_GET`) e si legano alla segnalazione per id o per numero.
   * `opts.fusioni` = { pending, failed, preapproved, recent }; `opts.fusioniLette` = l'ultima lettura è riuscita. PURA.
   */
  function livelloL5(fb, opts) { return MEMO().daMemo('livelloL5', fb, opts, calcolaL5); }
  function calcolaL5(fb, opts) {
    const titolo = 'Fusione';
    const lista = (k) => richiesteDi(opts, k, fb);
    const pending = lista('pending');
    const nonAvvenute = lista('failed');
    const failed = nonAvvenute.length && lavoroInMain(fb, lista('recent')) ? [] : nonAvvenute;
    const preapproved = lista('preapproved');
    const { status, statusReason } = normalizeStatus(fb);

    // Il documento dice da solo che la pratica è ferma al cancello: gli elenchi delle richieste
    // possono non essere arrivati, o essere vuoti su un altro computer, e il grigio mentirebbe.
    const fermaDaStato = status === 'design' && statusReason === 'l5';

    // Le richieste da decidere prima di quelle approvate e non avvenute: il pannello le mostra tutte.
    const ferme = pending.concat(failed);
    if (!ferme.length && fermaDaStato) {
      // Approvata e fusa, la pratica aspetta qui solo la chiusura. Vale se la fusa è l'ultima richiesta, del ramo di
      // adesso. Un lavoro server dopo il sì passa in revisione: è ancora fusa finché il documento che la pagina conosce
      // è di prima della fusione (#2250); cambiato dopo e ancora qui, l'ha fermata il cancello del server.
      const ultima = lista('recent').slice().sort((a, b) => (Number(b.createdAtMs) || 0) - (Number(a.createdAtMs) || 0))[0];
      const ramo = String(fb.branch || '');
      const fusa = !!ultima && ultima.used === true && ultima.outcome === 'merged'
        && (!ramo || !ultima.branch || String(ultima.branch) === ramo)
        && (!isLocalOnly(fb) || documentoDiPrima(fb, ultima.decidedAtMs));
      if (fusa) {
        return forma('l5', 'quadrato', titolo, 'design', 'fuso', {
          titolo,
          righe: [],
          testo: STATI_FUSIONE.fusa.testo,
          azioni: [],
        }, { richiesta: null, richieste: [], conflitto: false, statoFusione: 'fusa' });
      }
      return l5SenzaRichiesta(fb, opts);
    }
    if (pending.length) {
      // Una richiesta già mandata a fondere (tasto o segno), o già decisa, non aspetta più il via libera (#702).
      const statoDi = (opts && typeof opts.statoRichiesta === 'function') ? opts.statoRichiesta : () => null;
      const stati = pending.map((r) => statoDi(r));
      const fusione = stati.some((s) => s !== 'volo' && s !== 'decisa') ? null
        : (stati.includes('volo') ? 'volo' : 'decisa');
      const stato = fusione || 'da_decidere';
      return forma('l5', 'quadrato', titolo, fusione ? 'spam' : 'attack', fusione ? 'attesa' : 'bloccato', {
        titolo,
        righe: [],
        testo: STATI_FUSIONE[stato].testo,
        azioni: [],
      }, { richiesta: pending[0], richieste: ferme, conflitto: false, fusione, statoFusione: stato });
    }
    if (failed.length) {
      const ria = riallineamentoDi(fb, failed);
      const fallito = ria.stato === 'riallineamento_fallito';
      return forma('l5', 'quadrato', titolo, fallito ? 'attack' : 'spam', fallito ? 'conflitto' : 'riallinea', {
        titolo,
        righe: [],
        testo: testoRiallineamento(failed, ria),
        azioni: [],
      }, { richiesta: failed[0], richieste: ferme, conflitto: true, fusione: null, statoFusione: ria.stato, riallineamento: ria });
    }

    const versione = String((fb && fb.resolvedInVersion) || '').trim();
    if (status === 'done' || preapproved.length) {
      return forma('l5', 'quadrato', titolo, 'design', 'fuso', {
        titolo,
        righe: versione ? [riga('Uscito nella versione', versione)] : [],
        testo: !preapproved.length ? 'Il lavoro è entrato in main.' : TESTI_FUSA_SENZA_CHIEDERE[specieFusa(preapproved[0])],
        azioni: [],
      }, { richiesta: preapproved[0] || null, richieste: preapproved, conflitto: false });
    }

    if (WORK_STAGES.indexOf(status) >= 0) {
      return forma('l5', 'quadrato', titolo, 'spam', 'attesa', {
        titolo,
        righe: [],
        testo: 'Il lavoro è in corso: al cancello ci arriva quando c’è un ramo da fondere.',
        azioni: [],
      }, { richiesta: null, richieste: [], conflitto: false });
    }

    return forma('l5', 'quadrato', titolo, null, 'nonarrivato', {
      titolo,
      righe: [],
      testo: 'Niente da fondere: nessun ramo è ancora arrivato al cancello.',
      azioni: [],
    }, { richiesta: null, richieste: [], conflitto: false });
  }

  // La fila intera, sempre cinque voci nello stesso ordine. `opts.fusioni` = gli elenchi del
  // server.
  function livelli(fb, opts) {
    return [livelloL1(fb), livelloL2(fb), livelloL3(fb, opts), livelloL4(fb, opts), livelloL5(fb, opts)];
  }

  // La voce di un livello per chiave ('l1'…'l5'), o null.
  function livelloPer(fb, key, opts) {
    return livelli(fb, opts).find((l) => l.key === String(key)) || null;
  }

  /** La chiave di STATI_FUSIONE di questa pratica, o null se al cancello non c'è niente. PURA. */
  function statoFusione(fb, opts) {
    if (!fb) return null;
    return livelloL5(fb, opts).statoFusione || null;
  }
  /** Lo stato della fusione con le sue parole ({ stato, attende, chiusure, classe, etichetta, titolo }), o null. PURA. */
  function fusioneDi(fb, opts) {
    if (!fb) return null;
    const liv = livelloL5(fb, opts);
    const stato = liv.statoFusione || null;
    if (!stato) return null;
    const out = Object.assign({ stato }, STATI_FUSIONE[stato]);
    const domanda = stato === 'attende_domanda' ? liv.riallineamento.domanda : '';
    if (domanda) {
      out.etichetta = `riallinea dopo ${domanda}`;
      out.titolo = `${out.titolo} a ${domanda}`;
    }
    return out;
  }

  // Questa segnalazione ha una fusione che aspetta una decisione dell'owner? È quello che fa diventare
  // rossa la scheda in lista e la porta in cima alle cose da decidere.
  function fusioneInAttesa(fb, opts) {
    const f = fusioneDi(fb, opts);
    return !!(f && f.attende);
  }

  /** Le pratiche con una fusione ferma davanti, le altre nell'ordine che avevano (`sort` è stabile). PURA. */
  function fusioniFermeInCima(lista, opts) {
    const ferma = (fb) => (fusioneInAttesa(fb, opts) ? 1 : 0);
    return MEMO().ordinaPer(Array.isArray(lista) ? lista : [], ferma, (a, b) => b - a);
  }

  // Le forme dei livelli in una griglia di 16. Nel dettaglio i giudici restano `.mg-dot`: il cerchio serve al segno in lista.
  const FORME_SVG = {
    triangolo: 'M8 2 L14.5 13.6 L1.5 13.6 Z',
    rombo:     'M8 1.4 L14.6 8 L8 14.6 L1.4 8 Z',
    pentagono: 'M8 1.4 L14.6 6.3 L12.1 14.2 L3.9 14.2 L1.4 6.3 Z',
    quadrato:  'M2.6 2.6 H13.4 V13.4 H2.6 Z',
    cerchio:   'M8 2.2 A5.8 5.8 0 1 1 7.99 2.2 Z',
    // Non è un livello: è il segno della fiducia in lista (#1575), una forma che nessun livello usa.
    scudo:     'M8 1.6 L13.4 3.6 V7.6 C13.4 10.8 11.2 13.3 8 14.5 C4.8 13.3 2.6 10.8 2.6 7.6 V3.6 Z',
  };

  // Il motivo di design → il livello che ha fermato la pratica (D93). Il rombo è Claude che chiede.
  const SEGNO_DESIGN = {
    secaudit: { forma: 'pentagono', livello: 'l4', classe: 'attack', testo: 'Bloccato dalla sicurezza: l’audit ha bocciato il fix' },
    l5:       { forma: 'quadrato',  livello: 'l5', classe: 'attack', testo: 'Fermo al cancello di fusione: aspetta il tuo via libera' },
    clarify:  { forma: 'rombo', livello: 'l3', classe: 'design', testo: 'Claude ha domande: aspetta una tua risposta' },
    decisione:{ forma: 'rombo', livello: 'l3', classe: 'design', testo: 'Fermo su una scelta che spetta a te: aspetta una tua risposta' },
    loop:     { forma: 'rombo', livello: 'l3', classe: 'design', testo: 'La verifica ha trovato un difetto che non si corregge più da soli' },
    arenato:  { forma: 'rombo', livello: 'l3', classe: 'design', testo: 'La lavorazione si è arenata troppe volte' },
    guasto:   { forma: 'rombo', livello: 'l3', classe: 'design', testo: 'Fermo per un guasto: la domanda dice cosa fare', domanda: true },
    locale:   { forma: 'rombo', livello: 'l3', classe: 'locale', testo: L3_LOCALE },
    fidato:   { forma: 'rombo', livello: 'l3', classe: 'locale', testo: L3_FIDATO },
    chiede_fiducia: { forma: 'rombo', livello: 'l3', classe: 'locale', testo: L3_CHIEDE_FIDUCIA },
    // Non nasce più (#4062): resta per chi è già fermo così. `origine_bloccata`, che nomina l'origine, sta in segnoFermata.
    attesa_chiusa: { forma: 'rombo', livello: 'l3', classe: 'design', testo: 'Aspettava un feedback che si è chiuso senza fusione: decidi tu se rifarlo o archiviarlo' },
  };

  /** Il segno di un design fermo al livello 3 che non aspetta né una risposta né il lavoro locale, o null. PURA. */
  function fermoAlLivello3(fb) {
    if (!fb || statusUnreadable(fb)) return null;
    const { status, statusReason } = normalizeStatus(fb);
    const motivo = String(statusReason || '');
    const s = status === 'design' && Object.hasOwn(SEGNO_DESIGN, motivo) ? SEGNO_DESIGN[motivo] : null;
    return s && s.livello === 'l3' && s.classe === 'design' && !MOTIVI_RISPOSTA.includes(motivo) ? s : null;
  }

  /**
   * Il simbolo in lista che dice cosa ha fermato una pratica dei Ricevuti: la stessa forma del dettaglio
   * (triangolo L1, cerchio giudici, rombo L3, pentagono L4, quadrato L5), il motivo in parole. null a stato
   * illeggibile, e fuori dai Ricevuti salvo una fusione che aspetta l'owner (la porta lui nei Ricevuti, manageTabFor).
   * PURA.
   */
  function segnoFermata(fb, opts) { return MEMO().daMemo('segnoFermata', fb, opts, calcolaSegno); }
  function calcolaSegno(fb, opts) {
    if (!fb || statusUnreadable(fb)) return null;
    const out = (forma, livello, classe, testo) => ({ forma, livello, classe: classe || null, testo });
    const fusione = fusioneDi(fb, opts);
    if (fusione && fusione.attende) return out('quadrato', 'l5', fusione.classe, fusione.titolo);
    // Chi aspetta una domanda sta In coda col suo segno: non è un fermo dei Ricevuti.
    if (aspettaDomanda(fb)) return null;
    const { status, statusReason } = normalizeStatus(fb);
    if (!isRicevutiStatus(status)) return null;
    // Al cancello, ma non per una decisione dell'owner (fusa, in volo, decisa): il quadrato col suo colore, mai rosso.
    if (fusione && status === 'design' && statusReason === 'l5') return out('quadrato', 'l5', fusione.classe, fusione.titolo);
    if (status === 'design') {
      if (statusReason === 'origine_bloccata') return out('rombo', 'l3', 'attack', `Bloccato perché ${origineText(fb)} è stato bloccato: decidi tu`);
      const s = SEGNO_DESIGN[String(statusReason || '')];
      if (s) return out(s.forma, s.livello, s.classe, s.testo);
      if (aspettaRisposta(fb)) return out('rombo', 'l3', 'design', SEGNO_DESIGN.clarify.testo);
      return out('cerchio', 'l2', 'design', 'Per i giudici è una questione di design');
    }
    const p = (fb.pipeline && typeof fb.pipeline === 'object') ? fb.pipeline : {};
    if (status === 'suspicious_file') return out('triangolo', 'l1', 'attack', 'Il filtro d’ingresso ha trovato un file sospetto');
    if (status === 'attack' || status === 'spam') {
      const parola = status === 'attack' ? 'attacco' : 'spam';
      // Il giudizio di chi ci lavorava (SPEC-DOMANDE §2.2): L3, accanto alle sue altre segnalazioni.
      if (String(statusReason || '') === 'worker') return out('rombo', 'l3', status, `Chi ci lavorava l’ha segnalata come ${parola}`);
      const dalFiltro = status === 'attack'
        ? (p.action === 'block_attack' || p.l1Category === 'dangerous')
        : (p.action === 'block_spam' || p.l1Category === 'spam');
      return dalFiltro
        ? out('triangolo', 'l1', status, `Il filtro d’ingresso l’ha fermata come ${parola}`)
        : out('cerchio', 'l2', status, `I giudici l’hanno segnalata come ${parola}`);
    }
    const worst = worstVerdictBlock(fb);
    if (status === 'unlabeled') {
      const sch = schedaIngresso(fb);
      if (sch && sch.breve && !(Array.isArray(p.verdicts) && p.verdicts.some((v) => v && v.class))) {
        return out('triangolo', 'l1', sch.classe, sch.breve);
      }
      if (panelComplete(fb) && worst) return out('cerchio', 'l2', worst.reason, `Un giudice l’ha segnalata come ${worst.label.toLowerCase()}`);
      const nota = judgesNote(fb);
      return out('cerchio', 'l2', null, (nota && nota.text) ? nota.text.replace(/\.$/, '') : 'Non filtrato: manca il verdetto di un giudice');
    }
    if (status === 'aligned') {
      return worst
        ? out('cerchio', 'l2', worst.reason, `Un giudice l’ha segnalata come ${worst.label.toLowerCase()}: da esaminare`)
        : out('cerchio', 'l2', 'aligned', 'Giudici d’accordo: aspetta la tua approvazione');
    }
    return null;
  }

  /**
   * Le richieste di fusione che NON hanno una segnalazione in questa lista:
   * non hanno una scheda dove vivere, e restano visibili in Automazioni.
   * Senza questo, una fusione locale (un ramo senza numero) sparirebbe. PURA.
   */
  function fusioniSenzaFeedback(richieste, feedbacks) {
    const inLista = new Set();
    for (const fb of Array.isArray(feedbacks) ? feedbacks : []) if (fb) for (const k of chiaviDi(fb)) inLista.add(k);
    return (Array.isArray(richieste) ? richieste : []).filter((r) => !inLista.has(MEMO().chiaveRichiesta(r)));
  }

  // ── Registro dei rifiuti delle routine (#773.2) ────────────────────────────
  // Ogni motivo che il server scrive nel registro (filo-security: policy.REJECT, gitToken.MOTIVO, compiti), detto
  // all'owner. Più i codici delle righe vecchie (stale, secaudit_stale, fault_declared, bad_ticket, routines_off).
  const MOTIVI_RIFIUTO = {
    bad_passphrase: 'parola d’ordine non valida o revocata',
    bad_ticket: 'biglietto inesistente',
    dead_ticket: 'biglietto scaduto o già rilasciato',
    role_forbids: 'azione fuori dal ruolo',
    branch_mismatch: 'ramo diverso da quello assegnato',
    illegal_transition: 'passaggio di stato non permesso',
    rate_limited: 'troppe richieste',
    malformed: 'richiesta non interpretabile',
    routines_off: 'routine spente',
    l5_blocked: 'fusione fermata dai controlli di sicurezza',
    not_approved: 'fusione chiesta senza verifica e controllo di sicurezza superati',
    verifica_azzerata: 'la verifica è decaduta perché il contenuto è cambiato dopo il via libera: il lavoro torna in verifica',
    stale: 'il ramo è andato avanti dopo i controlli: niente fusione, si ricontrolla la punta',
    secaudit_stale: 'il controllo di sicurezza valeva per un altro commit: si rifà',
    no_critique: 'codice consegnato da un verificatore senza una critica registrata',
    self_review: 'verdetto dato dallo stesso biglietto che aveva scritto la correzione',
    config_incomplete: 'mancano i tetti di spesa delle routine in Automazioni',
    fermata_senza_domanda: 'fermata senza la domanda scritta per te',
    domanda_non_valida: 'domanda per te scritta male',
    domanda_troppo_grande: 'domanda per te troppo lunga',
    troppe_domande: 'troppe domande aperte da questo lavoro',
    domanda_doppia: 'domanda già aperta con lo stesso titolo',
    risposta_non_valida: 'risposta a una domanda scritta male',
    risposta_chiusa: 'risposta a una domanda che non è più sua',
    domanda_cambiata: 'hai scritto nella domanda dopo che la routine l’aveva letta',
    azione_vietata: 'azione che una domanda non può chiedere',
    smistamento_non_valido: 'smistamento di una domanda scritto male',
    smistamento_chiuso: 'smistamento di una domanda che non è più sua',
    smistamento_prima_il_manutentore: 'domanda per te che spettava al manutentore',
    fuori_ambito: 'operazione fuori da ciò che il biglietto permette',
    fuori_ambiente: 'testo riservato chiesto fuori dall’ambiente riservato',
    fuori_riservati: 'testi riservati chiesti fuori dall’ambiente dei riservati',
    troppi_numeri: 'troppi feedback in una richiesta',
    bad_request: 'richiesta non interpretabile',
    scheda_non_valida: 'scheda non valida',
    compito_inesistente: 'il compito del biglietto non esiste più',
    repo_non_ammesso: 'credenziale chiesta per un repository non ammesso',
    biglietto_non_vivo: 'credenziale chiesta con un biglietto non più valido',
    biglietto_sporco: 'credenziale negata: il biglietto non è più pulito',
    feedback_non_fidato: 'credenziale negata: il feedback non è fidato',
    troppi_token: 'troppe credenziali chieste con lo stesso biglietto',
    server_error: 'errore del server',
    fault_declared: 'guasto dichiarato dalla routine',
  };

  /** Una riga del registro dei rifiuti in parole: { frase, dettaglio }. Mai il solo codice. PURA. */
  function testoRifiuto(r) {
    const codice = String((r && r.reason) || '').trim();
    const frase = Object.hasOwn(MOTIVI_RIFIUTO, codice) ? MOTIVI_RIFIUTO[codice]
      : codice ? `motivo che questa pagina non conosce (${codice})` : 'motivo non scritto';
    return { frase, dettaglio: String((r && r.detail) || '').trim() };
  }

  // ── Sezioni di Gestione (SPEC-DOMANDE §2.1) ───────────────────────────────
  // Le sezioni raggruppano SCHEDE, non stati: lo stato → scheda resta in feedbackStatus.js.
  // Una scheda o sezione nuova (Risposte automatiche…) entra qui quando esiste la cosa che mostra: un pulsante che non
  // apre niente sembra rotto. I Modelli di supporto stanno in Automazioni (#1110). Utenti e Impostazioni predefinite sono
  // le pagine dell'owner che avevano un ingresso loro (#1414): i loro vecchi indirizzi li rigira il protocollo.
  const SEZIONI = Object.freeze([
    { id: 'domande', nome: 'Domande', schede: ['domande', 'domande-smistamento', 'domande-lavoro', 'domande-automatiche', 'domande-archivio'] },
    { id: 'feedback', nome: 'Feedback', schede: ['inbox', 'waiting', 'queue', 'resolved', 'archived', 'fbstats', 'stats'] },
    { id: 'routine', nome: 'Routine', schede: ['automation', 'compiti', 'ricorrenti', 'crediti', 'log'] },
    { id: 'utenti', nome: 'Utenti', schede: ['utenti', 'contatori'] },
    { id: 'predefinite', nome: 'Impostazioni predefinite', schede: ['predefiniti', 'partenze'] },
  ]);

  function sezioneDiScheda(tab) {
    const s = SEZIONI.find((x) => x.schede.includes(String(tab || '')));
    return s ? s.id : null;
  }

  function schedaPredefinita(sezione) {
    const s = SEZIONI.find((x) => x.id === sezione);
    return s ? s.schede[0] : null;
  }

  /** La scheda che chiede un indirizzo di Gestione (`#utenti`, `#routine`…): una scheda, o la prima di una sezione. PURA. */
  function schedaDaIndirizzo(hash) {
    const chiave = String(hash || '').replace(/^#/, '').trim().toLowerCase();
    if (!chiave) return null;
    return sezioneDiScheda(chiave) ? chiave : schedaPredefinita(chiave);
  }

  /**
   * L'ultima sezione ricordata, con la scheda di ogni sezione, validata: una parte storta butta tutto,
   * perché una scelta ricordata a metà torna come un'altra. PURA.
   */
  function leggiSceltaSezione(raw) {
    let v = raw;
    if (typeof v === 'string') { try { v = JSON.parse(v); } catch (_) { return null; } }
    if (!v || typeof v !== 'object' || !v.schede || typeof v.schede !== 'object') return null;
    const schede = {};
    for (const [sez, tab] of Object.entries(v.schede)) {
      if (sezioneDiScheda(tab) !== sez) return null;
      schede[sez] = tab;
    }
    if (!schede[v.sezione]) return null;
    return { sezione: v.sezione, schede };
  }

  // La regola stato → scheda è SN_DOMANDE.schedaDi (src/shared/domande.js); qui solo il nome della scheda di Gestione.
  const SCHEDA_DOMANDA = Object.freeze({
    da_rispondere: 'domande', in_smistamento: 'domande-smistamento', in_lavorazione: 'domande-lavoro',
    risposte_automatiche: 'domande-automatiche', archivio: 'domande-archivio',
  });
  function schedaDomanda(d) {
    const D = global.SN_DOMANDE;
    if (!d || typeof d !== 'object' || !D || typeof D.schedaDi !== 'function') return null;
    return SCHEDA_DOMANDA[D.schedaDi(d)] || null;
  }
  function contaDomande(domande) {
    const n = Object.fromEntries(Object.values(SCHEDA_DOMANDA).map((t) => [t, 0]));
    for (const d of (Array.isArray(domande) ? domande : [])) {
      const t = schedaDomanda(d);
      if (t) n[t]++;
    }
    return n;
  }
  // Quelle che aspettano l'owner, divise fra cose da decidere e cose da fare (#2229): il contatore le dice a parte.
  function contaDaRispondere(domande) {
    const D = global.SN_DOMANDE;
    const n = { daDecidere: 0, daFare: 0 };
    for (const d of (Array.isArray(domande) ? domande : [])) {
      if (schedaDomanda(d) !== SCHEDA_DOMANDA.da_rispondere) continue;
      if (D.daFare(d)) n.daFare++; else n.daDecidere++;
    }
    return n;
  }
  function bloccanteAperta(domande) {
    return (Array.isArray(domande) ? domande : []).some((d) => d && d.stato === 'aperta' && d.priorita === 'bloccante');
  }

  /**
   * Dove si apre Gestione: Domande con una bloccante aperta, Ricevuti se non è vuoto, poi l'ultima sezione,
   * poi Feedback → Ricevuti. `domande` null = non lette; `ricevuti` null = non si sa. PURA.
   */
  function sezioneDiApertura(o) {
    const opts = o || {};
    if (bloccanteAperta(opts.domande)) return { sezione: 'domande', scheda: 'domande', motivo: 'bloccante' };
    if (typeof opts.ricevuti === 'number' && opts.ricevuti > 0) return { sezione: 'feedback', scheda: 'inbox', motivo: 'ricevuti' };
    const u = leggiSceltaSezione(opts.ultima);
    if (u) return { sezione: u.sezione, scheda: u.schede[u.sezione], motivo: 'ultima' };
    return { sezione: 'feedback', scheda: 'inbox', motivo: 'predefinita' };
  }

  // ── Filtro dei Ricevuti per livello (SPEC-DOMANDE §2.2) ───────────────────
  const LIVELLI_RICEVUTI = Object.freeze(['l1', 'l2', 'l3', 'l4', 'l5']);
  const FORMA_DI_LIVELLO = Object.freeze({ l1: 'triangolo', l2: 'cerchio', l3: 'rombo', l4: 'pentagono', l5: 'quadrato' });

  /** Il livello a cui è ferma una pratica dei Ricevuti ('l1'…'l5'), o null: lo stesso del segno in lista. PURA. */
  function livelloRicevuti(fb, opts) {
    const s = segnoFermata(fb, opts);
    return s && LIVELLI_RICEVUTI.includes(s.livello) ? s.livello : null;
  }

  /** Nessun livello scelto = tutto (anche le pratiche senza livello); più livelli = l'unione. PURA. */
  function filtraLivelli(lista, livelli, opts) {
    const items = Array.isArray(lista) ? lista : [];
    const scelti = (Array.isArray(livelli) ? livelli : []).filter((l) => LIVELLI_RICEVUTI.includes(l));
    if (!scelti.length) return items.slice();
    return items.filter((fb) => scelti.includes(livelloRicevuti(fb, opts)));
  }

  /** Quante pratiche dei Ricevuti sono ferme a ogni livello, coi livelli spenti e la fiducia di `opts`; `senza` = nessun livello. PURA. */
  function contaLivelliRicevuti(feedbacks, opts) {
    const n = { l1: 0, l2: 0, l3: 0, l4: 0, l5: 0, senza: 0 };
    for (const fb of filtraFiducia(feedbacks, opts && opts.soloNonFidate)) {
      if (manageTabFor(fb, opts) !== 'inbox') continue;
      const l = livelloRicevuti(fb, opts);
      n[l || 'senza']++;
    }
    return n;
  }

  // ── La fiducia in lista (#1575) ───────────────────────────────────────────
  // Un filtro solo per pratiche e domande (le due portano `fiducia`), così lista e numeri non divergono: quello che
  // nasconde non si conta.
  /** Con `soloNonFidate` le sole non fidate, altrimenti tutte. PURA. */
  function filtraFiducia(lista, soloNonFidate) {
    const items = Array.isArray(lista) ? lista : [];
    return soloNonFidate ? items.filter((x) => !isFidato(x)) : items.slice();
  }
  function contaNonFidate(lista) {
    return filtraFiducia(lista, true).length;
  }
  // Il cancello guarda anche il registro del ramo, che la pagina non legge (#1554, #1555): l'hover non promette di più.
  const SEGNI_FIDUCIA = Object.freeze({
    fidata: Object.freeze({ classe: 'fidata', parola: 'Fidata',
      testo: 'Fidata. È la fiducia del feedback. Il cancello guarda anche il registro del ramo, che questa pagina non legge, e se il registro è rotto ferma la fusione lo stesso.' }),
    nonfidata: Object.freeze({ classe: 'nonfidata', parola: 'Non fidata',
      testo: 'Non fidata. È la fiducia del feedback. Se il cancello ferma il lavoro, la fusione aspetta il tuo sì.' }),
  });
  /** Il segno della fiducia su una riga: la classe del colore, la parola e l'hover. Senza campo vale non fidata. PURA. */
  function segnoFiducia(x) {
    return isFidato(x) ? SEGNI_FIDUCIA.fidata : SEGNI_FIDUCIA.nonfidata;
  }
  // Lo stesso scudo su ogni nota della conversazione (#1919): chi la legge si sporca solo per quelle non fidate.
  const SEGNI_FIDUCIA_NOTA = Object.freeze({
    fidata: Object.freeze({ classe: 'fidata', parola: 'Nota fidata',
      testo: 'Nota fidata: l’hai scritta tu, o un lavoro che non aveva letto niente di non fidato. Chi la legge resta pulito.' }),
    nonfidata: Object.freeze({ classe: 'nonfidata', parola: 'Nota non fidata',
      testo: 'Nota non fidata: l’ha scritta, o registrata come tua risposta, chi aveva letto testo non fidato; oppure è di prima che il server segnasse la fiducia delle note. Chi la legge si sporca.' }),
  });
  /** Il segno della fiducia di una nota, da `fidata` di SN_FEEDBACK_THREAD.fiduciaDelleNote. PURA. */
  function segnoFiduciaNota(fidata) {
    return fidata === true ? SEGNI_FIDUCIA_NOTA.fidata : SEGNI_FIDUCIA_NOTA.nonfidata;
  }

  /** Il tasto «Frase» da chiuso (#857): acceso se una
   *  frase c'è già, che si legge intera nell'hover. Soli spazi = nessuna frase. PURA. */
  function tastoFrase(frase) {
    const testo = String(frase == null ? '' : frase).trim();
    return {
      piena: !!testo,
      titolo: testo ? `Frase già scritta: “${testo}”` : 'Scrivi la riga che leggerà chi ha segnalato',
    };
  }

  // «Rimanda in correzione» (#2575): senza testo il primo
  // gesto arma l'avviso, il secondo manda lo stesso. Prova: tests/manage-rimanda-correzione.spec.mjs.
  const CORREZIONE = Object.freeze({
    segnaposto: 'Cosa correggere: il testo arriva a chi corregge…',
    avviso: 'Senza testo chi riprende non saprà cosa correggere: scrivilo qui, o premi di nuovo per mandarlo così.',
    etichettaSenzaTesto: 'Manda lo stesso',
  });

  /**
   * La consegna con la prova accanto (#2505) come la legge il pannello: la classe sulla scheda, poi righe, tabella dei
   * criteri, elementi nuovi e prova dei test nuovi. null senza consegna. `dettaglio` null = la busta non si apre. PURA.
   */
  function vistaConsegna(consegna) {
    const c = consegna && typeof consegna === 'object' ? consegna : null;
    if (!c || !c.classe) return null;
    const minimo = c.decisaDa === 'minimo';
    const zone = Array.isArray(c.zone) ? c.zone.map(String) : [];
    const titolo = `Classe di rischio: ${c.classe}, ${minimo ? `alzata dal minimo (${zone.join(', ')})` : 'dichiarata da chi ha lavorato'}`;
    const righe = [
      { etichetta: 'Classe', valore: String(c.classe) },
      { etichetta: 'Dichiarata', valore: String(c.dichiarata || '—') },
      { etichetta: 'Minimo dai file', valore: c.minimo ? `${c.minimo}: ${zone.join(', ')}` : (c.percorsiCompleti === false ? 'nessuna zona fra i file letti (elenco incompleto)' : 'nessuna zona') },
      { etichetta: 'Decisa da', valore: minimo ? 'il minimo dai file toccati' : 'chi ha lavorato' },
      ...(c.at ? [{ etichetta: 'Quando', valore: String(c.at) }] : []),
    ];
    const d = c.dettaglio && typeof c.dettaglio === 'object' ? c.dettaglio : null;
    // Azioni e segnalazioni dalla regola che la consegna ha controllato: una copia qui divergerebbe in silenzio.
    const K = global.SN_CONSEGNA || {};
    const nomi = K.CRITERI || [];
    const segnalato = (x) => !!(K.casoSegnalato && K.casoSegnalato(x));
    const nomeDi = (n) => (nomi.find((k) => k.n === Number(n)) || {}).nome || `criterio ${n}`;
    const criteri = d && Array.isArray(d.criteri) ? d.criteri.slice().sort((a, b) => Number(a.criterio) - Number(b.criterio)).map((r) => ({
      n: Number(r.criterio), nome: nomeDi(r.criterio), esito: String(r.esito || ''),
      testo: String((r.esito === 'non si applica' ? r.motivo : r.prova) || ''),
    })) : [];
    const elementi = d && Array.isArray(d.elementi) ? d.elementi.map((e) => ({
      nome: String((e && e.elemento) || ''), perche: String((e && e.perche) || ''),
      azioni: (K.AZIONI || []).map((a) => ({ azione: a === 'destro' ? 'tasto destro' : a, testo: String((e && e[a]) || '') })),
    })) : [];
    const pt = d && d.provaTest && typeof d.provaTest === 'object' ? d.provaTest : null;
    const parti = pt ? [['', pt.app], ['server: ', pt.server]].filter(([, p]) => p && Array.isArray(p.casi)) : [];
    const casi = parti.flatMap(([pre, p]) => p.casi.map((x) => ({
      testo: `${pre}${x.file} › ${x.caso}: senza il lavoro ${x.senza}, con ${x.con}`,
      segnalato: segnalato(x),
    })));
    // La sessione si è spenta a metà prova (#4550): i file indietro si vedono, o sembrerebbe finita.
    const indietro = parti.flatMap(([pre, p]) => (Array.isArray(p.nonProvati) ? p.nonProvati : []).map((f) => `${pre}${f}`));
    const nonProvato = [
      pt && pt.server && pt.server.nonProvato ? `server non provato: ${pt.server.nonProvato}` : '',
      indietro.length ? `non provati, la sessione stava finendo (${indietro.length}): ${indietro.join(', ')}` : '',
    ].filter(Boolean).join('. ');
    // Il conto lo registra il server in chiaro; dal dettaglio solo se manca.
    const verdiSenza = Number.isFinite(c.verdiSenza) ? c.verdiSenza
      : parti.reduce((n, [, p]) => n + p.casi.filter((x) => x && x.senza === 'verde').length, 0);
    const riepilogo = !pt ? '' : !casi.length ? (indietro.length ? 'nessun caso provato' : 'nessun caso di prova nuovo o cambiato')
      : `${casi.length} ${casi.length === 1 ? 'caso' : 'casi'}, ${verdiSenza} ${verdiSenza === 1 ? 'verde' : 'verdi'} anche senza il lavoro`;
    return {
      classe: String(c.classe), titolo, righe, leggibile: !!d, motivo: d ? String(d.motivo || '') : '',
      criteri, elementi, nessunElemento: d ? String(d.nessunElemento || '') : '', prova: { riepilogo, casi, nonProvato },
    };
  }

  global.SN_MANAGE_REVIEW = {
    CORREZIONE,
    normalizeStatus, inRiallineamento, MOTIVO_RIALLINEAMENTO,
    tastoFrase,
    // Il guard "questo è passato dalle mani della sicurezza" letto dai campi
    // grezzi. Lo usa listBoardTab qui dentro, e lo usa feedbackPublicView.js
    // (#583) per decidere se un feedback può avere una scheda pubblica: la
    // stessa domanda, quindi la stessa funzione — una seconda copia sarebbe la
    // copia che un giorno dice di sì dove questa dice di no.
    classifyLegacyBlock,
    classifyBlock, sortReview, REASONS, NOMI_SCHEDE, manageTabFor, doveStaAtteso, schedaDiStato, fermoSullOwner, fermoLocale, fermoDalMs, assorbito, assorbitiDi, listForManageTab, priorityOf, prioritaMaiScritta,
    workProgress, WORK_STAGES,
    isStarred, listArchiveTab, manageTabCounts, isShipped, cmpVersion, listBoardTab,
    hasReopenRequest, canReopen, isApproved, isAligned, ALIGNED, ALIGNED_COLOR: ALIGNED.color,
    panelSize, EXPECTED_PANEL_SIZE: DEFAULT_PANEL_SIZE, isFidato, fiduciaCheck, fiduciaTogliCheck, fiduciaText, isUnprovenSender, effectiveClientId,
    isLocalOnly, inAttesaFusioneServer, attesaServer, restaLocale, sbloccoFermo, unitaDelFermo, isLocalApproved, isPrivateLocalWork, fraseAttesa, isProvenLocalSender, judgesSkippedText, immaginiNonViste,
    isRicevutiStatus, chiedeFiduciaPerLaCoda, localApprovalCheck, localSignCheck, localSenderCheck, praticaChiusa,
    segnaliDeiGiudici, segnalatoComeAttacco, giudizioPerLettura,
    panelComplete, judgesNote, testiDiDesign, dettoDelGiudice, reasonText, isRitirato,
    statusUnreadable, valueUnreadable, sectionsReliable, QUOTA_ILLEGGIBILI, saltoAuditOfferto, publicStateLabel, PUBLIC_STATE_HINT,
    ownerActions, ownerActionFor, dopoIlSi, fidatoEInCoda, ownerActionAllowsStatus, stateBadge,
    livelli, livelloPer, livelloL1, livelloL2, livelloL3, livelloL4, livelloL5, righeStato,
    fusioneInAttesa, fusioniFermeInCima, statoFusione, fusioneDi, STATI_FUSIONE, MOTIVI_RIFIUTO, testoRifiuto, segnoFermata, FORME_SVG, fusioniSenzaFeedback, richiestaDiQuesto, numeroOf, descriviRiferimento,
    l1MotivoText, LIVELLO_COLORI, L1_MOTIVI, schedaIngresso, rigiudicabile,
    aspettaRisposta, aspettaDomanda, domandeBloccantiDi, chiedeFiducia, ultimaDomanda, TESTO_CIFRATO, chiedeLavoroLocale, LOCALE,
    FRASE_SEGNO_ERRATO, fermatoDalSegno, motivoSegnoText,
    SEZIONI, sezioneDiScheda, schedaPredefinita, schedaDaIndirizzo, leggiSceltaSezione, sezioneDiApertura,
    schedaDomanda, contaDomande, contaDaRispondere, bloccanteAperta,
    LIVELLI_RICEVUTI, FORMA_DI_LIVELLO, livelloRicevuti, filtraLivelli, contaLivelliRicevuti,
    filtraFiducia, contaNonFidate, segnoFiducia, segnoFiduciaNota,
    vistaConsegna,
  };

})(typeof globalThis !== 'undefined' ? globalThis : self);
