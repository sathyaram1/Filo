// #1871 giro 3 — un collegamento a un file che si apre in una finestra nuova, dentro un componente chiuso, lo dice anche
// a pagina scorsa e premuto con Invio, non solo cliccato col puntatore in cima alla pagina.

import { test, expect } from '../../fixtures/electron.mjs';

const nelModello = (shell, testo) => shell.evaluate((t) => [...document.querySelectorAll('#shell-notifs > .shell-notif')]
  .filter((c) => c.dataset.closing !== '1' && c.textContent.includes(t)).length, testo);
const clic = async (page, x, y) => {
  await page.mouse.move(x, y);
  await page.waitForTimeout(200);
  await page.mouse.click(x, y);
};
const AVVISO = 'File del computer chiesto da 127.0.0.1';
const COLLEGAMENTO = '<a id="l" target="_blank" href="file:///C:/Intranet/circolare.pdf" style="display:block;width:300px;height:40px">Circolare</a>';

test.beforeEach(async ({ app, shell }) => {
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoPronta);
});

test('r1 pagina scorsa: il collegamento nel componente chiuso, cliccato, lo dice', async ({ shell, openTab, testServer }) => {
  const page = await openTab(testServer.html(`<title>Circolari</title><div style="height:1500px"></div><div id="h"></div><div style="height:1500px"></div>
    <script>document.getElementById('h').attachShadow({ mode: 'closed' }).innerHTML = ${JSON.stringify(COLLEGAMENTO)};</script>`));
  await page.waitForTimeout(500);
  await page.mouse.move(100, 100);
  await page.mouse.wheel(0, 1400);
  await page.waitForTimeout(600);
  const y = await page.evaluate(() => document.getElementById('h').getBoundingClientRect().top + 20);
  await clic(page, 40, y);
  await expect.poll(() => nelModello(shell, AVVISO), { timeout: 8000 }).toBe(1);
});

test('r1 il collegamento nel componente chiuso premuto con Invio lo dice', async ({ shell, openTab, testServer }) => {
  const page = await openTab(testServer.html(`<title>Circolari</title><input id="q"><div id="h"></div>
    <script>
      var r = document.getElementById('h').attachShadow({ mode: 'closed' });
      r.innerHTML = ${JSON.stringify(COLLEGAMENTO)};
      window.__fuoco = function () { r.getElementById('l').focus(); };
    </script>`));
  await page.waitForTimeout(500);
  await clic(page, 20, 10);
  await page.keyboard.type('ab');
  await page.evaluate(() => window.__fuoco());
  await page.keyboard.press('Enter');
  await expect.poll(() => nelModello(shell, AVVISO), { timeout: 8000 }).toBe(1);
});
