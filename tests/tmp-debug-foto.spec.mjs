import { test, expect } from './fixtures/electron.mjs';
import { menuDi } from './helpers/menuContestuale.mjs';

test('debug', async ({ app, openTab, testServer }) => {
  test.setTimeout(60_000);
  const png = await app.evaluate(({ nativeImage }) => {
    const w = 30; const h = 20;
    const buf = Buffer.alloc(w * h * 4, 200);
    return nativeImage.createFromBitmap(buf, { width: w, height: h }).toPNG().toString('base64');
  });
  const src = testServer.asset(Buffer.from(png, 'base64'), 'image/png');
  const sito = await testServer.openReady(openTab, `<title>Gita</title><img id="f" src="${src}" alt="Gita" width="300" height="200">`);
  sito.on('console', (m) => console.log('SITO', m.type(), m.text()));
  await app.evaluate(({ BrowserWindow }) => {
    globalThis.__fotoLog = [];
    const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
    const vera = tm.openTab.bind(tm);
    tm.openTab = (url, o) => { globalThis.__fotoLog.push(['open', String(url)]); return vera(url, o); };
  });
  await sito.waitForFunction(() => document.getElementById('f').complete);
  await sito.locator('#f').click({ button: 'right' });
  const menu = menuDi(sito);
  console.log('VOCI', JSON.stringify(await menu.locator('.sn-menu-row-btn').evaluateAll((b) => b.map((x) => x.getAttribute('data-sn-verbo') + ':' + (x.getAttribute('aria-label') || x.textContent))).catch((e) => String(e))));
  await menu.scegli('Modifica la foto');
  await new Promise((r) => setTimeout(r, 4000));
  console.log('LOG', JSON.stringify(await app.evaluate(() => globalThis.__fotoLog)));
  console.log('TOAST', await sito.evaluate(() => [...document.querySelectorAll('*')].filter((e) => e.shadowRoot).map((e) => e.shadowRoot.textContent.slice(0, 300)).join(' | ')));
  expect(1).toBe(1);
});
