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

test('Zoom: il tasto destro sulla domanda ha il suo riquadro, e «Apri sempre» si vede e si toglie in Sicurezza', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(60_000);
  const barra = shell.locator('#permesso-bar');
  const page = await openTab(testServer.html(PAGINA));
  await page.mouse.click(40, 30);
  await expect(barra.getByRole('button', { name: 'Apri sempre', exact: true })).toBeEnabled({ timeout: 8000 });
  await shell.screenshot({ path: 'tests/.shots/giro8-zoom-striscia.png' });
  await barra.locator('.permesso-riga').click({ button: 'right', position: { x: 40, y: 10 } });
  let menu = null;
  await expect.poll(async () => {
    for (const w of app.windows()) {
      try { if (await w.evaluate(() => /questa volta/i.test(document.body.textContent) && document.querySelectorAll('button.item').length > 0)) { menu = w; return true; } } catch (_) {}
    }
    return false;
  }, { timeout: 8000 }).toBe(true);
  const testo = await menu.evaluate(() => document.body.innerText);
  console.log('MENU ZOOM:', JSON.stringify(testo));
  await menu.screenshot({ path: 'tests/.shots/giro8-zoom-menu.png' });
  await menu.keyboard.press('Escape').catch(() => {});
  await barra.getByRole('button', { name: 'Apri sempre', exact: true }).click();
  await expect.poll(() => esterni(app), { timeout: 6000 }).toEqual([ZOOM]);
  await openTab('filo://security/security.html');
  let sic = null;
  await expect.poll(() => { sic = app.windows().find((w) => w.url().startsWith('filo://security/security.html')); return Boolean(sic); }, { timeout: 10_000 }).toBe(true);
  const riga = sic.locator('#sec-perm-list li', { hasText: 'Zoom' });
  await expect(riga).toHaveCount(1, { timeout: 10_000 });
  console.log('RIGA SICUREZZA:', JSON.stringify(await riga.innerText()));
  await sic.screenshot({ path: 'tests/.shots/giro8-zoom-sicurezza.png' });
});

// Dopo il sì la pagina resta senza gesto: lanciare Zoom da sola, a raffica, non lo apre.
for (const risposta of ['Apri sempre', 'Solo questa volta']) {
  test(`dopo ${risposta} la pagina che rilancia Zoom da sola, senza clic, non lo apre`, async ({ app, shell, openTab, testServer }) => {
    test.setTimeout(60_000);
    const barra = shell.locator('#permesso-bar');
    const page = await openTab(testServer.html(PAGINA + `<script>window.lancia = () => { location.href = ${JSON.stringify(ZOOM)}; };</script>`));
    await page.mouse.click(40, 30);
    const b = barra.getByRole('button', { name: risposta, exact: true });
    await expect(b).toBeEnabled({ timeout: 8000 });
    await b.click();
    await expect.poll(() => esterni(app), { timeout: 6000 }).toEqual([ZOOM]);
    await page.waitForTimeout(6000);
    await page.evaluate(() => window.lancia());
    await page.waitForTimeout(800);
    await page.evaluate(() => window.lancia());
    await page.waitForTimeout(1500);
    expect(await esterni(app)).toEqual([ZOOM]);
  });
}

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
