// Handler di dominio delle Statistiche feedback (#3115): le fotografie del giorno del server, solo per l'owner e solo
// dalle pagine di Filo. La lettura sta in src/main/services/statisticheGiorni.js.

const { soloFilo } = require('./origine');
const auth = require('../../auth/google-auth');
const Giorni = require('../statisticheGiorni');

module.exports = function register(on, ctx) {
  const { MSG } = ctx;
  const servizio = Giorni.crea();

  on(MSG.STATISTICHE_GIORNI_GET, soloFilo(async (msg) => {
    if (!ctx.isAdmin()) return { ok: false, code: 'not_admin', error: 'not_admin' };
    const m = msg && typeof msg === 'object' ? msg : {};
    try {
      const r = await servizio.leggi({ idToken: await auth.getIdToken(), dal: String(m.dal || ''), al: String(m.al || '') });
      return { ok: true, giorni: r.giorni, letti: r.letti };
    } catch (e) {
      return { ok: false, error: String((e && e.message) || e) };
    }
  }));
};
