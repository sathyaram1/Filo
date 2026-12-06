// #482.1 (decisione owner D-22) — un collegamento a un'app dell'elenco (Zoom, Teams…) cliccato su una pagina chiede
// «<sito> vuole aprire Zoom» nella striscia dei permessi, e al sì Filo lo dà al sistema. I gestori di sistema usati negli
// attacchi restano fermati con l'avviso; la pagina che lancia l'app da sola resta muta. Regole: src/shared/appEsterne.js.

import { test, expect } from './fixtures/electron.mjs';

const esterni = (app) => app.evaluate(() => globalThis.__esterni || []);
const intercettaEsterni = (app) => app.evaluate(({ shell }) => {
  globalThis.__esterni = [];
  shell.openExternal = async (u) => { globalThis.__esterni.push(String(u)); };
});
const nelModello = (shell, testo) => shell.evaluate((t) => [...document.querySelectorAll('#shell-notifs > .shell-notif')]
  .filter((c) => c.dataset.closing !== '1' && c.textContent.includes(t)).length, testo);

const ZOOM = 'zoommtg://zoom.us/join?confno=8123456789&pwd=abc';
const PAGINA = `<title>Riunione</title><style>body{margin:0}</style>
  <a id="z" href="${ZOOM}" style="position:fixed;left:0;top:0;width:300px;height:60px;display:block">Partecipa</a>
  <a id="s" href="SEARCH-MS:query=fattura" style="position:fixed;left:0;top:100px;width:300px;height:60px;display:block">Cerca</a>`;

test.beforeEach(async ({ app, shell }) => {
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoPronta);
  await intercettaEsterni(app);
  expect(shell).toBeTruthy();
});

test('un clic su «Partecipa» a Zoom chiede col nome dell\'app; Solo questa volta lo apre e vale per la pagina, Non aprire no', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(60_000);
  const barra = shell.locator('#permesso-bar');
  const page = await openTab(testServer.html(PAGINA));
  await page.mouse.click(40, 30);
  await expect(barra).toBeVisible({ timeout: 8000 });
  await expect(barra.locator('.permesso-cosa')).toHaveText('vuole aprire');
  await expect(barra.locator('.permesso-oggetto')).toHaveText('Zoom');
  await expect(barra).toContainText('127.0.0.1');
  const unaVolta = barra.getByRole('button', { name: 'Solo questa volta', exact: true });
  await expect(barra.getByRole('button', { name: 'Apri sempre', exact: true })).toBeVisible();
  await expect(barra.getByRole('button', { name: 'Non aprire', exact: true })).toBeVisible();
  expect(await esterni(app), 'niente si apre prima della risposta').toEqual([]);
  await shell.screenshot({ path: 'tests/.shots/app-esterne-domanda.png' });
  await expect(unaVolta).toBeEnabled();
  await unaVolta.click();
  await expect.poll(() => esterni(app), { timeout: 6000 }).toEqual([ZOOM]);
  await expect(barra).toBeHidden();

  // La stessa pagina: il sì di questa volta vale ancora.
  await page.mouse.click(40, 30);
  await expect.poll(() => esterni(app), { timeout: 6000 }).toEqual([ZOOM, ZOOM]);
  await expect(barra).toBeHidden();

  // Ricaricata, la pagina chiede di nuovo; Non aprire non apre, e il no ricordato lo dice al clic dopo.
  await page.reload();
  await page.mouse.click(40, 30);
  await expect(barra).toBeVisible({ timeout: 8000 });
  await barra.getByRole('button', { name: 'Non aprire', exact: true }).click();
  await expect(barra).toBeHidden();
  await page.mouse.click(40, 30);
  await expect.poll(() => nelModello(shell, 'Hai scelto di non aprire Zoom'), { timeout: 6000 }).toBe(1);
  await expect(barra).toBeHidden();
  expect(await esterni(app)).toEqual([ZOOM, ZOOM]);
});

test('Apri sempre: Zoom si apre e da quel sito non si chiede più', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(60_000);
  const barra = shell.locator('#permesso-bar');
  const page = await openTab(testServer.html(PAGINA));
  await page.mouse.click(40, 30);
  const sempre = barra.getByRole('button', { name: 'Apri sempre', exact: true });
  await expect(sempre).toBeEnabled({ timeout: 8000 });
  await sempre.click();
  await expect.poll(() => esterni(app), { timeout: 6000 }).toEqual([ZOOM]);
  await page.reload();
  await page.mouse.click(40, 30);
  await expect.poll(() => esterni(app), { timeout: 6000 }).toEqual([ZOOM, ZOOM]);
  await expect(barra).toBeHidden();
});

// Mac e Linux senza l'app rifiutano l'indirizzo in silenzio: chi ha detto sì lo viene a sapere, anche dalla scelta ricordata.
test('Zoom non installato: dopo il sì Filo dice che non si è aperto, invece di restare muto', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(60_000);
  await app.evaluate(({ shell: s }) => {
    s.openExternal = async (u) => { globalThis.__esterni.push(String(u)); throw new Error('No application in the Launch Services database matches the input criteria.'); };
  });
  const barra = shell.locator('#permesso-bar');
  const page = await openTab(testServer.html(PAGINA));
  await page.mouse.click(40, 30);
  const sempre = barra.getByRole('button', { name: 'Apri sempre', exact: true });
  await expect(sempre).toBeEnabled({ timeout: 8000 });
  await sempre.click();
  await expect.poll(() => esterni(app), { timeout: 6000 }).toEqual([ZOOM]);
  await expect.poll(() => nelModello(shell, 'Zoom non si è aperto'), { timeout: 6000 }).toBe(1);
  await page.reload();
  await page.mouse.click(40, 30);
  await expect.poll(() => esterni(app), { timeout: 6000 }).toEqual([ZOOM, ZOOM]);
  await expect.poll(() => nelModello(shell, 'Zoom non si è aperto'), { timeout: 6000 }).toBe(1);
});

test('un gestore di sistema travestito (SEARCH-MS:) resta fermato con l\'avviso, senza domanda e senza aprire niente', async ({ app, shell, openTab, testServer }) => {
  const page = await openTab(testServer.html(PAGINA));
  await page.mouse.click(40, 130);
  await expect.poll(() => nelModello(shell, 'Indirizzo «search-ms:» bloccato per sicurezza'), { timeout: 6000 }).toBe(1);
  await expect(shell.locator('#permesso-bar')).toBeHidden();
  expect(await esterni(app)).toEqual([]);
});

test('la pagina che lancia Zoom da sola, senza un clic, non fa domande e non apre niente', async ({ app, shell, openTab, testServer }) => {
  const page = await openTab(testServer.html(`<title>Sola</title><p>x</p>
    <script>setTimeout(function () { location.href = ${JSON.stringify(ZOOM)}; }, 300);</script>`));
  await page.waitForTimeout(1800);
  await expect(shell.locator('#permesso-bar')).toBeHidden();
  expect(await esterni(app)).toEqual([]);
  expect(await nelModello(shell, 'zoommtg')).toBe(0);
});

test('un «Partecipa» dentro il riquadro di un altro sito (il widget di un calendario) chiede, e al sì apre Zoom', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(60_000);
  const barra = shell.locator('#permesso-bar');
  const dentro = testServer.html(PAGINA, { pubblico: true });
  const page = await openTab(testServer.html(`<title>Calendario</title><style>body{margin:0}</style>
    <iframe src="${dentro}" style="position:fixed;left:0;top:0;width:400px;height:200px;border:0"></iframe>`));
  await expect.poll(() => page.frames().some((f) => f.url().includes('sito-pubblico.test')), { timeout: 10_000 }).toBe(true);
  await page.waitForTimeout(500);
  await page.mouse.click(40, 30);
  await expect(barra).toBeVisible({ timeout: 8000 });
  await expect(barra.locator('.permesso-oggetto')).toHaveText('Zoom');
  const unaVolta = barra.getByRole('button', { name: 'Solo questa volta', exact: true });
  await expect(unaVolta).toBeEnabled();
  await unaVolta.click();
  await expect.poll(() => esterni(app), { timeout: 6000 }).toEqual([ZOOM]);
});

test('«Apri il collegamento» dal menu su un «Partecipa» chiede come il clic, invece di fermarlo', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(60_000);
  const barra = shell.locator('#permesso-bar');
  const page = await openTab(testServer.html(PAGINA));
  // Il menu di riserva e quello di Filo aprono il collegamento per conto della pagina, con il clic dell'utente.
  await app.evaluate(({ BrowserWindow }, { url, da }) => {
    const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
    const tab = tm.tabs.find((t) => t.view && t.view.webContents.getURL() === da);
    tm.apriDaCollegamento(url, { daScheda: tab, fromUrl: da, gesto: true });
  }, { url: ZOOM, da: page.url() });
  await expect(barra).toBeVisible({ timeout: 8000 });
  await expect(barra.locator('.permesso-oggetto')).toHaveText('Zoom');
  expect(await nelModello(shell, 'bloccato per sicurezza')).toBe(0);
  await barra.getByRole('button', { name: 'Non aprire', exact: true }).click();
  await expect(barra).toBeHidden();
  expect(await esterni(app)).toEqual([]);
});
