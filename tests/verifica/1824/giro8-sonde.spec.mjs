// Verifica #1824 giro 8: sonde sulle strade non ancora provate (barra degli indirizzi, riquadro di un altro sito,
// pagine che cambiano indirizzo senza ricaricare, stato letto dalla pagina dopo «Solo questa volta").

import { test, expect } from '../../fixtures/electron.mjs';

test.use({ argomentiInPiu: ['--use-fake-device-for-media-stream'] });

const esterni = (app) => app.evaluate(() => globalThis.__esterni || []);
const nelModello = (shell, testo) => shell.evaluate((t) => [...document.querySelectorAll('#shell-notifs > .shell-notif')]
  .filter((c) => c.dataset.closing !== '1' && c.textContent.includes(t)).length, testo);
const attiva = (shell) => shell.evaluate(async () => (await window.filoShell.tabs.snapshot()).activeId);
const scelteDi = (shell, id) => shell.evaluate(async (i) => (await window.filoShell.tabs.permessi(i)).scelte, id);
const esitiDi = (page) => page.evaluate(() => window.__esiti || []);

const ZOOM = 'zoommtg://zoom.us/join?confno=8123456789&pwd=abc';
const PAGINA = `<title>Riunione</title><style>body{margin:0}</style>
  <a id="z" href="${ZOOM}" style="position:fixed;left:0;top:0;width:300px;height:60px;display:block">Partecipa</a>
  <a id="altra" href="/" style="position:fixed;left:0;top:100px;width:300px;height:60px;display:block">Altra</a>`;

test.beforeEach(async ({ app, shell }) => {
  expect(shell).toBeTruthy();
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoPronta);
  await app.evaluate(({ shell: s }) => {
    globalThis.__esterni = [];
    s.openExternal = async (u) => { globalThis.__esterni.push(String(u)); };
  });
});

test('barra degli indirizzi: un indirizzo di Zoom incollato non resta fermato', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(60_000);
  await openTab(testServer.html('<title>Vuota</title><p>x</p>'));
  const id = await attiva(shell);
  await shell.evaluate(({ i, u }) => window.filoShell.tabs.navigate(i, u), { i: id, u: ZOOM });
  const barra = shell.locator('#permesso-bar');
  await expect.poll(async () => (await esterni(app)).length + (await barra.isVisible() ? 1 : 0), { timeout: 8000 }).toBeGreaterThan(0);
  expect(await nelModello(shell, 'bloccato per sicurezza')).toBe(0);
});

test('riquadro di un altro sito: la domanda nomina il sito del riquadro, e il sì resta suo', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(60_000);
  const barra = shell.locator('#permesso-bar');
  const dentro = testServer.html(PAGINA, { pubblico: true });
  const page = await openTab(testServer.html(`<title>Calendario</title><style>body{margin:0}</style>
    <iframe src="${dentro}" style="position:fixed;left:0;top:0;width:400px;height:80px;border:0"></iframe>
    <a href="${ZOOM}" style="position:fixed;left:0;top:200px;width:300px;height:60px;display:block">Mio</a>`));
  await expect.poll(() => page.frames().some((f) => f.url().includes('sito-pubblico.test')), { timeout: 10_000 }).toBe(true);
  await page.waitForTimeout(500);
  await page.mouse.click(40, 30);
  await expect(barra).toBeVisible({ timeout: 8000 });
  await expect(barra).toContainText('sito-pubblico.test');
  await barra.getByRole('button', { name: 'Apri sempre', exact: true }).click();
  await expect.poll(() => esterni(app), { timeout: 6000 }).toEqual([ZOOM]);
  // Il collegamento della pagina che ospita il riquadro: il sì era del riquadro, qui si chiede.
  await page.mouse.click(40, 230);
  await expect(barra).toBeVisible({ timeout: 8000 });
  await expect(barra).toContainText('127.0.0.1');
  expect(await esterni(app)).toEqual([ZOOM]);
});

const CHIAMATA = `<title>Chiamata</title><p>chiamata</p><script>
  window.__esiti = [];
  window.chiedi = () => navigator.mediaDevices.getUserMedia({ audio: true }).then(
    (s) => { window.__esiti.push('concesso'); s.getTracks().forEach((t) => t.stop()); },
    (e) => window.__esiti.push('negato:' + e.name));
  window.chiedi();
</script>`;

test('Solo questa volta tiene sulla stessa pagina che cambia indirizzo senza ricaricarsi (come una chiamata che entra nella stanza)', async ({ shell, openTab, testServer }) => {
  test.setTimeout(60_000);
  const barra = shell.locator('#permesso-bar');
  const page = await openTab(testServer.html(CHIAMATA));
  const b = barra.getByRole('button', { name: 'Solo questa volta', exact: true });
  await expect(b).toBeEnabled({ timeout: 10_000 });
  await b.click();
  await expect.poll(() => esitiDi(page), { timeout: 10_000 }).toEqual(['concesso']);
  const stato = await page.evaluate(() => navigator.permissions.query({ name: 'microphone' }).then((s) => s.state));
  expect(stato, 'la pagina legge il permesso concesso').toBe('granted');
  await page.evaluate(() => history.pushState({}, '', '/stanza-42'));
  await page.evaluate(() => window.chiedi());
  await expect.poll(() => esitiDi(page), { timeout: 10_000 }).toEqual(['concesso', 'concesso']);
  await expect(barra).toBeHidden();
  expect(await scelteDi(shell, await attiva(shell))).toEqual([]);
});

test('Solo questa volta su Zoom: la pagina dello stesso sito aperta da un collegamento chiede di nuovo', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(60_000);
  const barra = shell.locator('#permesso-bar');
  const url = testServer.html(PAGINA);
  const page = await openTab(url);
  await page.mouse.click(40, 30);
  const b = barra.getByRole('button', { name: 'Solo questa volta', exact: true });
  await expect(b).toBeEnabled({ timeout: 8000 });
  await b.click();
  await expect.poll(() => esterni(app), { timeout: 6000 }).toEqual([ZOOM]);
  await page.evaluate((u) => { document.getElementById('altra').href = u; }, url);
  await Promise.all([page.waitForNavigation(), page.mouse.click(40, 130)]);
  await page.mouse.click(40, 30);
  await expect(barra).toBeVisible({ timeout: 8000 });
  expect(await esterni(app)).toEqual([ZOOM]);
});

test('due clic in fretta su «Partecipa»: una domanda sola, e Zoom si apre una volta', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(60_000);
  const barra = shell.locator('#permesso-bar');
  const page = await openTab(testServer.html(PAGINA));
  await page.mouse.click(40, 30);
  await page.mouse.click(40, 30);
  await expect(barra).toBeVisible({ timeout: 8000 });
  await page.waitForTimeout(500);
  await expect(barra.locator('.permesso-riga')).toHaveCount(1);
  const b = barra.getByRole('button', { name: 'Solo questa volta', exact: true });
  await expect(b).toBeEnabled();
  await b.click();
  await page.waitForTimeout(1000);
  expect((await esterni(app)).length).toBe(1);
});
