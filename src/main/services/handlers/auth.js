// Handler di dominio: account "Accedi con Google", triage admin dei feedback
// e config condivisa "modelli predefiniti".

const auth = require('../../auth/google-auth');
const ProdottiGoogle = require('../../auth/prodottiGoogle');
const Defaults = require('../defaultsStore');
const SupportModels = require('../supportModelsStore');
const { permissionDeniedHelp, attachmentForbiddenHelp, attachmentNotForYouHelp } = require('../feedbackError');
const { daFilo, soloFilo } = require('./origine');
const { spiegaErroreAccesso } = require('../../auth/esitoAccesso');
const { avvisoNellaFinestra, avvisoQuandoPronta, ritiraAvviso } = require('../avvisoFinestra');
const { consiglioPortachiavi } = require('../../portachiavi');
const Pendenti = require('../codeManutenzione').risposte;
require('../../../shared/manutenzione.js');
require('../../../shared/routineCrediti.js');
require('../../../shared/mergeApprovals.js');

// Chi accede su un computer senza portachiavi di sistema scopriva solo alla
// riapertura di essere di nuovo fuori, e pensava a un guasto (#708.1).
const CHIAVE_AVVISO_NON_RICORDATO = 'accesso-non-ricordato';
function testoAccessoNonRicordato() {
  const base = 'Hai fatto l\'accesso, ma Filo non trova un portachiavi di sistema dove custodirlo: '
    + 'quando chiudi Filo dovrai accedere di nuovo.';
  let backend = '';
  try { backend = require('electron').safeStorage.getSelectedStorageBackend?.() || ''; } catch (_) {}
  const consiglio = consiglioPortachiavi({ platform: process.platform, backend });
  return consiglio ? `${base} ${consiglio}` : base;
}

// Region e progetto sono quelli del deploy; override per i test via env.
const FUNCTIONS_BASE = require('../../variabiliDiProva').variabileDiProva('FILO_FUNCTIONS_BASE')
  ||'https://europe-west1-filo-8b9cb.cloudfunctions.net';

// Protocollo onCall con l'ID token admin: lancia su errore di auth, rete o HTTP.
async function callSecurityFunction(name, data = {}) {
  const idToken = await auth.getIdToken();
  if (!idToken) throw new Error('Sessione scaduta: rifai l\'accesso.');
  const res = await fetch(`${FUNCTIONS_BASE}/${name}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${idToken}` },
    body: JSON.stringify({ data }),
  });
  if (!res.ok) {
    let detail = '';
    let code = '';
    let reason = '';
    try {
      const err = (await res.json())?.error || {};
      detail = err.message || '';
      code = err.status || '';
      reason = (err.details && typeof err.details.reason === 'string') ? err.details.reason : '';
    } catch (_) {}
    // Codice e spiegazione del server restano attaccati all'errore: chi chiama sceglie la frase per l'owner.
    throw Object.assign(new Error(`callable ${name} ${res.status}${detail ? ': ' + detail : ''}`),
      { httpStatus: res.status, code: String(code), detail: String(detail), reason });
  }
  const body = await res.json();
  return body && body.result;
}

const { erroreSegno, erroreDomande, erroreCrediti, erroreCompiti, erroreOwner, fraseAccesso } = require('../erroriChiamate');
const { righeSpesa } = require('../costiModelli');

// Dallo stato dei crediti la scheda usa questi campi per account; le sessioni restano sul server.
const CREDITI_CAMPI_ACCOUNT = Object.freeze(['pct', 'lettura', 'stima', 'fonte', 'limite', 'taratura', 'taraturaDa',
  'letturaAtMs', 'usdSettimana', 'settimanaDaMs', 'rinnovoAtMs', 'passo', 'fermo', 'basseAperte',
  'usd24h', 'accensioniSettimana', 'accensioni24h', 'prova', 'oltreStima', 'pctStimata', 'misura', 'resetAtMs', 'annullabileFinoMs']);
function accountsCrediti(r) {
  const out = {};
  for (const a of ['A', 'B']) {
    const v = r && r.accounts && r.accounts[a];
    if (!v || typeof v !== 'object') continue;
    out[a] = {};
    for (const k of CREDITI_CAMPI_ACCOUNT) if (v[k] !== undefined) out[a][k] = v[k];
  }
  return out;
}

// Un istante del server (ISO, millisecondi, secondi o Timestamp serializzato) come ISO; '' se non c'è.
function aIso(v) {
  if (v == null || v === '') return '';
  let ms = NaN;
  if (typeof v === 'object') {
    const s = v._seconds ?? v.seconds;
    if (typeof s === 'number') ms = s * 1000;
  } else if (typeof v === 'number' || /^\d+$/.test(String(v).trim())) {
    const n = Number(v);
    ms = n < 1e11 ? n * 1000 : n;
  } else {
    ms = Date.parse(String(v));
  }
  return Number.isFinite(ms) ? new Date(ms).toISOString() : '';
}

// La privata non esce mai dal main process: il renderer non la vede.
const ChiaveFeedback = require('../chiaveFeedback');
const { getPrivateKey } = ChiaveFeedback;

// «È un allegato di Filo?» lo decide solo SN_FEEDBACK.isAttachmentUrl, come nelle pagine:
// due strade per la stessa domanda è il difetto che questo confine ha già pagato.

const { decryptFeedbackObject } = require('../decifraFeedback');

// `admins` è leggibile solo da un admin: 200 = admin, 403 = no. null se la risposta non è
// concludente, così il chiamante mostra il dubbio invece di affermare il falso.
async function probeServerAdmin(claims) {
  try {
    const email = claims && claims.email;
    const rest = globalThis.SN_FEEDBACK && globalThis.SN_FEEDBACK.rest;
    if (!email || !rest) return null;
    const idToken = await auth.getIdToken();
    if (!idToken) return null;
    const url = `${rest.FIRESTORE_BASE}/admins/${encodeURIComponent(email)}?key=${rest.API_KEY}`;
    const res = await fetch(url, { headers: { Authorization: `Bearer ${idToken}` } });
    if (res.status === 200) return true;
    if (res.status === 403 || res.status === 404) return false;
    return null;
  } catch (_) {
    return null;
  }
}

// Quanto sono lunghe le note COME SALVATE (cifrate: è quella la misura che le regole confrontano col tetto).
// null se non si riesce a leggerle: allora il messaggio resta quello prudente.
async function lunghezzaNoteSalvate(id) {
  try {
    const FB = globalThis.SN_FEEDBACK;
    if (!id || !FB?.getMany) return null;
    const idToken = await auth.getIdToken();
    if (!idToken) return null;
    const [doc] = await FB.getMany([String(id)], { idToken, fields: ['notes'] });
    if (!doc) return null;
    return typeof doc.notes === 'string' ? doc.notes.length : 0;
  } catch (_) {
    return null;
  }
}

module.exports = function register(on, ctx) {
  const { MSG } = ctx;
  let giudiciFermi = null;
  // L'avviso porta l'email di chi usa Filo: va alle superfici di Filo, mai a tutte le schede,
  // dove arrivano anche i content script dei siti visitati.
  // Mai due avvisi uguali di fila: l'accesso e l'uscita dal menu avvisano da sé, e li sente anche `suAccount`.
  let ultimoAvviso = '';
  const avvisaLeSuperficiDiFilo = () => {
    const m = { type: MSG.AUTH_CHANGED, signedIn: auth.isSignedIn(), isAdmin: auth.isAdmin(), profile: auth.getProfile(), remembered: auth.isRemembered() };
    const chiave = JSON.stringify(m);
    if (chiave === ultimoAvviso) return false;
    ultimoAvviso = chiave;
    if (typeof ctx.broadcastToFiloPages === 'function') ctx.broadcastToFiloPages(m);
    else ctx.broadcastToTabs(m);
    return true;
  };
  // La copia della foto del profilo arriva dopo l'accesso (#1273): barra, shell e home la ridisegnano da qui.
  if (typeof auth.suFoto === 'function') auth.suFoto(() => avvisaLeSuperficiDiFilo());
  // Le porte senza un avviso loro (rinnovo rifiutato, sessione ricaricata) arrivano alle pagine aperte (#991.2).
  // Al giro dopo: durante l'accesso `remembered` si scrive subito dopo il cambio di sessione.
  if (typeof auth.suAccount === 'function') {
    auth.suAccount(() => setImmediate(() => { if (avvisaLeSuperficiDiFilo()) giudiciFermi?.colpo('accesso'); }));
  }

  // I token restano nel main process: qui torniamo solo il profilo pubblico
  // + se l'utente è admin (può triagiare i feedback). `uid` è il claim
  // Firebase REALE (request.auth.uid nelle Firestore rules) — diverso
  // dall'email del profilo — usato dalla bacheca (DC2) per riconoscere i
  // propri voti nella mappa `votes` autorevole letta da Firestore.
  // `remembered` serve solo alla finestra (avviso «accesso non ricordato»): ai siti non va.
  // Da un sito visitato questa porta risponde, ma senza IDENTITÀ: niente
  // indirizzo email, niente nome, niente identificativo dell'account. Un
  // content script gira anche dentro le pagine dei siti, e di sé deve sapere
  // solo due cose: se c'è una sessione (il pannello del red-team invita ad
  // accedere) e se questa è l'installazione di chi gestisce i feedback (la
  // griglia del tasto destro mostra l'icona Feedback solo a lui, #583 giro 2).
  // Chi è, e con che indirizzo, lo chiede una superficie di Filo.
  on(MSG.AUTH_STATUS, async (msg, sender, origin) => {
    const signedIn = auth.isSignedIn();
    const isAdmin = auth.isAdmin();
    if (!daFilo(origin, sender)) return { ok: true, signedIn, isAdmin };
    // `senzaRete`: chi apre un menu non aspetta il rinnovo del token che serve all'uid.
    const conUid = !(msg && msg.senzaRete);
    const uid = signedIn && conUid ? await auth.getUid() : null;
    // Se una scheda nuova su Google troverebbe un account: il menu dell'account ne fa le sue voci (#1123).
    let googleNelleSchede = false;
    try { googleNelleSchede = await require('../accessoGoogle').collegatoNelleSchede(); } catch (_) {}
    const out = { ok: true, signedIn, isAdmin, profile: auth.getProfile(), remembered: auth.isRemembered(), googleNelleSchede };
    return conUid ? { ...out, uid } : out;
  });

  // YouTube, Gmail e Drive nelle schede per chi è dentro Filo (#1123). Solo da Filo: un sito non apre pagine d'accesso.
  on(MSG.AUTH_COLLEGA_GOOGLE, soloFilo(async (msg, sender) => {
    const win = sender && sender.win;
    let daUrl = '';
    // La scheda d'accesso sta nella finestra normale: da incognito l'arrivo è quello di sempre, mai la pagina che guardi (#1281).
    if (!(sender && sender.isIncognito)) try {
      const tabs = win && win._filoTabs;
      const attiva = tabs && tabs.tabs.find((t) => t.id === tabs.activeId);
      daUrl = (attiva && attiva.url) || '';
    } catch (_) {}
    try { return ProdottiGoogle.collega({ daUrl, finestra: win }); }
    catch (e) { return { ok: false, error: e?.message || String(e) }; }
  }));

  // Ai siti la porta dell'accesso è chiusa (#1132): il pannello del red-team che gira sopra di loro chiede con
  // AUTH_SIGNIN_CLIC, legato a un clic vero. A un sito torna solo l'esito, mai chi è entrato.
  on(MSG.AUTH_SIGNIN, soloFilo((msg, sender, origin) => accedi(origin, sender)));
  on(MSG.AUTH_SIGNIN_CLIC, async (msg, sender, origin) => {
    const Permessi = require('../permessiPagine');
    if (!daFilo(origin, sender) && !Permessi.gestoDellUtente(sender && sender.wc)) {
      return { ok: false, code: 'gesto', error: 'Premi di nuovo per accedere.' };
    }
    return accedi(origin, sender);
  });
  on(MSG.AUTH_SIGNIN_LASCIA, soloFilo(() => { auth.lasciaStare(); return { ok: true }; }));
  on(MSG.AUTH_SIGNIN_TORNA, soloFilo(() => ({ ok: true, riportata: auth.tornaAllaScheda() })));
  async function accedi(origin, sender) {
    try {
      const profile = await auth.signIn();
      const remembered = auth.isRemembered();
      avvisaLeSuperficiDiFilo();
      // Nel main e non nelle pagine: all'accesso si arriva da molte porte
      // (menu account, bacheca, posta, red-team, siti), e l'avviso vale per tutte.
      if (auth.isSignedIn() && !remembered) {
        avvisoNellaFinestra(testoAccessoNonRicordato(), { chiave: CHIAVE_AVVISO_NON_RICORDATO, tipo: 'accesso_non_ricordato' });
      }
      // Rinfresca la config condivisa in background. Le chiavi ruotate
      // dall'admin NON si leggono più qui (#581: config/secrets è admin-only e
      // le chiavi arrivano col build); resta utile per config/models.
      Defaults.refresh().catch(() => {});
      // Con l'owner dentro il main ha di nuovo il token: la vista pubblica si rimette in pari.
      if (auth.isAdmin()) scheduleViewSync({ delayMs: 4000, force: true });
      // I feedback dell'owner fermi ad aspettare la sua firma (#912) partono adesso, non al prossimo giro della coda.
      if (auth.isAdmin()) { try { globalThis.SN_FEEDBACK_OUTBOX?.accessoCambiato?.(); } catch (_) {} }
      giudiciFermi?.colpo('accesso');
      if (!daFilo(origin, sender)) return { ok: true, signedIn: auth.isSignedIn(), isAdmin: auth.isAdmin() };
      return { ok: true, profile, isAdmin: auth.isAdmin(), remembered };
    } catch (e) {
      return { ok: false, ...spiegaErroreAccesso(e) };
    }
  }

  // L'uscita dall'account la chiede solo Filo: da un sito era un modo per buttare fuori
  // chi lo sta usando, e da lì Gestione e bacheca si fermano.
  on(MSG.AUTH_SIGNOUT, soloFilo(async () => {
    try {
      auth.signOut();
      // La copia dei feedback, cifrata e in chiaro, non resta sul disco di chi è uscito.
      listaInMano.dimentica();
      chiaroInMano.dimentica();
      avvisaLeSuperficiDiFilo();
      giudiciFermi?.colpo('accesso');
      return { ok: true };
    } catch (e) {
      return { ok: false, error: e?.message || String(e) };
    }
  }));

  // «Aspetta #N» (#903): la pagina manda il gesto, non l'elenco: `waitsAggiungi` (i numeri come li ha scritti l'owner) e
  // `waitsTogli` (id). Il main li applica alle attese lette adesso col token (la pagina ne vede una finestra, magari vecchia).
  function richiestaAttese(msg) {
    const A = globalThis.SN_FB_ATTESE;
    const letti = A.leggiNumeri(msg.waitsAggiungi == null ? '' : msg.waitsAggiungi);
    if (!letti.ok) return letti;
    const togli = msg.waitsTogli === undefined ? [] : msg.waitsTogli;
    if (!Array.isArray(togli) || togli.length > A.MAX || togli.some((x) => typeof x !== 'string')) {
      return { ok: false, motivo: 'elenco delle attese da togliere non valido' };
    }
    return { ok: true, aggiungi: letti.numeri, togli };
  }

  // Le attese insieme a `campi`, scritte solo sull'elenco letto (SN_FB_ATTESE.scriviSullaLettura). Regole: SN_FB_ATTESE.valida.
  async function scriviAttese(id, richiesta, campi, idToken) {
    const A = globalThis.SN_FB_ATTESE;
    const FB = globalThis.SN_FEEDBACK;
    return A.scriviSullaLettura({
      leggi: async () => {
        const [proprio] = await FB.getMany([id], { idToken, fields: ['seq', 'subSeq', A.CAMPO], timeoutMs: 20000 });
        return proprio ? { proprio, versione: proprio._updateTime || '' } : null;
      },
      calcola: async (letto) => {
        if (!letto) return { fine: { ok: false, motivo: 'il feedback non esiste più' } };
        const gia = A.atteseDi(letto.proprio);
        const { numeri, tieni } = A.daScrivereSu(gia, richiesta);
        // Un numero di più feedback (#1517) non si lega al primo che capita: lo si dice all'owner, con gli id.
        const v = await A.valida({
          id, num: FB.formatNum(letto.proprio.seq, letto.proprio.subSeq), numeri, gia, tieni,
          risolvi: (n) => FB.idDelNumero(n, { idToken, timeoutMs: 20000 }),
          leggiAttese: async (ids) => {
            const out = new Map();
            for (let i = 0; i < ids.length; i += 100) {
              // eslint-disable-next-line no-await-in-loop
              const righe = await FB.getMany(ids.slice(i, i + 100), { idToken, fields: [A.CAMPO], timeoutMs: 20000 });
              for (const r of righe) out.set(r._id, A.atteseDi(r));
            }
            return out;
          },
        }).catch((e) => {
          if (e && Array.isArray(e.numeroDoppio)) return { ok: false, motivo: e.message };
          throw e;
        });
        return v.ok ? { scrivi: v.attese } : { fine: v };
      },
      scrivi: async (attese, versione) => {
        try {
          await FB.updateStatus(id, { ...campi, waitsFor: attese }, { idToken, versione });
        } catch (e) {
          if (e && e.conflitto) return { conflitto: true };
          throw e;
        }
        return { ok: true, attese };
      },
    });
  }

  // Le unite che la frase del pacchetto `id` raggiunge: regola in SN_FB_ATTESE.uniteDellaFrase. Un'unita non scritta
  // si dice col numero, il salvataggio del pacchetto resta buono. → null se `id` non unisce niente.
  async function fraseAlleUnite(id, frase, idToken) {
    const A = globalThis.SN_FB_ATTESE;
    const FB = globalThis.SN_FEEDBACK;
    const S = globalThis.SN_FB_STATUS;
    const aggiornate = [];
    const scritte = [];
    const fallite = [];
    try {
      const [p] = await FB.getMany([id], { idToken, fields: ['unisce', 'resolvedInVersion'], timeoutMs: 20000 });
      if (!p || !A.uniteDelCampo(p.unisce).length) return null;
      const priv = await getPrivateKey();
      const trovate = await A.uniteDellaFrase({ id, unisce: p.unisce, resolvedInVersion: p.resolvedInVersion }, async (ids) => {
        const righe = await FB.getMany(ids, { idToken, fields: ['status', 'statusReason', 'resolvedInVersion', 'unisce', A.CAMPO], timeoutMs: 20000 });
        return Promise.all(righe.map(async (r) => {
          const d = await decryptFeedbackObject(r, priv);
          return { ...d, status: S && !S.isCanonical(d.status) ? '' : d.status };
        }));
      });
      for (const u of trovate.illeggibili) fallite.push({ num: u.num, motivo: 'stato non decifrabile' });
      for (const u of trovate.unite) {
        try {
          // eslint-disable-next-line no-await-in-loop
          await FB.updateStatus(u.id, { userNote: frase }, { idToken });
          aggiornate.push(u.num);
          scritte.push(u.id);
        } catch (e) {
          fallite.push({ num: u.num, motivo: String((e && e.message) || e).slice(0, 160) });
        }
      }
    } catch (e) {
      fallite.push({ num: '', motivo: `lettura delle unite fallita: ${String((e && e.message) || e).slice(0, 160)}` });
    }
    return { aggiornate, scritte, fallite };
  }

  // Triage admin di un feedback: solo admin loggati, con Firebase ID token
  // come Bearer (il token non lascia mai il main). La garanzia forte è nelle
  // Firestore rules; questo è il gate applicativo + il trasporto autenticato.
  // `ownerOnly`: prima di chiedersi CHI è, si chiede DA DOVE arriva. Il triage
  // scrive sul feedback e sulla frase che finisce in bacheca sotto gli occhi di
  // tutti: è un gesto che si fa sulle superfici di Filo, non una cosa che una
  // pagina di un sito visitato possa chiedere. Sul computer di chiunque altro
  // «sei l'amministratore?» basta, perché la risposta è no; su quello di chi i
  // feedback li gestisce è sempre sì, ed è l'unico dove c'è qualcosa da fare.
  on(MSG.FEEDBACK_UPDATE, ownerOnly(async (msg) => {
    try {
      if (!globalThis.SN_FEEDBACK?.updateStatus) {
        throw new Error('SN_FEEDBACK non caricato nel main process');
      }
      const idToken = await auth.getIdToken();
      if (!idToken) return { ok: false, error: 'Sessione scaduta: rifai l\'accesso.' };
      // `userNote` è la frase in chiaro per chi ha segnalato: va inoltrata, o quella metà dei due
      // testi si perde fuori dalla dashboard.
      const { id, status, notes, userNote, priority, priorityManual, reviewDecision, reviewComment, reviewedAt, starred, archiveOverride } = msg;
      // «Solo in locale» (#908): la pagina manda solo sì/no, il CHI lo mette il main dalla sessione (l'email del
      // token, la stessa che le regole vedono). La fiducia non passa di qui: la scrive il server (FIDUCIA_SEGNA).
      let localOnly;
      if (typeof msg.localOnly === 'boolean') {
        let email = '';
        if (msg.localOnly) { try { email = String(auth.getTokenClaims()?.email || ''); } catch (_) {} }
        localOnly = msg.localOnly ? { by: email || 'owner', at: Date.now() } : null;
      }
      // #913: «approvalo come lavoro locale» su un feedback non tuo. Resta anche se il segno si toglie: senza, il
      // segno non si rimetterebbe più, perché il sì si dà solo dai Ricevuti.
      let localApproval;
      if (msg.localApproval === true) {
        let email = '';
        try { email = String(auth.getTokenClaims()?.email || ''); } catch (_) {}
        localApproval = { by: email || 'owner', at: Date.now() };
      }
      const attese = msg.waitsAggiungi !== undefined || msg.waitsTogli !== undefined ? richiestaAttese(msg) : null;
      if (attese && !attese.ok) return { ok: false, error: attese.motivo, rifiutato: true };
      // Una riapertura (Riapri, Ripristina, da qualunque pagina) svuota il registro delle parti (#938): lo stato di
      // partenza si chiede al documento, non alla copia della pagina.
      const FB = globalThis.SN_FEEDBACK;
      let localMerges;
      if (status !== undefined && FB.statusToPublic(status) === 'open') {
        const [ora] = await FB.getMany([id], { idToken, fields: ['statusPublic', 'localMerges'] });
        if (ora && ora.localMerges && FB.riapre(ora.statusPublic, status)) localMerges = null;
      }
      const campi = { status, notes, userNote, priority, priorityManual, reviewDecision, reviewComment, reviewedAt, starred, archiveOverride, localOnly, localApproval, localMerges };
      let waitsFor;
      if (attese) {
        const r = await scriviAttese(id, attese, campi, idToken);
        if (!r.ok) return { ok: false, error: r.motivo, rifiutato: true };
        waitsFor = r.attese;
      } else {
        await FB.updateStatus(id, campi, { idToken });
      }
      // La frase di un pacchetto arriva anche alle unite che ha chiuso, come da riga di comando.
      const unite = typeof userNote === 'string' && userNote.trim() ? await fraseAlleUnite(id, userNote.trim(), idToken) : null;
      // Il triage cambia le schede di QUESTO id (e delle unite), e le si scrive subito. Il giro intero forzato a ogni
      // triage costava ~2.300 letture ad azione (#2470): parte solo se non gira da mezz'ora.
      await syncOneCard(id, idToken);
      for (const u of (unite && unite.scritte) || []) await syncOneCard(u, idToken);
      scheduleViewSync({ delayMs: 1500 });
      if (unite && (unite.aggiornate.length || unite.fallite.length)) {
        return { ok: true, ...(waitsFor ? { waitsFor } : {}), unite: { aggiornate: unite.aggiornate, fallite: unite.fallite } };
      }
      if (waitsFor) return { ok: true, waitsFor };
      // La pagina mostra subito chi ha messo il segno «solo in locale»: glielo dice il main, l'unico a saperlo.
      return localOnly ? { ok: true, by: localOnly.by, at: localOnly.at } : { ok: true };
    } catch (e) {
      const raw = e?.message || String(e);
      // Fermato prima di scrivere, col numero: non è un 403 da spiegare.
      if (e?.tettoSuperato) return { ok: false, error: raw, rifiutato: true };
      const Man = globalThis.SN_MANUTENZIONE;
      if (Man && /\(40[34]\)/.test(raw) && await Man.attiva()) return { ok: false, error: Man.FRASE };
      // Nel registro, non solo nella risposta: la pagina può aver cambiato
      // pratica nel frattempo, e un 403 muto è un segno che non c'è e nessuno sa perché.
      const campi = Object.keys(msg || {}).filter((k) => k !== 'type' && k !== 'id').join(',');
      console.warn('[Filo] feedback_update respinto', msg?.id, campi, raw.slice(0, 300));
      let claims = null;
      try { claims = auth.getTokenClaims(); } catch (_) {}
      // Un 403 può dire «non sei admin» o «il contenuto sfora i limiti»: leggere `admins/<email>`
      // riesce solo agli admin, e il suo esito distingue i due casi invece di indovinare.
      const serverAdmin = await probeServerAdmin(claims);
      const lunghezzaNote = serverAdmin === true ? await lunghezzaNoteSalvate(msg?.id) : null;
      return { ok: false, error: permissionDeniedHelp(raw, claims, { serverAdmin, lunghezzaNote }) };
    }
  }));

  // Decifratura dei campi feedback nel main (la privkey non esce da qui), owner-only.
  // Il batch serve alle dashboard che caricano centinaia di feedback: una IPC invece di N.
  on(MSG.FEEDBACK_DECRYPT_FIELDS, ownerOnly(async (msg) => {
    try {
      // Il batch (le statistiche, le righe rilette dalla pagina) legge dalla copia in chiaro senza scriverci: le righe
      // arrivano dalla pagina (regola in chiaroGestione.decifra).
      if (Array.isArray(msg.list)) {
        return { ok: true, list: await inChiaro(msg.list, { ricorda: false }) };
      }
      const fields = msg.fields || {};
      const decrypted = await decryptFeedbackObject(fields);
      return { ok: true, fields: decrypted };
    } catch (e) {
      return { ok: false, error: e?.message || String(e) };
    }
  }));

  // Le immagini sono byte cifrati: il main le scarica, le decifra e torna un data URL.
  // Provenienza sì, `ownerOnly` no: qui entra anche il tester che riapre le proprie (#582).
  on(MSG.FEEDBACK_DECRYPT_IMAGE, soloFilo(async (msg) => {
    try {
      const url = String((msg && msg.url) || '');
      const FB = globalThis.SN_FEEDBACK;
      if (!FB?.isAttachmentUrl) throw new Error('SN_FEEDBACK non caricato nel main process');
      // DOVE PUNTA, PRIMA DI CHI GUARDA (#582): solo URL https del deposito feedback, o il canale
      // diventa un fetch arbitrario pilotato dal renderer (SSRF). Fuori, la risposta è una sola.
      if (!FB.isAttachmentUrl(url)) {
        return { ok: false, error: 'url allegato non valido' };
      }
      // Chi non è admin l'immagine non la vede (cifrata con la chiave di chi riceve), ma
      // `soloDestinatario` dice alla pagina che non è un guasto: il segnaposto lo scrive.
      if (!auth.isAdmin()) {
        return { ok: false, soloDestinatario: true, error: attachmentNotForYouHelp() };
      }
      // Ad aprire l'allegato è il download token nell'URL; l'identità si manda comunque, e solo
      // verso il deposito di Filo, così se le regole tornassero a leggerla è già firmata giusta.
      let idToken = '';
      try { idToken = (await auth.getIdToken()) || ''; } catch (_) { idToken = ''; }
      const res = await fetch(url, { headers: FB.attachmentFetchHeaders(url, idToken) });
      if (!res.ok) {
        // Un 403 qui ha una causa sola e una cura sola: dirla evita un segnaposto muto.
        if (res.status === 403) {
          return { ok: false, error: attachmentForbiddenHelp() };
        }
        return { ok: false, error: `download allegato fallito (${res.status})` };
      }
      const raw = new Uint8Array(await res.arrayBuffer());

      const C = globalThis.SN_FEEDBACK_CRYPTO;
      const IMG = globalThis.SN_FEEDBACK_IMAGE;
      if (!IMG) throw new Error('SN_FEEDBACK_IMAGE non caricato nel main process');

      let bytes = raw;
      if (C && C.isEncryptedBytes && C.isEncryptedBytes(raw)) {
        const priv = await getPrivateKey();
        if (!priv) {
          return { ok: false, error: 'Immagine cifrata ma chiave privata non configurata.' };
        }
        try {
          bytes = await C.decryptBytes(raw, priv);
        } catch (e) {
          // Byte che sembrano un ciphertext ma non si decifrano: niente ripiego sui byte cifrati
          // (illeggibili comunque), si dichiara l'errore.
          return { ok: false, error: 'decifratura immagine fallita' };
        }
      }
      // Un documento torna col tipo dichiarato dal chiamante, così il link lo scarica decifrato e
      // col nome originale invece dei byte cifrati.
      const mime = String((msg && msg.mime) || '').trim();
      if (mime && !/^image\//i.test(mime) && /^[\w.+-]+\/[\w.+-]+$/.test(mime)) {
        return { ok: true, dataUrl: `data:${mime};base64,${Buffer.from(bytes).toString('base64')}` };
      }
      return { ok: true, dataUrl: IMG.bytesToDataUrl(bytes) };
    } catch (e) {
      return { ok: false, error: e?.message || String(e) };
    }
  }));

  // La lettura non espone le chiavi vere, solo se sono configurate.
  // La scrittura è riservata agli admin e si propaga a tutte le installazioni.
  on(MSG.DEFAULTS_GET, ownerOnly(async () => {
    try {
      await Defaults.refresh().catch(() => {});
      // `letto: false` — la config è una copia, non quella di adesso: la chat dell'owner non ci scrive sopra.
      return { ok: true, config: Defaults.getPublicForAdmin(), ...(Defaults.ultimaLetturaRiuscita() ? {} : { letto: false }) };
    } catch (e) {
      return { ok: false, error: e?.message || String(e) };
    }
  }));

  // Versione leggibile da TUTTI: solo i nomi, mai una chiave. Sono i modelli predefiniti VERI,
  // quelli della configurazione condivisa, non quelli scritti nel codice.
  on(MSG.DEFAULT_MODELS_PUBLIC, async () => {
    try {
      await Defaults.getSubito().catch(() => {});
      const d = Defaults.get();
      const FC = globalThis.SN_FILO_CONTESTO;
      const CV = globalThis.SN_CORSIA_VELOCE;
      // Anche la scelta generale degli host: senza, una pagina non sa a cosa rimanda «Automatico».
      return {
        ok: true, modelRegistry: d.modelRegistry || {}, models: d.models || {},
        // #3305 — l'elenco vuoto perché la configurazione non è arrivata: la pagina lo dice invece di restare bianca.
        configNonArrivata: d.configNonArrivata ? globalThis.SN_CONFIG_MODELLI.avviso(d.configNonArrivata.motivo) : null,
        providerSort: d.providerSort || '',
        // La lista e i suoi tipi: le Opzioni chiedono a SN_CONST.ownKeyFreedProviders se l'interruttore della chiave propria toglie qualcuno.
        excludedProviders: d.excludedProviders || [], excludedProviderReasons: d.excludedProviderReasons || [],
        contestoFilo: d.contestoFilo || {}, contestoFiloDiSerie: FC ? { ...FC.TETTI_DI_SERIE } : {},
        lunghezzaRisposte: d.lunghezzaRisposte || {},
        lunghezzaRisposteDiSerie: globalThis.SN_LUNGHEZZA_RISPOSTE ? { ...globalThis.SN_LUNGHEZZA_RISPOSTE.DI_SERIE } : {},
        // La soglia della corsia veloce che vale col campo vuoto: dell'owner, o quella di partenza del suo modello.
        corsiaSogliaPredefinita: CV ? (CV.sogliaIn((d.corsiaVeloce || {}).soglia)
          ?? CV.sogliaDiPartenzaDelRef((d.models || {})[globalThis.SN_CONST.ACTIONS.FILO_CHAT_CORSIA], d.modelRegistry)) : null,
      };
    } catch (e) {
      return { ok: false, error: e?.message || String(e) };
    }
  });

  on(MSG.DEFAULTS_UPDATE, ownerOnly(async (msg) => {
    try {
      const idToken = await auth.getIdToken();
      if (!idToken) return { ok: false, error: 'Sessione scaduta: rifai l\'accesso.' };
      const config = await Defaults.update(msg.config || {}, idToken);
      return { ok: true, config };
    } catch (e) {
      return { ok: false, error: e?.message || String(e) };
    }
  }));

  // Interruttore master dell'auto-miglioramento (config/automation), owner-only.
  // Default OFF: da spento anche i feedback «sicuri» richiedono verifica umana.
  on(MSG.AUTOMATION_GET, ownerOnly(async () => {
    try {
      const idToken = await auth.getIdToken();
      if (!idToken) return { ok: false, error: 'Sessione scaduta: rifai l\'accesso.' };
      const enabled = await Defaults.getAutomationGate(idToken);
      const autoApprove = await Defaults.getAutomationAutoApprove(idToken);
      const routinesEnabled = await Defaults.getRoutinesEnabled(idToken);
      const lavoriServer = await Defaults.getLavoriServer(idToken);
      return { ok: true, enabled, autoApprove, routinesEnabled, lavoriServer };
    } catch (e) {
      return { ok: false, error: e?.message || String(e) };
    }
  }));

  // Accetta `enabled` (interruttore master) e/o `autoApprove` (mappa per fiducia
  // dell'auto-approvazione, #446 e §10), e tocca SOLO ciò che riceve: la vecchia
  // pagina feedback manda ancora il solo `enabled` e non deve azzerare la mappa.
  on(MSG.AUTOMATION_SET, ownerOnly(async (msg) => {
    try {
      const idToken = await auth.getIdToken();
      if (!idToken) return { ok: false, error: 'Sessione scaduta: rifai l\'accesso.' };
      let enabled;
      if (typeof msg.enabled === 'boolean') {
        enabled = await Defaults.setAutomationGate(msg.enabled, idToken);
      } else {
        enabled = await Defaults.getAutomationGate(idToken);
      }
      const autoApprove = (msg.autoApprove && typeof msg.autoApprove === 'object')
        ? await Defaults.setAutomationAutoApprove(msg.autoApprove, idToken)
        : await Defaults.getAutomationAutoApprove(idToken);
      // Interruttore master delle routine (config/routines): è ciò che ferma il
      // lavoro autonomo, mentre `enabled` qui sopra riguarda solo chi entra in
      // coda da solo. Due decisioni diverse, due interruttori.
      const routinesEnabled = (typeof msg.routinesEnabled === 'boolean')
        ? await Defaults.setRoutinesEnabled(msg.routinesEnabled, idToken)
        : await Defaults.getRoutinesEnabled(idToken);
      // I lavori server alle routine (#1159): spento, restano alle sessioni locali.
      const lavoriServer = (typeof msg.lavoriServer === 'boolean')
        ? await Defaults.setLavoriServer(msg.lavoriServer, idToken)
        : await Defaults.getLavoriServer(idToken);
      return { ok: true, enabled, autoApprove, routinesEnabled, lavoriServer };
    } catch (e) {
      return { ok: false, error: e?.message || String(e) };
    }
  }));

  // I bilanci dei giri di correzione, uno per livello, e il testo della fase 2
  // (config/routines, campi in VERIFIER_CAP_KEYS più `fixInstructions` —
  // feedback #561). Owner-only. È la fonte di verità che il server applica
  // quando registra la critica: cambiarli qui ha effetto sul prossimo giro.
  const CAP_KEYS = (globalThis.SN_FB_TRANSITIONS && globalThis.SN_FB_TRANSITIONS.VERIFIER_CAP_KEYS) || ['cap3', 'cap2', 'cap1'];
  const capsReply = (caps) => {
    const out = { ok: true, fixInstructions: caps.fixInstructions, tettoVerifiche: caps.tettoVerifiche ?? null, costiTettoGiorno: caps.costiTettoGiorno ?? null,
      treAttesaMinuti: caps.treAttesaMinuti ?? null };
    for (const k of CAP_KEYS) out[k] = caps[k];
    return out;
  };
  on(MSG.AUTOMATION_CAPS_GET, ownerOnly(async () => {
    try {
      const idToken = await auth.getIdToken();
      if (!idToken) return { ok: false, error: 'Sessione scaduta: rifai l\'accesso.' };
      return capsReply(await Defaults.getRoutineCaps(idToken));
    } catch (e) {
      return { ok: false, error: e?.message || String(e) };
    }
  }));

  // Tocca SOLO i campi che riceve: salvare un bilancio non deve riscrivere gli altri.
  on(MSG.AUTOMATION_CAPS_SET, ownerOnly(async (msg) => {
    try {
      const idToken = await auth.getIdToken();
      if (!idToken) return { ok: false, error: 'Sessione scaduta: rifai l\'accesso.' };
      const patch = { fixInstructions: msg.fixInstructions, tettoVerifiche: msg.tettoVerifiche, costiTettoGiorno: msg.costiTettoGiorno,
        treAttesaMinuti: msg.treAttesaMinuti };
      for (const k of CAP_KEYS) patch[k] = msg[k];
      return capsReply(await Defaults.setRoutineCaps(patch, idToken));
    } catch (e) {
      return { ok: false, error: e?.message || String(e) };
    }
  }));

  // Cosa parte dopo la consegna, per classe di rischio (#2506). Owner-only; una foglia per scrittura.
  on(MSG.AUTOMATION_CLASSI_GET, ownerOnly(async () => {
    try {
      const idToken = await auth.getIdToken();
      if (!idToken) return { ok: false, error: 'Sessione scaduta: rifai l\'accesso.' };
      return Object.assign({ ok: true }, await Defaults.getRoutineClassi(idToken));
    } catch (e) {
      return { ok: false, error: e?.message || String(e) };
    }
  }));

  on(MSG.AUTOMATION_CLASSI_SET, ownerOnly(async (msg) => {
    try {
      const idToken = await auth.getIdToken();
      if (!idToken) return { ok: false, error: 'Sessione scaduta: rifai l\'accesso.' };
      return Object.assign({ ok: true }, await Defaults.setRoutineClasse({ classe: msg.classe, campo: msg.campo, valore: msg.valore }, idToken));
    } catch (e) {
      return { ok: false, error: e?.message || String(e) };
    }
  }));

  // Come partono le sessioni delle routine (config/routines): quante insieme,
  // da quale account per prima, quali esclusi. Owner-only. Le legge il server
  // quando accende le sessioni: cambiarle qui vale dalla prossima.
  // `letto: false` = ho scritto ma non ho potuto rileggere, e allora tornano
  // solo i campi scritti: gli altri restano ignoti invece di valere il default.
  const sessionsReply = (s) => {
    const r = { ok: true, letto: s.letto !== false };
    for (const k of globalThis.SN_ROUTINE_SESSIONI.CHIAVI) {
      if (s[k] !== undefined) r[k] = s[k];
    }
    return r;
  };
  on(MSG.AUTOMATION_SESSIONS_GET, ownerOnly(async () => {
    try {
      const idToken = await auth.getIdToken();
      if (!idToken) return { ok: false, error: 'Sessione scaduta: rifai l\'accesso.' };
      return sessionsReply(await Defaults.getRoutineSessions(idToken));
    } catch (e) {
      return { ok: false, error: e?.message || String(e) };
    }
  }));

  // Tocca SOLO i campi che riceve (come AUTOMATION_CAPS_SET).
  on(MSG.AUTOMATION_SESSIONS_SET, ownerOnly(async (msg) => {
    try {
      const idToken = await auth.getIdToken();
      if (!idToken) return { ok: false, error: 'Sessione scaduta: rifai l\'accesso.' };
      const patch = {};
      for (const k of globalThis.SN_ROUTINE_SESSIONI.CHIAVI) patch[k] = msg[k];
      return sessionsReply(await Defaults.setRoutineSessions(patch, idToken));
    } catch (e) {
      return { ok: false, error: e?.message || String(e) };
    }
  }));

  // Il recap del manutentore e la sua N (SPEC-MANUTENTORE § 9): due letture di ownerManutentore, indipendenti. Il
  // testo è suo, scritto leggendo testo di chiunque: la pagina lo mostra come testo, mai come markup.
  on(MSG.MANUTENTORE_RECAP_GET, ownerOnly(async () => {
    const [recap, stato] = await Promise.allSettled([
      callSecurityFunction('ownerManutentore', { op: 'recap', limite: 30 }),
      callSecurityFunction('ownerManutentore', { op: 'stato' }),
    ]);
    if (recap.status === 'rejected' || !recap.value || recap.value.ok === false) {
      const e = recap.status === 'rejected' ? recap.reason : null;
      if (e?.httpStatus === 404 && !e?.code) return { ok: false, error: 'Il recap del manutentore non è ancora pubblicato sul server.' };
      return { ok: false, error: e ? erroreDomande(e) : String(recap.value?.detail || recap.value?.reason || 'Il server non ha dato il recap.') };
    }
    const fogli = (Array.isArray(recap.value.recap) ? recap.value.recap : [])
      .filter((f) => f && /^\d{4}-\d{2}-\d{2}$/.test(String(f.giorno)) && typeof f.testo === 'string')
      .map((f) => ({ giorno: String(f.giorno), testo: f.testo, at: typeof f.at === 'string' ? f.at : null }));
    const s = stato.status === 'fulfilled' && stato.value && stato.value.ok !== false ? stato.value : null;
    const intero = (v) => (Number.isInteger(v) ? v : null);
    const ordine = s && Array.isArray(s.ordine) ? s.ordine.map(String) : null;
    return { ok: true, recap: fogli, stato: s ? { parallelismo: intero(s.parallelismo), parallelismoEffettivo: intero(s.parallelismoEffettivo), freno: intero(s.freno), ordine } : null };
  }));

  // Gli strumenti dell'owner che vivevano solo da terminale col token admin (#1926). Il main fa da tramite e rifà i
  // controlli della pagina (src/shared); l'ultima parola resta al server, che li riserva al token dell'owner.
  async function chiamaOwner(nome, data, { cosa, nonAncora } = {}) {
    try {
      const r = await callSecurityFunction(nome, data);
      if (r && r.ok === false) return { ok: false, error: String(r.detail || r.message || r.reason || 'Il server ha rifiutato.') };
      return { ok: true, r: r || {} };
    } catch (e) {
      return { ok: false, error: erroreOwner(e, { cosa, nonAncora }) };
    }
  }

  on(MSG.MANUTENTORE_ORDINE_SET, ownerOnly(async (msg) => {
    const grezzo = Array.isArray(msg?.ordine) ? msg.ordine.join(',') : '';
    let ordine = [];
    if (grezzo.trim()) {
      const v = globalThis.SN_MANUTENTORE_ORDINE.leggiOrdine(grezzo);
      if (!v.ok) return { ok: false, error: v.motivo };
      ordine = v.numeri;
    }
    const x = await chiamaOwner('ownerManutentore', { op: 'ordine', ordine }, {
      cosa: 'ordine del manutentore',
      nonAncora: 'Il server non sa ancora prendere l’ordine da qui: arriva col prossimo aggiornamento del server.',
    });
    if (!x.ok) return x;
    return { ok: true, ordine: Array.isArray(x.r.ordine) ? x.r.ordine.map(String) : ordine };
  }));

  const CHIAVI_NON_ANCORA = 'Il server non conosce ancora questa operazione sulle parole d’ordine: arriva col prossimo aggiornamento del server.';
  on(MSG.ROUTINE_CHIAVI_ELENCO, ownerOnly(async () => {
    const x = await chiamaOwner('routineKeys', { op: 'list' }, { cosa: 'parole d’ordine' });
    if (!x.ok) return x;
    return { ok: true, keys: globalThis.SN_ROUTINE_CHIAVI.ordina(x.r.keys) };
  }));
  on(MSG.ROUTINE_CHIAVE_CREA, ownerOnly(async (msg) => {
    const v = globalThis.SN_ROUTINE_CHIAVI.validaNuova(msg);
    if (!v.ok) return { ok: false, error: v.testo };
    const x = await chiamaOwner('routineKeys', Object.assign({ op: 'issue' }, v.dati), { cosa: 'parole d’ordine', nonAncora: CHIAVI_NON_ANCORA });
    if (!x.ok) return x;
    const passphrase = typeof x.r.passphrase === 'string' ? x.r.passphrase : '';
    if (!passphrase) return { ok: false, error: 'Il server non ha restituito la parola d’ordine.' };
    return { ok: true, slug: String(x.r.slug || v.dati.slug), scope: String(x.r.scope || v.dati.scope), passphrase };
  }));
  on(MSG.ROUTINE_CHIAVE_REVOCA, ownerOnly(async (msg) => {
    const slug = String(msg?.slug || '').trim();
    if (!slug) return { ok: false, error: 'Manca la parola d’ordine da revocare.' };
    const x = await chiamaOwner('routineKeys', { op: 'revoke', slug }, { cosa: 'parole d’ordine' });
    return x.ok ? { ok: true } : x;
  }));
  on(MSG.ROUTINE_CHIAVE_IMPOSTA, ownerOnly(async (msg) => {
    const v = globalThis.SN_ROUTINE_CHIAVI.validaImpostazione(msg);
    if (!v.ok) return { ok: false, error: v.testo };
    const x = await chiamaOwner('routineKeys', v.dati, { cosa: 'parole d’ordine', nonAncora: CHIAVI_NON_ANCORA });
    return x.ok ? { ok: true } : x;
  }));

  on(MSG.ROUTINE_CHIUSURA_GET, ownerOnly(async () => {
    const CH = globalThis.SN_ROUTINE_CHIUSURA;
    const cosa = 'domanda di fine sessione';
    const [domande, risposte] = await Promise.all([
      chiamaOwner('routineClosingAdmin', { op: 'get' }, { cosa }),
      chiamaOwner('routineClosingAdmin', { op: 'answers', limit: 50 }, { cosa }),
    ]);
    if (!domande.ok) return domande;
    const out = Object.assign({ ok: true, risposte: risposte.ok ? CH.vociRisposte(risposte.r) : [] }, CH.domandeImpostate(domande.r));
    if (!risposte.ok) out.erroreRisposte = risposte.error;
    return out;
  }));
  on(MSG.ROUTINE_CHIUSURA_SET, ownerOnly(async (msg) => {
    const slot = String(msg?.slot || '').trim();
    if (!globalThis.SN_ROUTINE_CHIUSURA.slotValido(slot)) return { ok: false, error: `«${slot || 'vuoto'}» non è uno slot: ${globalThis.SN_ROUTINE_CHIUSURA.SLOT.join(', ')} o compito:<ricorrente>.` };
    const testo = typeof msg?.testo === 'string' ? msg.testo.trim() : '';
    const data = testo ? { op: 'set', slot, text: testo } : { op: 'clear', slot };
    const x = await chiamaOwner('routineClosingAdmin', data, { cosa: 'domanda di fine sessione' });
    return x.ok ? { ok: true } : x;
  }));

  // Lo storico dei giri (#795) lo legge solo l'owner, da qui: nessuna regola Firestore lo apre a un client.
  on(MSG.STORICO_GIRI_GET, ownerOnly(async (msg) => {
    const da = Number(msg?.da); const a = Number(msg?.a);
    if (!Number.isFinite(da) || !Number.isFinite(a) || a <= da) return { ok: false, error: 'La fine della finestra deve venire dopo l’inizio.' };
    const x = await chiamaOwner('routineStateAdmin', { op: 'giri', da, a }, {
      cosa: 'storico dei giri',
      nonAncora: 'Il server non ha ancora lo storico dei giri: arriva col prossimo aggiornamento del server.',
    });
    if (!x.ok) return x;
    return { ok: true, lavori: Array.isArray(x.r.lavori) ? x.r.lavori : [], troncato: x.r.troncato === true };
  }));

  // Quanto manca a ogni aperto (SPEC-FILA § 2.10) e lo stato della fila (perché un lavoro non parte, incagliati): due
  // letture indipendenti; senza lo stato le righe hanno il loro posto, e il perché resta ignoto (`fila: null`).
  on(MSG.FILA_QUANTO_GET, ownerOnly(async () => {
    const [quanto, stato] = await Promise.allSettled([
      callSecurityFunction('ownerManutentore', { op: 'quanto' }),
      callSecurityFunction('ownerManutentore', { op: 'stato' }),
    ]);
    if (quanto.status === 'rejected') return { ok: false, error: erroreDomande(quanto.reason) };
    const r = quanto.value;
    if (!r || r.ok === false) return { ok: false, error: String(r?.detail || r?.reason || 'Il server non ha dato la fila.') };
    const s = stato.status === 'fulfilled' && stato.value && stato.value.ok !== false ? stato.value : null;
    const Q = globalThis.SN_FILA_QUANTO;
    return Object.assign({ ok: true }, Q.rispostaPulita(r), { fila: s ? Q.statoPulito(s.fila) : null });
  }));

  // I cambi ai modelli predefiniti e «Torna a prima» (#3180). Il registro passa in forma chiusa: valori di modelli,
  // numeri, e il motivo come testo, che la pagina mostra come testo. Una funzione dei due profili si riconosce con la
  // regola dei campi con cui il server la scrive. Gli slot dei modelli di supporto (#3226) li elenca il server.
  const SLOT_SERVIZIO_RE = /^supportModels\.[A-Za-z0-9]{1,40}$/;
  const funzioneDeiModelli = (s) => {
    if (SLOT_SERVIZIO_RE.test(s)) return true;
    const c = globalThis.SN_POLITICA_MODELLI.campoDeiModelli(s);
    return !!c && c.radice !== 'modelRegistry';
  };
  const valoreModello = (v) => (v === null || typeof v === 'string' ? v : v && typeof v === 'object' ? JSON.parse(JSON.stringify(v)) : null);
  on(MSG.MODELLI_CAMBI_GET, ownerOnly(async () => {
    let r;
    try {
      r = await callSecurityFunction('ownerManutentore', { op: 'modelli.registro', limite: 500 });
    } catch (e) {
      if (e?.httpStatus === 404 && !e?.code) return { ok: false, error: 'Il registro dei cambi non è ancora pubblicato sul server.' };
      return { ok: false, error: erroreDomande(e) };
    }
    if (!r || r.ok === false) return { ok: false, error: String(r?.detail || r?.reason || 'Il server non ha dato il registro dei cambi.') };
    const righe = (Array.isArray(r.righe) ? r.righe : []).filter((x) => x && funzioneDeiModelli(String(x.campo))).map((x) => ({
      id: String(x.id || ''), campo: String(x.campo), tipo: x.tipo === 'annullo' ? 'annullo' : 'cambio', chi: x.chi === 'owner' ? 'owner' : 'manutentore',
      atMs: Number.isFinite(x.atMs) ? x.atMs : null, prima: valoreModello(x.prima), dopo: valoreModello(x.dopo),
      motivo: typeof x.motivo === 'string' ? x.motivo : '', misura: x.misura && typeof x.misura === 'object' ? x.misura : null,
    }));
    const servizi = (Array.isArray(r.servizi) ? r.servizi : []).filter((k) => SLOT_SERVIZIO_RE.test(`supportModels.${k}`));
    return { ok: true, righe, servizi };
  }));
  on(MSG.MODELLI_CAMBI_ANNULLA, ownerOnly(async (msg) => {
    const campo = String((msg && msg.campo) || '');
    if (!funzioneDeiModelli(campo)) return { ok: false, error: 'Funzione non riconosciuta.' };
    try {
      const r = await callSecurityFunction('ownerManutentore', { op: 'modelli.annulla', campo });
      if (!r || r.ok === false) return { ok: false, error: String(r?.detail || r?.reason || 'Il server non l’ha riportata a prima.') };
      return { ok: true, campo, prima: valoreModello(r.prima), dopo: valoreModello(r.dopo) };
    } catch (e) {
      return { ok: false, error: erroreDomande(e) };
    }
  }));

  on(MSG.COSTI_MODELLI_GET, ownerOnly(async () => {
    const nonRiuscito = 'Il server non ha dato la spesa dei modelli.';
    try {
      const r = await callSecurityFunction('ownerManutentore', { op: 'costi.modelli' });
      return r && r.ok !== false ? { ok: true, righe: righeSpesa(r.righe) } : { ok: false, error: nonRiuscito };
    } catch (e) {
      return { ok: false, error: erroreOwner(e, { cosa: 'la spesa dei modelli', nonAncora: 'Il server non conta ancora la spesa dei modelli.', nonRiuscito }) };
    }
  }));

  // Il taccuino che il manutentore fidato non legge (#3016): l'owner lo legge e lo rimette dal suo canale. Ogni
  // scrittura torna con la rilettura, così la pagina mostra quello che c'è davvero.
  const testoO = (v) => (typeof v === 'string' ? v : '');
  const isoO = (v) => (typeof v === 'string' ? v : null);
  const OP_TACCUINO = Object.freeze({
    leggi: 'taccuino.messoDaParte', rimetti: 'taccuino.rimetti', rimettiIndicazioni: 'indicazioni.rimetti', togli: 'indicazione.togli',
  });
  const ID_INDICAZIONE = /^I-\d{1,6}$/;
  const SEGNO = /^[0-9a-f]{8,64}$/;
  async function taccuinoDaParte() {
    const r = await callSecurityFunction('ownerManutentore', { op: OP_TACCUINO.leggi });
    if (r && r.ok === false) throw new Error(String(r.detail || r.reason || 'Lettura non riuscita.'));
    const a = r && r.attuale;
    const m = r && r.messoDaParte;
    return {
      ok: true,
      attuale: a ? { testo: testoO(a.testo), at: isoO(a.at), vuotoArrivatoAt: isoO(a.vuotoArrivatoAt), versione: Number.isInteger(a.versione) ? a.versione : null } : null,
      messoDaParte: m ? { testo: testoO(m.testo), il: isoO(m.il), fiducia: m.fiducia === 'fidato' ? 'fidato' : 'non_fidato', segno: SEGNO.test(String(m.segno)) ? String(m.segno) : null } : null,
      indicazioniNonFidate: (Array.isArray(r && r.indicazioniNonFidate) ? r.indicazioniNonFidate : [])
        .filter((x) => x && ID_INDICAZIONE.test(String(x.id))).map((x) => ({ id: String(x.id), giorno: testoO(x.giorno), testo: testoO(x.testo) })),
    };
  }
  // Diventa fidato solo ciò che la pagina mostrava: la versione del testo, il segno di quello messo da parte, gli id
  // delle indicazioni. Il server rifiuta se intanto è cambiato. null se la richiesta non dice cosa l'owner ha visto.
  function richiestaRimetti(msg) {
    const quale = msg && msg.quale;
    if (quale === 'attuale') return Number.isInteger(msg.versione) && msg.versione >= 0 ? { op: OP_TACCUINO.rimetti, quale, versione: msg.versione } : null;
    if (quale === 'messoDaParte') return typeof msg.segno === 'string' && SEGNO.test(msg.segno) ? { op: OP_TACCUINO.rimetti, quale, segno: msg.segno } : null;
    if (quale !== 'indicazioni' || !Array.isArray(msg.ids) || !msg.ids.length) return null;
    const ids = msg.ids.map(String);
    return ids.every((x) => ID_INDICAZIONE.test(x)) ? { op: OP_TACCUINO.rimettiIndicazioni, ids } : null;
  }
  const erroreTaccuino = (e) => (e?.httpStatus === 404 && !e?.code ? 'Il taccuino messo da parte non è ancora pubblicato sul server.' : erroreDomande(e));
  // Un rifiuto del server arriva come eccezione dalla callable; uno nel corpo vale lo stesso.
  const scriviOwner = async (dati) => {
    const r = await callSecurityFunction('ownerManutentore', dati);
    if (r && r.ok === false) throw new Error(String(r.detail || r.reason || 'Operazione non riuscita.'));
    return r;
  };
  on(MSG.MANUTENTORE_TACCUINO_GET, ownerOnly(async () => {
    try { return await taccuinoDaParte(); } catch (e) { return { ok: false, error: erroreTaccuino(e) }; }
  }));
  on(MSG.MANUTENTORE_TACCUINO_RIMETTI, ownerOnly(async (msg) => {
    const dati = richiestaRimetti(msg);
    if (!dati) return { ok: false, error: 'Non so cosa hai letto: ricarica la pagina e riprova.' };
    try {
      await scriviOwner(dati);
      return await taccuinoDaParte();
    } catch (e) {
      // Col rifiuto torna la rilettura: la pagina mostra quello che c'è adesso, e l'owner lo rilegge prima di riprovare.
      const error = erroreTaccuino(e);
      try { return { ok: false, error, taccuino: await taccuinoDaParte() }; } catch (_) { return { ok: false, error }; }
    }
  }));
  on(MSG.MANUTENTORE_INDICAZIONI_SCARTA, ownerOnly(async (msg) => {
    const ids = (Array.isArray(msg && msg.ids) ? msg.ids : []).map(String).filter((x) => ID_INDICAZIONE.test(x));
    if (!ids.length) return { ok: false, error: 'Nessuna indicazione da scartare.' };
    try {
      for (const id of ids) await scriviOwner({ op: OP_TACCUINO.togli, id });
      return await taccuinoDaParte();
    } catch (e) { return { ok: false, error: erroreTaccuino(e) }; }
  }));

  // I numeri dell'owner sui crediti delle routine (#1356): il main fa da tramite verso ownerCrediti e rifà i
  // controlli della pagina (SN_ROUTINE_CREDITI). Si scrive solo il campo toccato; `numeri` torna sempre intero
  // dalla scrittura, lo stato per account solo se la rilettura riesce.
  function creditiDaStato(r) {
    const freni = r && (r.riserva === 'attivi' || r.riserva === 'numeri_assenti') ? r.riserva : '';
    return { numeri: globalThis.SN_ROUTINE_CREDITI.leggiNumeri(r && r.numeri), accounts: accountsCrediti(r), freni };
  }
  async function statoCreditiRoutine() {
    return creditiDaStato(await callSecurityFunction('ownerCrediti', { op: 'stato' }));
  }
  on(MSG.ROUTINE_CREDITI_GET, ownerOnly(async () => {
    try {
      return Object.assign({ ok: true }, await statoCreditiRoutine());
    } catch (e) {
      return { ok: false, error: erroreCrediti(e) };
    }
  }));
  // «Ho resettato» su un account, o il suo annulla (#2884): il server azzera il conto da adesso e risponde con lo stato.
  on(MSG.ROUTINE_CREDITI_RESET, ownerOnly(async (msg) => {
    const account = msg && (msg.account === 'A' || msg.account === 'B') ? msg.account : '';
    if (!account) return { ok: false, error: 'Quale account? A o B.' };
    let r;
    try {
      r = await callSecurityFunction('ownerCrediti', { op: 'reset', account, annulla: msg.annulla === true });
    } catch (e) {
      if (e?.reason === 'op_sconosciuta') return { ok: false, error: 'Il server non conosce ancora il reset: arriva col prossimo aggiornamento del server.' };
      return { ok: false, error: erroreCrediti(e) };
    }
    return Object.assign({ ok: true }, creditiDaStato(r));
  }));
  on(MSG.ROUTINE_CREDITI_SET, ownerOnly(async (msg) => {
    const RC = globalThis.SN_ROUTINE_CREDITI;
    const patch = {};
    for (const k of RC.CHIAVI) if (msg && Object.prototype.hasOwnProperty.call(msg, k)) patch[k] = msg[k];
    const v = RC.valida(patch);
    if (!v.ok) return { ok: false, error: v.testo };
    let scritto;
    try {
      scritto = await callSecurityFunction('ownerCrediti', Object.assign({ op: 'imposta' }, v.valori));
    } catch (e) {
      return { ok: false, error: erroreCrediti(e) };
    }
    const out = { ok: true, numeri: RC.leggiNumeri(scritto && scritto.numeri) };
    try {
      const st = await statoCreditiRoutine();
      Object.assign(out, { accounts: st.accounts, freni: st.freni });
    } catch (_) { /* scritto sì: lo stato si rilegge alla prossima apertura */ }
    return out;
  }));

  // Le pause in corso degli account e delle routine server e riservati, col motivo (#996), e lo stato della riservati
  // (#2069). Lo stato del pacemaker non lo legge nessun client: passa dal registro delle routine, con le credenziali
  // dell'owner (mai dalla callable dello storico).
  on(MSG.AUTOMATION_PAUSE_GET, ownerOnly(async () => {
    try {
      const r = await callSecurityFunction('routineLog', { op: 'pause' });
      const pause = r && r.pause && typeof r.pause === 'object' ? r.pause : {};
      const voci = r && r.voci && typeof r.voci === 'object' ? r.voci : {};
      return { ok: true, pause, voci, oraMs: Number(r && r.oraMs) || Date.now() };
    } catch (e) {
      return { ok: false, error: e?.message || String(e) };
    }
  }));

  // I lavori server che restano locali (#2826): un documento solo, letto col token dell'owner (regola: solo admin).
  on(MSG.ROUTINE_LOCALI_GET, ownerOnly(async () => {
    try {
      const idToken = await auth.getIdToken();
      if (!idToken) return { ok: false, error: 'Sessione scaduta: rifai l\'accesso.' };
      return Object.assign({ ok: true }, await Defaults.getRestaLocale(idToken));
    } catch (e) {
      return { ok: false, error: e?.message || String(e) };
    }
  }));

  // Modello e sforzo del worker per fase (config/routines.roleModels). Owner-only. Le legge il server
  // quando consegna un biglietto: cambiarle qui vale dal prossimo.
  on(MSG.AUTOMATION_ROLE_MODELS_GET, ownerOnly(async () => {
    try {
      const idToken = await auth.getIdToken();
      if (!idToken) return { ok: false, error: 'Sessione scaduta: rifai l\'accesso.' };
      return { ok: true, roleModels: await Defaults.getRoutineRoleModels(idToken) };
    } catch (e) {
      return { ok: false, error: e?.message || String(e) };
    }
  }));

  on(MSG.AUTOMATION_ROLE_MODELS_SET, ownerOnly(async (msg) => {
    try {
      const idToken = await auth.getIdToken();
      if (!idToken) return { ok: false, error: 'Sessione scaduta: rifai l\'accesso.' };
      const r = await Defaults.setRoutineRoleModel({ ruolo: msg.ruolo, campo: msg.campo, valore: msg.valore }, idToken);
      return Object.assign({ ok: true }, r);
    } catch (e) {
      return { ok: false, error: e?.message || String(e) };
    }
  }));

  // Il tetto di spesa dei giudici per i non fidati (#1515): tocca SOLO i campi che riceve.
  on(MSG.AUTOMATION_JUDGE_BUDGET_GET, ownerOnly(async () => {
    try {
      const idToken = await auth.getIdToken();
      if (!idToken) return { ok: false, error: 'Sessione scaduta: rifai l\'accesso.' };
      return Object.assign({ ok: true }, await Defaults.getJudgeBudget(idToken));
    } catch (e) {
      return { ok: false, error: e?.message || String(e) };
    }
  }));
  on(MSG.AUTOMATION_JUDGE_BUDGET_SET, ownerOnly(async (msg) => {
    try {
      const idToken = await auth.getIdToken();
      if (!idToken) return { ok: false, error: 'Sessione scaduta: rifai l\'accesso.' };
      const patch = {};
      for (const k of ['tettoUsd', 'maxCaratteri']) if (msg && msg[k] !== undefined) patch[k] = msg[k];
      return Object.assign({ ok: true }, await Defaults.setJudgeBudget(patch, idToken));
    } catch (e) {
      return { ok: false, error: e?.message || String(e) };
    }
  }));

  // Log dei worker delle routine (config/automation, campo `workerLog`). Owner-
  // only, SOLA LETTURA dal client: chi spawna i worker (scripts/dispatch.mjs) lo
  // scrive lato routine con le proprie credenziali. Qui lo esponiamo alla tab
  // "Log" della dashboard.
  on(MSG.WORKER_LOG_GET, ownerOnly(async () => {
    try {
      const idToken = await auth.getIdToken();
      if (!idToken) return { ok: false, error: 'Sessione scaduta: rifai l\'accesso.' };
      const entries = await Defaults.getWorkerLog(idToken);
      return { ok: true, entries };
    } catch (e) {
      return { ok: false, error: e?.message || String(e) };
    }
  }));

  // Le due collezioni le scrive il backend e nessun client le legge: un registro dei rifiuti
  // aperto direbbe a chi abusa quanto è stato notato. Perciò si passa dalla callable.
  on(MSG.ROUTINE_LOG_GET, ownerOnly(async (msg) => {
    try {
      const limit = Number(msg && msg.limit);
      const r = await callSecurityFunction('routineLog', Number.isFinite(limit) ? { limit } : {});
      return { ok: true, rejections: (r && r.rejections) || [], comparisons: (r && r.comparisons) || [], proveFusione: (r && r.proveFusione) || null, postiLasciati: (r && r.postiLasciati) || [], letture: (r && r.letture) || [] };
    } catch (e) {
      return { ok: false, error: e?.message || String(e) };
    }
  }));

  // DUE CANCELLI: `isAdmin()`, che il server ricontrolla, e l'origine (solo pagine filo://).
  // Porta unica di ogni canale con potere di questo file: una nuova si aggiunge qui.
  function ownerOnly(handler) {
    return async (msg, sender, origin) => {
      // Il motivo in una parola: senza, il rifiuto arriva come errore qualunque e diventa
      // «controlla la connessione». Confine d'origine: vedi handlers/origine.js.
      if (!daFilo(origin, sender)) return { ok: false, code: 'forbidden', error: 'forbidden' };
      if (!auth.isAdmin()) {
        return {
          ok: false,
          code: 'not_admin',
          error: 'Operazione riservata agli amministratori: accedi con un account autorizzato.',
        };
      }
      try {
        return await handler(msg, sender, origin);
      } catch (e) {
        return { ok: false, error: fraseAccesso(e) || e?.message || String(e) };
      }
    };
  }

  // Le richieste di fusione lette da poco valgono per tutte le pagine: la Gestione le chiedeva a ogni cambio di
  // scheda e di stato, ~400 volte al giorno (#2470). Dopo una decisione, e dal campanello, si rileggono.
  const FUSIONI_FRESCHE_MS = 90 * 1000;
  let fusioniInMano = null;   // { at, chi, r }
  function fusioniCambiate() { fusioniInMano = null; }

  async function listMergeApprovals({ fresco = false } = {}) {
    const chi = emailOwner();
    const eta = fusioniInMano && fusioniInMano.chi === chi ? Date.now() - fusioniInMano.at : Infinity;
    if (!fresco && eta < FUSIONI_FRESCHE_MS) {
      return { ...fusioniInMano.r, daCopia: true, scadeTraMs: FUSIONI_FRESCHE_MS - eta };
    }
    const at = Date.now();
    const r = await leggiMergeApprovals();
    fusioniInMano = { at, chi, r };
    return r;
  }

  async function leggiMergeApprovals() {
    // La Gestione mostra anche decisioni passate e fusioni senza chiedere: il server le dà solo a richiesta (#2468).
    const r = await callSecurityFunction('ownerMergeApprovals', { op: 'list', parti: ['recent', 'preapproved'] });
    return {
      ok: true,
      pending: (r && r.pending) || [],
      // Le fusioni approvate e mai avvenute restano in vista: non sono decisioni passate.
      failed: (r && r.failed) || [],
      recent: (r && r.recent) || [],
      // Fusioni fatte senza chiedere, su pratica pre-approvata: la traccia per controllare dopo.
      preapproved: (r && r.preapproved) || [],
      // Se il server ne lascia fuori la pagina lo dice; senza totale vale l'elenco.
      preapprovedTotal: Number(r && r.preapprovedTotal) || ((r && r.preapproved) || []).length,
      ttlMs: Number(r && r.ttlMs) || 0,
    };
  }

  on(MSG.MERGE_APPROVALS_GET, ownerOnly((msg) => listMergeApprovals({ fresco: !!(msg && msg.fresco === true) })));

  // La collezione `feedback` non si legge senza credenziali e in una pagina filo:// l'ID token
  // non deve arrivare: si legge qui, col token e con gli stessi due cancelli (#583).
  const PUBLIC_VIEW = () => globalThis.SN_FEEDBACK_PUBLIC_VIEW;
  const FEEDBACK = () => globalThis.SN_FEEDBACK;

  // Voti e riaperture stanno sulla SCHEDA pubblica, l'unico documento che chi vota può aprire:
  // si riuniscono qui, e la scheda vince solo dove ha qualcosa da dire.
  // TUTTE le schede: una finestra sui più recenti lascerebbe in bacheca come risolti i fix vecchi tornati in
  // lavorazione. Tutte una volta, poi le cambiate dal segnalibro (#2470: ogni apertura le rileggeva tutte).
  const ListaGestione = require('../listaGestione');
  const fileGestione = (nome) => {
    try { return require('node:path').join(require('electron').app.getPath('userData'), nome); } catch (_) { return ''; }
  };
  const { creaCopiaRighe } = require('../copiaRighe');
  const { fetta } = require('../righeSuDisco');
  const copieGestione = [];
  const discoDi = (nome, daVecchio = ListaGestione.daVecchio) => {
    const c = creaCopiaRighe({ percorso: () => fileGestione(nome), daVecchio });
    copieGestione.push(c);
    return c;
  };
  // Le copie si leggono mentre la pagina della Gestione si carica (#3413): quando chiede la lista sono già in memoria.
  // Gli unit registrano questo file senza Electron.
  require('electron').app?.on?.('web-contents-created', (_e, wc) => {
    wc.on('did-start-navigation', (d) => {
      if (!d.isMainFrame || d.isSameDocument || !/^filo:\/\/manage\//i.test(d.url)) return;
      for (const c of copieGestione) c.scalda().catch(() => {});
    });
  });
  const schedeInMano = ListaGestione.creaSchede({
    leggiTutte: async () => {
      const FB = FEEDBACK();
      return FB.listAllPublic
        ? FB.listAllPublic({ timeoutMs: 20000, fresh: true })
        : FB.listPublic({ pageSize: FB.LIST_PAGE_SIZE, timeoutMs: 20000 });
    },
    leggiCambiate: async ({ since }) => FEEDBACK().listPublicChangedSince({ since, pageSize: FEEDBACK().LIST_PAGE_SIZE, timeoutMs: 20000 }),
    disco: discoDi('gestione-schede.json'),
  });

  async function publicCards({ fresh = false } = {}) {
    if (!FEEDBACK()) return [];
    return schedeInMano.tutte({ fresh });
  }

  // La lista della Gestione fra un'apertura e l'altra: la copia di quell'account, i cambiati e il conto (#2470).
  const emailOwner = () => { try { return String(auth.getTokenClaims()?.email || ''); } catch (_) { return ''; } };
  const listaInMano = ListaGestione.creaLista({
    leggiTutti: async ({ fields }) => FEEDBACK().listAllPaged({ idToken: await liveToken(), fields }),
    leggiCambiati: async ({ since, fields }) => FEEDBACK().listChangedSince({ since, timeoutMs: 20000, idToken: await liveToken(), fields }),
    conta: async () => FEEDBACK().countAll({ timeoutMs: 20000, idToken: await liveToken() }),
    leggiVersioni: async () => {
      const { rows, complete, readTime } = await FEEDBACK().listAllPaged({ timeoutMs: 20000, idToken: await liveToken(), fields: ['__name__'] });
      return { versions: rows.map((r) => ({ _id: r._id, _updateTime: r._updateTime })), complete, readTime };
    },
    leggiRighe: async (ids, { fields }) => FEEDBACK().getMany(ids, { timeoutMs: 20000, idToken: await liveToken(), fields }),
    disco: discoDi('gestione-lista.json'),
  });

  // Il chiaro di quelle righe (#3129): all'apertura si aprono le sole buste nuove o cambiate.
  const Chiaro = require('../chiaroGestione');
  const chiaroInMano = Chiaro.creaChiaro({ disco: discoDi('gestione-chiaro.json', Chiaro.daVecchio) });
  if (process.env.NODE_ENV === 'test') globalThis.__filoChiaroGestione = chiaroInMano;
  const campiLista = () => (Array.isArray(FEEDBACK()?.CAMPI_LISTA) ? FEEDBACK().CAMPI_LISTA : null);
  async function inChiaro(rows, { campi = campiLista(), progresso = null, ricorda = true } = {}) {
    return chiaroInMano.decifra(rows, { chi: emailOwner(), campi, priv: await getPrivateKey(), progresso, ricorda });
  }
  // Due Gestioni aperte insieme ricevono le stesse righe da `listaInMano.carica`: le buste si aprono una volta.
  let chiaroInVolo = null;
  function listaInChiaro(rows, { campi, complete, progresso }) {
    if (chiaroInVolo && chiaroInVolo.rows === rows) return chiaroInVolo.promessa;
    const promessa = inChiaro(rows, { campi, progresso }).then((out) => {
      if (complete) chiaroInMano.pota(rows.map((r) => r && r._id).filter(Boolean));
      return out;
    });
    chiaroInVolo = { rows, promessa };
    promessa.catch(() => {}).finally(() => { if (chiaroInVolo && chiaroInVolo.promessa === promessa) chiaroInVolo = null; });
    return promessa;
  }

  // Per pochi feedback si chiedono le loro sole schede: il giro della Gestione
  // rileggeva tutte le schede (centinaia di letture) per riunirne due o tre.
  const SCHEDE_MIRATE_MAX = 100;

  // `campi`: quelli che la pagina ha chiesto. Riceve quelli (#1335): niente voti non chiesti, né schede lette per loro.
  async function mergeCardFields(rows, { mirate = false, campi = null } = {}) {
    const V = PUBLIC_VIEW();
    if (!V || !Array.isArray(rows) || rows.length === 0) return rows;
    const daUnire = Array.isArray(campi) ? V.USER_FIELDS.filter((f) => campi.includes(f)) : V.USER_FIELDS;
    if (!daUnire.length) return rows;
    let cards;
    const FB = FEEDBACK();
    const ids = rows.map((r) => r && r._id).filter(Boolean);
    try {
      cards = (mirate && FB && FB.getManyPublic && ids.length <= SCHEDE_MIRATE_MAX)
        ? await FB.getManyPublic(ids, { timeoutMs: 20000 })
        : await publicCards();
    } catch (e) {
      console.warn('[feedback] schede pubbliche non lette:', e?.message || e);
      return rows; // meglio i voti storici che nessun feedback
    }
    if (daUnire.length < V.USER_FIELDS.length) {
      cards = (Array.isArray(cards) ? cards : []).map((c) => Object.fromEntries(
        Object.entries(c || {}).filter(([k]) => k === '_id' || daUnire.includes(k)),
      ));
    }
    return V.mergeUserFields(rows, cards);
  }

  on(MSG.FEEDBACK_FETCH, ownerOnly(async (msg, sender) => {
    const FB = FEEDBACK();
    if (!FB) throw new Error('SN_FEEDBACK non caricato nel main process');
    const idToken = await auth.getIdToken();
    if (!idToken) return { ok: false, error: 'Sessione scaduta: rifai l\'accesso.' };
    const op = String((msg && msg.op) || 'list');
    const timeoutMs = Number(msg && msg.timeoutMs) || 0;

    if (op === 'getMany') {
      const ids = Array.isArray(msg.ids) ? msg.ids : [];
      const soloCampi = (Array.isArray(msg.fields) && msg.fields.length) ? msg.fields : null;
      const rows = await FB.getMany(ids, { timeoutMs, idToken, fields: soloCampi });
      return { ok: true, rows: await mergeCardFields(rows, { mirate: true, campi: soloCampi }) };
    }
    // La lettura COMPLETA (#496): la chiede la scheda delle statistiche, che
    // fa domande sull'INSIEME («quanti ne sono arrivati in tutto»), e a una
    // domanda sull'insieme una finestra sui più recenti risponde sbagliato in
    // silenzio (patterns/una-pagina-dei-piu-recenti-non-e-tutto.md). Qui non
    // si riuniscono i campi delle schede pubbliche (voti e simili: non
    // servono a un conteggio, e costerebbero una seconda lettura di tutto) e
    // non si fa partire la sincronizzazione della vista, che è mestiere del
    // caricamento della dashboard. `complete` viaggia con le righe: se il
    // freno sulle pagine è scattato, chi guarda deve poterlo dire.
    if (op === 'listAll') {
      const fields = (Array.isArray(msg.fields) && msg.fields.length) ? msg.fields : null;
      if (msg.lista !== true) {
        const { rows, complete, readTime } = await FB.listAllPaged({ timeoutMs, idToken, fields });
        return { ok: true, rows, complete, readTime };
      }
      // `lista`: è il caricamento della Gestione (#676). Tutti i feedback, ricomposti dalla copia in mano più i
      // cambiati quando il conto torna (#2470): le schede si riuniscono, la vista si rimette in pari e il giro riparte da qui.
      // Tornano già in chiaro (#3129): la pagina non rimanda la lista indietro, e vede quante righe mancano.
      const startedAt = Date.now();
      const { rows, complete, readTime, pienoAt } = await listaInMano.carica({ chi: emailOwner(), campi: fields });
      scheduleViewSync({ rows });
      const w = liveWatcherDi();
      if (w && complete) w.allineato(startedAt, rows, readTime, pienoAt);
      const wc = sender && sender.wc;
      const progresso = ({ fatte, di }) => {
        try { if (wc && !wc.isDestroyed()) wc.send('filo:broadcast', { type: MSG.FEEDBACK_LISTA_AVANZAMENTO, fatte, di }); } catch (_) {}
      };
      const chiare = await listaInChiaro(rows, { campi: fields, complete, progresso });
      const unite = await mergeCardFields(chiare, { campi: fields });
      // Leggere (#3413): il resto lo ridà `interi`. Senza la riga in mano non ci sarebbe da dove, e resta intera.
      const inMano = new Set(listaInMano.righe(unite.map((r) => r._id)).map((r) => r._id));
      const leggere = [];
      const f = fetta();
      for (const r of unite) {
        leggere.push(inMano.has(r._id) ? globalThis.SN_RIGHE_RIDOTTE.riduci(r) : r);
        if (f.scaduta()) await f.pausa();
      }
      return { ok: true, rows: leggere, complete, readTime };
    }
    // Il testo e il giudizio interi delle righe leggere, dalla copia in mano: niente letture (#3413).
    if (op === 'interi' || op === 'cerca') {
      const intere = await inChiaro(listaInMano.righe(msg.ids), { ricorda: false });
      if (op === 'cerca') return { ok: true, testi: await globalThis.SN_MANAGE_SEARCH.nelTestoAFette(intere, msg.query, { fetta: fetta() }) };
      return { ok: true, rows: intere.map(globalThis.SN_RIGHE_RIDOTTE.interi) };
    }
    if (op !== 'list' && op !== 'versions') return { ok: false, error: `lettura non prevista: ${op}` };

    const fields = (Array.isArray(msg.fields) && msg.fields.length) ? msg.fields : null;
    const pageSize = Math.max(1, Math.min(FB.LIST_PAGE_SIZE, Number(msg.pageSize) || FB.LIST_PAGE_SIZE));
    const rows = await FB.list({ pageSize, timeoutMs, fields, idToken });
    // Il giro leggero del battito ("cosa è cambiato?") non porta campi da
    // riunire e non deve pagare la lettura delle schede a ogni minuto. Una
    // lista vera invece sì, anche quando è una proiezione — ed è anche il
    // momento buono per rimettere in pari la vista pubblica. La differenza la
    // dichiara chi chiede (`op`): dedurla dai campi era indovinare, e da
    // quando anche le liste sono proiezioni sbagliava sempre.
    if (op === 'versions') return { ok: true, rows };
    // Le righe appena lette sono le stesse che servirebbero alla
    // sincronizzazione: gliele passiamo invece di far rileggere mezzo database
    // un attimo dopo.
    scheduleViewSync({ rows });
    return { ok: true, rows: await mergeCardFields(rows, { campi: fields }) };
  }));

  // ── #676: il giro dei cambiati della Gestione, uno solo, qui nel main ────
  // Non ha un orologio suo: gira quando una Gestione IN VISTA lo chiede, e
  // l'esito arriva a chi l'ha chiesto e alle altre iscritte. La logica sta in
  // SN_FEEDBACK_LIVE.makeWatcher; la regola in
  // patterns/chi-guarda-in-continuo-chiede-cosa-e-cambiato.md.
  const liveSubs = new Map();   // wc → Set degli id che quella pagina segue da vicino
  let liveWatcher = null;

  function liveToken() {
    return auth.getIdToken().then((t) => {
      if (!t) throw new Error('sessione scaduta');
      return t;
    });
  }

  function liveWatcherDi() {
    if (liveWatcher) return liveWatcher;
    const LIVE = globalThis.SN_FEEDBACK_LIVE;
    const FB = FEEDBACK();
    if (!LIVE || !LIVE.makeWatcher || !FB) return null;
    const campi = Array.isArray(FB.CAMPI_LISTA) ? FB.CAMPI_LISTA : null;
    liveWatcher = LIVE.makeWatcher({
      // Letti dal modulo, non dalle sue costanti: gli spec accorciano i tempi.
      pollMs: LIVE.POLL_MS,
      reconcileMs: LIVE.RECONCILE_MS,
      controlloMs: LIVE.CONTROLLO_MS,
      seguitiMs: LIVE.SEGUITI_MS,
      onWarn: (m) => console.warn('[feedback] giro:', m),
      seguiti: () => {
        const out = new Set();
        for (const ids of liveSubs.values()) for (const id of ids) out.add(id);
        return Array.from(out);
      },
      versionsOf: async (ids) => FB.versionsOf(ids, { timeoutMs: 20000, idToken: await liveToken() }),
      // Le righe del giro arrivano alle pagine già in chiaro, e aggiornano la copia in chiaro della lista (#3129).
      readRows: async (ids) => {
        const rows = await FB.getMany(ids, { timeoutMs: 20000, idToken: await liveToken(), fields: campi });
        return mergeCardFields(await inChiaro(rows), { mirate: true });
      },
      submissionCount: async () => FB.submissionCount({ timeoutMs: 20000, idToken: await liveToken() }),
      controlloLeggero: async () => FB.controlloLeggero({ timeoutMs: 20000, idToken: await liveToken() }),
      avviiRoutine: async () => Defaults.getWorkerLog(await liveToken(), { severo: true }),
      idDelNumero: async (num) => FB.idDelNumero(num, { timeoutMs: 20000, idToken: await liveToken() }),
      listVersions: async () => {
        // La data d'invio costa pochi byte e serve a chi tiene solo i più recenti (nellaFinestra).
        const { rows, complete, readTime } = await FB.listAllPaged({ timeoutMs: 20000, idToken: await liveToken(), fields: ['createdAt'] });
        return { versions: rows.map((r) => ({ _id: r._id, _updateTime: r._updateTime, createdAt: r.createdAt })), complete, readTime };
      },
      listChangedSince: async ({ since }) => {
        const out = await FB.listChangedSince({ since, timeoutMs: 20000, idToken: await liveToken(), fields: campi });
        const rows = await mergeCardFields(await inChiaro(out.rows), { mirate: true });
        return { rows, complete: out.complete, readTime: out.readTime };
      },
    });
    return liveWatcher;
  }

  // La posta dell'owner non esce da filo://: una scheda andata su un sito si toglie.
  function liveIscritteValide() {
    for (const wc of Array.from(liveSubs.keys())) {
      try {
        if (!wc || (wc.isDestroyed && wc.isDestroyed()) || !String(wc.getURL() || '').startsWith('filo://')) liveSubs.delete(wc);
      } catch (_) { liveSubs.delete(wc); }
    }
  }

  function liveAvvisaAltre(payload, mittente) {
    liveIscritteValide();
    const msg = { type: MSG.FEEDBACK_LIVE_CHANGED, ...payload };
    for (const wc of liveSubs.keys()) {
      if (wc === mittente) continue;
      try { wc.send('filo:broadcast', msg); } catch (_) { liveSubs.delete(wc); }
    }
  }

  // Una pagina che non è in vista non tiene vivo il giro (#676, punto 6): la
  // pagina lo sa già, ma la porta lo ricontrolla.
  function inVistaDi(sender) {
    try {
      const win = typeof ctx.winOf === 'function' ? ctx.winOf(sender) : null;
      const tabs = win && win._filoTabs;
      if (!tabs || !sender || !sender.tab || !sender.tab.id || typeof tabs.inVista !== 'function') return true;
      return tabs.inVista(sender.tab.id);
    } catch (_) { return true; }
  }

  //   { off:true }                  → smette di ricevere
  //   { watch:[id…] }               → gli id da seguire da vicino
  //   { giro:true, force? }         → un giro adesso; torna il suo esito
  on(MSG.FEEDBACK_LIVE_SUBSCRIBE, ownerOnly(async (msg, sender) => {
    const LIVE = globalThis.SN_FEEDBACK_LIVE;
    const wc = sender && sender.wc;
    if (!wc) return { ok: false, error: 'mittente sconosciuto' };
    if (msg && msg.off === true) {
      liveSubs.delete(wc);
      return { ok: true, subscribed: false };
    }
    let scartati = 0;
    if (Array.isArray(msg && msg.watch)) {
      // Solo nomi di documento (un id con una barra uscirebbe dalla collezione), e tutti: il tetto lo guarda il giro.
      const { ids, oltre } = LIVE.seguitiDaRichiesta(msg.watch);
      scartati = oltre;
      liveSubs.set(wc, new Set(ids));
    } else if (!liveSubs.has(wc)) {
      liveSubs.set(wc, new Set());
    }
    if (!wc.__filoLiveBound) {
      wc.__filoLiveBound = true;
      try { wc.once('destroyed', () => liveSubs.delete(wc)); } catch (_) {}
    }
    const base = { ok: true, subscribed: true, ...(scartati ? { scartati } : {}) };
    if (!(msg && msg.giro === true)) return base;
    if (!inVistaDi(sender)) return { ...base, giro: { kind: 'fuori-vista' } };
    const w = liveWatcherDi();
    if (!w) return { ok: false, error: 'giro non disponibile' };
    const esito = await w.tick({ force: msg.force === true });
    if (esito && esito.kind !== 'skipped') liveAvvisaAltre(esito, wc);
    return { ...base, giro: esito };
  }));

  // ── Chi pubblica la vista, e quando ──────────────────────────────────────
  //
  // La scheda pubblica di un feedback la può scrivere solo chi ha due cose che
  // un utente non ha: l'autorità (le regole ammettono owner e server) e la
  // CHIAVE per leggere lo status vero, che viaggia cifrato — senza la quale
  // "questo fix è chiuso e pulito" non è una frase che si possa dire. Le ha il
  // main dell'owner, ed è per questo che il lavoro sta qui.
  //
  // Gira dopo un caricamento della dashboard e dopo ogni triage, mai più di
  // una volta al minuto (a meno che non sia appena cambiato qualcosa), e non
  // fa niente se la chiave privata non è configurata: senza, ogni status
  // sarebbe illeggibile e la sincronizzazione svuoterebbe la bacheca.
  let syncTimer = null;
  let syncing = false;
  let lastSyncAt = 0;
  // Il giro intero non forzato: la scheda toccata dal triage la scrive syncOneCard, il resto può aspettare (#2470).
  const SYNC_MIN_GAP_MS = 30 * 60 * 1000;

  // ── Da quando ricontrollare le chiusure ──────────────────────────────────
  //
  // La data dell'ultimo giro RIUSCITO, tenuta anche su disco: un riavvio non
  // deve ricomprare la finestra dei cinquecento chiusi più di recente. Il
  // margine toglie un'ora alla data scritta, perché la data di chiusura la
  // mette chi chiude (un'altra macchina, il server) e due orologi non
  // combaciano: senza, una chiusura arrivata con l'orologio indietro cadrebbe
  // fuori dal filtro e non entrerebbe mai in bacheca.
  const MARGINE_SINCRO_MS = 60 * 60 * 1000;
  // Quante schede fuori pagina si chiedono per richiesta (batchGet).
  const SCHEDE_PER_VOLTA = 200;
  let sincroIso = null;   // null = non ancora letta da disco
  function chiaveSincro() {
    return (globalThis.SN_CONST && globalThis.SN_CONST.STORAGE_KEYS
      && globalThis.SN_CONST.STORAGE_KEYS.FEEDBACK_SYNC_AT) || 'feedbackSyncAt';
  }
  async function caricaUltimaSincro() {
    if (sincroIso !== null) return sincroIso;
    sincroIso = '';
    try {
      const raw = await globalThis.SN_STORAGE?.getRaw(chiaveSincro(), '');
      if (typeof raw === 'string' && raw) sincroIso = raw;
    } catch (_) { /* senza memoria si riparte dalla finestra intera: costa, non sbaglia */ }
    return sincroIso;
  }
  function ultimaSincroIso() {
    if (!sincroIso) return '';
    const t = Date.parse(sincroIso);
    if (!Number.isFinite(t)) return '';
    return new Date(t - MARGINE_SINCRO_MS).toISOString();
  }
  async function segnaSincroRiuscita() {
    sincroIso = new Date().toISOString();
    try { await globalThis.SN_STORAGE?.setRaw(chiaveSincro(), sincroIso); }
    catch (_) { /* resta in memoria per questa sessione */ }
  }

  /**
   * La scheda pubblica di UN feedback, per id: la scrive, l'aggiorna o la
   * toglie secondo quello che dice il feedback adesso.
   *
   * Esiste perché il giro generale lavora su una pagina di caricamento (i 500
   * più recenti per data d'invio) e i feedback più vecchi ne restano fuori: per
   * loro la bacheca si congelava all'ultimo giro in cui erano dentro. Qui
   * l'id lo sappiamo, quindi non serve cercarli.
   *
   * Best-effort: se fallisce non fa fallire il triage (la segnalazione è già
   * cambiata sul server), ma lo scrive nei log. Il giro generale resta la rete
   * di sicurezza per i feedback recenti.
   */
  async function syncOneCard(id, idToken) {
    const FB = FEEDBACK();
    const V = PUBLIC_VIEW();
    const key = String(id || '');
    if (!FB || !V || !key || !idToken) return;
    try {
      const priv = await getPrivateKey();
      // Senza chiave lo status è un blob: pubblicare sarebbe alla cieca e togliere cancellerebbe
      // una scheda buona. Ci si ferma e lo si dice.
      if (!priv) {
        console.warn('[feedback] scheda singola saltata: chiave privata non configurata');
        return;
      }
      const rows = await FB.getMany([key], { idToken });
      const row = rows && rows[0];
      if (!row) return; // cancellato nel frattempo: se ne occupa il giro generale
      const fb = await decryptFeedbackObject(row, priv);
      // Un originale col rimando a un pacchetto è assorbito solo secondo il pacchetto (#3367): si legge anche lui.
      const rimando = typeof fb.unitoIn === 'string' ? fb.unitoIn.trim() : '';
      const pacchetti = rimando ? await FB.getMany([rimando], { idToken, fields: FB.CAMPI_LISTA }) : [];
      const tutti = [fb];
      for (const p of pacchetti || []) if (p) tutti.push(await decryptFeedbackObject(p, priv));
      const card = V.cardFor(fb, tutti);
      // La scheda in mano si aggiorna qui: buttarle via tutte faceva rileggere la bacheca intera a ogni triage (#2470).
      if (!card) {
        await FB.unpublishPublicCard(key, { idToken });
        schedeInMano.tolta(key);
      } else {
        // Voti e riaperture stanno solo sulla scheda: la maschera di publishPublicCard non li tocca, e dal documento
        // non si portano (#1076). `scritta` fonde con quella in mano, che li tiene.
        await FB.publishPublicCard(key, card, { idToken });
        schedeInMano.scritta(key, card);
      }
      if (typeof FB.forgetAllPublic === 'function') FB.forgetAllPublic();
    } catch (e) {
      schedeInMano.dimentica();
      console.warn('[feedback] scheda singola non aggiornata:', e?.message || e);
    }
  }

  /**
   * Il caricamento generale guarda i feedback più recenti PER DATA D'INVIO, e
   * Filo quel tetto l'ha passato: le segnalazioni più vecchie restano fuori, e
   * quello che succede a loro non arriva in bacheca. Il triage fatto dentro
   * l'app ha l'id in mano e scrive la scheda da sé, ma non è l'unico modo in
   * cui una segnalazione si chiude: nel giro delle routine la chiude il server
   * quando il lavoro viene fuso, e dal terminale la chiude un comando. In quei
   * casi l'unico a poter scrivere la scheda è questo giro, che però non le
   * vedeva.
   *
   * Due aggiunte, tutte e due limitate e a costo fisso:
   *   · le segnalazioni CHIUSE più di recente (una query ordinata per data di
   *     chiusura): è lì che sta una segnalazione vecchia chiusa oggi;
   *   · i feedback delle schede già in bacheca che non sono nella pagina: così
   *     un fix vecchio che torna in lavorazione perde la scheda, invece di
   *     restare «risolto», votabile e riapribile a pagamento.
   *
   * Best-effort: se una delle due domande non riesce, il giro prosegue con
   * quello che ha invece di fermarsi. Torna anche gli id aggiunti, perché su
   * quelli chi pubblica è più prudente (vedi `statusLeggibile`), e
   * `schedeCoperte`: se ogni scheda in bacheca ha il suo feedback sotto gli
   * occhi, una scheda rimasta sola è un orfano vero e si può togliere.
   */
  async function conLeSegnalazioniFuoriPagina(base, idToken, schede, sinceIso) {
    const FB = FEEDBACK();
    const rows = Array.isArray(base) ? base.slice() : [];
    const aggiunti = new Set();
    let chiusiLetti = false;
    if (!FB || !idToken) return { rows, aggiunti, schedeCoperte: false, chiusiLetti };
    const visti = new Set(rows.map((r) => String((r && r._id) || '')).filter(Boolean));
    const aggiungi = (arr) => {
      for (const r of Array.isArray(arr) ? arr : []) {
        const id = String((r && r._id) || '');
        if (!id || visti.has(id)) continue;
        visti.add(id);
        aggiunti.add(id);
        rows.push(r);
      }
    };

    if (typeof FB.listResolved === 'function') {
      // Solo le chiusure arrivate DOPO l'ultimo giro riuscito: quelle di prima
      // hanno già la loro scheda, e rileggerle ogni minuto era il grosso del
      // conto. Alla prima sincronizzazione dopo l'avvio la data non c'è e si
      // riparte dalla finestra intera, una volta.
      const campi = Array.isArray(FB.CAMPI_LISTA) ? FB.CAMPI_LISTA : null;
      try {
        aggiungi(await FB.listResolved({ pageSize: FB.LIST_PAGE_SIZE, timeoutMs: 30000, idToken, sinceIso, fields: campi }));
        chiusiLetti = true;
      } catch (e) { console.warn('[feedback] chiusi di recente non letti:', e?.message || e); }
    }

    // Le schede fuori pagina si chiedono TUTTE, a blocchi: fermarsi al tetto
    // lasciava indietro proprio le schede più vecchie, che sono quelle che
    // nessun'altra strada guarda.
    const mancanti = (Array.isArray(schede) ? schede : [])
      .map((c) => String((c && c._id) || ''))
      .filter((id) => id && !visti.has(id));
    let schedeCoperte = true;
    for (let i = 0; i < mancanti.length; i += SCHEDE_PER_VOLTA) {
      const pezzo = mancanti.slice(i, i + SCHEDE_PER_VOLTA);
      try {
        // eslint-disable-next-line no-await-in-loop
        aggiungi(await FB.getMany(pezzo, { idToken, timeoutMs: 30000, fields: Array.isArray(FB.CAMPI_LISTA) ? FB.CAMPI_LISTA : null }));
      } catch (e) {
        schedeCoperte = false;
        console.warn('[feedback] feedback delle schede fuori pagina non letti:', e?.message || e);
      }
    }
    return { rows, aggiunti, schedeCoperte, chiusiLetti };
  }

  // Uno stato illeggibile non è «niente scheda»: pubblicare o togliere su quello farebbe
  // sparire dalla bacheca un fix buono, quindi sulle segnalazioni fuori pagina si sta fermi.
  function statusLeggibile(fb) {
    const MR = globalThis.SN_MANAGE_REVIEW;
    const v = fb && fb.status;
    if (!v) return true; // stato assente = «da lavorare»: non è illeggibile
    if (MR && typeof MR.valueUnreadable === 'function') return !MR.valueUnreadable(v);
    return !String(v).startsWith('FENC');
  }

  function scheduleViewSync({ delayMs = 2000, force = false, rows = null } = {}) {
    if (syncTimer) return;
    syncTimer = setTimeout(() => {
      syncTimer = null;
      syncPublicView({ force, rows }).catch(() => {});
    }, delayMs);
    if (typeof syncTimer.unref === 'function') syncTimer.unref();
  }

  async function syncPublicView({ force = false, rows = null } = {}) {
    const FB = FEEDBACK();
    const V = PUBLIC_VIEW();
    if (!FB || !V || syncing || !auth.isAdmin()) return { ok: false, skipped: true };
    if (!force && Date.now() - lastSyncAt < SYNC_MIN_GAP_MS) return { ok: false, skipped: true };
    syncing = true;
    try {
      const idToken = await auth.getIdToken();
      if (!idToken) return { ok: false, skipped: true };
      const priv = await getPrivateKey();
      if (!priv) {
        console.warn('[feedback] vista pubblica: chiave privata non configurata, sincronizzazione saltata');
        return { ok: false, skipped: true };
      }
      const base = (Array.isArray(rows) && rows.length)
        ? rows
        : await FB.list({ pageSize: FB.LIST_PAGE_SIZE, timeoutMs: 30000, idToken, fields: FB.CAMPI_LISTA });
      // Le schede già in bacheca si leggono una volta sola e servono due volte:
      // per pescare i feedback fuori pagina che ne hanno una, e per il piano.
      // Una volta sola DAVVERO: il giro parte due secondi dopo il caricamento
      // che le ha appena lette, e ripeterlo con `fresh` era la seconda delle
      // due passate che questo caricamento pagava. Le scritture sotto buttano
      // la memoria breve da sé, quindi il giro dopo rilegge comunque.
      const published = await publicCards();
      await caricaUltimaSincro();
      const { rows: raw, aggiunti, schedeCoperte, chiusiLetti } = await conLeSegnalazioniFuoriPagina(base, idToken, published, ultimaSincroIso());
      // Sono le righe della Gestione appena aperta: il chiaro c'è già, o lo sta facendo l'apertura (#3129).
      if (chiaroInVolo) await chiaroInVolo.promessa.catch(() => {});
      const decifrati = await inChiaro(raw);
      const feedbacks = decifrati.filter(
        (f) => !aggiunti.has(String((f && f._id) || '')) || statusLeggibile(f),
      );

      // `complete` decide una cosa sola: se una scheda rimasta senza feedback
      // è un orfano da togliere. Guardava se la pagina per data d'invio aveva
      // toccato il tetto — e passati i cinquecento feedback la risposta è
      // sempre «sì», cioè da allora nessuna scheda orfana è più uscita dalla
      // bacheca, in silenzio. La domanda giusta è un'altra e non costa niente
      // in più: il feedback di OGNI scheda in bacheca l'abbiamo appena
      // chiesto (`schedeCoperte`), quindi quello che non è tornato non esiste.
      //
      // E vale solo se non abbiamo SCARTATO niente: una segnalazione pescata
      // fuori pagina con lo stato illeggibile non entra in `feedbacks`, e per
      // chi fa il piano è indistinguibile da una cancellata. Toglierle la
      // scheda vorrebbe dire far sparire dalla bacheca un fix buono perché
      // una decifratura non è riuscita.
      const scartate = decifrati.length !== feedbacks.length;
      const complete = !scartate && (schedeCoperte || base.length < FB.LIST_PAGE_SIZE);
      const plan = V.planSync(published, feedbacks, { complete });
      for (const { id, card } of plan.upsert) { await FB.publishPublicCard(id, card, { idToken }); schedeInMano.scritta(id, card); }
      for (const id of plan.remove) { await FB.unpublishPublicCard(id, { idToken }); schedeInMano.tolta(id); }

      // Il contatore dei numeri si alza solo fino a un numero provato (#923); il massimo di tutti si
      // chiede al server (i caricati sono solo i più recenti) e fa da pavimento per riportarlo giù.
      const provato = FB.maxSeqProvato(raw);
      let piuAlto = null;
      try { piuAlto = await FB.maxSeq({ idToken, timeoutMs: 15000 }); }
      catch (e) { console.warn('[feedback] numero più alto non letto:', e?.message || e); }
      if (provato > 0 || piuAlto > 0) {
        try { await FB.ensureSeqCounter(provato, { idToken, pavimento: piuAlto }); }
        catch (e) { console.warn('[feedback] contatore dei numeri non aggiornato:', e?.message || e); }
      }

      lastSyncAt = Date.now();
      // La data si sposta solo se la domanda sulle chiusure è andata a buon
      // fine: spostarla dopo un giro che non le ha lette lascerebbe indietro
      // per sempre proprio quelle che non ha guardato.
      if (chiusiLetti) await segnaSincroRiuscita();
      if (plan.upsert.length || plan.remove.length) {
        // Le schede sono appena cambiate: anche la cache della lettura completa non vale più.
        if (typeof FB.forgetAllPublic === 'function') FB.forgetAllPublic();
        console.log('[feedback] vista pubblica aggiornata:',
          `${plan.upsert.length} schede scritte, ${plan.remove.length} tolte`);
      }
      return { ok: true, published: plan.upsert.length, removed: plan.remove.length };
    } catch (e) {
      schedeInMano.dimentica();
      console.warn('[feedback] sincronizzazione della vista pubblica non riuscita:', e?.message || e);
      return { ok: false, error: e?.message || String(e) };
    } finally {
      syncing = false;
    }
  }

  // Una pagina di gestione già aperta deve accorgersi di una richiesta nuova; ad avvisare è il
  // main: una lettura sola con dieci schede. Vedi services/mergeApprovalSignal.js.
  try {
    require('../mergeApprovalSignal').start({
      isAdmin: () => auth.isAdmin(),
      read: () => listMergeApprovals({ fresco: true }),
      broadcast: (m) => ctx.broadcastToFiloPages(m),
      type: MSG.MERGE_APPROVALS_CHANGED,
    });
  } catch (e) {
    console.warn('[Filo] campanello fusioni non agganciato:', e?.message || e);
  }

  // I giudici fermi (#906): barra una volta per episodio e carta nella home, solo per l'owner. Vedi services/giudiciFermi.js.
  try {
    giudiciFermi = require('../giudiciFermi').start({
      isAdmin: () => auth.isAdmin(),
      leggi: async () => Defaults.getGiudiciFermi(await auth.getIdToken()),
      mem: () => globalThis.SN_FILO_MEMORY,
      storage: () => globalThis.SN_STORAGE,
      avvisa: (testo, opts) => avvisoQuandoPronta(testo, opts),
      ritira: (chiave) => ritiraAvviso(chiave),
      broadcast: () => ctx.broadcastLiveUpdate(),
    });
    // Le prove lo rileggono senza aspettare l'orologio.
    globalThis.SN_GIUDICI_FERMI = giudiciFermi;
  } catch (e) {
    console.warn('[Filo] giudici fermi non agganciati:', e?.message || e);
  }

  on(MSG.MERGE_APPROVAL_APPROVE, ownerOnly(async (msg) => {
    fusioniCambiate();
    const r = await callSecurityFunction('ownerMergeApprovals', { op: 'approve', id: String(msg?.id || '') }).finally(fusioniCambiate);
    // La stessa forma della pagina da browser: i campi che la frase dell'owner legge passano tutti.
    return globalThis.SN_MERGE_APPROVALS.rispostaPerCard(r, 'Fusione non riuscita.');
  }));

  // «Salta il controllo»: l'owner ha letto la bocciatura dell'audit di
  // sicurezza e decide di andare avanti. Stesso cancello delle approvazioni di
  // fusione — solo pagine filo://, solo il proprietario — perché è lo stesso
  // tipo di gesto: un'eccezione a un controllo automatico, fatta davanti allo
  // schermo e non da un terminale che potrebbe non essere nelle sue mani.
  //
  // Non è un via libera cieco: il server segna l'audit come saltato e poi fa
  // partire il cancello di fusione, che può fermare tutto lo stesso. Quello che
  // torna è l'esito VERO di quel cancello, non un "fatto" generico.
  const ESITI_SALTA = ['attesa_unit', 'riverifica', 'ricontrollo', 'fuso', 'bloccato', 'conflitto', 'ramo_assente', 'attesa_server', 'attesa_domanda', 'server_al_pc', 'rimandato', 'all_owner', 'mosso', 'senza_controllo'];
  on(MSG.LIVELLO4_SALTA, ownerOnly(async (msg) => {
    const feedbackId = String(msg?.feedbackId || '').trim();
    if (!feedbackId) return { ok: false, error: 'Manca la segnalazione su cui saltare il controllo.' };
    // Il commit che l'owner ha visto bocciato: il server salta solo quello (#1502).
    const sha = String(msg?.sha || '').trim();
    if (sha && !/^[0-9a-f]{40}$/.test(sha)) return { ok: false, error: 'Il commit da saltare non è uno sha valido.' };
    const r = await callSecurityFunction('ownerSkipSecaudit', sha ? { feedbackId, sha } : { feedbackId });
    if (!r || r.ok === false) {
      // `error` è la frase del server per l'owner; `reason` il codice, solo se la frase manca.
      return { ok: false, error: (r && (r.error || r.detail || r.reason)) || 'Il server non ha saltato il controllo.' };
    }
    // Un esito che il client non conosce passa com'è: non si traduce in un successo inventato.
    const esito = String(r.esito || r.result || '').trim();
    const out = { ok: true, esito: ESITI_SALTA.includes(esito) ? esito : esito };
    if (r.requestId) out.requestId = String(r.requestId);
    // In attesa o già decisa (#486): la scheda non annuncia un via libera che non c'è.
    if (r.requestState) out.requestState = String(r.requestState).slice(0, 20);
    if (r.requestOutcome) out.requestOutcome = String(r.requestOutcome).slice(0, 40);
    if (r.sha) out.sha = String(r.sha);
    if (r.error) out.error = String(r.error);
    return out;
  }));

  // La chiave privata dei feedback (#1042): il file lo sceglie l'owner in una finestra del main, e la chiave non passa
  // dalla pagina né torna indietro. Solo dalla Gestione.
  const daGestione = (origin) => /^filo:\/\/manage\//i.test(String(origin || ''));
  on(MSG.FEEDBACK_CHIAVE_STATO, ownerOnly(async (msg, sender, origin) => {
    if (!daGestione(origin)) return { ok: false, code: 'forbidden', error: 'forbidden' };
    return { ok: true, ...(await ChiaveFeedback.stato()) };
  }));
  on(MSG.FEEDBACK_CHIAVE_CARICA, ownerOnly(async (msg, sender, origin) => {
    if (!daGestione(origin)) return { ok: false, code: 'forbidden', error: 'forbidden' };
    if (!(await ChiaveFeedback.stato()).salvabile) return { ok: false, error: ChiaveFeedback.motivoPortachiavi() };
    const { dialog } = require('electron');
    const win = typeof ctx.winOf === 'function' ? ctx.winOf(sender) : null;
    const scelta = await dialog.showOpenDialog(win || undefined, { title: 'La chiave privata dei feedback', properties: ['openFile'] });
    if (!scelta || scelta.canceled || !scelta.filePaths || !scelta.filePaths[0]) return { ok: false, annullato: true };
    let testo;
    try {
      const fs = require('node:fs');
      if (fs.statSync(scelta.filePaths[0]).size > ChiaveFeedback.MAX_BYTE_FILE) return { ok: false, error: ChiaveFeedback.ERRORI.grande };
      testo = fs.readFileSync(scelta.filePaths[0], 'utf8');
    } catch (_) {
      return { ok: false, error: 'Non riesco a leggere quel file: scegline un altro o riprova.' };
    }
    const r = ChiaveFeedback.carica(testo);
    if (r.ok) {
      try { ctx.broadcastToFiloPages({ type: MSG.FEEDBACK_CHIAVE_CAMBIATA }); } catch (_) {}
      // Bacheca pubblica e schede singole erano ferme senza chiave: si rimettono in pari adesso.
      scheduleViewSync({ delayMs: 1500, force: true });
    }
    return r;
  }));

  // Il segno di mittente pericoloso (#922). La frase di `clear` arriva dalla pagina, che la manda solo dopo
  // il sì dell'owner: qui non si inventa, e il server rifiuta qualunque altra.
  on(MSG.FEEDBACK_SENDER_FLAG, ownerOnly(async (msg) => {
    const feedbackId = String(msg?.feedbackId || '').trim();
    const action = String(msg?.action || '');
    if (!feedbackId) return { ok: false, error: 'Manca il feedback di cui leggere il mittente.' };
    if (action !== 'read' && action !== 'clear') return { ok: false, error: 'Sul segno si può solo leggere o togliere.' };
    const data = { feedbackId, action };
    if (action === 'clear') data.conferma = String(msg?.conferma ?? '');
    let r;
    try {
      r = await callSecurityFunction('ownerSenderFlag', data);
    } catch (e) {
      return { ok: false, error: erroreSegno(e) };
    }
    if (!r || r.ok === false) {
      return { ok: false, error: (r && (r.detail || r.reason || r.error)) || 'Il server non ha risposto sul segno.' };
    }
    const out = {
      ok: true,
      flagged: r.flagged === true,
      reason: typeof r.reason === 'string' ? r.reason : '',
      flaggedAt: aIso(r.flaggedAt),
      clearedAt: aIso(r.clearedAt),
    };
    // Una risposta di `clear` che non riporta l'ora la conosce comunque chi l'ha chiesta.
    if (action === 'clear' && !out.flagged && !out.clearedAt) out.clearedAt = new Date().toISOString();
    return out;
  }));

  // Le domande all'owner (#1149): il main fa solo da tramite verso ownerDomande. Le azioni le applica il server,
  // che decide anche chi ha scritto ogni turno: la pagina non può dichiararlo.
  async function chiamaDomande(data, nonAncora) {
    const r = await provaDomande(data, nonAncora);
    return r.ok ? r : { ok: false, error: r.error };
  }
  async function provaDomande(data, nonAncora) {
    let r;
    try {
      r = await callSecurityFunction('ownerDomande', data);
    } catch (e) {
      const st = Number(e?.httpStatus) || 0;
      return {
        ok: false, error: erroreDomande(e, nonAncora),
        manutenzione: !!globalThis.SN_MANUTENZIONE?.eManutenzione(e),
        // Senza stato è la rete o la sessione, che tornano: il server questa richiesta non l'ha giudicata.
        riprovabile: !st || st === 401 || st === 429 || st >= 500,
      };
    }
    if (!r || r.ok === false) return { ok: false, error: (r && (r.detail || r.reason || r.error)) || 'Il server non ha risposto sulle domande.' };
    return r;
  }

  // Una risposta scritta col server in manutenzione (#2825) aspetta qui e parte da sola.
  Pendenti.init({
    manda: async (data) => {
      const r = await provaDomande(data);
      if (!r.ok || data.op !== 'consiglio') return r;
      const e = (Array.isArray(r.esiti) ? r.esiti : []).find((x) => x && x.id === data.ids[0]);
      return e && e.ok ? { ok: true } : { ok: false, error: (e && (e.dettaglio || e.errore)) || 'il server non ha detto com’è andata.' };
    },
    esito: (v) => {
      diceAttesaFinita(v);
      if (!v.ok) {
        avvisoNellaFinestra(`La tua risposta a ${v.id} non è partita: ${v.errore}${v.testo ? ' Quello che avevi scritto è in Gestione, nella domanda.' : ''}`,
          { chiave: `risposta-non-partita-${v.id}`, errore: 'segnalazione_non_partita' });
      }
    },
  });
  function diceAttesaFinita(v) {
    try { ctx.broadcastToFiloPages({ type: MSG.DOMANDA_ATTESA_FINITA, ...v }); } catch (_) {}
  }
  const paroleInAttesa = async (id) => ((await Pendenti.elenco()).find((v) => v.id === id && !v.errore) || {}).testo || '';
  // La pagina che ha rimesso il testo di una risposta rifiutata nel suo campo lo dice con `ripresa`.
  on(MSG.DOMANDE_IN_ATTESA, ownerOnly(async (msg) => {
    if (msg?.ripresa) await Pendenti.togli(String(msg.ripresa));
    let ritirata;
    if (msg?.ritira) {
      const id = String(msg.ritira);
      ritirata = !!(await Pendenti.ritira(id));
      if (ritirata) diceAttesaFinita({ id, ritirata: true });
    }
    return { ok: true, voci: await Pendenti.elenco(), ...(ritirata === undefined ? {} : { ritirata }) };
  }));

  on(MSG.DOMANDE_ELENCO, ownerOnly(async (msg) => {
    const data = { op: 'elenco' };
    if (Number.isFinite(msg?.dopo) && msg.dopo > 0) data.dopo = msg.dopo;
    if (msg?.tutte === true) data.tutte = true;
    const r = await chiamaDomande(data);
    if (!r.ok) return r;
    return {
      ok: true,
      domande: Array.isArray(r.domande) ? r.domande : [],
      riferimenti: r.riferimenti && typeof r.riferimenti === 'object' ? r.riferimenti : {},
      adesso: Number(r.adesso) || 0,
      // Oltre il tetto dell'elenco il server lo dice: la pagina non deve credere di vederle tutte.
      altre: r.altre === true,
    };
  }));

  on(MSG.DOMANDA_MOSTRA, ownerOnly(async (msg) => {
    const id = String(msg?.id || '').trim();
    if (!id) return { ok: false, error: 'Manca la domanda da mostrare.' };
    const r = await chiamaDomande({ op: 'mostra', id });
    if (!r.ok) return r;
    return { ok: true, domanda: r.domanda || null, riferimenti: r.riferimenti || {} };
  }));

  on(MSG.DOMANDA_RISPONDI, ownerOnly(async (msg) => {
    const id = String(msg?.id || '').trim();
    if (!id) return { ok: false, error: 'Manca la domanda a cui rispondere.' };
    const data = { op: 'rispondi', id };
    if (Number.isInteger(msg?.scelta)) data.scelta = msg.scelta;
    if (typeof msg?.testo === 'string' && msg.testo.trim()) data.testo = msg.testo;
    if (data.scelta === undefined && data.testo === undefined) return { ok: false, error: 'Scegli un’opzione o scrivi una risposta.' };
    // Una scelta senza parole prende il posto di quella che aspetta: le parole già scritte partono con lei.
    if (data.testo === undefined) { const parole = await paroleInAttesa(id); if (parole) data.testo = parole; }
    const r = await provaDomande(data);
    if (r.manutenzione) {
      await Pendenti.accoda(id, data);
      return { ok: true, inAttesa: true };
    }
    if (!r.ok) return { ok: false, error: r.error };
    await Pendenti.togli(id);
    return { ok: true, domanda: r.domanda || null, esito: r.esito || null };
  }));

  on(MSG.DOMANDE_CONSIGLIO, ownerOnly(async (msg) => {
    const ids = Array.isArray(msg?.ids) ? msg.ids.map((x) => String(x || '').trim()).filter(Boolean) : [];
    if (!ids.length) return { ok: false, error: 'Nessuna domanda selezionata.' };
    const r = await provaDomande({ op: 'consiglio', ids });
    if (r.manutenzione) {
      const esiti = [];
      for (const id of ids) {
        // Il consiglio non porta parole: al posto di una risposta scritta le farebbe sparire.
        if (await paroleInAttesa(id)) { esiti.push({ id, ok: false, dettaglio: 'c’è già una tua risposta scritta che aspetta la fine della manutenzione' }); continue; }
        await Pendenti.accoda(id, { op: 'consiglio', ids: [id] });
        esiti.push({ id, ok: true, inAttesa: true });
      }
      return { ok: true, esiti };
    }
    if (!r.ok) return { ok: false, error: r.error };
    const esiti = Array.isArray(r.esiti) ? r.esiti : [];
    for (const e of esiti) if (e && e.ok && !(await paroleInAttesa(e.id))) await Pendenti.togli(e.id);
    return { ok: true, esiti };
  }));

  // «Annulla» (#1926) vale per una risposta registrata da una sessione: il server la riapre e rimette i feedback
  // che aveva toccato com'erano prima.
  const ANNULLA_NON_ANCORA = 'Il server non sa ancora annullare una risposta: arriva col prossimo aggiornamento del server. Intanto puoi riaprirla.';
  for (const [tipo, op] of [[MSG.DOMANDA_ARCHIVIA, 'archivia'], [MSG.DOMANDA_RIAPRI, 'riapri'], [MSG.DOMANDA_ANNULLA, 'annulla']]) {
    on(tipo, ownerOnly(async (msg) => {
      const id = String(msg?.id || '').trim();
      if (!id) return { ok: false, error: 'Manca la domanda.' };
      const r = await chiamaDomande({ op, id }, op === 'annulla' ? ANNULLA_NON_ANCORA : undefined);
      if (!r.ok) return r;
      // Riaprire una risposta disfa quello che ha applicato dove si può (§3.6): il resto lo dice il server, e si legge.
      const resoconto = typeof r.resoconto === 'string' ? r.resoconto.trim() : '';
      const out = resoconto ? { ok: true, domanda: r.domanda || null, resoconto } : { ok: true, domanda: r.domanda || null };
      if (op !== 'annulla') return out;
      out.ripristino = (Array.isArray(r.ripristino) ? r.ripristino : []).map((x) => ({ ok: x?.ok === true, num: String(x?.num || '') }));
      // Il compito nato dalla risposta non lo disfa «annulla»: la pagina lo deve dire.
      if (/^C-\d{1,9}$/.test(String(r.compito || ''))) out.compito = String(r.compito);
      return out;
    }));
  }

  // «Segna fidata» su una domanda aperta o chiusa (#2078, #2982), `fidata: false` per toglierla: la scrive solo il server.
  on(MSG.DOMANDA_FIDUCIA, ownerOnly(async (msg) => {
    const id = String(msg?.id || '').trim();
    if (!id) return { ok: false, error: 'Manca la domanda.' };
    const r = await chiamaDomande({ op: 'fiducia', id, fidata: msg?.fidata !== false },
      'Il server non sa ancora dare fiducia a una domanda: arriva col prossimo aggiornamento del server.');
    if (!r.ok) return r;
    return { ok: true, fiducia: r.fiducia === 'fidato' ? 'fidato' : 'non_fidato', domanda: r.domanda || null };
  }));

  // Il rimedio di #2982: l'elenco lo prepara il server a secco, e le segna fidate solo questo gesto dell'owner.
  on(MSG.DOMANDE_RIMEDIO, ownerOnly(async () => {
    const r = await chiamaDomande({ op: 'rimedio_fiducia' }, 'Il server non conosce ancora questo rimedio.');
    if (!r.ok) return r;
    return { ok: true, voci: Array.isArray(r.voci) ? r.voci : [] };
  }));

  on(MSG.DOMANDE_RIMEDIO_SANA, ownerOnly(async (msg) => {
    const ids = Array.isArray(msg?.ids) ? [...new Set(msg.ids.map((x) => String(x || '').trim()).filter(Boolean))] : [];
    if (!ids.length) return { ok: false, error: 'Nessuna domanda da segnare.' };
    const r = await chiamaDomande({ op: 'rimedio_fiducia_sana', ids }, 'Il server non conosce ancora questo rimedio.');
    if (!r.ok) return r;
    return { ok: true, sanate: Array.isArray(r.sanate) ? r.sanate : [], saltate: Array.isArray(r.saltate) ? r.saltate : [] };
  }));

  // «Segna fidato» (#1148), e `fidato: false` per toglierla: la fiducia la scrive solo il server, mai la pagina né il main col token.
  // Con `radice` (#1918) il timbro va sulla radice, e il server ricalcola tutto ciò che la porta.
  async function chiamaFiducia(data) {
    try {
      return { r: await callSecurityFunction('ownerFiducia', data) };
    } catch (e) {
      if (e?.httpStatus === 404) return { error: 'La funzione «segna fidato» non è ancora pubblicata sul server.' };
      if (String(e?.code || '').toUpperCase() === 'PERMISSION_DENIED') return { error: 'Il server dice che questo account non può segnare fidato: serve quello del proprietario.' };
      if (e?.name === 'TypeError') return { error: 'Il server non risponde: controlla la connessione e riprova.' };
      return { error: e?.detail || e?.message || 'Non riuscito.' };
    }
  }
  async function segnaFidato(feedbackId, togli, radice = '') {
    if (!feedbackId && !radice) return { ok: false, error: 'Manca il feedback da segnare fidato.' };
    const { r, error } = await chiamaFiducia(Object.assign({ op: togli ? 'togli' : 'segna' }, radice ? { radice } : { feedbackId }));
    if (error) return { ok: false, error };
    if (!r || r.ok === false) {
      // Una radice: il server di prima non la conosce, e risponde come se mancasse il feedback.
      if (radice && r && r.reason === 'feedback_non_valido') return { ok: false, error: 'Il server non sa ancora timbrare una radice: arriva col prossimo aggiornamento del server.' };
      return { ok: false, error: (r && (r.detail || r.reason)) || (togli ? 'Il server non ha tolto la fiducia.' : 'Il server non l’ha segnato fidato.') };
    }
    if (radice) return { ok: true, radice: String(r.radice || radice), timbrata: r.timbrata === true, cambiati: r.cambiati || {} };
    const fiducia = r.fiducia === 'fidato' || r.fiducia === 'non_fidato' ? r.fiducia : (togli ? 'non_fidato' : 'fidato');
    return Object.assign({ ok: true, fiducia }, r.rimessoInCoda === true ? { rimessoInCoda: true } : {}, r.inCoda === true ? { inCoda: true } : {});
  }
  on(MSG.FIDUCIA_SEGNA, ownerOnly(async (msg) => segnaFidato(String(msg?.feedbackId || '').trim(), msg?.fidato === false,
    typeof msg?.radice === 'string' ? msg.radice.trim() : '')));

  // «Segna fidati» in blocco sui feedback filtrati in Gestione (#1926): uno per uno, come il tasto sulla scheda, e
  // un esito per ognuno. Pochi alla volta: il server tiene un limite di richieste.
  const BLOCCO_MAX = 2000;
  on(MSG.FIDUCIA_SEGNA_BLOCCO, ownerOnly(async (msg) => {
    const ids = [...new Set((Array.isArray(msg?.feedbackIds) ? msg.feedbackIds : []).map((x) => String(x || '').trim()).filter(Boolean))];
    if (!ids.length) return { ok: false, error: 'Nessun feedback da segnare fidato.' };
    if (ids.length > BLOCCO_MAX) return { ok: false, error: `${ids.length} feedback, il massimo in una volta è ${BLOCCO_MAX}: stringi il filtro.` };
    const esiti = new Array(ids.length);
    let prossimo = 0;
    const lavora = async () => {
      while (prossimo < ids.length) {
        const i = prossimo++;
        const r = await segnaFidato(ids[i], false);
        esiti[i] = Object.assign({ feedbackId: ids[i], ok: !!r.ok }, r.ok
          ? Object.assign({}, r.rimessoInCoda ? { rimessoInCoda: true } : {}, r.inCoda ? { inCoda: true } : {})
          : { error: r.error });
      }
    };
    await Promise.all(Array.from({ length: Math.min(4, ids.length) }, lavora));
    return { ok: true, esiti };
  }));

  // Le radici di un feedback o di una domanda per il cartellino della fiducia (#1918): le legge solo il server.
  on(MSG.FIDUCIA_RADICI, ownerOnly(async (msg) => {
    const feedbackId = String(msg?.feedbackId || '').trim();
    const domandaId = String(msg?.domandaId || '').trim();
    if (!feedbackId && !domandaId) return { ok: false, error: 'Manca il feedback o la domanda.' };
    const { r, error } = await chiamaFiducia(Object.assign({ op: 'radici' }, domandaId ? { domandaId } : { feedbackId }));
    if (error) return { ok: false, error };
    if (!r || r.ok === false) {
      if (r && r.reason === 'op_sconosciuta') return { ok: false, error: 'Il server non sa ancora dire le radici: arriva col prossimo aggiornamento del server.' };
      return { ok: false, error: (r && (r.detail || r.reason)) || 'Il server non ha detto le radici.' };
    }
    return { ok: true, fiducia: r.fiducia === 'fidato' ? 'fidato' : 'non_fidato', radici: Array.isArray(r.radici) ? r.radici : [] };
  }));

  // Ramo e note di un lavoro dichiarati fidati com'erano (#2258): il main passa solo la forma; cosa e se lo decide il server.
  const SHA_RE = /^[0-9a-f]{40}$/;
  function vistoDi(v) {
    if (!v || typeof v !== 'object' || !Number.isInteger(v.stato) || v.stato < 0) return null;
    const out = { stato: v.stato };
    for (const repo of ['app', 'server']) {
      if (v[repo] === undefined) continue;
      if (!SHA_RE.test(String(v[repo]))) return null;
      out[repo] = String(v[repo]);
    }
    return out;
  }
  on(MSG.FIDUCIA_DICHIARA, ownerOnly(async (msg) => {
    const feedbackId = String(msg?.feedbackId || '').trim();
    if (!feedbackId) return { ok: false, error: 'Manca il feedback da dichiarare fidato.' };
    const prova = msg?.prova === true;
    const visto = prova ? null : vistoDi(msg?.visto);
    if (!prova && !visto) return { ok: false, error: 'Manca quello che hai guardato: riapri il controllo e riprova.' };
    let r;
    try {
      r = await callSecurityFunction('ownerFiducia', prova ? { op: 'dichiara', feedbackId, prova: true } : { op: 'dichiara', feedbackId, visto });
    } catch (e) {
      if (e?.httpStatus === 404) return { ok: false, error: 'La funzione della fiducia non è ancora pubblicata sul server.' };
      if (String(e?.code || '').toUpperCase() === 'PERMISSION_DENIED') return { ok: false, error: 'Il server dice che questo account non può farlo: serve quello del proprietario.' };
      if (e?.name === 'TypeError') return { ok: false, error: 'Il server non risponde: controlla la connessione e riprova.' };
      return { ok: false, error: e?.detail || e?.message || 'Non riuscito.' };
    }
    if (r && r.ok === false && r.reason === 'op_sconosciuta') return { ok: false, error: 'Il server non sa ancora farlo: arriva col prossimo aggiornamento del server.' };
    if (!r || r.ok === false) return { ok: false, error: (r && (r.detail || r.reason)) || 'Il server non l’ha dichiarato fidato.' };
    if (r.niente === true) return { ok: true, niente: true };
    const rami = (Array.isArray(r.rami) ? r.rami : []).filter((x) => x && (x.repo === 'app' || x.repo === 'server') && SHA_RE.test(String(x.punta)))
      .map((x) => ({ repo: x.repo, punta: String(x.punta), motivo: String(x.motivo || '').slice(0, 400) }));
    const out = { ok: true, rami, stato: Number.isInteger(r.stato) ? r.stato : 0 };
    if (prova) {
      out.visto = vistoDi(r.visto);
      out.scritti = (Array.isArray(r.scritti) ? r.scritti : []).filter((x) => x && Number(x.at) > 0)
        .map((x) => ({ at: Number(x.at), ruolo: String(x.ruolo || '').slice(0, 40) }));
    }
    return out;
  }));

  // I compiti delle routine (SPEC-DOMANDE.md §6): il main fa da tramite verso ownerCompiti e rifà il controllo della
  // pagina (SN_COMPITI); fiducia e numeri li decide il server. Dalla finestra scrive l'owner, mai una sessione.
  async function chiamaCompiti(data, nonAncora) {
    let r;
    try {
      r = await callSecurityFunction('ownerCompiti', data);
    } catch (e) {
      return { ok: false, error: erroreCompiti(e, nonAncora) };
    }
    if (nonAncora && r && r.ok === false && r.errore === 'op_sconosciuta') return { ok: false, error: nonAncora };
    if (!r || r.ok === false) return { ok: false, error: (r && (r.dettaglio || r.errore || r.detail)) || 'Il server non ha risposto sui compiti.' };
    return r;
  }
  // La scheda Compiti si rilegge ogni minuto (#2468): dopo una lettura intera il main chiede al server solo i compiti
  // cambiati e li fonde nella sua copia, così la pagina riceve sempre l'elenco intero. Ogni tanto si rilegge tutto:
  // gli ambienti dei riservati cambiano il segno anche dei compiti non toccati.
  const COMPITI_RILETTURA_MS = 10 * 60 * 1000;
  let compitiInMano = null;   // { chi, storico, intera, adesso, aperti: Map, chiusi, nChiusi, altri, ambiti, scala }
  // I numeri di confronto del campo Urgenza: un server che non li manda ancora lascia l'aiuto senza numeri (SN_COMPITI.urgenzaAiuto).
  const scalaDi = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : null);
  const perUrgenza = (a, b) => (Number(b.urgenza) - Number(a.urgenza)) || ((Number(a.creatoIl) || 0) - (Number(b.creatoIl) || 0))
    || ((Number(a.numero) || 0) - (Number(b.numero) || 0));
  function rispostaCompiti(m) {
    return { ok: true, aperti: [...m.aperti.values()], storico: m.chiusi.slice(), altri: m.altri, adesso: m.adesso, ambiti: m.ambiti.slice(), scala: m.scala };
  }
  function fondiCompiti(m, r, n) {
    for (const c of (Array.isArray(r.aperti) ? r.aperti : [])) if (c && c.id) m.aperti.set(String(c.id), c);
    for (const c of (Array.isArray(r.storico) ? r.storico : [])) {
      if (!c || !c.id) continue;
      m.aperti.delete(String(c.id));
      m.chiusi = [c].concat(m.chiusi.filter((x) => x.id !== c.id));
    }
    m.aperti = new Map([...m.aperti].sort(([, a], [, b]) => perUrgenza(a, b)));
    m.chiusi.sort((a, b) => (Number(b.chiusoIl) || 0) - (Number(a.chiusoIl) || 0));
    if (m.chiusi.length > n) { m.chiusi = m.chiusi.slice(0, n); m.altri = true; }
    m.adesso = Number(r.adesso) || m.adesso;
    if (Array.isArray(r.ambiti)) m.ambiti = r.ambiti;
    if (scalaDi(r.scala)) m.scala = r.scala;
  }
  on(MSG.COMPITI_ELENCO, ownerOnly(async (msg) => {
    const data = { op: 'elenco' };
    if (Number.isInteger(msg?.storico) && msg.storico > 0) data.storico = msg.storico;
    if (Number.isFinite(msg?.prima) && msg.prima > 0) data.prima = msg.prima;
    // Gli ultimi già visti allo stesso istante del cursore: senza, una pagina che si chiude lì ne salterebbe.
    if (data.prima && Array.isArray(msg?.visti)) data.visti = msg.visti.filter((x) => /^C-\d{1,9}$/.test(String(x))).slice(0, 500);
    const chi = emailOwner();
    const m = compitiInMano;
    const aDelta = !data.prima && m && m.chi === chi && m.storico === (data.storico || 0) && m.adesso > 0
      && Date.now() - m.intera < COMPITI_RILETTURA_MS;
    if (aDelta) data.dopo = m.adesso;
    const r = await chiamaCompiti(data);
    if (!r.ok) return r;
    if (aDelta && r.delta === true) {
      fondiCompiti(m, r, Number(data.storico) || m.nChiusi);
      return rispostaCompiti(m);
    }
    const out = {
      ok: true,
      aperti: Array.isArray(r.aperti) ? r.aperti : [],
      storico: Array.isArray(r.storico) ? r.storico : [],
      // Oltre la pagina dello storico il server lo dice: la scheda non deve credere di vederli tutti.
      altri: r.altri === true,
      adesso: Number(r.adesso) || 0,
      ambiti: Array.isArray(r.ambiti) ? r.ambiti : [],
      scala: scalaDi(r.scala),
    };
    // Solo la prima pagina fa da copia: quelle dei più vecchi (`prima`) sono un'altra vista.
    if (!data.prima) {
      compitiInMano = {
        chi, storico: data.storico || 0, intera: Date.now(), adesso: out.adesso,
        aperti: new Map(out.aperti.filter((c) => c && c.id).map((c) => [String(c.id), c])), chiusi: out.storico.slice(), nChiusi: out.storico.length, altri: out.altri, ambiti: out.ambiti, scala: out.scala,
      };
    }
    return out;
  }));
  on(MSG.COMPITO_CREA, ownerOnly(async (msg) => {
    const K = globalThis.SN_COMPITI;
    const v = K.validaNuovo(msg?.compito);
    if (!v.ok) return { ok: false, error: v.testo };
    const r = await chiamaCompiti({ op: 'crea', compito: v.compito });
    if (!r.ok) return r;
    const q = K.confermaNonPrimaDi(v.compito.nonPrimaDi, r.nonPrimaDi);
    return Object.assign({ ok: true, id: String(r.id || '') }, q.ok ? {} : { avviso: K.frase(q.testo) });
  }));
  on(MSG.COMPITO_ANNULLA, ownerOnly(async (msg) => {
    const id = String(msg?.id || '').trim();
    if (!/^C-\d{1,9}$/.test(id)) return { ok: false, error: 'Manca il compito da annullare.' };
    const r = await chiamaCompiti({ op: 'annulla', id });
    if (!r.ok) return r;
    return { ok: true, id };
  }));

  // I compiti ricorrenti (SPEC-DOMANDE.md §4.1): li scrive solo l'owner. Il main rifà i controlli della scheda
  // (ricorrenti.js per i campi suoi, SN_COMPITI per le scelte); un ambito non ancora attivo vale: il ricorrente lo aspetta.
  const NON_ANCORA_RICORRENTI = 'I compiti ricorrenti non sono ancora sul server: arrivano col prossimo aggiornamento del server.';
  const idRicorrente = (v) => {
    const s = typeof v === 'string' ? v.trim() : '';
    return /^[A-Za-z0-9_.:-]{1,200}$/.test(s) ? s : '';
  };
  on(MSG.RICORRENTI_ELENCO, ownerOnly(async () => {
    const r = await chiamaCompiti({ op: 'ricorrenti' }, NON_ANCORA_RICORRENTI);
    if (!r.ok) return r;
    return {
      ok: true,
      adesso: Number(r.adesso) || 0,
      ricorrenti: Array.isArray(r.ricorrenti) ? r.ricorrenti : [],
      ambiti: Array.isArray(r.ambiti) ? r.ambiti : [],
      scala: scalaDi(r.scala),
    };
  }));
  on(MSG.RICORRENTE_SALVA, ownerOnly(async (msg) => {
    const raw = msg?.ricorrente;
    const K = globalThis.SN_COMPITI;
    const c = globalThis.SN_RICORRENTI.validaCampi(raw);
    if (!c.ok) return { ok: false, error: K.frase(c.dettaglio) };
    const s = K.validaScelte(raw, undefined, { spenti: true });
    if (!s.ok) return { ok: false, error: s.testo };
    const ricorrente = Object.assign({}, c.campi, s.scelte);
    if (raw.id !== undefined && raw.id !== null && raw.id !== '') {
      ricorrente.id = idRicorrente(raw.id);
      if (!ricorrente.id) return { ok: false, error: 'Il ricorrente da salvare non ha un identificativo valido.' };
    }
    const r = await chiamaCompiti({ op: 'ricorrente_salva', ricorrente }, NON_ANCORA_RICORRENTI);
    if (!r.ok) return r;
    return { ok: true, id: String(r.id || ricorrente.id || '') };
  }));
  on(MSG.RICORRENTE_TOGLI, ownerOnly(async (msg) => {
    const id = idRicorrente(msg?.id);
    if (!id) return { ok: false, error: 'Manca il ricorrente da togliere.' };
    const r = await chiamaCompiti({ op: 'ricorrente_togli', id }, NON_ANCORA_RICORRENTI);
    if (!r.ok) return r;
    return { ok: true, id };
  }));
  on(MSG.RICORRENTE_AVVIA, ownerOnly(async (msg) => {
    const id = idRicorrente(msg?.id);
    if (!id) return { ok: false, error: 'Manca il ricorrente da avviare.' };
    const r = await chiamaCompiti({ op: 'ricorrente_avvia', id }, NON_ANCORA_RICORRENTI);
    if (!r.ok) return r;
    return { ok: true, id, compitoId: String(r.compitoId || '') };
  }));
  // Chi può aggiungere un ambito (sì a una domanda) deve poterlo togliere: gli iniziali e quelli in uso li rifiuta il server.
  on(MSG.AMBITO_TOGLI, ownerOnly(async (msg) => {
    const nome = typeof msg?.nome === 'string' ? msg.nome.trim() : '';
    if (!/^[a-z][a-z_]{2,30}$/.test(nome)) return { ok: false, error: 'Manca l’ambito da togliere.' };
    const r = await chiamaCompiti({ op: 'ambito_togli', nome }, 'Togliere un ambito non è ancora sul server: arriva col prossimo aggiornamento del server.');
    if (!r.ok) return r;
    return { ok: true, nome };
  }));

  on(MSG.MERGE_APPROVAL_DISCARD, ownerOnly(async (msg) => {
    fusioniCambiate();
    const r = await callSecurityFunction('ownerMergeApprovals', { op: 'discard', id: String(msg?.id || '') }).finally(fusioniCambiate);
    if (r && r.ok === false) return { ok: false, error: r.detail || r.reason || 'Non riuscita.' };
    return { ok: true, result: 'discarded' };
  }));

  on(MSG.MERGE_APPROVAL_RIAPRI, ownerOnly(async (msg) => {
    const feedbackId = String(msg?.feedbackId || '').trim();
    if (!feedbackId) return { ok: false, error: 'Manca la pratica di cui chiedere la fusione.' };
    let r;
    try {
      fusioniCambiate();
      r = await callSecurityFunction('ownerMergeApprovals', { op: 'riapri', feedbackId }).finally(fusioniCambiate);
    } catch (e) {
      if (e?.name === 'TypeError') return { ok: false, error: 'Il server non risponde: controlla la connessione e riprova.' };
      return { ok: false, error: e?.detail || e?.message || 'Il server non ha riaperto la richiesta.' };
    }
    if (!r || r.ok === false) return { ok: false, error: globalThis.SN_MERGE_APPROVALS?.fraseDelLimite(r) || (r && (r.detail || r.reason)) || 'Il server non ha riaperto la richiesta.' };
    // Un esito sconosciuto passa com'è: la pagina lo scrive invece di inventarsi un successo.
    const out = { ok: true, esito: String(r.esito || r.result || '') };
    if (r.requestId) out.requestId = String(r.requestId);
    return out;
  }));

  // All'editor servono anche la catena in uso negli slot spostati mai salvati e
  // i nickname del registro condiviso, che il server dei giudici unisce al loro.
  async function perEditor(models) {
    let settings = null;
    try { settings = await ctx.getEffectiveSettings(); } catch (_) {}
    if (typeof ctx.fillMovedSlots === 'function') ctx.fillMovedSlots(models, settings);
    const shared = (Defaults.get() || {}).modelRegistry || {};
    models.sharedNicknames = Object.keys(shared).map((nick) => ({ nick, label: String((shared[nick] || {}).label || '') }));
    // Gli slot spostati girano nell'app: i loro nickname si risolvono sul registro in uso qui (#465).
    models.appRegistry = (settings && settings.modelRegistry && typeof settings.modelRegistry === 'object') ? settings.modelRegistry : {};
    return models;
  }

  // Config "modelli di supporto" (doc config/supportModels). Owner-only.
  // GET legge gli slot; UPDATE scrive solo i campi passati (per-campo PATCH).
  on(MSG.SUPPORT_MODELS_GET, ownerOnly(async () => {
    try {
      const models = await perEditor(await SupportModels.get());
      return { ok: true, models, ...(models.letto === false ? { letto: false } : {}) };
    } catch (e) {
      return { ok: false, error: e?.message || String(e) };
    }
  }));

  // La dashboard sa quali feedback sono «non filtrati»: manda gli id e il backend ri-esegue
  // solo i giudici mancanti.
  on(MSG.FEEDBACK_REEVALUATE, ownerOnly(async (msg) => {
    try {
      const feedbackIds = Array.isArray(msg.feedbackIds)
        ? msg.feedbackIds.map(String).filter(Boolean)
        : [];
      if (!feedbackIds.length) return { ok: true, reevaluated: 0, results: [] };
      const r = await callSecurityFunction('reevaluateUnfiltered', { feedbackIds });
      return Object.assign({ ok: true }, r);
    } catch (e) {
      return { ok: false, error: e?.message || String(e) };
    }
  }));

  on(MSG.SUPPORT_MODELS_UPDATE, ownerOnly(async (msg) => {
    try {
      const idToken = await auth.getIdToken();
      if (!idToken) return { ok: false, error: 'Sessione scaduta: rifai l\'accesso.' };
      const partial = Object.assign({}, msg.models || {});
      if (msg.judgeRegistry && typeof msg.judgeRegistry === 'object') partial.judgeRegistry = msg.judgeRegistry;
      if (typeof msg.openrouterKey === 'string') partial.openrouterKey = msg.openrouterKey;
      // Timeout per giudice: si scrive solo se passato, PATCH per-campo che non tocca il resto.
      if (msg.judgeTimeoutMs != null) partial.judgeTimeoutMs = msg.judgeTimeoutMs;
      const models = await perEditor(await SupportModels.update(partial, idToken));
      return { ok: true, models };
    } catch (e) {
      return { ok: false, error: e?.message || String(e) };
    }
  }));
};
