// #2890 giro 1 — un'icona trascinata dentro un gioco non apre l'Aiuto; sul pannello e sulla barra la chat la prende.
// Il trascinamento è quello che Chromium dà su Windows per un'immagine: indirizzo, HTML e il file dell'immagine.

import { test, expect } from '../../fixtures/electron.mjs';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { cartellaInCasa } from '../../helpers/percorsi.mjs';
import { neiRiquadri, nelMondoDiFilo, paginaDellAiuto } from '../../helpers/riquadri.mjs';
import { barraPage, comandaBarra, pannelloFermo } from '../../helpers/barra.mjs';

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');

function fileImmagine(nome = 'spada.png') {
  const p = join(cartellaInCasa('filo-verifica-2890-'), nome);
  writeFileSync(p, PNG);
  return p;
}

async function lascia(page, files, { x = 200, y = 200, items = [] } = {}) {
  const s = await page.context().newCDPSession(page);
  const data = { items, files, dragOperationsMask: 1 };
  for (const type of ['dragEnter', 'dragOver', 'drop']) await s.send('Input.dispatchDragEvent', { type, x, y, data });
  await s.detach().catch(() => {});
}

const comeDaPagina = (url) => [
  { mimeType: 'text/uri-list', data: url },
  { mimeType: 'text/html', data: `<img src="${url}" alt="">` },
];

const statoAiuto = (app, page) => neiRiquadri(app, page, () => ({
  aperto: !!globalThis.SN_SIDEBAR?.isOpen?.(),
  allegati: (globalThis.__filoSidebarTest?.allegati?.() || []).map((a) => a.nome),
}));

const GIOCO = `<!doctype html><html><head><meta charset="utf-8"><title>Gioco</title></head>
<body style="margin:0;height:100vh;font:16px sans-serif">
  <div id="slot" style="position:fixed;left:400px;top:50px;width:200px;height:200px;background:#cde">casella</div>
  <img id="icona" draggable="true" src="/spada.png" style="position:fixed;left:50px;top:50px;width:64px;height:64px">
  <script>
    window.ricevuti = 0;
    slot.addEventListener('dragover', (e) => e.preventDefault());
    slot.addEventListener('drop', (e) => { e.preventDefault(); window.ricevuti++; });
  </script></body></html>`;

test('lamentela: l’icona del gioco lasciata fuori dalla casella non apre l’Aiuto; sulla casella la prende il gioco', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, GIOCO);
  const url = new URL('/spada.png', page.url()).href;
  const foto = fileImmagine();
  const t0 = Date.now();
  await lascia(page, [foto], { x: 250, y: 400, items: comeDaPagina(url) });
  await page.waitForTimeout(1500);
  expect(await statoAiuto(app, page)).toEqual({ aperto: false, allegati: [] });
  await lascia(page, [foto], { x: 500, y: 150, items: comeDaPagina(url) });
  await expect.poll(() => page.evaluate(() => window.ricevuti), { timeout: 5_000 }).toBe(1);
  console.log('tempo rilascio sulla casella ms', Date.now() - t0);
  await page.waitForTimeout(500);
  expect(await statoAiuto(app, page)).toEqual({ aperto: false, allegati: [] });
});

test('lamentela in un riquadro incorporato: l’icona lasciata nel riquadro non apre l’Aiuto', async ({ app, openTab, testServer }) => {
  const dentro = testServer.html('<!doctype html><html><body style="margin:0;height:100vh;background:#eef">gioco nel riquadro</body></html>');
  const page = await testServer.openReady(openTab, `<!doctype html><html><head><meta charset="utf-8"></head>
    <body style="margin:0;height:100vh"><iframe id="r" src="${dentro}" style="position:fixed;left:0;top:0;width:400px;height:300px;border:0"></iframe></body></html>`);
  await expect.poll(() => page.frames().some((f) => f.url() === dentro && f !== page.mainFrame())).toBe(true);
  await page.frames().find((f) => f.url() === dentro).waitForLoadState('domcontentloaded');
  await lascia(page, [fileImmagine()], { x: 150, y: 150, items: comeDaPagina(new URL('/x.png', dentro).href) });
  await page.waitForTimeout(1500);
  expect(await statoAiuto(app, page)).toEqual({ aperto: false, allegati: [] });
});

test('l’icona del gioco lasciata sul pannello dell’Aiuto aperto entra come allegato', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, GIOCO);
  await nelMondoDiFilo(app, page, () => { globalThis.SN_SIDEBAR.open(); return 1; });
  const A = await paginaDellAiuto(app, page);
  await A.waitForSelector('.sn-sidebar-input textarea');
  const sul = await neiRiquadri(app, page, () => {
    const b = document.querySelector('.sn-sidebar').getBoundingClientRect();
    return { x: b.x + b.width / 2, y: b.y + b.height / 3 };
  });
  // Sopra il pannello c'è lo strato, non la pagina: il rilascio vero cade lì.
  await lascia(A, [fileImmagine()], { ...sul, items: comeDaPagina(new URL('/spada.png', page.url()).href) });
  await expect.poll(async () => (await statoAiuto(app, page)).allegati, { timeout: 8_000 }).toEqual(['spada.png']);
  expect(await page.evaluate(() => window.ricevuti)).toBe(0);
});

test('l’icona del gioco lasciata sulla barra laterale arriva all’Aiuto della pagina', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, GIOCO);
  const barra = await barraPage(app);
  await comandaBarra(app, 'clic');
  await pannelloFermo(barra);
  const box = await barra.locator('#pannello').boundingBox();
  await lascia(barra, [fileImmagine()], { x: box.x + box.width / 2, y: box.y + box.height / 2, items: comeDaPagina(new URL('/spada.png', page.url()).href) });
  await expect.poll(async () => (await statoAiuto(app, page)).allegati, { timeout: 8_000 }).toEqual(['spada.png']);
});

test('un’immagine presa da un altro programma (indirizzo, HTML e file, senza partire da Filo) lasciata su un sito va all’Aiuto', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, '<!doctype html><html><head><meta charset="utf-8"></head><body style="margin:0;height:100vh"><p>Una pagina che i file non li vuole.</p></body></html>');
  await lascia(page, [fileImmagine('foto.png')], { items: comeDaPagina('https://altro-sito.example/foto.png') });
  await expect.poll(() => statoAiuto(app, page), { timeout: 8_000 }).toEqual({ aperto: true, allegati: ['foto.png'] });
});
