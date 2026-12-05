// Verifica #1824 giro 1: il tasto destro sulla domanda, la domanda di un'app chiesta da un riquadro di un altro sito,
// la chat che toglie la scelta su un'app.

import { test, expect } from '../../fixtures/electron.mjs';

test.use({ argomentiInPiu: ['--use-fake-device-for-media-stream'] });

const MICROFONO = `<title>Chiamata</title><p>chiamata</p><script>
  window.__esiti = [];
  navigator.mediaDevices.getUserMedia({ audio: true }).then(
    (s) => { window.__esiti.push('concesso'); s.getTracks().forEach((t) => t.stop()); },
    (e) => window.__esiti.push('negato:' + e.name));
</script>`;
const ZOOM = 'zoommtg://zoom.us/join?confno=8123456789&pwd=abc';
const LINK = `<title>Riunione</title><style>body{margin:0}</style>
  <a id="z" href="${ZOOM}" style="position:fixed;left:0;top:0;width:300px;height:60px;display:block">Partecipa</a>`;

const esitiDi = (page) => page.evaluate(() => window.__esiti || []);
const esterni = (app) => app.evaluate(() => globalThis.__esterni || []);

test.beforeEach(async ({ app, shell }) => {
  expect(shell).toBeTruthy();
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoPronta);
  await app.evaluate(({ shell: s }) => {
    globalThis.__esterni = [];
    s.openExternal = async (u) => { globalThis.__esterni.push(String(u)); };
  });
});

async function popupCon(app, testo) {
  const fine = Date.now() + 8000;
  while (Date.now() < fine) {
    for (const w of app.windows()) {
      try { if (await w.evaluate((t) => document.body.textContent.includes(t), testo)) return w; } catch (_) {}
    }
  }
  throw new Error(`nessun menu con «${testo}»`);
}

test('r1 la voce «Consenti solo questa volta» del tasto destro non concede mentre i pulsanti della striscia non sono ancora armati', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(60_000);
  const barra = shell.locator('#permesso-bar');
  const page = await openTab(testServer.html(MICROFONO));
  await expect(barra).toBeVisible({ timeout: 10_000 });
  await barra.locator('.permesso-riga').click({ button: 'right', position: { x: 40, y: 10 } });
  const menu = await popupCon(app, 'Il microfono serve per');
  // Un clic sulla striscia (una raffica) spegne di nuovo i sì: «Solo questa volta» resta spento per ARMA_MS.
  const spento = await shell.evaluate(() => {
    const b = document.getElementById('permesso-bar');
    b.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    return b.querySelector('.permesso-una-volta').disabled;
  });
  expect(spento, 'il pulsante «Solo questa volta» è spento in questo istante').toBe(true);
  await menu.evaluate(() => [...document.querySelectorAll('button.item')]
    .find((b) => (b.getAttribute('aria-label') || b.textContent.trim()) === 'Consenti solo questa volta').click());
  await page.waitForTimeout(2500);
  expect(await esitiDi(page), 'il sì non arriva da una voce del menu che scavalca l\'armamento').toEqual([]);
});

test('r2 un collegamento a Zoom in un riquadro di un altro sito fa nominare alla domanda il sito del riquadro, non quello della pagina', async ({ shell, openTab, testServer }) => {
  test.setTimeout(60_000);
  const barra = shell.locator('#permesso-bar');
  const dentro = testServer.html(LINK, { pubblico: true });
  const page = await openTab(testServer.html(`<title>Ospite</title><style>body{margin:0}</style>
    <iframe src="${dentro}" style="position:fixed;left:0;top:0;width:400px;height:200px;border:0"></iframe>`));
  await expect.poll(() => page.frames().some((f) => f.url().includes('sito-pubblico.test')), { timeout: 10_000 }).toBe(true);
  await page.waitForTimeout(500);
  await page.mouse.click(40, 30);
  await expect(barra).toBeVisible({ timeout: 8000 });
  await expect(barra.locator('.permesso-oggetto')).toHaveText('Zoom');
  await expect(barra.locator('.permesso-chi')).toContainText('sito-pubblico.test');
});

test('r3 in chat si toglie la scelta «Apri sempre» data a Zoom per un sito', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(60_000);
  const barra = shell.locator('#permesso-bar');
  const page = await openTab(testServer.html(LINK));
  await page.mouse.click(40, 30);
  await expect(barra).toBeVisible({ timeout: 8000 });
  const sempre = barra.getByRole('button', { name: 'Apri sempre', exact: true });
  await expect(sempre).toBeEnabled();
  await sempre.click();
  await expect.poll(() => esterni(app), { timeout: 6000 }).toEqual([ZOOM]);
  const esito = await app.evaluate(() => {
    const rq = process.mainModule.require;
    const P = rq(rq('node:path').join(process.cwd(), 'src/main/services/permessiPagine.js'));
    const prima = P.righeRicordate();
    let r = P.togliPerChat('127.0.0.1', 'zoom');
    if (r.errore) r = P.togliPerChat('127.0.0.1', 'app');
    return { prima, r, dopo: P.righeRicordate() };
  });
  expect(esito.prima.some((x) => x.includes('Zoom')), 'la scelta c\'è').toBe(true);
  expect(esito.r.errore, 'la chat riconosce il permesso di aprire Zoom').toBeUndefined();
  expect(esito.dopo.some((x) => x.includes('Zoom')), 'tolta').toBe(false);
});
