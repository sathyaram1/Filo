// La finestra dell'avviso al centro dello schermo (#4306): sopra qualunque programma, non prende il fuoco, i clic ci
// passano attraverso, non finisce nelle catture. Nasce nascosta con Filo e si riusa, così un avviso compare in 0,1 s.
// Cosa mostrare e quando lo decide services/avvisiCentro.js.
'use strict';

const path = require('node:path');

const PAGINA = 'filo://riquadri/avviso-centro.html';
const TITOLO = 'Avviso di Filo';
// Il simbolo più largo a grandezza naturale, con lo spazio per l'ombra.
const MISURA = { w: 540, h: 180 };
// Oltre la durata dell'avviso: se la pagina non dice «finito» la finestra si nasconde lo stesso.
const MARGINE_FINE_MS = 1500;

let win = null;
let pronta = null;
let ascolti = {};
let giro = 0;
let fine = null;

// Il posto: centrato, con il centro del simbolo ad `altezza` per cento dello schermo, e mai fuori.
function postoDi(schermo, altezza, grandezza) {
  const w = Math.round(Math.min(schermo.width, MISURA.w * grandezza));
  const h = Math.round(Math.min(schermo.height, MISURA.h * grandezza));
  const y = schermo.y + (schermo.height * altezza) / 100 - h / 2;
  return {
    x: Math.round(schermo.x + (schermo.width - w) / 2),
    y: Math.round(Math.min(schermo.y + schermo.height - h, Math.max(schermo.y, y))),
    width: w, height: h,
  };
}

function prepara(a = ascolti) {
  ascolti = a;
  if (win && !win.isDestroyed()) return pronta;
  const { BrowserWindow } = require('electron');
  const w = new BrowserWindow({
    width: MISURA.w, height: MISURA.h, show: false, frame: false, transparent: true, resizable: false, movable: false, maximizable: false,
    minimizable: false, fullscreenable: false, skipTaskbar: true, focusable: false, hasShadow: false, roundedCorners: false, title: TITOLO,
    backgroundColor: '#00000000',
    webPreferences: {
      preload: path.join(__dirname, '..', 'preload', 'avviso-centro-preload.js'),
      contextIsolation: true, sandbox: true, nodeIntegration: false, backgroundThrottling: false, spellcheck: false,
      // Il suono parte senza un gesto: nessuno può toccare questa finestra.
      autoplayPolicy: 'no-user-gesture-required',
    },
  });
  win = w;
  try { require('./test-window-mode').hideForTests(w); } catch (_) {}
  w.setIgnoreMouseEvents(true);
  w.setAlwaysOnTop(true, 'screen-saver');
  try { w.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true, skipTransformProcessType: true }); } catch (_) {}
  try { w.setContentProtection(true); } catch (_) {}
  const wc = w.webContents;
  wc.setWindowOpenHandler(() => ({ action: 'deny' }));
  wc.on('will-navigate', (e) => e.preventDefault());
  wc.on('ipc-message', (_e, canale, dati) => {
    if (canale === 'avviso-centro:finito') { if (dati === giro) finito(); }
    else if (canale === 'avviso-centro:batteria') ascolti.batteria?.(dati);
    else if (canale === 'avviso-centro:dispositivi') ascolti.dispositivi?.();
  });
  // Senza questa pagina non si sa più nemmeno la batteria: morta, rinasce.
  wc.on('render-process-gone', () => { finito(); if (!w.isDestroyed()) w.destroy(); setTimeout(() => { if (ascolti.vivo?.()) prepara(); }, 5000).unref?.(); });
  // WM_DEVICECHANGE: Windows lo manda a ogni finestra quando un dispositivo arriva o se ne va, Bluetooth compreso.
  if (process.platform === 'win32') { try { w.hookWindowMessage(0x0219, () => ascolti.dispositivi?.()); } catch (_) {} }
  w.on('session-end', () => ascolti.fineSessione?.());
  w.on('closed', () => { if (win === w) { win = null; pronta = null; } });
  pronta = wc.loadURL(PAGINA).then(() => true, () => false);
  return pronta;
}

function finito() {
  if (fine) clearTimeout(fine.timer);
  const f = fine;
  fine = null;
  if (win && !win.isDestroyed() && win.isVisible()) win.hide();
  if (f) f.risolvi();
}

/** Disegna l'avviso di perLaFinestra() su `schermo` (Display.bounds). Risolve quando è svanito, o quando un altro lo
 *  sostituisce. */
async function mostra(v, schermo, { altezza, fermo = false } = {}) {
  const mio = (giro += 1);
  if (!(await prepara()) || mio !== giro || !win || win.isDestroyed()) return;
  const prima = fine;
  win.setBounds(postoDi(schermo, altezza, v.grandezza));
  // Un altro programma può essersi messo in cima nel frattempo.
  win.setAlwaysOnTop(true, 'screen-saver');
  if (!win.isVisible()) win.showInactive();
  win.webContents.send('avviso-centro:mostra', { ...v, id: mio, fermo });
  const durata = v.comparsaMs + v.restaMs + v.svanisceMs + MARGINE_FINE_MS;
  const p = new Promise((risolvi) => { fine = { risolvi, timer: setTimeout(finito, durata) }; });
  if (prima) { clearTimeout(prima.timer); prima.risolvi(); }
  await p;
}

function distruggi() {
  giro += 1;
  finito();
  if (win && !win.isDestroyed()) win.destroy();
  win = null;
  pronta = null;
}

const finestra = () => (win && !win.isDestroyed() ? win : null);

module.exports = { prepara, mostra, distruggi, finestra, postoDi, PAGINA, MISURA };
