// Verifica #1708 giro 1, rilievo 1: un'immagine presa da una pagina, lasciata sulla parte vuota della fila delle
// schede, deve entrare nella chat della scheda davanti (Aiuto sul sito, campo sulla home), non aprirsi in una scheda.

import { test, expect } from '../../fixtures/electron.mjs';
import { neiRiquadri } from '../../helpers/riquadri.mjs';

const foto = (app) => app.evaluate(({ nativeImage }) => {
  const w = 160, h = 100, px = Buffer.alloc(w * h * 4);
  for (let i = 0; i < w * h; i++) px.set(i % w < w / 2 ? [200, 90, 60, 255] : [60, 140, 90, 255], i * 4);
  return nativeImage.createFromBitmap(px, { width: w, height: h }).toPNG().toString('base64');
}).then((b64) => Buffer.from(b64, 'base64'));

async function trascina(page, { x, y, items }) {
  const s = await page.context().newCDPSession(page);
  const data = { items, files: [], dragOperationsMask: 1 };
  for (const type of ['dragEnter', 'dragOver', 'drop']) await s.send('Input.dispatchDragEvent', { type, x, y, data });
  await s.detach().catch(() => {});
}

// L'immagine presa col mouse come fa l'utente: Chromium consegna i dati veri del trascinamento.
async function prendi(page, sel) {
  const s = await page.context().newCDPSession(page);
  await s.send('Input.setInterceptDrags', { enabled: true });
  const r = await page.locator(sel).boundingBox();
  const x = r.x + r.width / 2;
  const y = r.y + r.height / 2;
  const preso = new Promise((ok) => s.once('Input.dragIntercepted', (e) => ok(e.data)));
  await s.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', buttons: 1, clickCount: 1 });
  await s.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: x + 30, y: y + 30, button: 'left', buttons: 1 });
  const data = await preso;
  await s.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: x + 30, y: y + 30, button: 'left', buttons: 0, clickCount: 1 });
  await s.send('Input.setInterceptDrags', { enabled: false }).catch(() => {});
  await s.detach().catch(() => {});
  return data;
}

const allegatiAiuto = (app, page) => neiRiquadri(app, page, () => globalThis.__filoSidebarTest?.allegati?.() || []);

test('r1 immagine presa da una pagina, lasciata sulla parte vuota della fila: entra nella chat, nessuna scheda nuova', async ({ app, shell, openTab, testServer }) => {
  const src = testServer.asset(await foto(app), 'image/png');
  const page = await testServer.openReady(openTab, `<!doctype html><html><head><meta charset="utf-8"><title>Gatti</title></head>
    <body style="margin:0;height:100vh"><img id="foto" src="${src}" style="position:fixed;left:40px;top:80px;width:160px;height:100px"></body></html>`);
  const dati = await prendi(page, '#foto');
  await expect(shell.locator('.tab')).toHaveCount(2);
  const box = await shell.locator('.tab').last().boundingBox();
  const punto = { x: box.x + box.width + 260, y: box.y + box.height / 2 };
  expect(await shell.evaluate(([x, y]) => document.elementFromPoint(x, y)?.className || '', [punto.x, punto.y])).toContain('tab-drag-spacer');

  await trascina(shell, { ...punto, items: dati.items });
  await expect.poll(async () => (await allegatiAiuto(app, page)).length, { timeout: 8_000 }).toBe(1);
  await expect(shell.locator('.tab')).toHaveCount(2);

  await shell.locator('.tab').first().click();
  let casa = null;
  await expect.poll(() => { casa = app.windows().find((w) => w.url().startsWith('filo://newtab')); return Boolean(casa); }, { timeout: 10_000 }).toBe(true);
  await expect(casa.locator('#input')).toBeVisible();
  await trascina(shell, { ...punto, items: dati.items });
  await expect(casa.locator('#imgPreviews .dash-img-preview img')).toHaveCount(1, { timeout: 8_000 });
  await expect(shell.locator('.tab')).toHaveCount(2);
});
