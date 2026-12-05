// Verifica #1824 giro 2: un collegamento a Zoom che apre Filo stesso (barra degli indirizzi, scheda nuova) e quello
// cliccato nel riquadro di un altro sito.

import { test, expect } from '../../fixtures/electron.mjs';

const ZOOM = 'zoommtg://zoom.us/join?confno=8123456789&pwd=abc';
const LINK = `<title>Riunione</title><style>body{margin:0}</style>
  <a id="z" href="${ZOOM}" style="position:fixed;left:0;top:0;width:300px;height:60px;display:block">Partecipa</a>`;
const esterni = (app) => app.evaluate(() => globalThis.__esterni || []);
const nelModello = (shell, testo) => shell.evaluate((t) => [...document.querySelectorAll('#shell-notifs > .shell-notif')]
  .filter((c) => c.dataset.closing !== '1' && c.textContent.includes(t)).length, testo);

test.beforeEach(async ({ app, shell }) => {
  expect(shell).toBeTruthy();
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoPronta);
  await app.evaluate(({ shell: s }) => {
    globalThis.__esterni = [];
    s.openExternal = async (u) => { globalThis.__esterni.push(String(u)); };
  });
});

// Zoom si apre o Filo chiede di aprirlo: in nessun caso il solo «bloccato per sicurezza».
async function zoomHaLaSuaStrada(app, shell) {
  await expect.poll(async () => (await shell.locator('#permesso-bar').isVisible()) || (await esterni(app)).length > 0,
    { timeout: 6000 }).toBe(true);
  expect(await nelModello(shell, 'bloccato per sicurezza')).toBe(0);
}

test('r1 un indirizzo di Zoom scritto nella barra degli indirizzi non resta fermato col solo avviso', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(60_000);
  await openTab(testServer.html(LINK));
  const id = await shell.evaluate(async () => (await window.filoShell.tabs.snapshot()).activeId);
  await shell.evaluate(async ({ i, u }) => { await window.filoShell.tabs.navigate(i, u); }, { i: id, u: ZOOM });
  await zoomHaLaSuaStrada(app, shell);
});

test('r1 un indirizzo di Zoom che Filo apre in una scheda nuova (chat, home, trascinamento) non resta fermato col solo avviso', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(60_000);
  await openTab(testServer.html(LINK));
  await app.evaluate(({ BrowserWindow }, u) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.openTab(u), ZOOM);
  await zoomHaLaSuaStrada(app, shell);
});

test('r2 il «Partecipa» nel riquadro di un altro sito chiede col nome di quel sito, e il sì non va al sito che lo ospita', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(60_000);
  const barra = shell.locator('#permesso-bar');
  const dentro = testServer.html(LINK, { pubblico: true });
  const page = await openTab(testServer.html(`<title>Ospite</title><style>body{margin:0}</style>
    <iframe src="${dentro}" style="position:fixed;left:0;top:0;width:400px;height:200px;border:0"></iframe>`));
  await expect.poll(() => page.frames().some((f) => f.url().includes('sito-pubblico.test')), { timeout: 10_000 }).toBe(true);
  await page.waitForTimeout(500);
  await page.mouse.click(40, 30);
  await expect(barra).toBeVisible({ timeout: 8000 });
  await expect(barra.locator('.permesso-chi')).toContainText('sito-pubblico.test');
  await barra.getByRole('button', { name: 'Apri sempre', exact: true }).click();
  await expect.poll(() => esterni(app), { timeout: 6000 }).toEqual([ZOOM]);
  const righe = await app.evaluate(() => {
    const rq = process.mainModule.require;
    return rq(rq('node:path').join(process.cwd(), 'src/main/services/permessiPagine.js')).righeRicordate();
  });
  expect(righe.some((r) => r.startsWith('127.0.0.1')), 'il sì non è del sito che ospita il riquadro').toBe(false);
});
