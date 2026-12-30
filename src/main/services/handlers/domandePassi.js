// Handler di dominio: il link di un passo che tocca all'owner (SPEC-DOMANDE §3.1, #1972) nel browser del computer, dove
// lui è già dentro GitHub e Firebase. L'indirizzo lo scrive chi chiede, anche un non fidato: passa solo la regola di
// SN_DOMANDE.linkPasso, e solo dalla Gestione. Prove: tests/manage-domande-passi.spec.mjs.

const { soloGestione } = require('./origine');

module.exports = function register(on, ctx) {
  const { MSG } = ctx;

  on(MSG.DOMANDA_APRI_PASSO, soloGestione(async (msg) => {
    const link = globalThis.SN_DOMANDE.linkPasso(msg && msg.link);
    if (!link) return { ok: false, error: 'indirizzo non valido' };
    try {
      await require('electron').shell.openExternal(link);
      return { ok: true };
    } catch (e) {
      console.warn('[Filo] link di un passo non aperto:', (e && e.message) || e);
      return { ok: false, error: 'il browser non si è aperto' };
    }
  }));
};
