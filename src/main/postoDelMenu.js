// Dove sta il menu del tasto destro aperto: nello strato filo://menu/ sopra la scheda o nel documento che l'ha aperto,
// dentro l'ombra chiusa dei pezzi di Filo (#1052). L'unico punto che lo sa, per l'aiuto delle prove
// (tests/helpers/menuContestuale.mjs) e per la prova a fumo; l'app non lo usa. Sentinella: menuSoloDallAiuto.test.mjs.

const { MONDO: MONDO_CONTENT_SCRIPT } = require('../preload/mondo-esente.js');

const STRATO = 'filo://menu/';
// Le viste di Filo che non sono schede (la shell e le sue viste, lo strato dei riquadri): il main non apre loro lo
// strato del menu, e il menu resta nel loro documento.
const NON_SCHEDE = /^filo:\/\/(shell|riquadri|src)\//;
const SELETTORI = Object.freeze({
  pannelli: '.sn-menu',
  principale: '.sn-menu:not(.sn-menu-sub)',
  voci: '.sn-menu-item, .sn-menu-griglia .sn-menu-row-btn:not(.sn-menu-row-overflow)',
});

// Conta pannelli e voci dove il menu è disegnato: dentro le ombre chiuse lo vede solo SN_FILO_UI del mondo di Filo.
const CONTA = `(() => {
  const T = globalThis.SN_FILO_UI && globalThis.SN_FILO_UI._test;
  const tutti = (s) => (T ? T.trovaTutti(s) : [...document.querySelectorAll(s)]);
  return { pannelli: tutti(${JSON.stringify(SELETTORI.pannelli)}).length, voci: tutti(${JSON.stringify(SELETTORI.voci)}).length };
})()`;

function vivo(wc) {
  try { return !!wc && !wc.isDestroyed(); } catch (_) { return false; }
}

function contaIn(wc) {
  const url = wc.getURL();
  // Sui siti il menu sta nel mondo dei content script; sulle pagine di Filo nella pagina stessa.
  if (url.startsWith('filo://')) return wc.executeJavaScript(CONTA);
  return wc.executeJavaScriptInIsolatedWorld(MONDO_CONTENT_SCRIPT, [{ code: CONTA }]);
}

/**
 * Dal processo main: il menu aperto da `wc` (o da qualunque scheda, se lo strato l'ha preso), cercato prima negli strati
 * di tutte le finestre e poi nel documento di `wc`. `{ dove: 'strato'|'documento', pannelli, voci }`, o null se non c'è.
 */
async function menuApertoNelMain(BrowserWindow, wc) {
  const posti = [];
  for (const w of BrowserWindow.getAllWindows()) {
    for (const s of [w._filoTabs && w._filoTabs.strato, w._filoStrato]) {
      const v = s && s.vista && s.vista.webContents;
      if (vivo(v) && !posti.some((p) => p.wc === v)) posti.push({ dove: 'strato', wc: v });
    }
  }
  if (vivo(wc)) posti.push({ dove: 'documento', wc });
  for (const { dove, wc: c } of posti) {
    let r = null;
    try { r = await contaIn(c); } catch (_) { r = null; }
    if (r && r.pannelli > 0) return { dove, pannelli: r.pannelli, voci: r.voci };
  }
  return null;
}

module.exports = { STRATO, NON_SCHEDE, SELETTORI, MONDO_CONTENT_SCRIPT, menuApertoNelMain };
