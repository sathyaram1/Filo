// #2556 punto 4: la combinazione agisce sull'elemento sotto il puntatore vero. Un riquadro incorporato che si fabbrica un
// movimento del mouse non se la prende: l'utente è sul collegamento della pagina intorno.
import { test, expect } from '../../fixtures/electron.mjs';

const SITO = `<!doctype html><html><head><title>Prova</title></head><body style="margin:0;padding:40px">
  <p><a id="vai" href="https://esempio.it/uno">un collegamento</a></p>
  <iframe id="dentro" width="320" height="120" srcdoc="<body style='margin:20px'><a id='la' href='https://esempio.it/dentro'>nel riquadro</a></body>"></iframe></body></html>`;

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
  // Un clic nel vuoto del riquadro lo sveglia; col puntatore dentro la combinazione è sua, ed è giusto.
  await dentro.locator('html').click({ position: { x: 5, y: 5 } });
  await dentro.locator('#la').hover();
  await premi();
  await expect.poll(appunti).toBe('https://esempio.it/dentro');
  await page.locator('#vai').hover();
  await premi();
  await expect.poll(appunti, 'senza il finto movimento').toBe('https://esempio.it/uno');
  await app.evaluate(({ clipboard }) => clipboard.writeText('x'));
  await dentro.locator('#la').evaluate((a) => {
    const b = a.getBoundingClientRect();
    for (const t of ['mouseout', 'mousemove']) a.dispatchEvent(new MouseEvent(t, { bubbles: true, composed: true, clientX: b.left + 5, clientY: b.top + 5 }));
  });
  await page.waitForTimeout(400);
  // Anche muovendo ancora il puntatore vero sulla pagina.
  const b = await page.locator('#vai').boundingBox();
  await page.mouse.move(b.x + 12, b.y + 8, { steps: 4 });
  await premi();
  await expect.poll(appunti, 'la combinazione ha fatto qualcosa').not.toBe('x');
  expect(await appunti(), 'il puntatore vero è sul collegamento della pagina').toBe('https://esempio.it/uno');
});
