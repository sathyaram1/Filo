// L'elenco di ciò che aspetta l'utente e di ciò che è stato fermato (#4505), visto dalle pagine di Filo. L'azione sta nel
// main e non viaggia: la pagina ne dice solo l'id.

const { soloFilo } = require('./origine');

module.exports = function register(on, ctx) {
  const { MSG } = ctx;
  const Sospesi = require('../inSospeso');
  Sospesi.imposta({ annuncia: () => ctx.broadcastToFiloPages((incognito) => (incognito ? null : { type: MSG.IN_SOSPESO_CAMBIATO })) });

  on(MSG.IN_SOSPESO, soloFilo(async (msg, sender) => {
    if (msg.cosa === 'elenco') return Sospesi.elenco();
    return Sospesi.gesto({ cosa: String(msg.cosa || ''), id: msg.id, confermato: msg.confermato === true, testo: typeof msg.testo === 'string' ? msg.testo : '' }, sender);
  }));
};
