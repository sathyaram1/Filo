// Le richieste fetch e XHR di una pagina seguita: quante sono ancora in viaggio, e quando ne è partita l'ultima che
// scrive (non GET). Serve a chi aspetta che la pagina abbia finito di parlare col suo sito prima di ricaricarla
// (tabs/tabRestaConnesso.js). Segue solo le pagine che gli si chiedono, e finché servono.

'use strict';

const Cookies = require('./cookies');
const { scrive } = require('./inviiDellaPagina');

const seguite = new Map(); // webContentsId → { chi, aperte: Set<id>, scritta: ms }

function segui(wcId) {
  const s = seguite.get(wcId);
  if (s) { s.chi++; return; }
  seguite.set(wcId, { chi: 1, aperte: new Set(), scritta: 0 });
}

function lascia(wcId) {
  const s = seguite.get(wcId);
  if (s && --s.chi <= 0) seguite.delete(wcId);
}

// `aperte`: in viaggio adesso. `scritta`: quando è partita l'ultima che manda qualcosa (0 = nessuna da quando si segue).
function stato(wcId) {
  const s = seguite.get(wcId);
  return s ? { aperte: s.aperte.size, scritta: s.scritta } : { aperte: 0, scritta: 0 };
}

// fetch() e XMLHttpRequest arrivano entrambe come `xhr`.
const parlaColSito = (d) => !!d && d.resourceType === 'xhr' && seguite.has(d.webContentsId);

Cookies.osservaRichieste((d) => {
  if (!parlaColSito(d)) return;
  const s = seguite.get(d.webContentsId);
  s.aperte.add(d.id);
  if (scrive(d)) s.scritta = Date.now();
}, (d) => {
  if (parlaColSito(d)) seguite.get(d.webContentsId).aperte.delete(d.id);
});

module.exports = { segui, lascia, stato };
