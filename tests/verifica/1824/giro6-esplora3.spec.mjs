// Verifica #1824 giro 6: un collegamento a un'app fuori elenco, poi uno a Zoom, sulla stessa pagina.

import { test, expect } from '../../fixtures/electron.mjs';

const PAGINA = `<title>Link</title><style>body{margin:0} a{display:block;height:40px}</style>
  <a id="unk" href="pippo-app:ciao">ignoto</a>
  <a id="up" href="ZOOMMTG://zoom.us/join?confno=1">maiuscole</a>`;

test.beforeEach(async ({ app, shell }) => {
  expect(shell).toBeTruthy();
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoPronta);
  await app.evaluate(({ shell: s }) => {
    globalThis.__esterni = [];
    s.openExternal = async (u) => { globalThis.__esterni.push(String(u)); };
  });
});

test('dopo un collegamento fuori elenco la pagina risponde ancora, e Zoom in maiuscole chiede', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(60_000);
  const barra = shell.locator('#permesso-bar');
  const page = await openTab(testServer.html(PAGINA));
  const t0 = Date.now();
  await page.mouse.click(10, 20);
  console.log('CLIC unk', Date.now() - t0);
  const t1 = Date.now();
  const r = await Promise.race([page.evaluate(() => 1 + 1), new Promise((ok) => setTimeout(() => ok('BLOCCATA'), 5000))]);
  console.log('PAGINA', r, Date.now() - t1, 'barra', await barra.isVisible());
  await page.mouse.click(10, 60);
  await page.waitForTimeout(1500);
  console.log('UP barra', await barra.isVisible(), (await barra.textContent().catch(() => '')).slice(0, 100));
  await expect(barra.locator('.permesso-oggetto')).toHaveText('Zoom');
});
