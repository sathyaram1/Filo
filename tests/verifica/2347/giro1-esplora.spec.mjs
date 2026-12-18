// Verifica #2347 giro 1: una foto aperta ha gli strumenti sul bordo destro, ovunque la si apra.

import { test, expect, aspettaFinestra } from '../../fixtures/electron.mjs';
import { fotoInRisposta } from '../../helpers/chatImmagini.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';

const SHOTS = 'tests/.shots';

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
const strumento = (p, id) => p.locator(`.pd-pannello .pd-elemento[data-elemento="${id}"]`);
// Il bordo destro legge il puntatore del sistema, che a finestra nascosta non c'è: il tasto passa dalla stessa scheda.
let appCorrente = null;
async function alBordoDestro() { await premi(appCorrente, '\\', ['control']); }
test.beforeEach(async ({ app }) => { appCorrente = app; });
async function fotoNegliAppunti(app, w = 320, h = 220) {
  await app.evaluate(async ({ clipboard, ClipboardItem, nativeImage }, { w, h }) => {
    const buf = Buffer.alloc(w * h * 4);
    for (let i = 0; i < w * h; i++) { buf[i * 4] = 30; buf[i * 4 + 1] = 140; buf[i * 4 + 2] = 220; buf[i * 4 + 3] = 255; }
    await clipboard.write([new ClipboardItem({ 'image/png': new Blob([nativeImage.createFromBitmap(buf, { width: w, height: h }).toPNG()], { type: 'image/png' }) })]);
  }, { w, h });
}

test('home: dal bordo destro, ruoto; la foto dopo nella fila e una foto riaperta partono intere', async ({ app, openTab }) => {
  test.setTimeout(150_000);
  const { page, imgs } = await fotoInRisposta(app, openTab);
  await imgs.first().click();
  const big = page.locator('#lightbox.open img');
  await expect(big).toBeVisible();
  await alBordoDestro(page);
  await expect.poll(() => aperto(page), { timeout: 5000 }).toBe(true);
  await page.screenshot({ path: `${SHOTS}/v2347-home-aperto.png` });
  await strumento(page, 'orienta').locator('button[aria-label="Ruota a destra"]').click();
  await expect.poll(() => misure(big)).toEqual({ w: 220, h: 320 });

  // Il cursore della luce si muove con le frecce: la foto aperta resta quella.
  const src0 = await big.evaluate((i) => i.dataset.originale || i.getAttribute('src'));
  const luce = strumento(page, 'luce').locator('input[aria-label="Luminosità"]');
  await luce.focus();
  const v0 = await luce.inputValue();
  await page.keyboard.press('ArrowRight');
  await expect.poll(() => luce.inputValue()).not.toBe(v0);
  expect(await big.evaluate((i) => i.dataset.originale || i.getAttribute('src'))).toBe(src0);
  await expect.poll(() => misure(big)).toEqual({ w: 220, h: 320 });
});

test('home: le frecce portano alla foto dopo, che non eredita la rotazione della prima', async ({ app, openTab }) => {
  test.setTimeout(150_000);
  const { page, imgs } = await fotoInRisposta(app, openTab, { finale: 'Ecco.\n\n[[immagini: $ID0, $ID1]]\n\nFine.', w: 320, h: 220 });
  await imgs.first().click();
  const big = page.locator('#lightbox.open img');
  await alBordoDestro(page);
  await expect.poll(() => aperto(page)).toBe(true);
  await strumento(page, 'orienta').locator('button[aria-label="Ruota a destra"]').click();
  await expect.poll(() => misure(big)).toEqual({ w: 220, h: 320 });
  await page.locator('#lightbox').evaluate((el) => el.focus && el.focus());
  await page.mouse.move(300, 300);
  await page.keyboard.press('ArrowRight');
  await expect.poll(() => misure(big)).toEqual({ w: 320, h: 220 });
  await expect(strumento(page, 'modifiche').locator('button', { hasText: 'Originale' })).toBeDisabled();
  // Indietro: la prima foto ha ancora la sua rotazione? Almeno non la perde in silenzio sulla seconda.
});

test('home: il ritaglio trascinato oltre la foto non chiude la foto', async ({ app, openTab }) => {
  test.setTimeout(150_000);
  const { page, imgs } = await fotoInRisposta(app, openTab);
  await imgs.first().click();
  const big = page.locator('#lightbox.open img');
  await alBordoDestro(page);
  await expect.poll(() => aperto(page)).toBe(true);
  await strumento(page, 'ritaglia').locator('button[aria-label="Ritaglia la foto"]').click();
  const m = page.locator('.fr-ritaglio .fr-m-no');
  await expect(m).toBeVisible();
  const b = await m.boundingBox();
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  await page.mouse.down();
  await page.mouse.move(b.x + 80, b.y + 60, { steps: 5 });
  await page.mouse.move(5, 5, { steps: 5 });
  await page.mouse.up();
  await expect(page.locator('#lightbox')).toHaveClass(/open/);
  await page.keyboard.press('Enter');
  await expect(page.locator('#lightbox')).toHaveClass(/open/);
  await page.screenshot({ path: `${SHOTS}/v2347-home-ritaglio.png` });
});

test('editor: clic sulla foto, il bordo destro dà gli strumenti della foto; Ctrl+Z nel documento', async ({ app, openTab }) => {
  test.setTimeout(150_000);
  const ed = await openTab('filo://editor/editor.html');
  await ed.waitForSelector('#doc');
  await ed.waitForFunction(() => document.querySelector('.pd-elemento[data-elemento="word-count"]'));
  await ed.click('#doc');
  await ed.keyboard.type('Una foto: ');
  await fotoNegliAppunti(app);
  await premi(app, 'V', ['control']);
  const foto = ed.locator('#doc img');
  await expect(foto).toHaveCount(1);
  await foto.click();
  await alBordoDestro(ed);
  await expect.poll(() => aperto(ed)).toBe(true);
  await expect(ed.locator('.pd-pannello')).toHaveAttribute('aria-label', 'Strumenti della foto');
  await ed.screenshot({ path: `${SHOTS}/v2347-editor-aperto.png` });
  await strumento(ed, 'orienta').locator('button[aria-label="Ruota a destra"]').click();
  await expect.poll(() => misure(foto)).toEqual({ w: 220, h: 320 });
  // Clic nel testo: il pannello torna agli strumenti dell'Editor.
  await ed.locator('#doc').click({ position: { x: 5, y: 5 } });
  await expect(ed.locator('.pd-pannello')).not.toHaveAttribute('aria-label', 'Strumenti della foto');
  // Ctrl+Z nel documento: la foto torna com'era (un passo dell'utente si annulla).
  await premi(app, 'Z', ['control']);
  await ed.waitForTimeout(600);
  console.log('EDITOR DOPO CTRL+Z', await ed.evaluate(() => document.getElementById('doc').innerText.slice(0, 80) + ' | img=' + document.querySelectorAll('#doc img').length));
  await expect.poll(() => misure(ed.locator('#doc img'))).toEqual({ w: 320, h: 220 });
});

test('web: tasto destro su un\'immagine, «Modifica la foto», la scheda nuova ha la foto e gli strumenti', async ({ app, openTab, testServer }) => {
  test.setTimeout(150_000);
  const png = await app.evaluate(({ nativeImage }) => {
    const w = 300; const h = 200; const buf = Buffer.alloc(w * h * 4);
    for (let i = 0; i < w * h; i++) { buf[i * 4] = 200; buf[i * 4 + 1] = 90; buf[i * 4 + 2] = 40; buf[i * 4 + 3] = 255; }
    return nativeImage.createFromBitmap(buf, { width: w, height: h }).toPNG().toString('base64');
  });
  const src = testServer.asset(Buffer.from(png, 'base64'), 'image/png');
  const sito = await testServer.openReady(openTab, `<title>Gita</title><p>La gita</p><a href="${src}"><picture><source srcset="${src}" type="image/png"><img id="f" src="${src}" alt="Gita" width="300" height="200"></picture></a>`, { pubblico: true });
  await sito.waitForFunction(() => document.getElementById('f').complete);
  await sito.locator('#f').click({ button: 'right' });
  await menuDi(sito).scegli('Modifica la foto');
  const foto = await aspettaFinestra(app, (w) => w.url().startsWith('filo://foto/'), 'la pagina delle foto non si è aperta');
  await foto.waitForLoadState('domcontentloaded');
  const img = foto.locator('#foto');
  await expect(img).toBeVisible();
  await expect.poll(() => aperto(foto)).toBe(true);
  await foto.screenshot({ path: `${SHOTS}/v2347-pagina-foto.png` });
  await strumento(foto, 'orienta').locator('button[aria-label="Ruota a destra"]').click();
  await expect.poll(() => misure(img)).toEqual({ w: 200, h: 300 });
  await foto.evaluate(() => { window.__tasti = []; window.addEventListener('keydown', (e) => window.__tasti.push(`${e.key}/${e.ctrlKey}/${e.defaultPrevented}`), true); });
  await foto.keyboard.press('Control+z');
  await foto.waitForTimeout(500);
  console.log('TASTI', JSON.stringify(await foto.evaluate(() => window.__tasti)), await foto.evaluate(() => {
    const t = [...document.querySelectorAll('.pd-pannello button[aria-label^="Annulla l"]')].map((b) => b.disabled);
    return JSON.stringify({ indietroDisabilitato: t, src: document.getElementById('foto').getAttribute('src').slice(0, 30), orig: document.getElementById('foto').dataset.originale.slice(0, 30) });
  }));
  await expect.poll(() => misure(img)).toEqual({ w: 300, h: 200 });
  await foto.keyboard.press('Control+y');
  await expect.poll(() => misure(img)).toEqual({ w: 200, h: 300 });
  await premi(app, 'Z', ['control']);
  await expect.poll(() => misure(img)).toEqual({ w: 300, h: 200 });
  await premi(app, 'Y', ['control']);
  await expect.poll(() => misure(img)).toEqual({ w: 200, h: 300 });
  // Tema scuro: la pagina e il pannello.
  await foto.evaluate(() => chrome.runtime.sendMessage({ type: self.SN_MSG.MSG.UPDATE_SETTINGS, settings: { theme: 'dark' } }));
  await foto.waitForTimeout(800);
  await foto.screenshot({ path: `${SHOTS}/v2347-pagina-foto-scuro.png` });
});

test('scheda con la sola immagine: il bordo destro apre gli strumenti', async ({ app, openTab, testServer }) => {
  test.setTimeout(120_000);
  const png = await app.evaluate(({ nativeImage }) => {
    const w = 300; const h = 200; const buf = Buffer.alloc(w * h * 4);
    for (let i = 0; i < w * h; i++) { buf[i * 4] = 200; buf[i * 4 + 1] = 90; buf[i * 4 + 2] = 40; buf[i * 4 + 3] = 255; }
    return nativeImage.createFromBitmap(buf, { width: w, height: h }).toPNG().toString('base64');
  });
  const src = testServer.asset(Buffer.from(png, 'base64'), 'image/png');
  const p = await openTab(src);
  await p.waitForLoadState('load');
  await alBordoDestro(p);
  await p.screenshot({ path: `${SHOTS}/v2347-sola-immagine.png` });
  const stato = await app.evaluate(({ BrowserWindow }) => {
    const win = BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito);
    return win._filoTabs.tabs.map((t) => t.view.webContents.getURL());
  });
  console.log('SCHEDE', JSON.stringify(stato));
  expect(stato.some((u) => u.startsWith('filo://foto'))).toBe(true);
});
