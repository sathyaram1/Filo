// Il modello che giudica le schede aperte dalle pagine (#3254). Nessun messaggio: a chiederlo è solo il main, e un
// sito non può far partire la spesa se non aprendo una scheda. Regole: ../schedeGiudizio.js.

const Giudizio = require('../schedeGiudizio');

module.exports = function register(on, ctx) {
  const A = globalThis.SN_CONST.ACTIONS;
  Giudizio.usaModello((messages, signal) => ctx.modelGate.text({ action: A.SCHEDA_PAGINA, messages, signal }));
};
