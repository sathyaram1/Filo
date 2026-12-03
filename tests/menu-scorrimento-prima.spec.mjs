// #2452 — l'evento «scroll» arriva al fotogramma dopo lo scorrimento: quello di uno scorrimento finito prima del tasto
// destro non chiude il menu appena aperto, né nel documento né nello strato; uno scorrimento dopo l'apertura sì.

import { test, expect } from './fixtures/electron.mjs';
import { menuDi, paginaDelloStrato, statoDelloStrato } from './helpers/menuContestuale.mjs';

const VOCE = 'Prova #2452';
const fotogrammi = (page) => page.evaluate(() => new Promise((ok) => {
  requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(ok, 150)));
}));
const inCima = (page) => expect.poll(() => page.evaluate(() => new Promise((ok) => {
  window.scrollTo({ top: 0, behavior: 'instant' });
  setTimeout(() => ok(window.scrollY), 200);
}))).toBe(0);
// Scorre e apre nello stesso compito, come Playwright o un utente svelto che porta la voce sotto il puntatore e preme.
const SCORRI_E_APRI = `window.scrollTo({ top: 400, behavior: 'instant' });
  SN_MENU.open({ x: 300, y: 300, items: [{ type: 'item', label: ${JSON.stringify(VOCE)}, onClick() {} }] }); true`;
const SCORRI_AL_PROSSIMO_MENU = `(() => {
  const apri = SN_MENU.open;
  SN_MENU.open = (o) => { SN_MENU.open = apri; window.scrollTo({ top: 400, behavior: 'instant' }); return apri(o); };
  return true;
})()`;
// Lo scorrimento dell'utente ha un gesto davanti (#2798.1): la rotella, poi la pagina che si sposta.
const scorriDaUtente = (page) => page.evaluate(() => {
  window.dispatchEvent(new WheelEvent('wheel', { deltaY: 200 }));
  window.scrollBy({ top: 200, behavior: 'instant' });
});

test('una pagina di Filo appena scorsa: il menu aperto resta, e si chiude allo scorrimento dopo', async ({ openTab }) => {
  const page = await openTab('filo://preferences/preferences.html');
  await page.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1' && !!window.SN_MENU, null, { timeout: 10_000 });
  await inCima(page);
  await page.evaluate(SCORRI_E_APRI);
  await fotogrammi(page);
  const menu = menuDi(page);
  await expect(menu.principale).toBeVisible();
  await expect(menu.voce(VOCE).first()).toBeVisible();
  expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(100);

  // La pagina che scorre da sola, senza un gesto dell'utente, lo lascia aperto (#2798.1).
  await page.evaluate(() => window.scrollBy({ top: 200, behavior: 'instant' }));
  await fotogrammi(page);
  await expect(menu.voce(VOCE).first()).toBeVisible();

  await scorriDaUtente(page);
  await expect(menu.principale).toHaveCount(0);
});

// #2453 — il menu di «Dai un nome sensato» (scaricamenti, chat) segue la stessa regola.
test('il menu di Rinomina appena aperto su una pagina scorsa resta, e si chiude allo scorrimento dopo', async ({ openTab }) => {
  const page = await openTab('filo://downloads/downloads.html');
  await page.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1' && !!window.SN_RINOMINA_UI && !!window.SN_MENU, null, { timeout: 10_000 });
  await page.evaluate(() => {
    const alto = document.createElement('div');
    alto.style.height = '4000px';
    document.body.appendChild(alto);
  });
  await inCima(page);
  // Dentro un fotogramma l'evento dello scorrimento arriva solo al fotogramma dopo, quando il menu ascolta già.
  await page.evaluate((voce) => new Promise((ok) => requestAnimationFrame(() => {
    window.scrollTo({ top: 400, behavior: 'instant' });
    window.SN_RINOMINA_UI.menu(300, 300, [[voce, () => {}]]);
    ok();
  })), VOCE);
  await fotogrammi(page);
  // A icone come il tasto destro (#2555): il menu di Rinomina è il menu di Filo.
  const menu = menuDi(page);
  await expect(menu.voce(VOCE).first()).toBeVisible();
  expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(100);

  await scorriDaUtente(page);
  await expect(menu.principale).toHaveCount(0);
});

test.describe('nello strato', () => {
  test.use({ stratoDelMenu: true });

  test('un sito appena scorso: il menu nello strato resta, e si chiude allo scorrimento dopo', async ({ app, openTab, testServer }) => {
    await paginaDelloStrato(app);
    await expect.poll(async () => (await statoDelloStrato(app))?.pronta).toBe(true);
    const page = await testServer.openReady(openTab, '<!doctype html><body style="margin:0;height:4000px"><p>Una pagina lunga.</p></body>');
    await page.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1', null, { timeout: 8000 });
    await inCima(page);
    // Lo strato si apre solo dopo un tasto destro vero: la pagina scorre nello stesso compito in cui il menu si apre.
    await app.evaluate(({ BrowserWindow }, { url, code }) => {
      const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito)._filoTabs;
      const tab = tm.tabs.find((t) => t.view && t.view.webContents.getURL() === url);
      return tab.view.webContents.executeJavaScriptInIsolatedWorld(999, [{ code }]);
    }, { url: page.url(), code: SCORRI_AL_PROSSIMO_MENU });
    await page.mouse.click(300, 300, { button: 'right' });
    await expect.poll(async () => (await statoDelloStrato(app))?.aperto).toBe(true);
    await fotogrammi(page);
    expect((await statoDelloStrato(app)).aperto, 'lo scorrimento di prima non chiude il menu nuovo').toBe(true);
    expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(100);

    await page.evaluate(() => window.scrollBy({ top: 200, behavior: 'instant' }));
    await fotogrammi(page);
    expect((await statoDelloStrato(app)).aperto, 'la pagina che scorre da sola non chiude il menu (#2798.1)').toBe(true);

    await page.mouse.move(900, 500);
    await page.mouse.wheel(0, 200);
    await expect.poll(async () => (await statoDelloStrato(app))?.aperto).toBe(false);
  });
});
