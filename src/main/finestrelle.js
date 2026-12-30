// Le finestrelle di Filo sopra una finestra (menu a comparsa e nelle pagine, box delle lettere, carta e suggerimento): chi
// le chiude al cambio di schermo intero (#858.1) e chi chiede se l'utente ne sta usando una (#1343.2) passano di qui.
// Una finestrella nuova si aggiunge qui. Prove: tests/schermo-intero-finestrelle.spec.mjs.

// Quelle dove il puntatore entra e sceglie: finché una è aperta, ciò che le sta sotto non si sposta.
function inUso(win) {
  if (!win || win.isDestroyed()) return false;
  try { if (require('./popup-menu').menuAperto(win)) return true; } catch (_) {}
  try { if (require('./boxDelleLettere').aperto(win)) return true; } catch (_) {}
  return false;
}

// La finestra cambia forma: una finestrella resterebbe dov'era, staccata da chi l'aveva aperta.
function chiudiTutte(win) {
  if (!win || win.isDestroyed()) return;
  try { require('./popup-menu').chiudiMenu(win); } catch (_) {}
  try { require('./boxDelleLettere').chiudi(win, 'modalita'); } catch (_) {}
  try { require('./popup-anteprima').nascondi(win); } catch (_) {}
  try { require('./popup-tooltip').hideTooltip(); } catch (_) {}
  chiudiMenuNellePagine(win);
}

// Il menu del tasto destro sta nel documento della scheda o di un suo riquadro: F11 non passa dalla pagina, e il menu
// restava aperto (#1715.1). Lo chiude content.js, come quando si apre il menu di un altro riquadro.
function chiudiMenuNellePagine(win) {
  const tipo = globalThis.SN_MSG && globalThis.SN_MSG.MSG && globalThis.SN_MSG.MSG.CLOSE_OTHER_MENUS;
  const schede = (win._filoTabs && win._filoTabs.tabs) || [];
  if (!tipo) return;
  for (const t of schede) {
    let frames = [];
    try {
      const wc = t.view && t.view.webContents;
      if (wc && !wc.isDestroyed() && wc.mainFrame) frames = wc.mainFrame.framesInSubtree || [];
    } catch (_) { frames = []; }
    for (const f of frames) {
      try { if (!f.detached) f.send('filo:broadcast', { type: tipo }); } catch (_) {}
    }
  }
}

module.exports = { inUso, chiudiTutte };
