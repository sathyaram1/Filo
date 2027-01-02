// Con un altro programma davanti neanche il processo principale di Filo deve passargli avanti (giro 1, rilievo 1).
import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';
import { EventEmitter } from 'node:events';
import os from 'node:os';

const { crea } = createRequire(import.meta.url)('../../../src/main/precedenza.js');
const { PRIORITY_ABOVE_NORMAL: SOPRA, PRIORITY_NORMAL: NORMALE } = os.constants.priority;
const giro = () => new Promise((r) => setImmediate(() => setImmediate(r)));

test('r1 il processo principale sale con Filo davanti e torna al normale quando si passa a un altro programma', async () => {
  const pid = new Map();
  const app = new EventEmitter();
  const wc = Object.assign(new EventEmitter(), { isDestroyed: () => false, getOSProcessId: () => 1, mainFrame: { framesInSubtree: [{ osProcessId: 1 }] } });
  const win = { webContents: wc, isDestroyed: () => false, getParentWindow: () => null };
  let fuoco = win;
  crea({
    electron: { app, BrowserWindow: { getFocusedWindow: () => fuoco }, webContents: { getAllWebContents: () => [wc] } },
    priorita: { getPriority: (p) => pid.get(p) ?? NORMALE, setPriority: (p, v) => pid.set(p, v) },
    aspetta: () => null,
  }).accendi();
  app.emit('browser-window-focus');
  await giro();
  expect(pid.get(0)).toBe(SOPRA);
  fuoco = null;
  app.emit('browser-window-blur');
  await giro();
  expect(pid.get(1)).toBe(NORMALE);
  expect(pid.get(0)).toBe(NORMALE);
});
