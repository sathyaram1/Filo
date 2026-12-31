// Preload della fila delle schede a schermo intero (src/renderer/fila-schermo-intero.html): lo stato entra; escono
// gesti su una scheda (per id), il tasto destro, il suggerimento e i collegamenti lasciati. Nient'altro chiede al main.

const { contextBridge, ipcRenderer } = require('electron');

const manda = (canale, dati) => ipcRenderer.send(canale, dati && typeof dati === 'object' ? dati : {});

// Lo spazio dove scrivere (#4023), uguale a quello della shell: un preload isolato non può prendere un file in comune.
contextBridge.exposeInMainWorld('filoScrivi', {
  manda: (cosa, dati) => manda(`scrivi:${cosa}`, dati),
  su: (fn) => { for (const c of ['modo', 'batti', 'dove', 'svuota', 'lascia', 'bozza']) ipcRenderer.on(`scrivi:${c}`, (_event, dati) => { try { fn(c, dati || {}); } catch (_) {} }); },
});

contextBridge.exposeInMainWorld('filaSchermoIntero', {
  onStato: (fn) => {
    ipcRenderer.on('fila-schermo-intero:stato', (_event, stato) => { try { fn(stato); } catch (_) {} });
  },
  attiva: (id) => manda('fila-schermo-intero:attiva', { id: String(id || '') }),
  chiudi: (id, via) => manda('fila-schermo-intero:chiudi', { id: String(id || ''), via: via === 'clic_centrale' ? via : 'pulsante_x' }),
  sblocca: (id) => manda('fila-schermo-intero:sblocca', { id: String(id || '') }),
  muta: (id) => manda('fila-schermo-intero:muta', { id: String(id || '') }),
  ascolto: (id) => manda('fila-schermo-intero:ascolto', { id: String(id || '') }),
  osserva: (id) => manda('fila-schermo-intero:osserva', { id: String(id || '') }),
  nuova: () => manda('fila-schermo-intero:nuova'),
  esci: () => manda('fila-schermo-intero:esci'),
  menu: (cosa, id, x, y) => manda('fila-schermo-intero:menu', { cosa: String(cosa || ''), id: String(id || ''), x, y }),
  link: (dati) => manda('fila-schermo-intero:link', dati),
  suggerimento: (testo, x, y) => manda('fila-schermo-intero:suggerimento', { testo: String(testo || ''), x, y }),
});
