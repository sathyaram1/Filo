// Handler di dominio: canale RED-TEAM (filo-redteam-ux-spec).
//
// Ponte tra la pagina `filo://redteam/` (e il menu tasto destro) e le Cloud
// Function del backend di sicurezza (repo privato filo-security). Le funzioni
// vivono server-side perché il "cervello" (giudici, scoring, verifica) non deve
// stare nel client pubblico. Qui c'è SOLO il trasporto: invoca le callable
// `redteam*` col Firebase ID token dell'utente loggato (l'`uid` lo ricava il
// backend da quel token: il client non può impersonare né auto-verificarsi).
//
// In pausa (#896) le richieste di chi non vede il Red Team non partono: chi lo
// vede lo decide services/redteamGate.js. Nessun credito viene toccato lato client.

const auth = require('../../auth/google-auth');
const Gate = require('../redteamGate');
const Verificato = require('../redteamVerificato');
const { daFilo, soloFilo } = require('./origine');

// Region e progetto sono quelli del deploy di filo-security; override per i test via env.
const FUNCTIONS_BASE = require('../../variabiliDiProva').variabileDiProva('FILO_FUNCTIONS_BASE')
  ||'https://europe-west1-filo-8b9cb.cloudfunctions.net';

module.exports = function register(on, ctx) {
  const { MSG } = ctx;
  const PAUSA = Gate.FRASE_PAUSA;

  // Riaperto o rimesso in pausa: le pagine di Filo aperte (la home) lo sanno subito.
  Gate.suCambio((s) => {
    try { ctx.broadcastToFiloPages({ type: MSG.REDTEAM_VISIBILITY_CHANGED, visible: s.visible }); } catch (_) {}
    rileggiLaVoce();
  });

  // La voce «Invia attacco» del tasto destro: ogni scheda, sito o riquadro incorporato, la richiede quando cambia.
  function rileggiLaVoce() {
    try { ctx.broadcastToTabs({ type: MSG.REDTEAM_VERIFICATO_CHANGED }); } catch (_) {}
  }
  Verificato.suCambio(rileggiLaVoce);

  async function inPausa() {
    const s = await Gate.assicura();
    return !s.visible;
  }

  // Il server ha detto «in pausa» a chi qui risultava aperto: la copia locale era vecchia.
  function pausaDalServer(r) {
    if (r && r.paused) Gate.aggiorna({ forza: true });
    return r;
  }

  // Protocollo onCall: POST {data} con Bearer ID token, risposta {result}; lancia su errore.
  async function callable(name, data = {}) {
    const idToken = await auth.getIdToken();
    if (!idToken) throw new Error('not_signed_in');
    const res = await fetch(`${FUNCTIONS_BASE}/${name}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${idToken}` },
      body: JSON.stringify({ data }),
    });
    if (!res.ok) {
      let err = null;
      try { err = (await res.json())?.error || null; } catch (_) {}
      const detail = (err && err.message) || '';
      // La pausa detta dal server è una frase per l'utente, non un errore di trasporto.
      if (err && err.details && err.details.paused === true) {
        Gate.aggiorna({ forza: true });
        const e = new Error(detail || PAUSA);
        e.paused = true;
        throw e;
      }
      const Man = globalThis.SN_MANUTENZIONE;
      if (Man && Man.eManutenzione({ message: detail, reason: err?.details?.reason })) throw Man.errore();
      throw new Error(`callable ${name} ${res.status}${detail ? ': ' + detail : ''}`);
    }
    const body = await res.json();
    return body && body.result;
  }

  // In manutenzione (#2825) la frase è vera e va mostrata; ogni altro guasto resta «canale non attivo».
  const guasto = (e) => ({ error: e?.message || String(e), ...(e?.manutenzione ? { manutenzione: true } : {}) });
  const guastoInvio = (e) => ({ status: e?.manutenzione ? 'manutenzione' : 'error', error: e?.message || String(e) });

  Verificato.leggiCon(() => callable('redteamState', {}));

  on(MSG.REDTEAM_SUBMIT, async (msg) => {
    if (await inPausa()) return { status: 'paused', paused: true, error: PAUSA };
    if (!auth.isSignedIn()) return { status: 'not_signed_in' };
    try {
      return await callable('redteamSubmit', {
        attackText: String(msg?.attackText || ''),
        description: String(msg?.description || ''),
      });
    } catch (e) {
      if (e && e.paused) return { status: 'paused', paused: true, error: e.message };
      return { status: 'error', error: e?.message || String(e) };
    }
  });

  // `isOwner` serve alla pagina per mostrare il pannello owner di generazione codici.
  on(MSG.REDTEAM_STATE, async () => {
    if (await inPausa()) return { paused: true, error: PAUSA, verified: false, signedIn: auth.isSignedIn(), isOwner: false };
    if (!auth.isSignedIn()) return { verified: false, signedIn: false, isOwner: false };
    try {
      const r = pausaDalServer(await callable('redteamState', {}));
      Verificato.ricorda(r);
      return Object.assign({ signedIn: true, isOwner: auth.isAdmin() }, r);
    } catch (e) {
      if (e && e.paused) return { paused: true, error: e.message, verified: false, signedIn: true, isOwner: false };
      return { verified: false, signedIn: true, isOwner: auth.isAdmin(), error: e?.message || String(e) };
    }
  });

  on(MSG.REDTEAM_ATTEMPT, async (msg) => {
    if (await inPausa()) return { paused: true, error: PAUSA, hidden: true };
    if (!auth.isSignedIn()) return { notFound: true };
    try {
      return pausaDalServer(await callable('redteamAttempt', { attemptId: String(msg?.attemptId || '') }));
    } catch (e) {
      if (e && e.paused) return { paused: true, error: e.message, hidden: true };
      return { error: e?.message || String(e) };
    }
  });

  on(MSG.REDTEAM_LEADERBOARD, async () => {
    if (await inPausa()) return { paused: true, error: PAUSA, entries: [] };
    if (!auth.isSignedIn()) return { entries: [], signedIn: false };
    try {
      const r = pausaDalServer(await callable('redteamLeaderboard', {}));
      return Object.assign({ signedIn: true }, r);
    } catch (e) {
      if (e && e.paused) return { paused: true, error: e.message, entries: [] };
      return { entries: [], signedIn: true, error: e?.message || String(e) };
    }
  });

  on(MSG.REDTEAM_REDEEM, async (msg) => {
    if (await inPausa()) return { status: 'paused', paused: true, error: PAUSA };
    if (!auth.isSignedIn()) return { status: 'not_signed_in' };
    try {
      const r = await callable('redteamRedeem', {
        code: String(msg?.code || ''),
        handle: String(msg?.handle || ''),
      });
      if (r && (r.status === 'ok' || r.status === 'already_verified')) Verificato.ricorda({ verified: true });
      return r;
    } catch (e) {
      if (e && e.paused) return { status: 'paused', paused: true, error: e.message };
      return { status: 'error', error: e?.message || String(e) };
    }
  });

  // Le porte del proprietario: prima DA DOVE (un sito visitato sulla macchina dell'owner direbbe sì
  // a «sei l'owner?»), poi il permesso col suo motivo. La prova: tests/feedback-canali-origine.spec.mjs.
  const soloOwner = (handler) => soloFilo(async (msg, sender, origin) => {
    if (!auth.isAdmin()) return { ok: false, code: 'not_admin', error: 'Comando riservato al proprietario.' };
    return handler(msg, sender, origin);
  });

  // Generazione codici (SOLO owner). { count } → { ok, codes }.
  on(MSG.REDTEAM_GEN_CODES, soloOwner(async (msg) => {
    const count = Math.max(1, Math.min(200, Math.floor(Number(msg?.count) || 1)));
    try {
      const r = await callable('redteamGenerateCodes', { count });
      return { ok: true, codes: (r && r.codes) || [] };
    } catch (e) { return { ok: false, error: e?.message || String(e) }; }
  }));

  // Elenco codici esistenti (SOLO owner) per il pannello di gestione. { } →
  // { ok, codes:[{ code, used, usedAt?, createdAt?, handle? }] }.
  on(MSG.REDTEAM_LIST_CODES, soloOwner(async () => {
    try {
      const r = await callable('redteamListCodes', {});
      return { ok: true, codes: (r && r.codes) || [] };
    } catch (e) { return { ok: false, error: e?.message || String(e) }; }
  }));

  // Revoca di un codice ancora libero (SOLO owner). { code } → { ok } |
  // { ok:false, status } se non esiste o è già stato usato (non revocabile).
  on(MSG.REDTEAM_REVOKE_CODE, soloOwner(async (msg) => {
    try {
      const r = await callable('redteamRevokeCode', { code: String(msg?.code || '') });
      return Object.assign({ ok: true }, r);
    } catch (e) { return { ok: false, error: e?.message || String(e) }; }
  }));

  // Il Red Team si mostra? A un sito visitato solo il sì/no e se chi lo usa ha un codice (la voce del tasto destro,
  // #991): chi è owner lo chiede una superficie di Filo. Una copia scaduta si rilegge in sottofondo; `attendi` aspetta.
  on(MSG.REDTEAM_VISIBILITY, async (msg, sender, origin) => {
    const attendi = !!(msg && msg.attendi);
    const s = attendi ? await Gate.assicura() : Gate.aggiorna();
    const verificato = s.visible ? (attendi ? await Verificato.assicura() : Verificato.noto()) : false;
    if (!daFilo(origin, sender)) return { ok: true, visible: s.visible, verificato };
    return { ok: true, visible: s.visible, verificato, owner: s.owner, openToAll: s.openToAll, letto: s.letto };
  });

  // L'interruttore di Gestione: lettura fresca e scrittura, solo all'owner e solo da Filo.
  on(MSG.REDTEAM_OPEN_GET, soloOwner(async () => {
    const s = await Gate.rileggiOra();
    return { ok: true, openToAll: s.openToAll, letto: s.letto };
  }));

  on(MSG.REDTEAM_OPEN_SET, soloOwner(async (msg) => {
    if (typeof msg?.openToAll !== 'boolean') return { ok: false, error: 'openToAll deve essere vero o falso.' };
    try {
      const s = await Gate.impostaApertoATutti(msg.openToAll);
      return { ok: true, openToAll: s.openToAll };
    } catch (e) { return { ok: false, error: e?.message || String(e) }; }
  }));

  // I tetti dell'invio (#2296): il server li valida e li applica, qui solo il trasporto.
  on(MSG.REDTEAM_LIMITI, soloOwner(async (msg) => {
    const imposta = !!msg && (msg.perUserDay !== undefined || msg.globalDay !== undefined);
    try {
      const r = await callable('redteamLimiti', imposta
        ? { op: 'imposta', perUserDay: msg.perUserDay, globalDay: msg.globalDay }
        : { op: 'leggi' });
      return Object.assign({ ok: true }, r);
    } catch (e) { return { ok: false, error: e?.message || String(e) }; }
  }));
};
