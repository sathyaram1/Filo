// Verifica #2347 giro 1, rilievo 3: una foto aperta da sola in una scheda (l'indirizzo di un'immagine) ha anche lei gli
// strumenti sul bordo destro: il tasto del pannello, che passa dalla stessa porta del bordo, li apre.

import { test, expect } from '../../fixtures/electron.mjs';

async function premi(app, key, modifiers = []) {
  await app.evaluate(({ BrowserWindow }, { key, modifiers }) => {
    const win = BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito);
    const t = win._filoTabs.tabs.find((x) => x.id === win._filoTabs.activeId);
    const wc = t.view.webContents;
    wc.focus();
    wc.sendInputEvent({ type: 'keyDown', keyCode: key, modifiers });
    wc.sendInputEvent({ type: 'keyUp', keyCode: key, modifiers });
  }, { key, modifiers });
}

test('r3 una foto aperta col suo indirizzo: Ctrl+\\ mostra gli strumenti della foto nella scheda davanti', async ({ app, openTab, testServer }) => {
  test.setTimeout(120_000);
  const png = await app.evaluate(({ nativeImage }) => {
    const w = 300; const h = 200; const buf = Buffer.alloc(w * h * 4);
    for (let i = 0; i < w * h; i++) { buf[i * 4] = 200; buf[i * 4 + 1] = 90; buf[i * 4 + 2] = 40; buf[i * 4 + 3] = 255; }
    return nativeImage.createFromBitmap(buf, { width: w, height: h }).toPNG().toString('base64');
  });
  const p = await openTab(testServer.asset(Buffer.from(png, 'base64'), 'image/png'));
  await p.waitForLoadState('load');
  await p.waitForTimeout(500);
  await premi(app, '\\', ['control']);
  const strumenti = () => app.evaluate(async ({ BrowserWindow }) => {
    const win = BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito);
    const t = win._filoTabs.tabs.find((x) => x.id === win._filoTabs.activeId);
    return t.view.webContents.executeJavaScript(`(() => {
      const b = document.querySelector('.pd-pannello button[aria-label="Ruota a destra"]');
      return !!(b && b.getBoundingClientRect().width > 0 && document.documentElement.classList.contains('pd-aperto'));
    })()`).catch(() => false);
  });
  await expect.poll(strumenti, { timeout: 10_000 }).toBe(true);
});
