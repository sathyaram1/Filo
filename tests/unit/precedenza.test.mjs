// Su Windows la scheda in uso sta un gradino sopra il normale e ci resta mentre si scrive; chi va dietro, o Filo intero
// quando si passa a un altro programma, torna com'era: una pagina pesante non deve rallentare il resto del PC (#4469).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import os from 'node:os';
import { EventEmitter } from 'node:events';

const { crea } = createRequire(import.meta.url)('../../src/main/precedenza.js');
const { PRIORITY_ABOVE_NORMAL: SOPRA, PRIORITY_NORMAL: NORMALE, PRIORITY_LOW: DIETRO } = os.constants.priority;

function scena() {
  const pid = new Map();
  let ora = 10_000;
  const app = new EventEmitter();
  const tutte = [];
  const pagina = (n) => {
    const wc = new EventEmitter();
    Object.assign(wc, { isDestroyed: () => false, getOSProcessId: () => n, focusedFrame: { osProcessId: n }, mainFrame: { framesInSubtree: [{ osProcessId: n }] } });
    pid.set(n, NORMALE);
    tutte.push(wc);
    app.emit('web-contents-created', null, wc);
    return wc;
  };
  let fuoco = null;
  const electron = { app, BrowserWindow: { getFocusedWindow: () => fuoco }, webContents: { getAllWebContents: () => tutte } };
  const priorita = { getPriority: (p) => pid.get(p), setPriority: (p, v) => pid.set(p, v) };
  const p = crea({ electron, priorita, adesso: () => ora, aspetta: () => null });
  p.accendi();
  const win = { webContents: pagina(1), isDestroyed: () => false, getParentWindow: () => null, _filoTabs: { activeId: 'a', tabs: [
    { id: 'a', view: { webContents: pagina(2) } }, { id: 'b', view: { webContents: pagina(3) } },
  ] } };
  const giro = () => new Promise((r) => setImmediate(() => setImmediate(r)));
  return {
    pid, p, win, giro,
    wc: (i) => win._filoTabs.tabs[i].view.webContents,
    passa: (ms) => { ora += ms; },
    davanti: (w) => { fuoco = w; app.emit(w ? 'browser-window-focus' : 'browser-window-blur'); },
  };
}

test('main, finestra e scheda davanti salgono; la scheda lasciata torna al normale, o resta dove Chromium l\'ha messa', async () => {
  const s = scena();
  s.davanti(s.win);
  s.wc(0).emit('focus');
  await s.giro();
  assert.deepEqual([0, 1, 2, 3].map((p) => s.pid.get(p)), [SOPRA, SOPRA, SOPRA, NORMALE]);
  s.win._filoTabs.activeId = 'b';
  s.p.schedaDavanti();
  await s.giro();
  assert.deepEqual([1, 2, 3].map((p) => s.pid.get(p)), [SOPRA, NORMALE, SOPRA]);
  s.win._filoTabs.activeId = 'a';
  s.pid.set(3, DIETRO);
  s.p.schedaDavanti();
  await s.giro();
  assert.deepEqual([2, 3].map((p) => s.pid.get(p)), [SOPRA, DIETRO]);
});

test('se Chromium riscrive la priorità della scheda in cui si scrive, un tasto la rimette', async () => {
  const s = scena();
  s.davanti(s.win);
  await s.giro();
  s.pid.set(2, NORMALE);
  s.passa(2000);
  s.wc(0).emit('before-input-event', {}, { type: 'keyDown' });
  await s.giro();
  assert.equal(s.pid.get(2), SOPRA);
});

test('con un altro programma in primo piano le pagine di Filo non passano avanti a nessuno', async () => {
  const s = scena();
  s.davanti(s.win);
  s.wc(0).emit('focus');
  await s.giro();
  s.davanti(null);
  await s.giro();
  assert.deepEqual([1, 2, 3].map((p) => s.pid.get(p)), [NORMALE, NORMALE, NORMALE]);
});
