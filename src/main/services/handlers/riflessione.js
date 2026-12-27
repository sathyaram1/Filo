// La riflessione (#3450) vista dalle pagine di Filo: com'è andata una ricerca della barra, gli argomenti, le risposte alle
// proposte. L'azione di una proposta sta nel main e non viaggia: la pagina ne dice solo l'id.

const { soloFilo } = require('./origine');

module.exports = function register(on, ctx) {
  const { MSG } = ctx;
  const Riflessione = require('../riflessione');
  Riflessione.imposta({ annuncia: (ids, altro) => ctx.broadcastToFiloPages({ type: MSG.CAMBI_AGGIORNATI, ids, ...altro }) });

  on(MSG.FILO_BARRA, soloFilo(async (msg) => {
    await require('../accaduti').barra({ testo: msg.testo, dove: msg.dove, risultati: msg.risultati, chat: msg.chat });
    return { ok: true };
  }));

  on(MSG.FILO_RIFLESSIONE, soloFilo(async (msg, sender) => {
    if (msg.cosa === 'stato') return { ok: true, argomenti: Riflessione.leggiArgomenti().map((a) => ({ id: a.id, titolo: a.titolo })), ...(await Riflessione.ultimaVolta()) };
    if (require('../../shim/storage').inIncognito()) return { ok: false, error: 'in incognito la riflessione non c\'è' };
    if (msg.cosa !== 'fallo' && msg.cosa !== 'no') return { ok: false, error: 'richiesta sconosciuta' };
    return Riflessione.rispondi({ giorno: String(msg.giorno || ''), voce: String(msg.voce || ''), si: msg.cosa === 'fallo', confermato: msg.confermato === true }, sender);
  }));
};
