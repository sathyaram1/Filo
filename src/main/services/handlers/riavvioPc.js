// Il riavvio del computer (#4308) visto dalla home: i tasti della sua carta e della riga che lo racconta. La pagina nomina i
// programmi per chiave: percorsi e finestre restano nel main.

const { soloFilo } = require('./origine');

module.exports = function register(on, ctx) {
  const { MSG } = ctx;
  const Riavvio = require('../riavvioPc');
  Riavvio.imposta({ annuncia: () => ctx.broadcastLiveUpdate() });

  const FA = {
    chiedi: () => Riavvio.chiedi(),
    conferma: () => Riavvio.conferma(),
    lascia: () => Riavvio.lascia(),
    tardi: () => Riavvio.piuTardi(),
    stasera: () => Riavvio.ricorda(),
    vai: (m) => Riavvio.vai(m.id),
    resta: (m) => Riavvio.resta(m.id),
    riprova: () => Riavvio.riprova(),
    spegni: async () => {
      const s = (await globalThis.SN_STORAGE.getSettings()).riavvioPc;
      await ctx.applicaImpostazioni({ riavvioPc: { ...globalThis.SN_RIAVVIO_PC.normalizza(s), acceso: false } });
      await Riavvio.piuTardi();
      return { ok: true };
    },
    windows: async () => { await require('electron').shell.openExternal('ms-settings:windowsupdate'); return { ok: true }; },
  };
  on(MSG.RIAVVIO_PC, soloFilo(async (msg) => {
    if (require('../../shim/storage').inIncognito()) return { ok: false, error: 'Da una finestra in incognito non riavvio il PC: fallo da una finestra normale.' };
    const fai = Object.prototype.hasOwnProperty.call(FA, msg.cosa) ? FA[msg.cosa] : null;
    return fai ? fai({ id: String(msg.id == null ? '' : msg.id).slice(0, 2000) }) : { ok: false, error: 'richiesta sconosciuta' };
  }));
};
