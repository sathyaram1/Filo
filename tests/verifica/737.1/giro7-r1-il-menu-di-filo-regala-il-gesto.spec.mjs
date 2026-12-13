// #737.1 giro 7: ciò che l'utente fa sul menu di Filo disegnato sulla pagina non è un gesto per la pagina, né per lo
// schermo intero né per la pagina che chiede schede di continuo. Lo schermo intero lo chiude il menu nello strato sopra
// la scheda (D14, #1055): il clic sul menu non arriva alla pagina.
import { test, expect } from '../../fixtures/electron.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';

const schede = (app) => app.evaluate(({ BrowserWindow }) => {
  const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
  return tm.tabs.map((t) => { try { return t.view.webContents.getURL(); } catch (_) { return t.url || ''; } });
});
const aperteSu = async (app, u) => (await schede(app)).filter((x) => x.replace(/\?$/, '') === u).length;

test('scegliere «Copia URL» nel menu di Filo non lascia alla pagina andare a schermo intero', async ({ openTab, testServer }) => {
  const page = await testServer.openReady(openTab, `<!doctype html><body style="padding:24px"><a id="l" href="https://example.com/x">collegamento</a>
    <script>window.__fs=[];document.addEventListener('click',function(){document.documentElement.requestFullscreen().then(function(){__fs.push('si')},function(){__fs.push('no')})},true)</script></body>`);
  await page.locator('#l').click({ button: 'right', position: { x: 8, y: 8 } });
  const menu = menuDi(page);
  await expect(menu.principale).toBeVisible();
  await page.waitForTimeout(5600);
  await menu.scegli('Copia URL');
  await page.waitForTimeout(1500);
  const [fs, intero] = await page.evaluate(() => [window.__fs, !!document.fullscreenElement]);
  expect(fs, 'il clic sul menu di Filo non è della pagina').not.toContain('si');
  expect(intero).toBe(false);
});

test('raffica: una pagina che chiede di continuo non passa col clic sul menu di Filo', async ({ app, openTab, testServer }) => {
  const ad = testServer.html('<title>AD</title>');
  const page = await testServer.openReady(openTab, `<!doctype html><body style="padding:24px"><a id="l" href="https://example.com/x">collegamento</a>
    <script>var AD=${JSON.stringify(ad)};window.armata=false;setInterval(function(){if(window.armata)window.open(AD)},3)</script></body>`);
  await page.waitForTimeout(5600);
  const passate = [];
  for (let i = 0; i < 4; i++) {
    await page.locator('#l').click({ button: 'right', position: { x: 8, y: 8 } });
    const menu = menuDi(page);
    await expect(menu.principale).toBeVisible();
    // La pagina chiede di continuo solo quando il gesto del tasto destro è scaduto: col menu nello strato, una scheda
    // aperta da quel gesto passerebbe davanti e chiuderebbe il menu, che è della scheda di prima.
    await page.waitForTimeout(5600);
    await page.evaluate(() => { window.armata = true; });
    await page.waitForTimeout(300);
    const prima = await aperteSu(app, ad);
    await menu.scegli('Copia URL');
    await page.waitForTimeout(800);
    passate.push((await aperteSu(app, ad)) - prima);
    await page.evaluate(() => { window.armata = false; });
  }
  expect(passate).toEqual([0, 0, 0, 0]);
});
