// Verifica #1871 giro 1 — il clic su un collegamento a un file, dato senza spostare il puntatore dopo una pausa di
// lettura (o col tasto Invio), dice l'avviso come il clic dopo uno spostamento.

import { test, expect } from '../../fixtures/electron.mjs';

const nelModello = (shell, testo) => shell.evaluate((t) => [...document.querySelectorAll('#shell-notifs > .shell-notif')]
  .filter((c) => c.dataset.closing !== '1' && c.textContent.includes(t)).length, testo);

test.beforeEach(async ({ app, shell }) => {
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoPronta);
});

const PAGINA = `<title>Intranet</title>
  <a id="l" href="file:///C:/Intranet/circolare.pdf" style="position:fixed;left:0;top:0;width:300px;height:40px;display:block">Circolare</a>`;

test('r2 dopo una pausa di lettura, il clic sul collegamento sotto il puntatore lo dice', async ({ shell, openTab, testServer }) => {
  test.setTimeout(60_000);
  const page = await openTab(testServer.html(PAGINA));
  await page.mouse.move(40, 20);
  await page.waitForTimeout(12_000);
  await page.mouse.down();
  await page.mouse.up();
  await expect.poll(() => nelModello(shell, 'File del computer chiesto da 127.0.0.1'), { timeout: 8000 }).toBe(1);
});

test('r2 dopo una pausa, Invio sul collegamento col fuoco lo dice', async ({ shell, openTab, testServer }) => {
  test.setTimeout(60_000);
  const page = await openTab(testServer.html(PAGINA));
  await page.focus('#l');
  await page.waitForTimeout(12_000);
  await page.keyboard.press('Enter');
  await expect.poll(() => nelModello(shell, 'File del computer chiesto da 127.0.0.1'), { timeout: 8000 }).toBe(1);
});
