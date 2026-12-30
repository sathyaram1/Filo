// Preload della barra dell'indirizzo sopra la scheda (src/renderer/barra-indirizzo.html): entrano l'indirizzo e il tema,
// escono l'Invio, il tasto destro e se il campo è stato usato. Nient'altro deve poter chiedere al main.

const { contextBridge, ipcRenderer } = require('electron');

const su = (canale, fn) => ipcRenderer.on(canale, (_event, dati) => { try { fn(dati); } catch (_) {} });

contextBridge.exposeInMainWorld('barraIndirizzo', {
  onStato: (fn) => su('barra-indirizzo:stato', fn),
  onTema: (fn) => su('barra-indirizzo:tema', fn),
  onSeleziona: (fn) => su('barra-indirizzo:seleziona', fn),
  onSvuota: (fn) => su('barra-indirizzo:svuota', fn),
  pronta: (giro) => ipcRenderer.send('barra-indirizzo:pronta', { giro }),
  usata: (giro, scritta) => ipcRenderer.send('barra-indirizzo:usata', { giro, scritta: scritta === true }),
  vai: (giro, testo) => ipcRenderer.send('barra-indirizzo:vai', { giro, testo }),
  menu: (giro, x, y, selezione) => ipcRenderer.send('barra-indirizzo:menu', { giro, x, y, selezione: selezione === true }),
});
