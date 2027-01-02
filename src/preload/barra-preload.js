// Preload della barra laterale (src/renderer/barra.html, #871): riceve lo stato e riporta i gesti
// dell'utente (clic, trascinamenti, puntatore dentro o fuori, la carta del bordo, gesti del vuoto).
// Nient'altro deve poter chiedere al main: le azioni sono id che il main riconosce, o niente.

const { contextBridge, ipcRenderer, webUtils } = require('electron');

const manda = (canale) => (dati) => ipcRenderer.send(canale, dati == null ? {} : dati);
const ascolta = (canale) => (fn) => { ipcRenderer.on(canale, (_event, dati) => { try { fn(dati); } catch (_) {} }); };

contextBridge.exposeInMainWorld('barra', {
  onStato: ascolta('barra:stato'),
  onErrore: ascolta('barra:errore'),
  // Dov'è il puntatore sulla pagina, per la carta che esce vicino al bordo (#4318).
  onPuntatore: ascolta('barra:puntatore'),
  pronta: manda('barra:pronta'),
  apri: manda('barra:apri'),
  carta: manda('barra:carta'),
  dentro: manda('barra:dentro'),
  fuori: manda('barra:fuori'),
  chiudi: manda('barra:chiudi'),
  elenco: manda('barra:elenco'),
  riquadro: manda('barra:riquadro'),
  // Volume e Bluetooth dal riquadro rapido, e l'app intera nella home.
  comando: manda('barra:comando'),
  app: manda('barra:app'),
  // Il lucchetto (#1431): il main scrive l'impostazione, la barra la riceve con lo stato.
  lucchetto: manda('barra:lucchetto'),
  azione: manda('barra:azione'),
  menu: manda('barra:menu'),
  suggerimento: manda('barra:suggerimento'),
  posa: manda('barra:posa'),
  // Dove stanno le icone in vista, e un'icona portata fuori dal pannello verso il menu del tasto destro (#1434).
  misure: manda('barra:misure'),
  trascinaFuori: manda('barra:trascina-fuori'),
  // Un'icona presa e lasciata andare senza posarla: la conta il main (#1471).
  annullato: manda('barra:annullato'),
  // I gesti caduti nel vuoto della vista (ombra, fasce sopra e sotto il pannello): li rigira il main alla scheda.
  inoltra: manda('barra:inoltra'),
  onCursore: ascolta('barra:cursore'),
  chiedi: manda('barra:chiedi'),
  // #1623 — le immagini lasciate sulla barra: { voci: [{ nome, percorso } | { nome, dataUrl }] }.
  rilascio: manda('barra:rilascio'),
  percorsoDelFile: (f) => { try { return (webUtils && webUtils.getPathForFile(f)) || ''; } catch (_) { return ''; } },
});
// I tempi di risposta dei gesti (#3181): src/shared/tempiRisposta.js.
contextBridge.exposeInMainWorld('filoTempi', (l) => ipcRenderer.send('filo:tempi', Array.isArray(l) ? l : []));
