// I messaggi del lettore dei fogli di calcolo (#3495): solo dalla sua pagina, e solo per i file del suo elenco. Il resto
// di Filo apre un foglio passando da services/fogli.js.
'use strict';

const Fogli = require('../fogli');

const vietato = { ok: false, code: 'forbidden', error: 'forbidden' };
const dalLettore = (origin) => /^filo:\/\/foglio\//i.test(String(origin || ''));
const finestra = (sender) => (sender && sender.win && !sender.win.isDestroyed() ? sender.win : null);

module.exports = function registra(on) {
  const MSG = globalThis.SN_MSG.MSG;
  const da = (fa) => async (msg, sender, origin) => (dalLettore(origin) ? fa(msg || {}, finestra(sender)) : vietato);
  const conVoce = (fa) => da(async (msg, win) => {
    const v = await Fogli.voceDi(msg.id, Fogli.ambitoDi(win));
    return v ? fa(v, win) : { ok: false, motivo: 'ignoto' };
  });

  on(MSG.FOGLIO_LEGGI, da((msg, win) => Fogli.leggi(msg.id, Fogli.ambitoDi(win))));
  on(MSG.FOGLIO_STATO, da((msg, win) => Fogli.stato(msg.id, Fogli.ambitoDi(win))));
  on(MSG.FOGLIO_TIENI_VISTA, da((msg, win) => Fogli.tieniVista(msg.id, msg.vista, Fogli.ambitoDi(win))));
  on(MSG.FOGLIO_COL_PROGRAMMA, conVoce(async (v) => {
    let errore = '';
    try { errore = await require('electron').shell.openPath(v.percorso); } catch (_) { errore = 'no'; }
    const r = errore ? { ok: false, motivo: 'programma' } : { ok: true };
    if (!v.ambito) { try { require('../accaduti').fileAperto({ percorso: v.percorso }, r); } catch (_) {} }
    return r;
  }));
  on(MSG.FOGLIO_NELLA_CARTELLA, conVoce((v) => {
    try { require('electron').shell.showItemInFolder(v.percorso); return { ok: true }; } catch (_) { return { ok: false, motivo: 'altro' }; }
  }));
  // «Mostra come testo»: solo CSV e simili, che la vista codice sa mostrare com'è scritto il file.
  on(MSG.FOGLIO_COME_TESTO, conVoce(async (v, win) => {
    if (!globalThis.SN_FOGLIO_LETTURA.diTesto(v.percorso)) return { ok: false, motivo: 'tipo' };
    const r = await require('../fileCodice').apriInSchede([v.percorso], win, { comeTesto: true });
    return { ok: r.aperti.length > 0 };
  }));
};
