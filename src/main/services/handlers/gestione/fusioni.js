// Le fusioni che aspettano l'owner: elenco, campanello, approva, scarta, riapri, e il controllo di sicurezza saltato.

const auth = require('../../../auth/google-auth');
const { callSecurityFunction, ownerOnly, emailOwner } = require('./porta');
require('../../../../shared/mergeApprovals.js');

module.exports = function registraFusioni(on, ctx) {
  const { MSG } = ctx;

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

  // Una pagina di gestione già aperta deve accorgersi di una richiesta nuova; ad avvisare è il
  // main: una lettura sola con dieci schede. Vedi services/mergeApprovalSignal.js.
  try {
    require('../../mergeApprovalSignal').start({
      isAdmin: () => auth.isAdmin(),
      read: () => listMergeApprovals({ fresco: true }),
      broadcast: (m) => ctx.broadcastToFiloPages(m),
      type: MSG.MERGE_APPROVALS_CHANGED,
    });
  } catch (e) {
    console.warn('[Filo] campanello fusioni non agganciato:', e?.message || e);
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
  const ESITI_SALTA = ['riverifica', 'ricontrollo', 'fuso', 'bloccato', 'conflitto', 'ramo_assente', 'attesa_server', 'attesa_domanda', 'server_al_pc', 'rimandato', 'all_owner', 'mosso', 'senza_controllo'];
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
};
