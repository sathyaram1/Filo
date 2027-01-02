// Giro 1 (#4309): chi guarda un film non tocca il mouse da più di cinque minuti, ma c'è.
import { resolve } from 'node:path';
import { test, expect } from '../../fixtures/electron.mjs';

test('r2 con un video che suona in una scheda Filo continua a badare alla rete anche se nessuno tocca mouse e tastiera', async ({ app, openTab }) => {
  await openTab('filo://newtab/');
  const r = await app.evaluate(({ BrowserWindow }, f) => {
    globalThis.SN_SISTEMA_MAIN._perProve.inattivita('idle');
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs);
    const wc = w._filoTabs.tabs[0].view.webContents;
    wc.isCurrentlyAudible = () => true;
    try { return process.mainModule.require(f).computerVero().presente(); } finally { delete wc.isCurrentlyAudible; globalThis.SN_SISTEMA_MAIN._perProve.inattivita(); }
  }, resolve('src', 'main', 'services', 'reteMiglioreComputer.js'));
  expect(r).toBe(true);
});
