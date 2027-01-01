// I comandi scritti a mano che aspettano il sì dell'utente (#892.1): il gettone dato alla pagina → chi l'ha chiesto e cosa.
'use strict';

const SCADE_MS = 10 * 60 * 1000;
const attesi = new Map(); // gettone → { chi, comando, daFuori, scade }

function metti(voce) {
  const gettone = `comando:${require('node:crypto').randomBytes(12).toString('hex')}`;
  const ora = Date.now();
  for (const [g, c] of attesi) if (c.scade < ora) attesi.delete(g);
  attesi.set(gettone, { ...voce, scade: ora + SCADE_MS });
  return gettone;
}
const leggi = (gettone) => attesi.get(gettone) || null;
const togli = (gettone) => attesi.delete(gettone);

const paginaViva = (id) => { const wc = require('electron').webContents.fromId(id); return !!wc && !wc.isDestroyed(); };
const inAttesa = () => [...attesi.values()].some((c) => c.scade >= Date.now() && paginaViva(c.chi));

module.exports = { metti, leggi, togli, inAttesa };
