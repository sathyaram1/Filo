// Esplorazione della verifica #2347 giro 1 (si cancella prima della critica).

import { test, expect } from '../../fixtures/electron.mjs';
import { fotoInRisposta } from '../../helpers/chatImmagini.mjs';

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
async function fotoNegliAppunti(app, w = 320, h = 220) {
  await app.evaluate(async ({ clipboard, ClipboardItem, nativeImage }, { w, h }) => {
    const buf = Buffer.alloc(w * h * 4);
    for (let i = 0; i < w * h; i++) { buf[i * 4] = 30; buf[i * 4 + 1] = 140; buf[i * 4 + 2] = 220; buf[i * 4 + 3] = 255; }
    await clipboard.write([new ClipboardItem({ 'image/png': new Blob([nativeImage.createFromBitmap(buf, { width: w, height: h }).toPNG()], { type: 'image/png' }) })]);
  }, { w, h });
}

test('home: Ctrl+Z sulla foto ingrandita, e tema scuro', async ({ app, openTab }) => {
  test.setTimeout(150_000);
  const { page, imgs } = await fotoInRisposta(app, openTab);
  await imgs.first().click();
  const big = page.locator('#lightbox.open img');
  await premi(app, '\\', ['control']);
  await expect.poll(() => aperto(page)).toBe(true);
  await strumento(page, 'orienta').locator('button[aria-label="Ruota a destra"]').click();
  await expect.poll(() => misure(big)).toEqual({ w: 220, h: 320 });
  console.log('FUOCO HOME', await page.evaluate(() => document.activeElement && document.activeElement.tagName + '#' + document.activeElement.id));
  await premi(app, 'Z', ['control']);
  await page.waitForTimeout(800);
  console.log('HOME DOPO CTRL+Z', JSON.stringify(await misure(big).catch(() => null)), await page.locator('#lightbox').getAttribute('class'));
  await page.evaluate(() => chrome.runtime.sendMessage({ type: self.SN_MSG.MSG.UPDATE_SETTINGS, settings: { theme: 'dark' } }));
  await page.waitForTimeout(1000);
  await page.screenshot({ path: `${SHOTS}/v2347-home-scuro.png` });
});

test('editor: Ctrl+Y dopo Ctrl+Z, e la rotazione dopo il ricaricamento', async ({ app, openTab }) => {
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
  await premi(app, '\\', ['control']);
  await expect.poll(() => aperto(ed)).toBe(true);
  await strumento(ed, 'orienta').locator('button[aria-label="Ruota a destra"]').click();
  await expect.poll(() => misure(foto)).toEqual({ w: 220, h: 320 });
  await ed.waitForTimeout(2500);
  await ed.reload();
  await ed.waitForSelector('#doc');
  await ed.waitForTimeout(1500);
  console.log('EDITOR RICARICATO', await ed.evaluate(() => document.getElementById('doc').innerText.slice(0, 60)), JSON.stringify(await misure(ed.locator('#doc img').first()).catch(() => 'nessuna')));
  await ed.locator('#doc').click({ position: { x: 5, y: 5 } });
  await premi(app, 'Z', ['control']);
  await ed.waitForTimeout(600);
  console.log('EDITOR RICARICATO CTRL+Z', await ed.locator('#doc img').count());
});

test('editor senza ricaricare: Ctrl+Z poi Ctrl+Y', async ({ app, openTab }) => {
  test.setTimeout(150_000);
  const ed = await openTab('filo://editor/editor.html');
  await ed.waitForSelector('#doc');
  await ed.waitForFunction(() => document.querySelector('.pd-elemento[data-elemento="word-count"]'));
  await ed.click('#doc');
  await ed.keyboard.type('Una foto: ');
  await fotoNegliAppunti(app);
  await premi(app, 'V', ['control']);
  await ed.keyboard.type(' dopo');
  const foto = ed.locator('#doc img');
  await foto.click();
  await premi(app, '\\', ['control']);
  await expect.poll(() => aperto(ed)).toBe(true);
  await strumento(ed, 'filtri').locator('.fr-filtro[data-filtro]').nth(1).click();
  await ed.waitForTimeout(800);
  await ed.locator('#doc').click({ position: { x: 5, y: 5 } });
  await premi(app, 'Z', ['control']);
  await ed.waitForTimeout(600);
  console.log('DOPO Z', await ed.evaluate(() => document.getElementById('doc').innerText.slice(0, 60) + ' img=' + document.querySelectorAll('#doc img').length));
  await premi(app, 'Y', ['control']);
  await ed.waitForTimeout(600);
  console.log('DOPO Y', await ed.evaluate(() => document.getElementById('doc').innerText.slice(0, 60) + ' img=' + document.querySelectorAll('#doc img').length + ' salvata=' + !!(document.querySelector('#doc img') || {}).dataset?.fotoSalvata));
});
