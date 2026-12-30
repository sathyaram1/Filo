// I compiti ricorrenti (#3452) visti dalle pagine di Filo. Il profilo dei bonus esce solo in «elenco», e solo verso la
// pagina Ricorrenti: nessun'altra pagina, nemmeno di Filo, lo può chiedere.

const { soloFilo, origineDi } = require('./origine');

const PAGINA = /^filo:\/\/ricorrenti\//;
const DELLA_PAGINA = new Set(['elenco', 'avvio', 'campo', 'comincia', 'confronta', 'cancellaDati']);

module.exports = function register(on, ctx) {
  const { MSG } = ctx;
  const Compiti = require('../compitiRicorrenti');
  Compiti.imposta({ annuncia: () => ctx.broadcastToFiloPages({ type: MSG.COMPITI_RICORRENTI_CAMBIATI }) });

  const testo = (v) => (typeof v === 'string' ? v : '');
  const COSE = {
    elenco: () => Compiti.perPagina(),
    scrivi: (m) => Compiti.scrivi({ detto: testo(m.detto), quale: testo(m.id) || null }),
    cadenza: (m) => Compiti.modifica(testo(m.id), { cadenza: testo(m.cadenza) }),
    annullaModifica: (m) => Compiti.annullaModifica(testo(m.id)),
    stato: (m) => Compiti.stato(testo(m.id), testo(m.stato)),
    risultato: (m) => Compiti.risultato(testo(m.id), testo(m.risultato), testo(m.mossa)),
    lancia: (m) => Compiti.lancia(testo(m.id)),
    ferma: (m) => ({ ok: Compiti.ferma(testo(m.id)) }),
    avvio: (m) => Compiti.avvioBonus(m.turni),
    campo: (m) => Compiti.campoBonus(testo(m.campo), testo(m.valore)),
    comincia: () => Compiti.cominciaBonus(),
    confronta: () => Compiti.confrontaAdesso(),
    cancellaDati: () => Compiti.cancellaDatiBonus(),
  };

  on(MSG.COMPITI_RICORRENTI, soloFilo(async (msg, sender) => {
    const cosa = testo(msg.cosa);
    if (!Object.hasOwn(COSE, cosa)) return { ok: false, error: 'richiesta sconosciuta' };
    if (DELLA_PAGINA.has(cosa) && !PAGINA.test(origineDi(sender))) return { ok: false, error: 'si fa dalla pagina Ricorrenti' };
    return COSE[cosa](msg);
  }));
};
