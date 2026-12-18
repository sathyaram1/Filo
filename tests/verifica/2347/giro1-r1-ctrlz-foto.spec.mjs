// Verifica #2347 giro 1, rilievo 1: Ctrl+Z e Ctrl+Y annullano e rifanno il ritocco della foto aperta (home e pagina delle foto).

import { test, expect, aspettaFinestra } from '../../fixtures/electron.mjs';
import { fotoInRisposta } from '../../helpers/chatImmagini.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';

// Un tasto vero, come dalla tastiera: passa dal main e dai content script.
async function premi(app, key, modifiers = []) {
  await app.evaluate(({ BrowserWindow }, { key, modifiers }) => {
    const win = BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito);
    const t = win._filoTabs.tabs.find((x) => x.id === win._filoTabs.activeId);
    const wc = t.view.webContents;
    wc.focus();
    wc.sendInputEvent({ type: 'keyDown', keyCode: key, modifiers });
    wc.sendInputEvent({ type: 'keyUp', keyCode: key, modifiers });
  }, { key, modifiers });
}
const aperto = (p) => p.evaluate(() => document.documentElement.classList.contains('pd-aperto'));
const misure = (img) => img.evaluate(async (el) => {
  if (!el.complete) await new Promise((ok) => { el.onload = ok; el.onerror = ok; });
  return { w: el.naturalWidth, h: el.naturalHeight };
});
const ruotaDestra = (p) => p.locator('.pd-pannello .pd-elemento[data-elemento="orienta"] button[aria-label="Ruota a destra"]');

test('r1 home: sulla foto ingrandita e ruotata, Ctrl+Z la rimette dritta e Ctrl+Y la rigira', async ({ app, openTab }) => {
  test.setTimeout(150_000);
  const { page, imgs } = await fotoInRisposta(app, openTab);
  await imgs.first().click();
  const big = page.locator('#lightbox.open img');
  await expect(big).toBeVisible();
  await premi(app, '\\', ['control']);
  await expect.poll(() => aperto(page)).toBe(true);
  await ruotaDestra(page).click();
  await expect.poll(() => misure(big)).toEqual({ w: 220, h: 320 });
  await premi(app, 'Z', ['control']);
  await expect.poll(() => misure(big)).toEqual({ w: 320, h: 220 });
  await premi(app, 'Y', ['control']);
  await expect.poll(() => misure(big)).toEqual({ w: 220, h: 320 });
});

test('r1 pagina delle foto: dopo «Modifica la foto» su un sito, Ctrl+Z annulla la rotazione e Ctrl+Y la rifà', async ({ app, openTab, testServer }) => {
  test.setTimeout(150_000);
  const png = await app.evaluate(({ nativeImage }) => {
    const w = 300; const h = 200; const buf = Buffer.alloc(w * h * 4);
    for (let i = 0; i < w * h; i++) { buf[i * 4] = 200; buf[i * 4 + 1] = 90; buf[i * 4 + 2] = 40; buf[i * 4 + 3] = 255; }
    return nativeImage.createFromBitmap(buf, { width: w, height: h }).toPNG().toString('base64');
  });
  const src = testServer.asset(Buffer.from(png, 'base64'), 'image/png');
  const sito = await testServer.openReady(openTab, `<title>Gita</title><p>La gita</p><img id="f" src="${src}" alt="Gita" width="300" height="200">`);
  await sito.waitForFunction(() => document.getElementById('f').complete);
  await sito.locator('#f').click({ button: 'right' });
  await menuDi(sito).scegli('Modifica la foto');
  const foto = await aspettaFinestra(app, (w) => w.url().startsWith('filo://foto/'), 'la pagina delle foto non si è aperta');
  await foto.waitForLoadState('domcontentloaded');
  const img = foto.locator('#foto');
  await expect(img).toBeVisible();
  await expect.poll(() => aperto(foto)).toBe(true);
  await ruotaDestra(foto).click();
  await expect.poll(() => misure(img)).toEqual({ w: 200, h: 300 });
  await premi(app, 'Z', ['control']);
  await expect.poll(() => misure(img)).toEqual({ w: 300, h: 200 });
  await premi(app, 'Y', ['control']);
  await expect.poll(() => misure(img)).toEqual({ w: 200, h: 300 });
});
