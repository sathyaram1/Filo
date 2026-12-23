// Quello che si prepara in anticipo (menu, fumetto) aspetta che la scheda in vista abbia finito: facendolo nascere
// insieme, la prima home impiegava il doppio. Chi lo chiede prima lo fa nascere subito, come sempre.

const TETTO_MS = 1500;

/** Risolve quando la scheda in vista di `win` non si sta più caricando, o al tetto: una pagina lenta non ferma il resto. */
function dopoLaPrimaScheda(win, tetto = TETTO_MS) {
  return new Promise((fatto) => {
    // Un giro dopo: chi apre la scheda ascolta lo stesso evento.
    setImmediate(() => {
      const m = !win || win.isDestroyed() ? null : win._filoTabs;
      const davanti = m?.tabs?.find((t) => t.id === m.activeId);
      const wc = davanti?.view?.webContents;
      if (!wc || wc.isDestroyed() || !wc.isLoading()) { fatto(); return; }
      const timer = setTimeout(fatto, tetto);
      const fine = () => { clearTimeout(timer); fatto(); };
      wc.once('did-stop-loading', fine);
      wc.once('destroyed', fine);
    });
  });
}

module.exports = { dopoLaPrimaScheda, TETTO_MS };
