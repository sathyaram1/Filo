// Verifica #2890.1 giro 1 — un'immagine presa dalla pagina e lasciata in un riquadro incorporato della stessa pagina
// (o il contrario) è un gesto partito nella pagina: con il file che Windows aggiunge non deve aprire l'Aiuto.

import { test, expect } from '../../fixtures/electron.mjs';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { cartellaInCasa } from '../../helpers/percorsi.mjs';
import { neiRiquadri } from '../../helpers/riquadri.mjs';

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');

function foto() {
  const p = join(cartellaInCasa('filo-verifica-28901-'), 'pezzo.png');
  writeFileSync(p, PNG);
  return p;
}

const statoAiuto = (app, page) => neiRiquadri(app, page, () => ({
  aperto: !!globalThis.SN_SIDEBAR?.isOpen?.(),
  allegati: globalThis.__filoSidebarTest?.allegati?.() || [],
}));

// Come nella prova del lavoro: il dragstart parte davvero, e il file che Windows aggiunge lo mette `files`.
async function trascina(page, box, { x, y, files }) {
  const s = await page.context().newCDPSession(page);
  await s.send('Input.setInterceptDrags', { enabled: true });
  const px = box.x + box.width / 2;
  const py = box.y + box.height / 2;
  const preso = new Promise((ok) => s.once('Input.dragIntercepted', (e) => ok(e.data)));
  await s.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: px, y: py, button: 'left', buttons: 1, clickCount: 1 });
  await s.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: px + 30, y: py + 30, button: 'left', buttons: 1 });
  const data = { ...(await preso), files };
  for (const type of ['dragEnter', 'dragOver', 'drop']) await s.send('Input.dispatchDragEvent', { type, x, y, data });
  await s.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', buttons: 0, clickCount: 1 });
  await s.send('Input.setInterceptDrags', { enabled: false }).catch(() => {});
  await s.detach().catch(() => {});
}

async function paginaConRiquadro(testServer, openTab) {
  const url = testServer.asset(PNG, 'image/png');
  const dentro = testServer.html(`<!doctype html><html><body style="margin:0;height:100vh">
    <img id="pezzo" src="${url}" style="position:absolute;left:20px;top:20px;width:48px;height:48px"></body></html>`);
  const page = await testServer.openReady(openTab, `<!doctype html><html><head><meta charset="utf-8"><title>Gioco</title></head>
    <body style="margin:0;height:100vh"><img id="fuori" src="${url}" style="position:absolute;left:40px;top:40px;width:48px;height:48px">
    <iframe src="${dentro}" style="position:fixed;left:300px;top:0;width:400px;height:400px;border:0"></iframe></body></html>`);
  await expect.poll(() => page.frames().some((f) => f.url() === dentro && f !== page.mainFrame())).toBe(true);
  await page.frames().find((f) => f.url() === dentro).waitForLoadState('domcontentloaded');
  return page;
}

test('r1 un’immagine della pagina lasciata nel suo riquadro incorporato resta alla pagina', async ({ app, openTab, testServer }) => {
  const page = await paginaConRiquadro(testServer, openTab);
  await trascina(page, await page.locator('#fuori').boundingBox(), { x: 500, y: 200, files: [foto()] });
  await page.waitForTimeout(800);
  expect(await statoAiuto(app, page)).toMatchObject({ aperto: false, allegati: [] });
});

test('r1 un’icona del riquadro incorporato lasciata appena fuori, sulla pagina, resta alla pagina', async ({ app, openTab, testServer }) => {
  const page = await paginaConRiquadro(testServer, openTab);
  await trascina(page, await page.frameLocator('iframe').locator('#pezzo').boundingBox(), { x: 150, y: 250, files: [foto()] });
  await page.waitForTimeout(800);
  expect(await statoAiuto(app, page)).toMatchObject({ aperto: false, allegati: [] });
});
