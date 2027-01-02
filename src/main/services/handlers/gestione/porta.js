// La porta dei gestori della Gestione (gestione/*.js): chi può chiamarli, e come si parla col server a nome dell'owner.
// Registra tutto handlers/auth.js.

const auth = require('../../../auth/google-auth');
const { daFilo } = require('../origine');
const { fraseAccesso } = require('../../erroriChiamate');

// Region e progetto sono quelli del deploy; override per i test via env.
const FUNCTIONS_BASE = require('../../../variabiliDiProva').variabileDiProva('FILO_FUNCTIONS_BASE')
  ||'https://europe-west1-filo-8b9cb.cloudfunctions.net';

// Protocollo onCall con l'ID token admin: lancia su errore di auth, rete o HTTP. `timeoutMs` per chi ha un'altra strada.
async function callSecurityFunction(name, data = {}, { timeoutMs = 0 } = {}) {
  const idToken = await auth.getIdToken();
  if (!idToken) throw new Error('Sessione scaduta: rifai l\'accesso.');
  const res = await fetch(`${FUNCTIONS_BASE}/${name}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${idToken}` },
    body: JSON.stringify({ data }),
    ...(timeoutMs > 0 ? { signal: AbortSignal.timeout(timeoutMs) } : {}),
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

// DUE CANCELLI: `isAdmin()`, che il server ricontrolla, e l'origine (solo pagine filo://).
// Porta unica di ogni canale con potere della Gestione: una nuova si aggiunge qui.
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

const emailOwner = () => { try { return String(auth.getTokenClaims()?.email || ''); } catch (_) { return ''; } };

module.exports = { callSecurityFunction, ownerOnly, emailOwner };
