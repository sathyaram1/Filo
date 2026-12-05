// Verifica #1824 giro 4, esplorazione: il tasto destro sulla domanda di un'app e su quella di una cartella.

import { test, expect } from '../../fixtures/electron.mjs';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { cartellaInCasa } from '../../helpers/percorsi.mjs';

test.beforeEach(async ({ app, shell }) => {
  expect(shell).toBeTruthy();
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoPronta);
  await app.evaluate(({ shell: s }) => {
    globalThis.__esterni = [];
    s.openExternal = async (u) => { globalThis.__esterni.push(String(u)); };
  });
});

async function popupCon(app, testo) {
  let trovata = null;
  await expect.poll(async () => {
    for (const w of app.windows()) {
      try { if (await w.evaluate((t) => document.querySelector('button.item') && document.body.textContent.includes(t), testo)) { trovata = w; return true; } } catch (_) {}
    }
    return false;
  }, { timeout: 8000 }).toBe(true);
  return trovata;
}

test('tasto destro sulla domanda di Zoom', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(60_000);
  const barra = shell.locator('#permesso-bar');
  const ZOOM = 'zoommtg://zoom.us/join?confno=8123456789';
  const page = await openTab(testServer.html(`<title>R</title><style>body{margin:0}</style>
    <a href="${ZOOM}" style="position:fixed;left:0;top:0;width:300px;height:60px;display:block">Partecipa</a>`));
  await page.mouse.click(40, 30);
  await expect(barra.getByRole('button', { name: 'Solo questa volta', exact: true })).toBeEnabled({ timeout: 8000 });
  await barra.locator('.permesso-riga').click({ button: 'right', position: { x: 40, y: 10 } });
  const menu = await popupCon(app, 'Zoom');
  const testo = await menu.evaluate(() => document.body.innerText);
  console.log('MENU APP', JSON.stringify(testo));
  await menu.screenshot({ path: 'tests/.shots/g4-menu-app.png' });
  await shell.screenshot({ path: 'tests/.shots/g4-barra-app.png' });
  const voci = await menu.evaluate(() => [...document.querySelectorAll('button.item')].map((b) => b.getAttribute('aria-label') || b.textContent.trim()));
  console.log('VOCI APP', JSON.stringify(voci));
  const v = voci.find((x) => /solo questa volta/i.test(x));
  expect(v).toBeTruthy();
  await menu.evaluate((n) => [...document.querySelectorAll('button.item')].find((b) => (b.getAttribute('aria-label') || b.textContent.trim()) === n).click(), v);
  await expect.poll(() => app.evaluate(() => globalThis.__esterni), { timeout: 6000 }).toEqual([ZOOM]);
});

test('tasto destro sulla domanda di una cartella', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(60_000);
  const barra = shell.locator('#permesso-bar');
  const page = await openTab(testServer.html(`<title>C</title><style>body{margin:0}#zona{position:fixed;inset:0}#carica{position:fixed;top:200px;left:200px;z-index:1}</style>
    <div id="zona">qui</div><button id="carica">Carica</button><script>
    window.__esiti = []; let c = null;
    const z = document.getElementById('zona');
    z.addEventListener('dragover', (e) => e.preventDefault());
    z.addEventListener('drop', async (e) => { e.preventDefault(); c = await e.dataTransfer.items[0].getAsFileSystemHandle(); window.__esiti.push('ok'); });
    document.getElementById('carica').addEventListener('click', async () => { window.__esiti.push('r:' + await c.requestPermission({ mode: 'readwrite' })); });
  </script>`));
  const dir = join(cartellaInCasa('filo-g4m-'), 'esportazioni');
  mkdirSync(dir, { recursive: true });
  const s = await page.context().newCDPSession(page);
  const data = { items: [], files: [dir], dragOperationsMask: 1 };
  for (const type of ['dragEnter', 'dragOver', 'drop']) await s.send('Input.dispatchDragEvent', { type, x: 60, y: 60, data });
  await expect.poll(() => page.evaluate(() => window.__esiti), { timeout: 10_000 }).toEqual(['ok']);
  await page.locator('#carica').click();
  await expect(barra.getByRole('button', { name: 'Solo questa volta', exact: true })).toBeEnabled({ timeout: 8000 });
  await shell.screenshot({ path: 'tests/.shots/g4-barra-cartella.png' });
  await barra.locator('.permesso-riga').click({ button: 'right', position: { x: 40, y: 10 } });
  const menu = await popupCon(app, 'esportazioni');
  console.log('MENU CARTELLA', JSON.stringify(await menu.evaluate(() => document.body.innerText)));
  console.log('VOCI CARTELLA', JSON.stringify(await menu.evaluate(() => [...document.querySelectorAll('button.item')].map((b) => b.getAttribute('aria-label') || b.textContent.trim()))));
  await menu.evaluate(() => [...document.querySelectorAll('button.item')].find((b) => /solo questa volta/i.test(b.getAttribute('aria-label') || b.textContent)).click());
  await expect.poll(() => page.evaluate(() => window.__esiti), { timeout: 10_000 }).toEqual(['ok', 'r:granted']);
  await menu.screenshot({ path: 'tests/.shots/g4-menu-cartella.png' });
});
