// Chi apre i file col doppio clic (#4487): la voce di Preferenze, il tasto degli avvisi, i file lasciati sulla home.
// Cambia il sistema: solo da Filo. Le regole: services/doppioClic.js.
'use strict';

const { soloFilo } = require('./origine');
const Doppio = require('../doppioClic');

const finestra = (sender) => (sender && sender.win && !sender.win.isDestroyed() ? sender.win : null);

module.exports = function registra(on) {
  const { MSG } = globalThis.SN_MSG;
  on(MSG.DOPPIO_CLIC_STATO, soloFilo(() => Doppio.stato()));
  on(MSG.DOPPIO_CLIC_SCEGLI, soloFilo((msg, sender) => (
    Doppio.scegli(String((msg && msg.famiglia) || ''), !(msg && msg.fai === 'rimetti'), { win: finestra(sender), avvisa: !(msg && msg.zitto === true) }))));
  on(MSG.DOPPIO_CLIC_PROPONI, soloFilo(async (msg, sender) => {
    const percorsi = (Array.isArray(msg && msg.percorsi) ? msg.percorsi : []).filter((p) => typeof p === 'string').slice(0, 50);
    return { ok: await Doppio.proponi(percorsi, finestra(sender)) };
  }));
};
