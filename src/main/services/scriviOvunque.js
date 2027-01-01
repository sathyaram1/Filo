// Togliere o rimettere la barra che si apre scrivendo (#4303) su un sito o una pagina di Filo: dal suo tasto destro, dalla
// sua proposta e dall'«Annulla» dell'avviso. La chat e le Preferenze scrivono l'impostazione da sé. Voci: SN_SCRIVI_OVUNQUE.

'use strict';

const O = require('../../shared/scriviOvunque.js');

async function imposta({ voce, spenta, win = null, avvisa = false }) {
  const D = require('../shim/storage');
  const fai = async () => {
    const s = await globalThis.SN_STORAGE.getSettings();
    const siti = O.cambia(O.opzioni(s && s.scriviOvunque).siti, voce, spenta);
    if (siti) {
      await require('./registroCambi').con({ via: 'interfaccia', dove: 'scrivi-ovunque' },
        () => require('./impostazioniEffettive').applySettingsUpdate({ scriviOvunque: { siti } }));
    }
    return { ok: true, cambiata: !!siti };
  };
  const r = win && win._filoIncognito ? await D.runIncognito(fai) : await fai();
  if (avvisa && r.cambiata && win && !win.isDestroyed()) {
    const dove = O.ePagina(voce) ? 'in questa pagina' : `su ${O.leggibile(voce)}`;
    const actions = [{ label: 'Annulla', scriviOvunque: { voce, spenta: !spenta } }];
    try { win.webContents.send('shell:toast', { text: `La barra non si apre più ${dove}`, opts: { durationSec: 12, key: 'scrivi-ovunque', tipo: 'scrivi_ovunque_sito', actions } }); } catch (_) {}
  }
  return r;
}

module.exports = { imposta };
