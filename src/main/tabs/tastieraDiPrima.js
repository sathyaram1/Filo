// A chi torna la tastiera quando una scheda di dietro se la prende da sola caricandosi: a chi l'aveva un attimo prima.
// Non solo alla pagina davanti: può stare nella barra, nella chat laterale o in un menu, che perdendola si chiude.
const { app, webContents } = require('electron');

// Chi la perde e chi la prende lo dicono nello stesso istante; un blur più vecchio è di un gesto dell'utente.
const STESSO_ISTANTE_MS = 50;
let tolta = null;
// Le prove senza Electron caricano le schede e non hanno `app`.
app?.on?.('web-contents-created', (_e, wc) => { wc.on('blur', () => { tolta = { wc, alle: Date.now() }; }); });

const viva = (wc) => !!wc && !wc.isDestroyed();

// `isFocused` può dire ancora di sì mentre il sistema la sta togliendo: a un'altra finestra si ridà comunque, e chi si
// chiude perdendola (popup-menu.js) legge `_filoRidataAlle` per non credere all'avviso in ritardo.
function ridai(wc, chiLaPrende) {
  if (!viva(wc)) return false;
  try {
    const win = wc.getOwnerBrowserWindow();
    if (win && (win !== chiLaPrende.getOwnerBrowserWindow() || !win.isFocused())) {
      win._filoRidataAlle = Date.now();
      win.focus();
    }
    wc.focus();
    return true;
  } catch (_) { return false; }
}

/** Da chiedere mentre la tastiera passa a `chiLaPrende`. Presa a un'altra finestra, il sistema la dà ancora di là. */
function chiLAveva(chiLaPrende) {
  if (tolta && viva(tolta.wc) && tolta.wc !== chiLaPrende && Date.now() - tolta.alle <= STESSO_ISTANTE_MS) return tolta.wc;
  const ora = webContents.getFocusedWebContents();
  return viva(ora) && ora !== chiLaPrende ? ora : null;
}

/** Ricaricare una pagina dal processo spento le dà la tastiera dentro la chiamata stessa, anche nascosta. */
function senzaTogliere(wc, fn) {
  const prima = webContents.getFocusedWebContents();
  let presa = false;
  const segna = () => { presa = true; };
  wc.once('focus', segna);
  try { fn(); } finally { wc.removeListener('focus', segna); }
  if (presa && prima !== wc) ridai(prima, wc);
}

module.exports = { chiLAveva, ridai, senzaTogliere };
