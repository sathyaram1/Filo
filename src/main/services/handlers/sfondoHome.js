// L'immagine di sfondo della home scelta da una pagina di Filo (#2649): le Preferenze la mandano già ridotta.
// Dai siti no: il loro tasto destro non ha questa voce, e un sito non cambia la home di nessuno.

const { soloFilo } = require('./origine');

module.exports = function register(on, ctx) {
  const { MSG } = ctx;
  on(MSG.SFONDO_HOME_IMPOSTA, soloFilo(async (msg) => require('../sfondoHome').imposta(msg && msg.dataUrl)));
};
