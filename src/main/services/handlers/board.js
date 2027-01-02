// Handler di dominio: bacheca utente — voto funziona/non-funziona (DC2) e «Ancora rotto?» (DC4).
// Vota e riapre chi ha il posto, con l'identità dell'installazione; la riapertura la fa il server (#1076).
// Il token non arriva mai al renderer. Regole della scheda: firestore.rules (feedback-public).

const auth = require('../../auth/google-auth');
const identita = require('../../auth/anon-auth');
const Mittente = require('../feedbackMittente');
const { ritiraSegnalazione, perLaPagina } = require('../ritiroSegnalazione');
// #583 — queste porte non sono del proprietario: valgono per chiunque
// abbia fatto l'accesso, e su una macchina con una sessione aperta «hai una
// sessione?» è sempre sì. Senza guardare da dove arriva la richiesta, una
// pagina di un sito visitato votava al posto dell'utente, gli cancellava il
// voto e riapriva un fix, aprendo a suo nome una segnalazione col testo che
// voleva. Il voto e la riapertura sono gesti che si fanno in bacheca, che è
// una pagina di Filo.
const { soloFilo } = require('./origine');
const InPausa = require('../inPausa');
const { avvisoNellaFinestra } = require('../avvisoFinestra');
const { riaperture: Riaperture, errorePasseggero, rispostaPasseggera } = require('../codeManutenzione');
const { randomUUID } = require('node:crypto');

module.exports = function register(on, ctx) {
  const { MSG } = ctx;
  const FB = globalThis.SN_FEEDBACK;

  // #678.1 — un gesto non riuscito si DICE, con la frase giusta: chi vota o
  // riapre deve sapere se manca la rete, la sessione o il fix stesso. Il
  // messaggio grezzo resta nei log. `code` serve alla pagina per reagire.
  const SESSIONE_SCADUTA = { ok: false, code: 'auth', error: 'Sessione scaduta: rifai l\'accesso.' };
  const VOTO_NON_REGISTRATO = 'Il voto non è stato registrato: riprova.';
  // #678.3 — un ritiro fallito lascia il voto com'era: «non registrato» farebbe credere di averlo perso.
  const VOTO_NON_RITIRATO = 'Il voto non è stato ritirato: riprova.';
  const RIAPERTURA_NON_PARTITA = 'La segnalazione non è partita: riprova.';
  // Il testo del feedback nelle regole (text.size() <= 10000), meno il prefisso «[Riapertura #N] » che gli si mette davanti.
  const TESTO_OWNER_MAX = 9950;
  const TORNATO_IN_LAVORAZIONE = {
    ok: false, code: 'gone',
    error: 'Questo miglioramento è tornato in lavorazione: per ora non si può più votare né segnalare.',
  };
  const GIA_SEGNALATO = {
    ok: false, code: 'gone',
    error: 'Qualcuno ha già segnalato che questo miglioramento non funziona ancora: è tornato in lavorazione.',
  };
  // #1076 — un account anonimo non costa niente: voto e riapertura chiedono il posto, che il server dà con un tetto
  // per rete. Chi è in lista o aspetta ancora la chiave il posto non ce l'ha.
  const SENZA_POSTO = {
    voto: { ok: false, code: 'portafoglio', error: 'Per votare serve il tuo posto in Filo, e non è ancora pronto.' },
    riapertura: { ok: false, code: 'portafoglio', error: 'Per segnalare serve il tuo posto in Filo, e non è ancora pronto.' },
  };
  const SENZA_POSTO_BACHECA = 'Per votare e segnalare serve il tuo posto in Filo, e non è ancora pronto.';
  const POSTO_NON_ATTIVO = {
    ok: false, code: 'portafoglio',
    error: 'Il tuo posto in Filo non risulta attivo: per ora non si può votare né segnalare.',
  };

  function statoHttp(e) {
    const s = Number(e && e.status);
    if (s > 0) return s;
    const m = /\((\d{3})\)/.exec(String((e && e.message) || ''));
    return m ? Number(m[1]) : 0;
  }

  const WM = () => globalThis.SN_WALLET_MAIN;
  function haPosto() {
    try { return Boolean(WM()?.haPortafoglio?.()); } catch (_) { return false; }
  }

  // Chi fa il gesto. L'owner con la sua credenziale: le regole lo lasciano scrivere da admin e la riapertura parte
  // col suo nome (#953). Gli altri con l'identità dell'installazione, dove sta il posto che regole e server
  // pretendono (#1076): l'account Google è un altro uid.
  // Il token si chiede fuori da getUid(), che inghiotte ogni errore: senza rete il rinnovo fallisce e «sessione
  // scaduta» manderebbe a rifare un accesso che non serve.
  async function credenziali(gesto) {
    if (Mittente.dallOwner()) {
      let idToken = null;
      try { idToken = await auth.getIdToken(); } catch (e) { return { fallito: e }; }
      if (!idToken) return { esito: SESSIONE_SCADUTA };
      const uid = await auth.getUid();
      if (!uid) return { esito: SESSIONE_SCADUTA };
      return { uid, idToken, owner: true };
    }
    if (!haPosto()) return { esito: SENZA_POSTO[gesto] };
    let idToken = null;
    try { idToken = await identita.getIdToken(); } catch (e) { return { fallito: e, installazione: true }; }
    const uid = await identita.getUid().catch(() => null);
    if (!idToken || !uid) return { fallito: new Error('identità dell\'installazione non disponibile'), installazione: true };
    return { uid, idToken, owner: false, installazione: true };
  }

  // `installazione`: il token rifiutato non è l'accesso Google, e «rifai l'accesso» non servirebbe.
  async function esitoFallito(e, id, generico, { installazione = false } = {}) {
    console.warn('[board] gesto non riuscito:', e?.message || e);
    const CE = globalThis.SN_CHAT_ERRORS;
    if (CE?.isTransientNetwork?.(e)) {
      return { ok: false, code: 'offline', error: 'Non riesco a raggiungere il server: controlla la connessione e riprova.' };
    }
    // Un rinnovo rifiutato chiude la sessione (signOut in google-auth).
    const st = statoHttp(e);
    if (!auth.isSignedIn() || (!installazione && st === 401)) return SESSIONE_SCADUTA;
    // La manutenzione (#2825) rifiuta con lo stesso 403 di un posto sospeso, e la frase sotto sarebbe falsa.
    const manutenzione = await inManutenzione(e, st);
    if (manutenzione) return manutenzione;
    // Una scheda che non c'è più non si può scrivere: le regole rifiutano la
    // creazione, e la risposta è un 403 che da solo non dice perché.
    if (id && (st === 403 || st === 404)) {
      try {
        const card = await FB.getPublic(id);
        if (!inBacheca(card)) return TORNATO_IN_LAVORAZIONE;
        // La scheda c'è: le regole hanno rifiutato chi vota, cioè il posto (sospeso, o non più sul server).
        if (installazione && st === 403) return POSTO_NON_ATTIVO;
      } catch (_) { /* la verifica non è riuscita: resta la frase generica */ }
    }
    return { ok: false, error: generico, ...(errorePasseggero(e, st) ? { riprovabile: true } : {}) };
  }

  async function inManutenzione(e, st = 404) {
    const Man = globalThis.SN_MANUTENZIONE;
    if (!Man || !(Man.eManutenzione(e) || ((st === 403 || st === 404) && await Man.attiva()))) return null;
    return { ok: false, code: 'manutenzione', error: Man.FRASE };
  }

  function versioneRilasciata() {
    try { return require('electron').app.getVersion(); } catch (_) { return ''; }
  }

  function inBacheca(card) {
    if (!card) return false;
    const MR = globalThis.SN_MANAGE_REVIEW;
    if (!MR?.listBoardTab) return true;
    return MR.listBoardTab([card], { releasedVersion: versioneRilasciata() }).length > 0;
  }

  // La Bacheca in pausa (#1592): voti e «Ancora rotto?» non partono per chi non la vede, nemmeno da una pagina vecchia.
  const bachecaChiusa = async () => {
    const s = await InPausa.cancello('bacheca').assicura();
    if (s.visible) return null;
    const inPausa = { ok: false, code: 'paused', error: InPausa.FRASI_PAUSA.bacheca };
    // Chiusa perché l'interruttore non si è mai letto non è una risposta dell'owner (#2825.1).
    return s.letto ? inPausa : (await inManutenzione()) || { ...inPausa, riprovabile: true };
  };

  // Con quale identità vota questa installazione (la bacheca ci riconosce il proprio voto) e se può farlo. Senza
  // posto non si crea un'identità per chiederlo; senza accesso non si decide niente (il gesto chiede l'accesso).
  on(MSG.BOARD_IDENTITA, soloFilo(async () => {
    if (!auth.isSignedIn()) return { ok: true, uid: null };
    if (Mittente.dallOwner()) return { ok: true, uid: await auth.getUid(), portafoglio: true };
    if (!haPosto()) return { ok: true, uid: null, portafoglio: false, motivo: SENZA_POSTO_BACHECA };
    // `uidAccount`: un voto dato con l'account Google prima di #1076 è ancora di chi guarda (ritiraVotoVecchio).
    const uidAccount = await auth.getUid().catch(() => null);
    return { ok: true, uid: await identita.getUid().catch(() => null), uidAccount, portafoglio: true };
  }));

  // Prima di #1076 si votava con l'account Google: quel voto, finché resta, conta accanto a quello dell'installazione.
  // Lo si toglie al primo voto o ritiro (le regole lasciano ritirare il proprio voto senza posto). Non riuscito, resta.
  async function ritiraVotoVecchio(id, votes, uidNuovo) {
    if (!votes || Mittente.dallOwner()) return votes;
    const vecchio = await auth.getUid().catch(() => null);
    if (!vecchio || vecchio === uidNuovo || !votes[vecchio]) return votes;
    try {
      const idToken = await auth.getIdToken();
      if (!idToken) return votes;
      await FB.clearVote(id, vecchio, { idToken });
    } catch (e) {
      console.warn('[board] voto dell\'account non ritirato:', e?.message || e);
      return votes;
    }
    return (await fetchVotes(id)) || votes;
  }

  on(MSG.BOARD_CAST_VOTE, soloFilo(async (msg) => {
    const chiusa = await bachecaChiusa();
    if (chiusa) return chiusa;
    const id = String(msg?.id || '').trim();
    let installazione = false;
    try {
      if (!auth.isSignedIn()) {
        return { ok: false, code: 'auth', error: 'Accedi per votare i miglioramenti.' };
      }
      const vote = msg?.vote;
      if (!id) return { ok: false, error: 'Feedback non valido.' };
      if (vote !== 'works' && vote !== 'broken') {
        return { ok: false, error: "Voto non valido: usa 'works' o 'broken'." };
      }
      const cr = await credenziali('voto');
      if (cr.esito) return cr.esito;
      installazione = Boolean(cr.installazione);
      if (cr.fallito) return esitoFallito(cr.fallito, id, VOTO_NON_REGISTRATO, { installazione });
      const { uid, idToken } = cr;
      if (!FB?.castVote) throw new Error('SN_FEEDBACK non caricato nel main process');

      await FB.castVote(id, { uid, vote, credibilitySnapshot: 1 }, { idToken });

      // Rilegge il documento per il conteggio vero, non solo l'aggiornamento ottimistico.
      const votes = await ritiraVotoVecchio(id, await fetchVotes(id), uid);

      return { ok: true, uid, votes };
    } catch (e) {
      return esitoFallito(e, id, VOTO_NON_REGISTRATO, { installazione });
    }
  }));

  // L'id d'invio della riapertura dell'owner (#1517): casuale, nato al primo tentativo della voce (fix, persona) e
  // riusato finché uno riesce. Ricavato da dati pubblici, un create anonimo lo occupava prima. Senza storage resta in
  // memoria.
  const INVII_RIAPERTURA_KEY = 'boardReopenInvii';
  const INVIO_RIAPERTURA_MAX_MS = 30 * 24 * 60 * 60 * 1000;
  const inviiInMemoria = new Map();
  async function leggiInvii() {
    const S = globalThis.SN_STORAGE;
    if (!S || typeof S.getRaw !== 'function') return null;
    try {
      const v = await S.getRaw(INVII_RIAPERTURA_KEY, null);
      return v && typeof v === 'object' && !Array.isArray(v) ? v : {};
    } catch (_) { return null; }
  }
  async function scriviInvii(voci) {
    try { await globalThis.SN_STORAGE.setRaw(INVII_RIAPERTURA_KEY, voci); } catch (_) {}
  }
  async function idInvioRiapertura(id, uid) {
    const chiave = `${id}|${uid}`;
    const voci = await leggiInvii();
    if (!voci) {
      if (!inviiInMemoria.has(chiave)) inviiInMemoria.set(chiave, randomUUID());
      return inviiInMemoria.get(chiave);
    }
    const ora = Date.now();
    const gia = voci[chiave];
    if (gia && typeof gia.id === 'string' && ora - Number(gia.at) < INVIO_RIAPERTURA_MAX_MS) return gia.id;
    const tenute = {};
    for (const [k, v] of Object.entries(voci)) if (v && ora - Number(v.at) < INVIO_RIAPERTURA_MAX_MS) tenute[k] = v;
    tenute[chiave] = { id: randomUUID(), at: ora };
    await scriviInvii(tenute);
    return tenute[chiave].id;
  }
  async function dimenticaInvioRiapertura(id, uid) {
    const chiave = `${id}|${uid}`;
    inviiInMemoria.delete(chiave);
    const voci = await leggiInvii();
    if (voci && voci[chiave]) { delete voci[chiave]; await scriviInvii(voci); }
  }

  // «Ancora rotto?» (DC4): chi è in bacheca segnala che un fix "Risolti" è ancora rotto. Il gesto lo fa il server
  // (callable `bachecaRiapri`, #1076): crea il feedback collegato e segna la scheda in una transazione sola, quindi
  // qui niente compensazioni. Il controllo d'idoneità qui sotto serve solo a rispondere subito: decide il server.
  on(MSG.BOARD_REOPEN, soloFilo(async (msg) => {
    const id = String(msg?.id || '').trim();
    const testo = String(msg?.text || '').trim();
    const r = await riapri({ id, testo });
    if (r.code !== 'manutenzione') return r;
    // Una seconda da un'altra scheda del browser non prende il posto della prima: la farebbe sparire.
    if ((await Riaperture.elenco()).some((v) => v.id === id)) {
      return { ok: false, code: 'attesa', error: 'Una tua segnalazione su questo miglioramento aspetta già la fine della manutenzione.' };
    }
    const voce = `riapertura:${randomUUID()}`;
    const titolo = titoloRiapertura(msg?.nome);
    await Riaperture.accoda(id, { id, testo, voce, titolo });
    try { await Mie()?.registra?.({ id: voce, testo, titolo }); } catch (_) {}
    return { ok: true, inAttesa: true };
  }));

  // Le riaperture scritte col server in manutenzione (#2825): la riga di «Le tue segnalazioni» nasce subito, e se il
  // server poi dice no il testo resta lì, «non partita».
  Riaperture.init({
    manda: async (data) => {
      const r = await riapri(data);
      // «In pausa» letto da un database spento non è una risposta dell'owner.
      const vuota = r.code === 'paused' && await inManutenzione();
      return { ...r, riprovabile: Boolean(r.riprovabile || vuota || r.code === 'manutenzione' || r.code === 'offline') };
    },
    esito: (v, r, data) => {
      diceAttesaFinita({ ...v, ...(r.code ? { code: r.code } : {}) });
      if (v.ok) return;
      Riaperture.togli(v.id).catch(() => {});
      try { Mie()?.nonPartita?.(data.voce)?.catch?.(() => {}); } catch (_) {}
      avvisoNellaFinestra(`«${data.titolo}» non è partita: ${v.errore} Il testo è in Bacheca, fra le tue segnalazioni.`,
        { chiave: `riapertura-non-partita-${v.id}`, errore: 'segnalazione_non_partita' });
    },
    ritirata: (id) => diceAttesaFinita({ id, ritirata: true }),
  });
  function diceAttesaFinita(v) {
    try { ctx.broadcastToFiloPages({ type: MSG.BOARD_REOPEN_FINITA, ...v }); } catch (_) {}
  }
  on(MSG.BOARD_REOPEN_IN_ATTESA, soloFilo(async (msg) => {
    let ritirata;
    if (msg?.ritira) {
      const data = await Riaperture.ritira(String(msg.ritira));
      ritirata = !!data;
      try { if (data) await Mie()?.togli?.(data.voce); } catch (_) {}
    }
    const voci = (await Riaperture.elenco()).filter((v) => !v.errore);
    return { ok: true, voci, ...(ritirata === undefined ? {} : { ritirata }) };
  }));

  async function riapri({ id, testo: text, voce = '' }) {
    const chiusa = await bachecaChiusa();
    if (chiusa) return chiusa;
    let installazione = false;
    try {
      if (!auth.isSignedIn()) {
        return { ok: false, code: 'auth', error: 'Accedi per segnalare che un fix è ancora rotto.' };
      }
      if (!id) return { ok: false, error: 'Feedback non valido.' };
      const owner = Mittente.dallOwner();
      if (!owner && !haPosto()) return SENZA_POSTO.riapertura;
      if (!text) return { ok: false, error: 'Descrivi cosa non funziona ancora.' };
      // Il tetto lo dice chi scrive: il server per tutti (text_too_long, col numero), le regole per l'owner.
      if (owner && text.length > TESTO_OWNER_MAX) {
        return { ok: false, error: `Testo troppo lungo (al massimo ${TESTO_OWNER_MAX} caratteri).` };
      }
      if (!FB?.getPublic) throw new Error('SN_FEEDBACK non caricato nel main process');
      const MR = globalThis.SN_MANAGE_REVIEW;
      if (!MR?.canReopen) throw new Error('SN_MANAGE_REVIEW non caricato nel main process');

      // Un guasto di rete qui non è «fix non trovato»: sale a esitoFallito.
      const original = await FB.getPublic(id);
      // A database spento nessuna scheda c'è: dire che questa è tornata in lavorazione sarebbe falso (#2825).
      if (!original) return (await inManutenzione()) || TORNATO_IN_LAVORAZIONE;
      if (!MR.canReopen(original, { releasedVersion: versioneRilasciata() })) {
        return MR.hasReopenRequest(original) ? GIA_SEGNALATO : TORNATO_IN_LAVORAZIONE;
      }
      if (owner) return await riapriDaOwner(id, text, original, voce);

      installazione = true;
      const chiama = WM()?.chiama;
      if (typeof chiama !== 'function') throw new Error('SN_WALLET_MAIN non caricato nel main process');
      const r = await chiama('bachecaRiapri', { id, text });
      if (!r || r.ok !== true) return rifiutoRiapertura(r);
      await ricordaSegnalazione(r.feedbackId, String(r.num || '').replace(/^#/, ''), text, original, await Mittente.segno(r), voce);
      return { ok: true, feedbackId: r.feedbackId };
    } catch (e) {
      return esitoFallito(e, id, RIAPERTURA_NON_PARTITA, { installazione });
    }
  }

  // Il server ha detto no: la frase giusta per la scheda.
  function rifiutoRiapertura(r) {
    const motivo = r && r.reason;
    if (motivo === 'no_wallet') return SENZA_POSTO.riapertura;
    if (motivo === 'disabled') return POSTO_NON_ATTIVO;
    if (motivo === 'already_reopened') return GIA_SEGNALATO;
    if (motivo === 'not_on_board') return TORNATO_IN_LAVORAZIONE;
    if (motivo === 'empty_text') return { ok: false, error: 'Descrivi cosa non funziona ancora.' };
    if (motivo === 'text_too_long') return { ok: false, error: `Testo troppo lungo (al massimo ${r.max} caratteri).` };
    if (motivo === 'rate_limited') return { ok: false, riprovabile: true, error: 'Troppi tentativi di fila: riprova fra un minuto.' };
    if (motivo === 'daily_limit') {
      return { ok: false, error: `Hai già segnalato ${r.max} fix ancora rotti nelle ultime 24 ore: riprova domani.` };
    }
    return { ok: false, error: RIAPERTURA_NON_PARTITA };
  }

  // L'owner riapre con la sua credenziale (admin nelle regole): è il gesto di chi i fix li chiude.
  // Il segnale per primo: le due scritture non sono atomiche, e col feedback per primo una caduta di rete lasciava
  // duplicati (#269). Se la creazione non va il segnale torna indietro, e l'id d'invio riusato evita il doppione.
  async function riapriDaOwner(id, text, original, voce) {
    const cr = await credenziali('riapertura');
    if (cr.esito) return cr.esito;
    if (cr.fallito) return esitoFallito(cr.fallito, id, RIAPERTURA_NON_PARTITA);
    const { uid, idToken } = cr;
    if (!FB?.castReopenRequest || !FB?.submit) throw new Error('SN_FEEDBACK non caricato nel main process');
    let created;
    try {
      await FB.castReopenRequest(id, uid, { idToken });
      const submissionId = await idInvioRiapertura(id, uid);
      // Dall'owner parte con la sua prova come dal riquadro (#953), mai col ripiego anonimo.
      const firmato = Mittente.firma(`uid:${uid}`);
      created = await FB.submit({
        submissionId,
        text: `[Riapertura #${original.seq || id}] ${text}`,
        // #583: URL e titolo della pagina originale non arrivano fin qui: il collegamento è `parentId`.
        url: '',
        title: '',
        userAgent: '',
        clientId: firmato.clientId,
        parentId: id,
        name: '',
      }, firmato.dallOwner ? { idToken, soloAdmin: true } : undefined);
      // Riuscita: una riapertura futura dello stesso fix è un'altra voce, con un id suo.
      await dimenticaInvioRiapertura(id, uid);
    } catch (e) {
      try { await FB.clearReopenRequest(id, uid, { idToken }); } catch (_) {}
      throw e;
    }
    await ricordaSegnalazione(created?.id, FB.formatNum ? FB.formatNum(created?.seq, 0) : '', text, original,
      await Mittente.segno(created), voce);
    return { ok: true, feedbackId: created.id };
  }

  // #678 — la riapertura è una segnalazione di questa installazione: entra nel registro, e la prossima apertura della
  // home va a vedere subito se c'è una risposta da mostrare. `voce`: la riga che aspettava la fine della manutenzione.
  async function ricordaSegnalazione(feedbackId, num, text, original, mittente, voce) {
    try { await globalThis.SN_FEEDBACK_MINE?.ricordaId?.(feedbackId); } catch (_) {}
    const titolo = titoloRiapertura(original.name);
    try {
      if (voce) await Mie()?.inviata?.(voce, { feedbackId, num, titolo, mittente });
      else await Mie()?.registra?.({ id: feedbackId, feedbackId, testo: text, stato: 'inviata', num, titolo, mittente });
    } catch (_) {}
  }
  function titoloRiapertura(nome) {
    return nome ? `Ancora rotto: ${nome}` : 'Ancora rotto';
  }

  // #986 — le segnalazioni mandate da qui: le legge e le toglie solo una pagina di Filo.
  function Mie() { return globalThis.SN_SEGNALAZIONI_MIE; }
  // Solo l'owner può rileggere i propri feedback; la pagina non aspetta, e l'elenco completato la avvisa da sé.
  async function numeriDellOwner(ids) {
    const idToken = await Mittente.tokenOwner();
    if (!idToken) return [];
    return (await FB.getMany(ids, { idToken, fields: ['seq', 'subSeq'] })).map((f) => ({ _id: f._id, num: FB.formatNum(f.seq, f.subSeq) }));
  }
  on(MSG.SEGNALAZIONI_MIE_LIST, soloFilo(async () => {
    const voci = await Mie().elenco();
    if (voci && Mittente.dallOwner()) Mie().completaNumeri(numeriDellOwner).catch((e) => console.warn('[segnalazioni] numeri non letti:', e?.message || e));
    return voci
      ? { ok: true, voci: await perLaPagina(voci), precedenti: await Mie().haPrecedenti() }
      : { ok: true, voci: [], incognito: true };
  }));
  on(MSG.SEGNALAZIONI_MIE_TOGLI, soloFilo(async (msg) => ({ ok: true, voci: await perLaPagina(await Mie().togli(msg?.id)) })));
  on(MSG.SEGNALAZIONI_MIE_RITIRA, soloFilo((msg) => ritiraSegnalazione(msg?.id, { dallOwner: Mittente.dallOwner })));

  on(MSG.BOARD_CLEAR_VOTE, soloFilo(async (msg) => {
    const chiusa = await bachecaChiusa();
    if (chiusa) return chiusa;
    const id = String(msg?.id || '').trim();
    let installazione = false;
    try {
      if (!auth.isSignedIn()) {
        return { ok: false, code: 'auth', error: 'Accedi per votare i miglioramenti.' };
      }
      if (!id) return { ok: false, error: 'Feedback non valido.' };
      const cr = await credenziali('voto');
      if (cr.esito) return cr.esito;
      installazione = Boolean(cr.installazione);
      if (cr.fallito) return esitoFallito(cr.fallito, id, VOTO_NON_RITIRATO, { installazione });
      const { uid, idToken } = cr;
      if (!FB?.clearVote) throw new Error('SN_FEEDBACK non caricato nel main process');

      await FB.clearVote(id, uid, { idToken });
      const votes = await ritiraVotoVecchio(id, await fetchVotes(id), uid);
      return { ok: true, uid, votes };
    } catch (e) {
      return esitoFallito(e, id, VOTO_NON_RITIRATO, { installazione });
    }
  }));

  // Legge SOLO il campo `votes` della scheda pubblica (GET singolo, proiezione
  // mask). {} = la scheda non ha voti; null = rilettura non riuscita, e la
  // pagina tiene il conteggio che ha: un {} lì azzererebbe un voto già scritto.
  async function fetchVotes(id) {
    if (!FB?.rest) return null;
    try {
      const url = `${FB.rest.FIRESTORE_BASE}/${FB.rest.VIEW_COLLECTION}/${encodeURIComponent(id)}` +
        `?mask.fieldPaths=votes&key=${FB.rest.API_KEY}`;
      const res = await fetch(url);
      if (!res.ok) return null;
      const doc = await res.json();
      const obj = FB.fsDocToObject(doc);
      return (obj && typeof obj.votes === 'object' && obj.votes) || {};
    } catch (_) {
      return null;
    }
  }
};
