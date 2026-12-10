// Il menu del tasto destro si disegna nello strato sopra la scheda (#1054, #1055)? Lo dice il main, una volta per
// riquadro e di nuovo dopo `dimentica()` (cambio delle impostazioni). Per page-preload.js e internal-preload.js.

module.exports = function strato(ipcRenderer) {
  let acceso = null;
  const chiedi = () => {
    if (acceso === null) { try { acceso = ipcRenderer.sendSync('filo:strato-menu') === true; } catch (_) { acceso = false; } }
    return acceso;
  };
  chiedi.dimentica = () => { acceso = null; };
  return chiedi;
};
