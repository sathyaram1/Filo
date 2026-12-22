// #2347 — una foto aperta ha i suoi strumenti sul bordo destro: nella home la foto ingrandita della chat, nell'Editor la
// foto scelta nel documento, ovunque col tasto destro «Ritocca». Logica pura: tests/unit/fotoModifiche.test.mjs.

import { test, expect, aspettaFinestra } from './fixtures/electron.mjs';
import { fotoInRisposta } from './helpers/chatImmagini.mjs';
import { menuDi } from './helpers/menuContestuale.mjs';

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

test('home: la foto ingrandita a pannello chiuso ha solo la striscia sul bordo destro, che col clic apre gli strumenti', async ({ app, openTab }) => {
  test.setTimeout(120_000);
  const { page, imgs } = await fotoInRisposta(app, openTab);
  await imgs.first().click();
  await expect(page.locator('#lightbox.open img')).toBeVisible();
  await page.mouse.move(400, 300);
  await page.screenshot({ path: `${SHOTS}/foto-ritocco-home-chiuso.png` });
  await expect(page.locator('.pd-striscia')).toBeVisible();
  await page.locator('.pd-striscia').click();
  await expect.poll(() => aperto(page)).toBe(true);
  await expect(strumento(page, 'ritaglia')).toBeVisible();
});

test('home: la foto ingrandita apre gli strumenti dal bordo destro; ruotata, ritagliata, copiata; Esc chiude prima il pannello', async ({ app, openTab }) => {
  test.setTimeout(150_000);
  const { page, imgs } = await fotoInRisposta(app, openTab);
  // Senza una foto aperta la home non ha pannello né striscia.
  expect(await page.locator('.pd-striscia:visible').count()).toBe(0);

  await imgs.first().click();
  const grande = page.locator('#lightbox.open img');
  await expect(grande).toBeVisible();
  await expect(page.locator('.pd-striscia')).toBeVisible();
  const prima = await misure(grande);
  expect(prima).toEqual({ w: 320, h: 220 });

  await premi(app, '\\', ['control']);
  await expect.poll(() => aperto(page)).toBe(true);
  await expect(page.locator('.pd-pannello')).toHaveAttribute('aria-label', 'Strumenti della foto');
  for (const id of ['orienta', 'ritaglia', 'luce', 'colore', 'filtri', 'modifiche', 'esporta']) await expect(strumento(page, id)).toBeVisible();
  await expect(strumento(page, 'orienta').locator('button[aria-label="Ruota a destra"]')).toBeEnabled();

  // Ruotata: la foto che si vede è girata (i lati si scambiano).
  await strumento(page, 'orienta').locator('button[aria-label="Ruota a destra"]').click();
  await expect.poll(async () => misure(grande)).toEqual({ w: 220, h: 320 });

  // Bianco e nero: i pixel della foto diventano grigi.
  await strumento(page, 'filtri').locator('button', { hasText: 'Bianco e nero' }).click();
  await expect.poll(() => grande.evaluate(async (el) => {
    await el.decode().catch(() => {});
    const c = document.createElement('canvas');
    c.width = 4; c.height = 4;
    const x = c.getContext('2d');
    x.drawImage(el, 0, 0, 4, 4);
    const [r, g, b] = x.getImageData(1, 1, 1, 1).data;
    return Math.max(Math.abs(r - g), Math.abs(g - b));
  })).toBeLessThan(4);
  await page.screenshot({ path: `${SHOTS}/foto-ritocco-home-pannello.png` });

  // Ritaglio: il riquadro sopra la foto, l'angolo trascinato a metà, Applica.
  await strumento(page, 'ritaglia').locator('button', { hasText: 'Ritaglia' }).click();
  const riquadro = page.locator('.fr-ritaglio .fr-riquadro');
  await expect(riquadro).toBeVisible();
  const box = await page.locator('.fr-ritaglio').boundingBox();
  const angolo = await page.locator('.fr-ritaglio .fr-m-se').boundingBox();
  await page.mouse.move(angolo.x + angolo.width / 2, angolo.y + angolo.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 5 });
  await page.mouse.up();
  await page.screenshot({ path: `${SHOTS}/foto-ritocco-home-ritaglio.png` });
  await strumento(page, 'ritaglia').locator('button', { hasText: 'Applica' }).click();
  await expect(page.locator('.fr-ritaglio')).toHaveCount(0);
  // Circa metà per lato: il mouse lascia l'angolo a qualche pixel dal centro.
  const metaLato = (m) => m.w >= 100 && m.w <= 125 && m.h >= 150 && m.h <= 175;
  await expect.poll(async () => metaLato(await misure(grande))).toBe(true);
  const ritagliata = await misure(grande);

  // Indietro toglie il ritaglio, Avanti lo rimette.
  await strumento(page, 'modifiche').locator('button[aria-label="Annulla l\'ultima modifica"]').click();
  await expect.poll(async () => misure(grande)).toEqual({ w: 220, h: 320 });
  await strumento(page, 'modifiche').locator('button[aria-label="Rifai"]').click();
  await expect.poll(async () => misure(grande)).toEqual(ritagliata);

  // Copia: negli appunti c'è la foto modificata.
  await strumento(page, 'esporta').locator('button[aria-label="Copia la foto modificata"]').click();
  await expect.poll(() => app.evaluate(async ({ clipboard, nativeImage }) => {
    for (const v of await clipboard.read()) {
      if (!v.types.includes('image/png')) continue;
      return nativeImage.createFromBuffer(Buffer.from(await (await v.getType('image/png')).arrayBuffer())).getSize();
    }
    return null;
  })).toEqual({ width: ritagliata.w, height: ritagliata.h });

  // Esc: prima il pannello, poi la foto; chiusa la foto la striscia se ne va.
  await page.mouse.move(200, 200);
  await page.keyboard.press('Escape');
  await expect.poll(() => aperto(page)).toBe(false);
  await expect(page.locator('#lightbox.open')).toHaveCount(1);
  await page.keyboard.press('Escape');
  await expect(page.locator('#lightbox.open')).toHaveCount(0);
  await expect(page.locator('.pd-striscia:visible')).toHaveCount(0);

  // Riaperta, la foto ha ancora le sue modifiche (e la storia per annullarle).
  await imgs.first().click();
  await expect.poll(async () => misure(page.locator('#lightbox.open img'))).toEqual(ritagliata);
  await premi(app, '\\', ['control']);
  await expect.poll(() => aperto(page)).toBe(true);
  await strumento(page, 'modifiche').locator('button', { hasText: 'Originale' }).click();
  await expect.poll(async () => misure(page.locator('#lightbox.open img'))).toEqual({ w: 320, h: 220 });
});

// Una foto vera negli appunti del sistema, come chi la copia da un'altra app.
async function fotoNegliAppunti(app, w = 320, h = 220) {
  await app.evaluate(async ({ clipboard, ClipboardItem, nativeImage }, { w, h }) => {
    const buf = Buffer.alloc(w * h * 4);
    for (let i = 0; i < w * h; i++) { buf[i * 4] = 30; buf[i * 4 + 1] = 140; buf[i * 4 + 2] = 220; buf[i * 4 + 3] = 255; }
    const png = nativeImage.createFromBitmap(buf, { width: w, height: h }).toPNG();
    await clipboard.write([new ClipboardItem({ 'image/png': new Blob([png], { type: 'image/png' }) })]);
  }, { w, h });
}

test('Editor: clic su una foto del documento, il pannello passa agli strumenti della foto; la modifica resta nel documento', async ({ app, openTab }) => {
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
  expect(await misure(foto)).toEqual({ w: 320, h: 220 });

  await foto.click();
  await expect(foto).toHaveClass(/ed-foto-scelta/);
  await expect(ed.locator('.pd-pannello')).toHaveAttribute('aria-label', 'Strumenti della foto');
  await premi(app, '\\', ['control']);
  await expect.poll(() => aperto(ed)).toBe(true);
  await expect(strumento(ed, 'orienta').locator('button[aria-label="Ruota a destra"]')).toBeEnabled();
  await strumento(ed, 'orienta').locator('button[aria-label="Ruota a destra"]').click();
  await expect.poll(async () => misure(foto)).toEqual({ w: 220, h: 320 });
  await ed.screenshot({ path: `${SHOTS}/foto-ritocco-editor.png` });

  // Ctrl+Z con la foto scelta annulla la modifica della foto, non il testo.
  await premi(app, 'Z', ['control']);
  await expect.poll(async () => misure(foto)).toEqual({ w: 320, h: 220 });
  await expect(ed.locator('#doc')).toContainText('Una foto:');
  await premi(app, 'Y', ['control']);
  await expect.poll(async () => misure(foto)).toEqual({ w: 220, h: 320 });

  // Un clic sul testo lascia la foto: tornano gli strumenti dell'Editor.
  await ed.locator('#doc').click({ position: { x: 5, y: 5 } });
  await expect(foto).not.toHaveClass(/ed-foto-scelta/);
  await expect(ed.locator('.pd-pannello')).not.toHaveAttribute('aria-label', 'Strumenti della foto');
  await expect(ed.locator('.pd-elemento[data-elemento="word-count"]')).toHaveCount(1);

  // Riaperto il documento, la foto è quella ruotata.
  await expect.poll(() => ed.evaluate(() => document.getElementById('saveState').textContent), { timeout: 10_000 }).not.toBe('Non salvato');
  await ed.reload();
  await ed.waitForSelector('#doc img');
  expect(await misure(ed.locator('#doc img'))).toEqual({ w: 220, h: 320 });

  // Tasto destro sulla foto → «Modifica la foto»: la sceglie e apre gli strumenti qui, senza schede nuove.
  const schede = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito)._filoTabs.tabs.length);
  await ed.waitForFunction(() => document.querySelector('.pd-elemento[data-elemento="word-count"]'));
  await ed.locator('#doc img').click({ button: 'right' });
  await menuDi(ed).scegli('Modifica la foto');
  await expect(ed.locator('#doc img')).toHaveClass(/ed-foto-scelta/);
  await expect.poll(() => aperto(ed)).toBe(true);
  await expect(ed.locator('.pd-pannello')).toHaveAttribute('aria-label', 'Strumenti della foto');
  expect(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito)._filoTabs.tabs.length)).toBe(schede);
});

test('un sito: tasto destro su un\'immagine → «Modifica la foto» la apre in una scheda con gli strumenti già aperti', async ({ app, openTab, testServer }) => {
  test.setTimeout(120_000);
  const png = await app.evaluate(({ nativeImage }) => {
    const w = 300; const h = 200;
    const buf = Buffer.alloc(w * h * 4);
    for (let i = 0; i < w * h; i++) { buf[i * 4] = 60; buf[i * 4 + 1] = 160; buf[i * 4 + 2] = 90; buf[i * 4 + 3] = 255; }
    return nativeImage.createFromBitmap(buf, { width: w, height: h }).toPNG().toString('base64');
  });
  const src = testServer.asset(Buffer.from(png, 'base64'), 'image/png');
  const sito = await testServer.openReady(openTab, `<title>Gita</title><p>La gita</p><img id="f" src="${src}" alt="Gita al lago" width="300" height="200">`);
  await sito.waitForFunction(() => document.getElementById('f').complete);
  await sito.locator('#f').click({ button: 'right' });
  await menuDi(sito).scegli('Modifica la foto');

  const foto = await aspettaFinestra(app, (w) => w.url().startsWith('filo://foto/'), 'la pagina delle foto non si è aperta');
  await foto.waitForLoadState('domcontentloaded');
  const img = foto.locator('#foto');
  await expect(img).toBeVisible();
  await expect.poll(() => foto.title()).toBe('Gita al lago');
  await expect.poll(() => aperto(foto)).toBe(true);
  await expect(strumento(foto, 'orienta').locator('button[aria-label="Ruota a sinistra"]')).toBeEnabled();
  await strumento(foto, 'orienta').locator('button[aria-label="Ruota a sinistra"]').click();
  await expect.poll(async () => misure(img)).toEqual({ w: 200, h: 300 });
  await foto.screenshot({ path: `${SHOTS}/foto-ritocco-pagina.png` });

  // Salva copia: lo scaricamento parte col nome della foto, l'originale sul sito resta com'era.
  const fs = await import('node:fs');
  const dir = await app.evaluate(() => process.env.FILO_DOWNLOAD_DIR || '');
  expect(dir).not.toBe('');
  const copie = () => (fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => /modificata\.png$/i.test(f)) : []);
  await strumento(foto, 'esporta').locator('button[aria-label^="Salva una copia"]').click();
  await expect.poll(() => copie(), { timeout: 15_000 }).toEqual(['Gita al lago modificata.png']);
  const salvata = await app.evaluate(({ nativeImage }, p) => nativeImage.createFromPath(p).getSize(), `${dir}/${copie()[0]}`);
  expect(salvata).toEqual({ width: 200, height: 300 });
  expect(await misure(sito.locator('#f'))).toEqual({ w: 300, h: 200 });

  // Ricaricata, la pagina ritrova la foto dal gettone.
  await foto.reload();
  await expect(foto.locator('#foto')).toBeVisible();
  await expect(foto.locator('#assente')).toBeHidden();
});

test('la pagina delle foto senza un gettone valido lo dice, senza strumenti', async ({ openTab }) => {
  const foto = await openTab('filo://foto/foto.html#nessuno');
  await expect(foto.locator('#assente')).toBeVisible();
  await expect(foto.locator('#foto')).toBeHidden();
  await expect(foto.locator('.pd-striscia:visible')).toHaveCount(0);
});
