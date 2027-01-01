// La scheda sta suonando, o riprende microfono, fotocamera o schermo: fermarla si sentirebbe, o chiuderebbe una chiamata.
// Una regola sola per chi sospende una scheda (sospensione.js) e per chi chiude Filo da solo (primaDiAggiornare.js).

const Permessi = require('../services/permessiPagine');
const Ripresa = require('../services/ripresaInCorso');

const RIPRESE = new Set(['audio', 'video', 'schermo']);

const suona = (tab) => !!(tab.audible || tab._mediaInCorso);

function riprende(tab) {
  const wc = tab.view && tab.view.webContents;
  const segni = Permessi.segniDi(wc);
  return !!segni && segni.usati.some((p) => RIPRESE.has(p)) && Ripresa.accesa(wc);
}

module.exports = { suona, riprende };
