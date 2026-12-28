// Handler di dominio: le versioni di Filo ritirate, lette e scritte dall'owner in Gestione (#2120).
// Prove: tests/versioni-ritirate.spec.mjs, tests/feedback-canali-origine.spec.mjs (le porte dell'owner da un sito).

const auth = require('../../auth/google-auth');
const Ritirate = require('../versioniRitirate');
const { soloFilo } = require('./origine');

module.exports = function register(on, ctx) {
  const { MSG } = ctx;

  const soloOwner = (handler) => soloFilo(async (msg) => {
    if (!auth.isAdmin()) return { ok: false, code: 'not_admin', error: 'Comando riservato al proprietario.' };
    try { return { ok: true, ...(await handler(msg)) }; } catch (e) { return { ok: false, error: e?.message || String(e) }; }
  });

  on(MSG.VERSIONI_RITIRATE_GET, soloOwner(() => Ritirate.leggi()));

  on(MSG.VERSIONI_RITIRATE_SET, soloOwner(async (msg) => {
    if (typeof msg?.ritirata !== 'boolean') throw new Error('ritirata deve essere vero o falso.');
    return Ritirate.imposta(msg.versione, msg.ritirata);
  }));
};
