// Se una pagina che ha avuto un sì tiene ancora acceso microfono, fotocamera o schermo (#4296): lo riferisce il suo preload
// (preload/tracce-vive.js), riquadro per riquadro. Senza notizie vale acceso: chiudere taglierebbe una chiamata.
// Chi lo chiede passa da tabs/mediaInUso.js.
'use strict';

const { chiaveFrame } = require('../tabs/comuni');

const note = new WeakMap(); // webContents → Map(frame, o 'attesa' dopo un sì → acceso)
const di = (wc) => { if (!note.has(wc)) note.set(wc, new Map()); return note.get(wc); };

// Un sì appena dato: acceso finché la pagina non dice com'è andata.
function concessa(wc) { if (wc) di(wc).set('attesa', true); }

function riferita(wc, frame, accesa) {
  if (!wc || !frame) return;
  const m = di(wc);
  m.delete('attesa');
  m.set(chiaveFrame(frame), accesa === true);
}

function accesa(wc) {
  const m = note.get(wc);
  if (!m || !m.size) return true;
  let vivi = null;
  try { vivi = new Set(wc.mainFrame.framesInSubtree.map(chiaveFrame)); } catch (_) {}
  // Un riquadro tolto dalla pagina non dice più niente, e la sua ripresa è finita con lui.
  if (vivi && vivi.size) for (const k of [...m.keys()]) if (k !== 'attesa' && !vivi.has(k)) m.set(k, false);
  return [...m.values()].some(Boolean);
}

module.exports = { concessa, riferita, accesa };
