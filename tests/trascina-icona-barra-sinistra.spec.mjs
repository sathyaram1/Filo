// #2890 — un'icona presa dalla fila del tasto destro non apre la barra laterale appena parte il gesto: la apre solo il
// puntatore portato sul lato sinistro, e tornando a destra si richiude. Col menu nella pagina e nello strato.

import { test, expect } from './fixtures/electron.mjs';
import { menuDi } from './helpers/menuContestuale.mjs';
import { barraPage, statoBarra, pannelloFermo } from './helpers/barra.mjs';

const pausa = (ms) => new Promise((r) => setTimeout(r, ms));
const SITO = `<!doctype html><html><head><title>Gioco</title></head>
  <body style="margin:0;padding:40px;font:16px sans-serif;height:1200px">
  <div id="vuoto" style="margin-left:380px;height:300px"></div>
  </body></html>`;

async function fermo(loc) {
  let prima = null;
  for (let i = 0; i < 40; i++) {
    const ora = await loc.boundingBox();
    if (ora && prima && ['x', 'y', 'width', 'height'].every((k) => Math.abs(ora[k] - prima[k]) < 0.5)) return ora;
    prima = ora;
    await pausa(120);
  }
  return prima;
}

// La barra resta chiusa per tutto `ms`: un'apertura anche breve fa fallire.
async function restaChiusa(app, ms = 1200) {
  const fine = Date.now() + ms;
  while (Date.now() < fine) {
    expect((await statoBarra(app)).aperta).toBe(false);
    await pausa(100);
  }
}

async function prova(app, openTab, testServer) {
  const page = await testServer.openReady(openTab, SITO);
  const barra = await barraPage(app);
  const prima = (await statoBarra(app)).bar;
  await page.locator('#vuoto').click({ button: 'right', position: { x: 40, y: 40 } });
  const menu = menuDi(page);
  const fila = menu.locator('.sn-menu-row:not(.sn-menu-altro)');
  await expect(fila).toBeVisible();
  const icona = await fermo(fila.locator('.sn-menu-row-btn[data-sn-icon-id]').first());
  const m = menu.superficie;
  expect(icona.x).toBeGreaterThan(300);
  expect((await statoBarra(app)).aperta).toBe(false);

  // Il gesto parte e va a destra e in basso, lontano dal bordo: la barra non si apre.
  await m.mouse.move(icona.x + icona.width / 2, icona.y + icona.height / 2);
  await m.mouse.down();
  await m.mouse.move(icona.x + 20, icona.y + 20, { steps: 4 });
  await m.mouse.move(icona.x + 120, icona.y + 140, { steps: 8 });
  await restaChiusa(app);
  // Anche a metà strada verso sinistra resta chiusa: il lato sinistro è il bordo, non tutto ciò che sta a sinistra del menu.
  await m.mouse.move(160, icona.y + 60, { steps: 8 });
  await restaChiusa(app, 600);

  // Sul lato sinistro si apre, e chi torna a destra la richiude.
  await m.mouse.move(20, icona.y + 60, { steps: 6 });
  await expect.poll(async () => (await statoBarra(app)).aperta).toBe(true);
  await pannelloFermo(barra);
  await m.mouse.move(400, icona.y + 60, { steps: 8 });
  await expect.poll(async () => (await statoBarra(app)).aperta).toBe(false);

  // Lasciata lontano dalla barra, la barra resta chiusa e nessuna icona si sposta.
  await m.mouse.up();
  await restaChiusa(app, 800);
  expect((await statoBarra(app)).bar).toEqual(prima);
}

test('un\'icona della fila trascinata lontano dal bordo non apre la barra; sul lato sinistro sì', async ({ app, openTab, testServer }) => {
  test.setTimeout(60_000);
  await prova(app, openTab, testServer);
});

test.describe('col menu nello strato sopra la scheda', () => {
  test.use({ stratoDelMenu: true });

  test('anche lì la barra si apre solo sul lato sinistro', async ({ app, openTab, testServer }) => {
    test.setTimeout(60_000);
    await prova(app, openTab, testServer);
  });
});
