// #501 — il tasto destro sul filmatino muto di una scheda mette in cima le azioni della scheda (il collegamento), poi
// quelle del video; un video vero dentro un collegamento tiene prima le sue.

import { test, expect } from './fixtures/electron.mjs';
import { menuDi } from './helpers/menuContestuale.mjs';

const DELLA_SCHEDA = ['openTab', 'saveForLater', 'share'];
const DEL_VIDEO = ['playPause', 'mute', 'speed'];
const misura = 'position:absolute;inset:0;width:100%;height:100%;background:#8a5a44';

// Le icone in vista, nell'ordine in cui si leggono, per verbo.
const inVista = (menu) => menu.locator('.sn-menu-row:not(.sn-menu-altro) .sn-menu-row-btn[data-sn-icon-id]')
  .evaluateAll((els) => els.map((e) => e.dataset.snVerbo));

async function menuSu(page, selettore) {
  await page.locator(selettore).click({ button: 'right', position: { x: 30, y: 30 } });
  const menu = menuDi(page);
  await expect(menu.principale).toBeVisible();
  return menu;
}

async function chiudi(page, menu) {
  await page.keyboard.press('Escape');
  await expect(menu.pannelli).toHaveCount(0);
}

const SCHEDE = {
  'il filmatino dentro il collegamento': (h) => `<a href="${h}" style="position:absolute;inset:0">
    <video id="qui" muted autoplay loop playsinline style="${misura}"></video></a>`,
  'il filmatino steso sopra il collegamento': (h) => `<a href="${h}" style="position:absolute;inset:0"></a>
    <video id="qui" muted autoplay loop playsinline style="${misura}"></video>`,
  'un velo dentro il collegamento, sopra il filmatino': (h) => `<a href="${h}" style="position:absolute;inset:0">
    <video muted autoplay loop playsinline style="${misura}"></video><span id="qui" style="position:absolute;inset:0"></span></a>`,
  'un velo sopra a tutto': (h) => `<a href="${h}" style="position:absolute;inset:0"></a>
    <video muted autoplay loop playsinline style="${misura}"></video><span id="qui" style="position:absolute;inset:0"></span>`,
};
const pagina = (dentro) => `<!doctype html><title>Elenco</title><body style="margin:0;padding:24px;font:16px sans-serif">
  <div style="position:relative;width:320px;height:180px">${dentro}</div></body>`;

async function primaLaScheda(come, { app, openTab, testServer }, foto = '') {
  const meta = testServer.asset(Buffer.from('<!doctype html><title>Il video</title><p>il video</p>'), 'text/html');
  const page = await testServer.openReady(openTab, pagina(SCHEDE[come](meta)));
  const menu = await menuSu(page, '#qui');
  if (foto) await menu.principale.screenshot({ path: foto });
  const verbi = await inVista(menu);
  expect(verbi.slice(0, 3)).toEqual(DELLA_SCHEDA);
  for (const v of DEL_VIDEO) expect(verbi, `«${v}» resta in vista`).toContain(v);
  await menu.icona('openTab').first().click();
  await expect.poll(() => app.evaluate(({ webContents }, u) => webContents.getAllWebContents().some((w) => w.getURL() === u), meta)).toBe(true);
}

test('filmatino dentro il collegamento: le azioni della scheda in cima, e la prima la apre', async ({ app, openTab, testServer }) => {
  await primaLaScheda('dentro', { app, openTab, testServer });
});
test('filmatino steso sopra il collegamento: le azioni della scheda in cima, e la prima la apre', async ({ app, openTab, testServer }) => {
  await primaLaScheda('sopra', { app, openTab, testServer }, 'tests/.shots/501-filmatino.png');
});
test('filmatino sotto un velo del collegamento: le azioni della scheda in cima, e la prima la apre', async ({ app, openTab, testServer }) => {
  await primaLaScheda('veloDentro', { app, openTab, testServer });
});
test('filmatino e collegamento sotto un velo: le azioni della scheda in cima, e la prima la apre', async ({ app, openTab, testServer }) => {
  await primaLaScheda('veloSopra', { app, openTab, testServer });
});

test('un video vero dentro un collegamento, con l\'audio o coi controlli, tiene prima i suoi comandi', async ({ openTab, testServer }) => {
  const page = await testServer.openReady(openTab, `<!doctype html><title>Video</title><body style="padding:24px">
    <a href="https://example.com/a"><video id="audio" width="320" height="140" style="background:#333"></video></a>
    <a href="https://example.com/b"><video id="controlli" muted controls width="320" height="140" style="background:#333"></video></a>
    <video id="solo" muted autoplay loop width="320" height="140" style="background:#333"></video></body>`);
  for (const sel of ['#audio', '#controlli', '#solo']) {
    const menu = await menuSu(page, sel);
    expect((await inVista(menu)).slice(0, 3), sel).toEqual(DEL_VIDEO);
    await chiudi(page, menu);
  }
});

test('togliere l\'audio a un video vero dal menu non ne cambia l\'ordine; ridarlo a un filmatino sì', async ({ openTab, testServer }) => {
  const page = await testServer.openReady(openTab, `<!doctype html><title>Video</title><body style="padding:24px">
    <a href="https://example.com/a"><video id="vero" width="320" height="140" style="background:#333"></video></a>
    <a href="https://example.com/b"><video id="esca" muted width="320" height="140" style="background:#333"></video></a></body>`);
  const muto = (id) => page.evaluate((x) => document.getElementById(x).muted, id);

  let menu = await menuSu(page, '#vero');
  await menu.icona('mute').first().click();
  await expect.poll(() => muto('vero')).toBe(true);
  await expect(menu.pannelli).toHaveCount(0);
  menu = await menuSu(page, '#vero');
  expect((await inVista(menu)).slice(0, 3)).toEqual(DEL_VIDEO);
  await chiudi(page, menu);

  menu = await menuSu(page, '#esca');
  expect((await inVista(menu)).slice(0, 3)).toEqual(DELLA_SCHEDA);
  await menu.icona('mute').first().click();
  await expect.poll(() => muto('esca')).toBe(false);
  await expect(menu.pannelli).toHaveCount(0);
  menu = await menuSu(page, '#esca');
  expect((await inVista(menu)).slice(0, 3)).toEqual(DEL_VIDEO);
});
