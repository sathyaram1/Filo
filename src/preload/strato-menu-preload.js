// Preload dello strato del menu (src/pages/menu/): riceve il menu da disegnare e quando sparire, rimanda al main le
// voci scelte. Nient'altro deve poter chiedere al main da qui; quello che vale lo decide lui, col gesto che ha visto.

const { contextBridge, ipcRenderer } = require('electron');

const CANALI = new Set(['esegui', 'incolla', 'scegli', 'togli', 'rimetti', 'svuota','tastiera', 'rotella', 'conta', 'copia', 'spiegazione', 'uso', 'posto']);

contextBridge.exposeInMainWorld('strato', {
  onMostra: (fn) => {
    ipcRenderer.on('strato:mostra', (_event, d) => { try { fn(d); } catch (e) { console.error(e); } });
  },
  onAggiorna: (fn) => {
    ipcRenderer.on('strato:aggiorna', (_event, d) => { try { fn(d); } catch (e) { console.error(e); } });
  },
  onVia: (fn) => {
    ipcRenderer.on('strato:via', () => { try { fn(); } catch (_) {} });
  },
  // Il gesto che ha chiuso: un clic, che il main giudica se apre lì il menu nuovo, o un giro di rotella, che rigioca
  // sulla scheda.
  fuori: (seq, gesto) => {
    const n = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
    const c = gesto && gesto.clic;
    const r = gesto && gesto.rotella;
    ipcRenderer.send('strato:fuori', {
      seq: n(seq),
      ...(c ? { clic: { x: n(c.x), y: n(c.y), button: n(c.button), ctrl: c.ctrl === true, meta: c.meta === true } } : {}),
      ...(r ? { rotella: { x: n(r.x), y: n(r.y), dx: n(r.dx), dy: n(r.dy) } } : {}),
    });
  },
  chiedi: (canale, d) => { if (CANALI.has(canale)) ipcRenderer.send(`strato:${canale}`, d); },
  disegnato: (seq) => ipcRenderer.send('strato:disegnato', { seq: Number(seq) || 0 }),
  // Dove stanno i pannelli del menu aperto: la pila degli avvisi, sotto lo strato, lì si nasconde (#1288).
  zone: (seq, zone) => ipcRenderer.send('strato:zone', {
    seq: Number(seq) || 0,
    zone: (Array.isArray(zone) ? zone : []).slice(0, 32).map((q) => ({ x: Number(q && q.x), y: Number(q && q.y), w: Number(q && q.w), h: Number(q && q.h) })),
  }),
  // Un'icona della fila del tasto destro trascinata verso la barra laterale (#1434).
  barra: (d) => ipcRenderer.invoke('strato:barra', d),
  // Il menu di un'icona (#2556): la sua combinazione di tasti e il blocco.
  icona: (d) => ipcRenderer.invoke('strato:icona', d),
});
// I tempi di risposta dei gesti (#3181): src/shared/tempiRisposta.js.
contextBridge.exposeInMainWorld('filoTempi', (l) => ipcRenderer.send('filo:tempi', Array.isArray(l) ? l : []));
