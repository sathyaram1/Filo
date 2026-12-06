// #1871 giro 5 — un collegamento a un file in una finestra nuova, dentro un componente chiuso, più in basso nella pagina
// o scelto con la tastiera: l'avviso deve arrivare anche dopo il riallineamento con main (cancello dei canali dei siti).

import { test, expect } from '../../fixtures/electron.mjs';

const carta = async (avvisi, testo) => (await avvisi()).locator('.shell-notif.show', { hasText: testo });

test.beforeEach(async ({ app, shell }) => {
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoPronta);
});

const PAGINA = `<title>Intranet</title><div style="height:2000px"></div><div id="h"></div><div style="height:2000px"></div>
  <script>
    var r = document.getElementById('h').attachShadow({ mode: 'closed' });
    r.innerHTML = '<a id="l" target="_blank" href="file:///C:/Intranet/circolare.pdf" style="display:block;width:300px;height:40px">Circolare</a>';
    window.__link = r.getElementById('l');
  </script>`;

test('r1 scorsa la pagina, il collegamento a un file in un componente chiuso, cliccato, lo dice', async ({ openTab, testServer, avvisi }) => {
  const page = await openTab(testServer.html(PAGINA));
  await page.waitForTimeout(500);
  await page.evaluate(() => window.__link.scrollIntoView({ block: 'center' }));
  await page.waitForTimeout(300);
  const box = await page.evaluate(() => { const b = window.__link.getBoundingClientRect(); return { x: b.left + 40, y: b.top + 20 }; });
  await page.mouse.move(box.x, box.y);
  await page.waitForTimeout(200);
  await page.mouse.click(box.x, box.y);
  await expect(await carta(avvisi, 'File del computer chiesto da 127.0.0.1')).toBeVisible({ timeout: 8000 });
});

test('r1 scelto con la tastiera, il collegamento a un file in un componente chiuso lo dice', async ({ openTab, testServer, avvisi }) => {
  const page = await openTab(testServer.html(PAGINA));
  await page.waitForTimeout(500);
  await page.evaluate(() => window.__link.focus());
  await page.waitForTimeout(200);
  await page.keyboard.press('Enter');
  await expect(await carta(avvisi, 'File del computer chiesto da 127.0.0.1')).toBeVisible({ timeout: 8000 });
});
