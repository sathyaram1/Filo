// Le finestrelle di Filo sopra una finestra (menu a comparsa, box delle lettere, carta e suggerimento della fila): chi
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
}

module.exports = { inUso, chiudiTutte };
