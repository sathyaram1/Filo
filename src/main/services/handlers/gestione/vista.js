// La vista pubblica dei feedback: le schede della bacheca, tenute in pari dal main dell'owner. Non registra messaggi:
// la chiamano feedback.js e l'accesso (handlers/auth.js).

const auth = require('../../../auth/google-auth');
const { getPrivateKey } = require('../../chiaveFeedback');
const { decryptFeedbackObject } = require('../../decifraFeedback');

module.exports = function creaVista({ PUBLIC_VIEW, FEEDBACK, schedeInMano, publicCards, inChiaro, aspettaChiaroInVolo }) {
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
      await aspettaChiaroInVolo();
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

  return { scheduleViewSync, syncOneCard };
};
