// #2890.2 giro 1 — il gesto partito nella scheda vale fra la pagina e i suoi riquadri, anche d'altra origine e annidati;
// e una pedina che sparisce lasciata fuori dalla finestra non spegne le immagini che arrivano dopo da un altro programma.

import { test, expect } from '../../fixtures/electron.mjs';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { cartellaInCasa } from '../../helpers/percorsi.mjs';
import { neiRiquadri } from '../../helpers/riquadri.mjs';

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');

function foto() {
  const p = join(cartellaInCasa('filo-test-2890-'), 'foto 1.png');
  writeFileSync(p, PNG);
  return p;
}

async function lascia(page, files, { x, y, items = [] }) {
  const s = await page.context().newCDPSession(page);
  const data = { items, files, dragOperationsMask: 1 };
  for (const type of ['dragEnter', 'dragOver', 'drop']) await s.send('Input.dispatchDragEvent', { type, x, y, data });
  await s.detach().catch(() => {});
}

const statoAiuto = (app, page) => neiRiquadri(app, page, () => ({
  aperto: !!globalThis.SN_SIDEBAR?.isOpen?.(),
  allegati: globalThis.__filoSidebarTest?.allegati?.() || [],
}));

// `fine`: 'drop' la lascia su (x, y), 'dragCancel' fuori dalla finestra (nessun bersaglio, nessun movimento sulla pagina).
async function trascina(page, loc, { x, y, files, fine = 'drop', rilascia = true }) {
  const s = await page.context().newCDPSession(page);
  await s.send('Input.setInterceptDrags', { enabled: true });
  const r = await loc.boundingBox();
  const px = r.x + r.width / 2;
  const py = r.y + r.height / 2;
  const preso = new Promise((ok) => s.once('Input.dragIntercepted', (e) => ok(e.data)));
  await s.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: px, y: py, button: 'left', buttons: 1, clickCount: 1 });
  await s.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: px + 30, y: py + 30, button: 'left', buttons: 1 });
  const data = { ...(await preso), files };
  const fasi = fine === 'drop' ? ['dragEnter', 'dragOver', 'drop'] : ['dragEnter', 'dragOver', 'dragCancel'];
  for (const type of fasi) await s.send('Input.dispatchDragEvent', { type, x, y, data });
  if (rilascia) await s.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', buttons: 0, clickCount: 1 });
  await s.send('Input.setInterceptDrags', { enabled: false }).catch(() => {});
  await s.detach().catch(() => {});
}

async function sito(testServer, openTab, { pubblico = true, annidato = false, sparisce = false } = {}) {
  const url = testServer.asset(PNG, 'image/png');
  const nipote = testServer.html(`<!doctype html><html><body style="margin:0;height:100vh">
    <img id="nipote" src="${url}" style="position:absolute;left:10px;top:10px;width:40px;height:40px"></body></html>`, { pubblico });
  const dentro = testServer.html(`<!doctype html><html><body style="margin:0;height:100vh">
    <img id="pedina" src="${url}" style="position:absolute;left:20px;top:20px;width:48px;height:48px">
    ${annidato ? `<iframe src="${nipote}" style="position:absolute;left:100px;top:100px;width:200px;height:200px;border:0"></iframe>` : ''}
    ${sparisce ? `<script>document.getElementById('pedina').addEventListener('dragstart', (e) => {
      setTimeout(() => e.target.remove(), 0);
    });
    document.getElementById('pedina').addEventListener('dragend', () => { window.finito = true; });</script>` : ''}</body></html>`, { pubblico });
  const page = await testServer.openReady(openTab, `<!doctype html><html><head><meta charset="utf-8"><title>Gioco</title></head>
    <body style="margin:0;height:100vh"><img id="fuori" src="${url}" style="position:absolute;left:40px;top:40px;width:48px;height:48px">
    <script>window.mossi = 0; addEventListener('mousemove', (e) => { if (e.isTrusted) window.mossi++; }, true);</script>
    <iframe src="${dentro}" style="position:fixed;left:300px;top:0;width:400px;height:400px;border:0"></iframe></body></html>`);
  await expect.poll(() => page.frames().some((f) => f.url() === dentro)).toBe(true);
  await page.frames().find((f) => f.url() === dentro).waitForLoadState('domcontentloaded');
  if (annidato) {
    await expect.poll(() => page.frames().some((f) => f.url() === nipote)).toBe(true);
    await page.frames().find((f) => f.url() === nipote).waitForLoadState('domcontentloaded');
  }
  return { page, url };
}

test('riquadro d’altra origine: la pedina fra pagina e riquadro resta al gioco, poi un’immagine da fuori va all’Aiuto', async ({ app, openTab, testServer }) => {
  const { page, url } = await sito(testServer, openTab, { pubblico: true });
  const f = foto();
  await trascina(page, page.locator('#fuori'), { x: 500, y: 200, files: [f] });
  await trascina(page, page.frameLocator('iframe').locator('#pedina'), { x: 150, y: 250, files: [f] });
  await page.waitForTimeout(800);
  expect(await statoAiuto(app, page)).toMatchObject({ aperto: false, allegati: [] });
  const items = [{ mimeType: 'text/uri-list', data: url }, { mimeType: 'text/html', data: `<img src="${url}">` }];
  await lascia(page, [f], { x: 500, y: 200, items });
  await expect.poll(() => statoAiuto(app, page), { timeout: 8_000 }).toMatchObject({ aperto: true, allegati: [{ nome: 'foto 1.png' }] });
});

test('riquadro dentro un riquadro: la pedina del più interno lasciata sulla pagina resta al gioco', async ({ app, openTab, testServer }) => {
  const { page } = await sito(testServer, openTab, { pubblico: true, annidato: true });
  const f = foto();
  await trascina(page, page.frameLocator('iframe').frameLocator('iframe').locator('#nipote'), { x: 150, y: 250, files: [f] });
  await page.waitForTimeout(800);
  expect(await statoAiuto(app, page)).toMatchObject({ aperto: false, allegati: [] });
});

for (const sparisce of [false, true]) test(`pedina ${sparisce ? 'che sparisce' : 'che resta'} lasciata fuori dalla finestra: dopo, un’immagine da un altro programma va all’Aiuto`, async ({ app, openTab, testServer }) => {
  const { page, url } = await sito(testServer, openTab, { pubblico: false, sparisce });
  const fr = page.frames().find((x) => x !== page.mainFrame());
  const f = foto();
  await trascina(page, page.frameLocator('iframe').locator('#pedina'), { x: 150, y: 250, files: [f], fine: 'dragCancel', rilascia: false });
  if (sparisce) await expect.poll(() => fr.evaluate(() => !document.getElementById('pedina'))).toBe(true);
  await page.waitForTimeout(800);
  const mossiPrima = await page.evaluate(() => window.mossi);
  console.log('dragend sulla pedina staccata:', await fr.evaluate(() => window.finito === true));
  const items = [{ mimeType: 'text/uri-list', data: url }, { mimeType: 'text/html', data: `<img src="${url}">` }];
  await lascia(page, [f], { x: 150, y: 250, items });
  console.log('mousemove sulla pagina fra i due gesti:', (await page.evaluate(() => window.mossi)) - mossiPrima);
  await expect.poll(() => statoAiuto(app, page), { timeout: 8_000 }).toMatchObject({ aperto: true, allegati: [{ nome: 'foto 1.png' }] });
});
