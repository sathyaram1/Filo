// La posta letta in sottofondo (#535) vista dalle pagine di Filo: la colonna della home e la memoria nelle Preferenze.
// L'azione di una proposta sta nel main e non viaggia: la pagina ne dice solo l'id.

const { soloFilo } = require('./origine');

module.exports = function register(on, ctx) {
  const { MSG } = ctx;
  const Archivio = require('../postaArchivio');
  const Avvisi = require('../postaAvvisi');
  const Giro = require('../postaGiro');

  const FAI = {
    home: async () => ({ ok: true, ...(await Avvisi.home()) }),
    pagina: async () => ({ ok: true, ...(await Avvisi.pagina()) }),
    chiudi: (m) => Avvisi.chiudi(String(m.id || '')),
    rimetti: (m) => Avvisi.rimetti(String(m.id || '')),
    apri: (m, sender) => Avvisi.apri(String(m.id || ''), sender),
    proposta: (m, sender) => Avvisi.proposta({ id: String(m.id || ''), proposta: String(m.proposta || ''), si: m.si === true, confermato: m.confermato === true }, sender),
    congeda: () => Avvisi.congeda(),
    classe: (m) => Avvisi.classe(String(m.classe || ''), m.riaccendi === true),
    riprova: (m) => Giro.riprova(m.id ? String(m.id) : ''),
    vecchie: () => Giro.vecchie(),
    togli: async (m) => ({ ok: true, tolte: await Archivio.togli(String(m.id || '')) }),
    svuota: async () => ({ ok: true, tolte: await Archivio.svuota() }),
  };

  on(MSG.POSTA, soloFilo(async (msg, sender) => {
    if (require('../../shim/storage').inIncognito()) return { ok: false, error: 'in incognito la memoria della posta non c\'è' };
    return Object.hasOwn(FAI, msg.cosa) ? FAI[msg.cosa](msg, sender) : { ok: false, error: 'richiesta sconosciuta' };
  }));
};
