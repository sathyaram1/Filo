// Verifica di #1715, giro 3, rilievo 1: la risposta sull'Esc di una pagina riscritta la accetta da qualunque riquadro.

import { test, expect } from '../../fixtures/electron.mjs';

const pausa = (ms) => new Promise((r) => setTimeout(r, ms));
const CONTA = "window.addEventListener('keydown', (e) => { if (e.key === 'Escape') { window.__esc = (window.__esc||0)+1; e.stopImmediatePropagation(); e.preventDefault(); } }, true);";

test('r1 la risposta sull\'Esc della pagina la può dare solo la pagina, non un riquadro di un altro sito', async ({ app, openTab, testServer }) => {
  const dentro = testServer.html('<!doctype html><body>riquadro</body>', { pubblico: true });
  const page = await openTab(testServer.html(`<!doctype html><html><body><p>prima</p><script>
    setTimeout(() => {
      document.open();
      document.write('<!doctype html><html><body style="margin:0;height:1200px"><p id="t">parola dentro una frase riscritta</p><iframe id="r" src="${dentro}"></iframe></body></html>');
      document.close();
      ${CONTA}
    }, 300);
  </script></body></html>`));
  await page.waitForFunction(() => !!document.getElementById('t'), null, { timeout: 8000 });
  await expect.poll(() => page.frames().length, { timeout: 8000 }).toBeGreaterThan(1);
  await pausa(800);
  const esito = await app.evaluate(({ BrowserWindow, ipcMain }) => {
    const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito)._filoTabs;
    const wc = tm.tabs.find((x) => x.id === tm.activeId).view.webContents;
    const riquadro = wc.mainFrame.frames.find((f) => f !== wc.mainFrame);
    if (!riquadro) return 'nessun riquadro';
    const proto = Object.getPrototypeOf(wc.mainFrame);
    const vero = proto.send;
    globalThis.__falsa = 'no';
    proto.send = function (canale, ...args) {
      if (canale === 'filo:esc-dal-main') {
        proto.send = vero;
        // Il riquadro dell'altro sito (un suo renderer compromesso) risponde per primo, a nome della pagina.
        process.nextTick(() => ipcMain.emit('filo:esc-usato', { sender: wc, senderFrame: riquadro }, args[0], true));
        globalThis.__falsa = 'si';
      }
      return vero.call(this, canale, ...args);
    };
    wc.focus();
    wc.sendInputEvent({ type: 'keyDown', keyCode: 'Escape' });
    wc.sendInputEvent({ type: 'keyUp', keyCode: 'Escape' });
    return 'ok';
  });
  expect(esito).toBe('ok');
  await pausa(1000);
  expect(await page.evaluate(() => window.__esc || 0), 'l\'Esc arriva alla pagina: nessun pezzo di Filo era aperto').toBe(1);
});
