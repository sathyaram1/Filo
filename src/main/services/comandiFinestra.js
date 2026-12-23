// I comandi della finestra di Filo, una volta sola per i pulsanti, il tasto destro della fila e le parole in chat (#2097).
// Chi chiude o esce a parole passa prima dalla conferma: il costo sta in SN_ACTION_LEVELS (COMANDO_FINESTRA).

const COMANDI = Object.freeze(['maximize', 'restore', 'normal_window', 'close', 'quit']);

// `gia`: la finestra era già così e non è cambiato niente.
function esegui(win, cmd) {
  if (!win || win.isDestroyed()) return { ok: false };
  const tabs = win._filoTabs;
  const intero = !!(tabs && tabs.contentFullscreen);
  if (cmd === 'maximize') {
    if (intero || win.isMaximized()) return { ok: true, gia: true };
    win.maximize();
    return { ok: true };
  }
  if (cmd === 'restore') {
    if (intero) tabs.setContentFullscreen(false);
    else if (win.isMaximized()) win.unmaximize();
    else return { ok: true, gia: true };
    return { ok: true };
  }
  if (cmd === 'normal_window') {
    const w = require('../window').ridaiFinestraNormale();
    try { if (w && !w.isDestroyed()) { if (w.isMinimized()) w.restore(); w.show(); w.focus(); } } catch (_) {}
    return { ok: !!w };
  }
  if (cmd === 'close') { win.close(); return { ok: true }; }
  if (cmd === 'quit') { require('electron').app.quit(); return { ok: true }; }
  return { ok: false };
}

// Il quadrato in alto a destra: a schermo intero non ha niente da massimizzare, ne esce.
function alterna(win) {
  const intero = !!(win && win._filoTabs && win._filoTabs.contentFullscreen);
  return esegui(win, intero || (win && win.isMaximized()) ? 'restore' : 'maximize');
}

module.exports = { COMANDI, esegui, alterna };
