// I feedback dell'owner: triage, decifratura, lettura della lista, giro dei cambiati, chiave privata, segno del mittente.

const auth = require('../../../auth/google-auth');
const Defaults = require('../../defaultsStore');
const { permissionDeniedHelp, attachmentForbiddenHelp, attachmentNotForYouHelp } = require('../../feedbackError');
const { soloFilo } = require('../origine');
const { callSecurityFunction, ownerOnly, emailOwner } = require('./porta');
const { erroreSegno } = require('../../erroriChiamate');
const { fetta } = require('../../righeSuDisco');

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
const ChiaveFeedback = require('../../chiaveFeedback');
const { getPrivateKey } = ChiaveFeedback;

// «È un allegato di Filo?» lo decide solo SN_FEEDBACK.isAttachmentUrl, come nelle pagine:
// due strade per la stessa domanda è il difetto che questo confine ha già pagato.

const { decryptFeedbackObject } = require('../../decifraFeedback');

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

module.exports = function registraFeedback(on, ctx, { copie, vista, app }) {
  const { MSG } = ctx;
  const { PUBLIC_VIEW, FEEDBACK, publicCards, liveToken, listaInMano, inChiaro, listaInChiaro } = copie;
  const { scheduleViewSync, syncOneCard } = vista;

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
      const sicurezza = typeof msg.sicurezza === 'boolean' ? msg.sicurezza : undefined;
      const campi = { status, notes, userNote, priority, priorityManual, reviewDecision, reviewComment, reviewedAt, starred, sicurezza, archiveOverride, localOnly, localApproval, localMerges };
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

  // La lista rimessa in pari e in chiaro, che alimenta anche le app (#4302): la chiedono l'apertura e il giro in sottofondo.
  async function preparaLista({ campi = FEEDBACK().CAMPI_LISTA, progresso = null } = {}) {
    const startedAt = Date.now();
    const { rows, complete, readTime, pienoAt } = await listaInMano.carica({ chi: emailOwner(), campi });
    scheduleViewSync({ rows });
    const w = liveWatcherDi();
    if (w && complete) w.allineato(startedAt, rows, readTime, pienoAt);
    const chiare = await listaInChiaro(rows, { campi, complete, progresso });
    app.nutri(chiare);
    return { chiare, complete, readTime };
  }
  // Leggere (#3413): il resto lo ridà `interi`. Senza la riga in mano non ci sarebbe da dove, e resta intera.
  async function aLeggere(righe) {
    const inMano = new Set(listaInMano.righe(righe.map((r) => r._id)).map((r) => r._id));
    const leggere = [];
    const f = fetta();
    for (const r of righe) {
      leggere.push(inMano.has(r._id) ? globalThis.SN_RIGHE_RIDOTTE.riduci(r) : r);
      if (f.scaduta()) await f.pausa();
    }
    return leggere;
  }

  on(MSG.FEEDBACK_FETCH, ownerOnly(async (msg, sender) => {
    const FB = FEEDBACK();
    if (!FB) throw new Error('SN_FEEDBACK non caricato nel main process');
    // `copia`: la lista già sul computer, senza rete e senza token (#4302). I voti arrivano con la lettura vera.
    if (msg && msg.op === 'listAll' && msg.lista === true && msg.copia === true) {
      const campi = (Array.isArray(msg.fields) && msg.fields.length) ? msg.fields : null;
      const c = await listaInMano.subito({ chi: emailOwner(), campi });
      if (!c) return { ok: true, rows: null };
      const chiare = await listaInChiaro(c.rows, { campi, complete: false });
      return { ok: true, rows: await aLeggere(chiare), complete: true, readTime: c.readTime };
    }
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
      const wc = sender && sender.wc;
      const progresso = ({ fatte, di }) => {
        try { if (wc && !wc.isDestroyed()) wc.send('filo:broadcast', { type: MSG.FEEDBACK_LISTA_AVANZAMENTO, fatte, di }); } catch (_) {}
      };
      const { chiare, complete, readTime } = await preparaLista({ campi: fields, progresso });
      return { ok: true, rows: await aLeggere(await mergeCardFields(chiare, { campi: fields })), complete, readTime };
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
    if (esito && Array.isArray(esito.rows) && esito.rows.length) app.aggiorna(esito.rows);
    // Un riallineamento porta solo versioni, e può togliere righe: le app ripartono dalla lista.
    else if (esito && esito.kind === 'reconcile') preparaLista().catch(() => {});
    if (esito && esito.kind !== 'skipped') liveAvvisaAltre(esito, wc);
    return { ...base, giro: esito };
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

  app.collega({ preparaLista, pagineVive: () => { liveIscritteValide(); return liveSubs.size > 0; } });
};
