// La vista pubblica dei feedback (#583): quali hanno una scheda e con quali campi.
// Le regole decidono SE un documento si legge, non quali campi tornano: perciò i campi
// pubblici si scrivono in `feedback-public`, e le rules ripetono l'allowlist come rete.

(function (global) {
  'use strict';

  // In Node i moduli si caricano da soli; in una pagina li include l'HTML prima di questo.
  if (typeof require === 'function') {
    try {
      if (!global.SN_CONST) require('./constants.js');
      if (!global.SN_FB_STATUS) require('./feedbackStatus.js');
      if (!global.SN_MANAGE_REVIEW) require('./manageReview.js');
      if (!global.SN_FEEDBACK_CLIENT_ID_HASH) require('./feedbackClientIdHash.js');
      if (!global.SN_MITTENTI) require('./mittenti.js');
      if (!global.SN_PATHS_SAFETY) require('./pathsSafety.js');
    } catch (_) { /* in pagina: già inclusi dall'HTML */ }
  }

  const COLLECTION = 'feedback-public';

  // I campi che il PUBLISHER scrive. Nessun altro.
  const CARD_FIELDS = Object.freeze([
    'name',              // titolo breve generato all'invio: è ciò che la bacheca mostra
    'seq',               // numero leggibile (#42)
    'subSeq',            // suffisso storico dei sub-feedback (#42.1)
    'status',            // stato CHIUSO e non segnalato: 'done' | 'archived'
    'statusPublic',      // enum grossolano ('closed'), quello che legge chi non ha la chiave
    'resolvedInVersion', // versione in cui il fix è uscito (gate "in produzione", DB3)
    'createdAt',         // data d'invio (ISO), l'ordinamento della bacheca
    'resolvedAt',        // data di chiusura (ISO)
    'clientIdTag',       // impronta di QUESTA scheda per chi l'ha segnalata (vedi sotto)
    'userNote',          // la frase per chi ha segnalato (l'unico dei due testi in chiaro)
    'publishedAt',       // quando questa scheda è stata scritta (diagnostica)
  ]);

  // I voti li scrive chi vota (regole chiave == uid), le riaperture il server (#1076).
  // Il publisher scrive sempre con la maschera sui CARD_FIELDS, o li cancellerebbe tutti.
  const USER_FIELDS = Object.freeze(['votes', 'reopenRequests']);

  // Il testo della segnalazione entra solo ripulito e corretto dal server alla chiusura (#987), mai com'è
  // arrivato. Fuori dalla maschera del publisher, come i voti: una ripubblicazione non lo cancella.
  const SERVER_FIELDS = Object.freeze(['publicText']);
  // Il tetto delle regole: è quello del testo del feedback, quindi non taglia una segnalazione vera.
  const PUBLIC_TEXT_MAX = 10000;
  // Il testo per chi ha segnalato, com'è nelle regole. Server e scheda tagliano senza dirlo: il canale delle routine
  // rifiuta prima un testo più lungo.
  const FRASE_MAX = 500;

  // `archived` c'è perché l'avviso a chi ha segnalato vale anche per ciò che l'owner ha archiviato.
  // Gli stati terminali della sicurezza non sono qui, e il guard sotto li rifiuta comunque.
  const PUBLISHABLE_STATUSES = Object.freeze(['done', 'archived']);

  // Una sola basta per non pubblicare: il panel può aver deciso «aligned» a maggioranza
  // mentre un giudice gridava «attacco», e la bacheca non è dove scoprire chi aveva ragione.
  const RISK_VERDICTS = Object.freeze(['attack', 'spam', 'design']);

  function FS() {
    const m = global.SN_FB_STATUS;
    if (!m) throw new Error('SN_FB_STATUS mancante: carica shared/feedbackStatus.js prima di feedbackPublicView.js');
    return m;
  }
  function MR() {
    const m = global.SN_MANAGE_REVIEW;
    if (!m) throw new Error('SN_MANAGE_REVIEW mancante: carica shared/manageReview.js prima di feedbackPublicView.js');
    return m;
  }
  function CIH() {
    const m = global.SN_FEEDBACK_CLIENT_ID_HASH;
    if (!m) throw new Error('SN_FEEDBACK_CLIENT_ID_HASH mancante: carica shared/feedbackClientIdHash.js prima di feedbackPublicView.js');
    return m;
  }

  function str(v, max) {
    const s = typeof v === 'string' ? v : (v == null ? '' : String(v));
    return s.length > max ? s.slice(0, max) : s;
  }

  function int(v, max) {
    const n = Math.trunc(Number(v));
    if (!Number.isFinite(n) || n < 0) return 0;
    return n > max ? max : n;
  }

  // È passato dalle mani della sicurezza, o non si sa? In dubbio `true`: niente scheda.
  function isFlagged(fb) {
    if (!fb || typeof fb !== 'object') return true;
    const mr = MR();

    // Status illeggibile (ciphertext, chiave assente): non sappiamo cosa pubblicheremmo.
    if (mr.statusUnreadable(fb)) return true;

    // Bocciatura, blocco strutturato, attacco confermato: per la bacheca non esiste.
    const { status, statusReason } = mr.normalizeStatus(fb);
    if (statusReason === 'secaudit') return true;
    if (String(fb.blockReason || '').trim()) return true;
    if (String(status).endsWith('_confirmed')) return true;

    // Vale anche sui chiusi: un `done` con un blocco nel pipeline resta segnalato.
    if (mr.classifyLegacyBlock(fb)) return true;

    // Blocco CONFERMATO a mano dall'owner: mai in bacheca.
    // Il campo arriva decifrato dal main; un ciphertext lo fermerebbe già lo status.
    if (String(fb.reviewDecision || '').trim() === 'rejected') return true;

    const p = fb.pipeline;
    if (p && typeof p === 'object') {
      if (p.action === 'block_attack' || p.action === 'block_spam') return true;
      if (p.l1Category === 'dangerous' || p.l1Category === 'spam') return true;
      if (RISK_VERDICTS.includes(p.l2Class)) return true;
      const verdicts = Array.isArray(p.verdicts) ? p.verdicts : [];
      if (verdicts.some((v) => v && RISK_VERDICTS.includes(v.class))) return true;
    } else if (typeof p === 'string' && p) {
      // `pipeline` cifrato e non decifrato: non sappiamo cosa dice, non si pubblica.
      return true;
    }

    return false;
  }

  // Un testo nato da dati privati e scritto da un processo non ha scheda (#3790). Da un utente la scheda resta: il segno
  // può venire dopo, da una nota, e senza scheda lui perde l'avviso «risolta». Gemella nel server (#3794): un mittente
  // illeggibile è di un processo solo se porta la prova, che un utente non scrive.
  function riservatoDiProcesso(fb) {
    if (fb.riservato !== true) return false;
    const M = global.SN_MITTENTI;
    return M.mittenteDi(fb) ? M.diProcesso(fb) : M.PROVE.includes(fb.senderProof);
  }

  // Il titolo di una falla, anche ripulito, può bastare a rifarla: esce quello fisso, lo stesso che scrive il server.
  const TITOLI_SICUREZZA = Object.freeze({
    done: 'Corretto un problema di sicurezza', archived: 'Segnalazione su un problema di sicurezza',
  });
  function titoloPubblico(fb, status) {
    if (fb.sicurezza === true) return TITOLI_SICUREZZA[status];
    // Il titolo ripulito dal server (#3794); quello originale solo finché lui non è arrivato.
    return str(global.SN_PATHS_SAFETY.redigiEmail(String(fb.titoloPubblico || fb.name || '')), 200);
  }

  // Null se non deve averne una. Chi chiama passa il feedback già decifrato, e in `tutti` (elenco o indice per id) i
  // documenti fra cui cercare il pacchetto di un originale assorbito.
  function cardFor(fb, tutti) {
    if (isFlagged(fb)) return null;
    // #908: il lavoro locale dell'owner è una pratica interna, non un fix da mostrare (decisione owner); un utente approvato no (#913).
    if (MR().isPrivateLocalWork(fb)) return null;
    if (riservatoDiProcesso(fb)) return null;
    const { status, statusReason } = MR().normalizeStatus(fb);
    // Ritirato da chi l'ha mandato (#1400): non c'è un esito da raccontare, né a lui né agli altri.
    if (statusReason === 'ritirato_utente') return null;
    if (!PUBLISHABLE_STATUSES.includes(status)) return null;
    // Un originale assorbito in un pacchetto (#2270) non è chiuso per chi l'ha mandato: la scheda nasce quando la
    // fusione del pacchetto lo porta a risolto, con la frase, e l'avviso è «risolta» invece di un «chiusa» muto.
    if (status === 'archived' && MR().assorbito(fb, tutti)) return null;

    const publicMap = FS().PUBLIC_MAP || {};
    const card = {
      name: titoloPubblico(fb, status),
      seq: int(fb.seq, 1000000),
      subSeq: int(fb.subSeq, 100000),
      status,
      statusPublic: publicMap[status] || 'closed',
      resolvedInVersion: str(fb.resolvedInVersion, 40),
      createdAt: str(fb.createdAt, 40),
      resolvedAt: str(fb.resolvedAt, 40),
      // Impronta di QUESTA scheda, non dell'installazione: vedi feedbackClientIdHash.js.
      clientIdTag: CIH().cardTagSync(fb._id, fb.clientIdHash),
      userNote: str(fb.userNote, FRASE_MAX),
    };
    // Un titolo rimasto cifrato non si pubblica: meglio senza nome che un blob in bacheca.
    if (MR().valueUnreadable && MR().valueUnreadable(card.name)) card.name = '';
    return card;
  }

  /** Le due schede dicono la stessa cosa? PURA, confronto campo per campo. */
  function sameCard(a, b) {
    if (!a || !b) return false;
    for (const f of CARD_FIELDS) {
      if (f === 'publishedAt') continue; // è un timbro, non un contenuto
      const va = a[f] === undefined ? '' : a[f];
      const vb = b[f] === undefined ? '' : b[f];
      if (va !== vb) return false;
    }
    return true;
  }

  // Cosa scrivere e cosa togliere per far combaciare la vista con la realtà.
  // `opts.complete`: solo con TUTTI i feedback una scheda senza feedback è un orfano.
  function planSync(published, feedbacks, opts) {
    const complete = !!(opts && opts.complete);
    const now = new Map();
    for (const row of Array.isArray(published) ? published : []) {
      if (row && row._id) now.set(String(row._id), row);
    }
    const upsert = [];
    const wanted = new Set();
    const perId = new Map((Array.isArray(feedbacks) ? feedbacks : []).filter((f) => f && f._id).map((f) => [String(f._id), f]));
    for (const fb of Array.isArray(feedbacks) ? feedbacks : []) {
      const id = fb && fb._id ? String(fb._id) : '';
      if (!id) continue;
      const card = cardFor(fb, perId);
      if (!card) continue;
      wanted.add(id);
      const before = now.get(id);
      // Voti e riaperture rimasti sul documento non si portano sulla scheda (#1076): li scriveva chiunque.
      if (!before || !sameCard(before, card)) upsert.push({ id, card });
    }
    // Una scheda che non deve più esserci si TOGLIE, ma solo fra i feedback davvero guardati:
    // un caricamento parziale non deve svuotare la bacheca dei più vecchi.
    const seen = new Set(
      (Array.isArray(feedbacks) ? feedbacks : [])
        .map((f) => (f && f._id ? String(f._id) : ''))
        .filter(Boolean),
    );
    const remove = [];
    for (const id of now.keys()) {
      if (wanted.has(id)) continue;
      if (complete || seen.has(id)) remove.push(id);
    }
    return { upsert, remove };
  }

  // Voti e riaperture vivono sulla SCHEDA: chi fa i conti continua a leggere `fb.votes`. Con la scheda vale solo
  // lei (#1076): sul documento chiunque poteva scriverli.
  function mergeUserFields(rows, cards) {
    if (!Array.isArray(rows) || rows.length === 0) return Array.isArray(rows) ? rows : [];
    const byId = new Map();
    for (const c of Array.isArray(cards) ? cards : []) {
      if (c && c._id) byId.set(String(c._id), c);
    }
    if (byId.size === 0) return rows;
    return rows.map((r) => {
      const card = byId.get(String(r && r._id));
      if (!card) return r;
      const out = { ...r };
      for (const f of USER_FIELDS) {
        const fromCard = (card[f] && typeof card[f] === 'object') ? card[f] : null;
        if (fromCard && Object.keys(fromCard).length) out[f] = { ...fromCard };
        else delete out[f];
      }
      return out;
    });
  }

  global.SN_FEEDBACK_PUBLIC_VIEW = {
    COLLECTION,
    CARD_FIELDS,
    USER_FIELDS,
    SERVER_FIELDS,
    PUBLIC_TEXT_MAX,
    FRASE_MAX,
    PUBLISHABLE_STATUSES,
    isFlagged,
    cardFor,
    sameCard,
    planSync,
    mergeUserFields,
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);

if (typeof module !== 'undefined' && module.exports) {
  module.exports = globalThis.SN_FEEDBACK_PUBLIC_VIEW;
}
