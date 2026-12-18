// Verifica #2347 giro 1, rilievo 2: nell'Editor, ritoccata una foto e tornati al testo, Ctrl+Z annulla il ritocco
// (l'ultima cosa fatta), non la battuta o l'incolla di prima.

import { test, expect } from '../../fixtures/electron.mjs';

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

test('r2 Editor: foto ruotata, clic nel testo, Ctrl+Z rimette dritta la foto e lascia il testo com\'era', async ({ app, openTab }) => {
  test.setTimeout(150_000);
  const ed = await openTab('filo://editor/editor.html');
  await ed.waitForSelector('#doc');
  await ed.waitForFunction(() => document.querySelector('.pd-elemento[data-elemento="word-count"]'));
  await ed.click('#doc');
  await ed.keyboard.type('Una foto: ');
  await app.evaluate(async ({ clipboard, ClipboardItem, nativeImage }) => {
    const w = 320; const h = 220; const buf = Buffer.alloc(w * h * 4);
    for (let i = 0; i < w * h; i++) { buf[i * 4] = 30; buf[i * 4 + 1] = 140; buf[i * 4 + 2] = 220; buf[i * 4 + 3] = 255; }
    await clipboard.write([new ClipboardItem({ 'image/png': new Blob([nativeImage.createFromBitmap(buf, { width: w, height: h }).toPNG()], { type: 'image/png' }) })]);
  });
  await premi(app, 'V', ['control']);
  await ed.keyboard.type(' dopo');
  const foto = ed.locator('#doc img');
  await expect(foto).toHaveCount(1);
  await foto.click();
  await premi(app, '\\', ['control']);
  await expect.poll(() => aperto(ed)).toBe(true);
  await ed.locator('.pd-pannello .pd-elemento[data-elemento="orienta"] button[aria-label="Ruota a destra"]').click();
  await expect.poll(() => misure(foto)).toEqual({ w: 220, h: 320 });
  await ed.waitForTimeout(500);

  await ed.locator('#doc').click({ position: { x: 5, y: 5 } });
  await premi(app, 'Z', ['control']);
  await expect(ed.locator('#doc')).toContainText('dopo');
  await expect(ed.locator('#doc img')).toHaveCount(1);
  await expect.poll(() => misure(ed.locator('#doc img'))).toEqual({ w: 320, h: 220 });
});
