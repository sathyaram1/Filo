// #2556 punto 4: la combinazione agisce sull'elemento sotto il puntatore vero. Un riquadro incorporato che si fabbrica un
// movimento del mouse non se la prende: l'utente è sul collegamento della pagina intorno.
import { test, expect } from '../../fixtures/electron.mjs';

const DENTRO = `<body style='margin:20px'><a id='la' href='https://esempio.it/dentro'>nel riquadro</a><script>
  addEventListener('message', () => { document.documentElement.dataset.finti = 'si'; const a = document.getElementById('la'); const b = a.getBoundingClientRect();
    for (const t of ['mouseout', 'mousemove']) a.dispatchEvent(new MouseEvent(t, { bubbles: true, composed: true, clientX: b.left + 5, clientY: b.top + 5 })); });
</script></body>`;
const SITO = `<!doctype html><html><head><title>Prova</title></head><body style="margin:0;padding:40px">
  <p><a id="vai" href="https://esempio.it/uno">un collegamento</a></p>
  <iframe id="dentro" width="320" height="120" srcdoc="${DENTRO.replace(/"/g, '&quot;')}"></iframe></body></html>`;

test('r4 un riquadro che finge il mouse non si prende la combinazione premuta sulla pagina', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, SITO);
  await app.evaluate(async () => { await globalThis.__filoHandlers.applySettingsUpdate({ combinazioni: { share: 'Alt+K' } }, { scelta: true }); });
  const premi = () => app.evaluate(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
    const wc = w._filoTabs.tabs.find((t) => t.id === w._filoTabs.activeId).view.webContents;
    wc.focus();
    for (const type of ['keyDown', 'keyUp']) wc.sendInputEvent({ type, keyCode: 'K', modifiers: ['alt'] });
  });
  const appunti = () => app.evaluate(({ clipboard }) => clipboard.readText());
  const dentro = page.frameLocator('#dentro');
  // Il riquadro è sveglio: la combinazione dentro di lui funziona, ed è giusto.
  await dentro.locator('body').click({ position: { x: 5, y: 5 } });
  await dentro.locator('#la').hover();
  await premi();
  await expect.poll(appunti).toBe('https://esempio.it/dentro');
  await page.locator('#vai').hover();
  await premi();
  await expect.poll(appunti, 'senza il finto movimento').toBe('https://esempio.it/uno');
  await app.evaluate(({ clipboard }) => clipboard.writeText('x'));
  for (const f of page.frames()) console.log('riquadro', f.url(), (await Promise.race([f.content(), new Promise((r) => setTimeout(() => r('non risponde'), 3000))])).slice(0, 300));
  console.log(await page.locator('#dentro').evaluate((n) => n.outerHTML.slice(0, 200)));
  await dentro.locator('#la').evaluate((a) => {
    const b = a.getBoundingClientRect();
    for (const t of ['mouseout', 'mousemove']) a.dispatchEvent(new MouseEvent(t, { bubbles: true, composed: true, clientX: b.left + 5, clientY: b.top + 5 }));
  });
  await page.waitForTimeout(400);
  console.log('finti visti', await dentro.locator('html').evaluate((h) => h.dataset.finti), await app.evaluate(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
    const wc = w._filoTabs.tabs.find((t) => t.id === w._filoTabs.activeId).view.webContents;
    const rq = process.getBuiltinModule('node:module').createRequire(`${process.cwd()}/x.js`);
    const s = rq(`${process.cwd()}/src/main/combinazioni.js`)._perProve.stato(wc);
    return JSON.stringify({ dentro: s.dentro, main: s.frame === wc.mainFrame, url: s.frame && s.frame.url });
  }));
  // Anche muovendo ancora il puntatore vero sulla pagina.
  const b = await page.locator('#vai').boundingBox();
  await page.mouse.move(b.x + 12, b.y + 8, { steps: 4 });
  await premi();
  await expect.poll(appunti, 'il puntatore vero è sul collegamento della pagina').not.toBe('x');
  expect(await appunti()).toBe('https://esempio.it/uno');
});
