// Verifica #1714 giro 1: le copie del tasto destro rifatte coi passi dell'utente, su casi che le prove del lavoro
// non toccano (pagina http con dentro un riquadro di un altro sito, immagine scritta nella pagina lunga, link vero salvato).

import { test, expect } from '../../fixtures/electron.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';

const SENTINELLA = 'FILO-1714-verifica-prima';
const TESTO = 'Una frase da copiare dal riquadro incorporato';
const LINK = 'http://esempio.test/verifica-1714';
const pagina = (body) => `<!doctype html><html><body style="margin:0;padding:24px;font:16px sans-serif">${body}</body></html>`;
const appunti = (app) => app.evaluate(({ clipboard }) => clipboard.readText());
const semina = (app) => app.evaluate(({ clipboard }, t) => clipboard.writeText(t), SENTINELLA);
const avviso = (dove) => dove.locator('.sn-toast').last();

async function seleziona(dove, selettore) {
  await dove.locator(selettore).evaluate((el) => {
    const r = document.createRange();
    r.selectNodeContents(el);
    const s = getSelection(); s.removeAllRanges(); s.addRange(r);
  });
}

async function menuSu(dove, selettore, posizione = { x: 8, y: 8 }) {
  await dove.locator(selettore).click({ button: 'right', position: posizione });
  const menu = menuDi(dove);
  await expect(menu.principale).toBeVisible();
  return menu;
}

test('pagina http con dentro il riquadro di un altro sito: Copia e Condividi nel riquadro copiano', async ({ app, openTab, testServer }) => {
  const dentro = testServer.html(pagina(`<p id="t">${TESTO}</p><p><a id="l" href="${LINK}">apri</a></p>`));
  const page = await testServer.openReady(openTab, pagina(`<iframe id="r" src="${dentro}" width="600" height="300"></iframe>`), { pubblico: true });
  expect(await page.evaluate(() => window.isSecureContext)).toBe(false);
  const riquadro = page.frameLocator('#r');
  await expect(riquadro.locator('#t')).toBeVisible();

  await semina(app);
  await seleziona(riquadro, '#t');
  let menu = await menuSu(riquadro, '#t');
  await menu.voce('Copia').first().click();
  await expect.poll(() => appunti(app)).toBe(TESTO);
  await expect.poll(async () => (await page.locator('.sn-toast').count()) + (await riquadro.locator('.sn-toast').count())).toBeGreaterThan(0);

  await page.keyboard.press('Escape');
  await semina(app);
  menu = await menuSu(riquadro, '#l', { x: 4, y: 4 });
  await menu.scegli('Condividi');
  await expect.poll(() => appunti(app)).toBe(LINK);
});

test('un\'immagine scritta nella pagina lunga 60.000 caratteri si copia intera e l\'avviso dice la lunghezza', async ({ app, openTab, testServer }) => {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="120" height="120"><!-- ${'x'.repeat(45000)} --><rect width="120" height="120" fill="#e07b39"/></svg>`;
  const src = `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`;
  const page = await testServer.openReady(openTab, pagina(`<img id="img" src="${src}" width="120" height="120">`));
  await expect.poll(() => page.locator('#img').evaluate((el) => el.complete && el.naturalWidth)).toBeTruthy();
  await semina(app);
  const menu = await menuSu(page, '#img');
  await menu.scegli('Condividi');
  await expect.poll(() => (appunti(app)).then((t) => t.length)).toBe(src.length);
  expect(await appunti(app)).toBe(src);
  await expect(avviso(page)).toContainText(/scritta nella pagina/i);
  await expect(avviso(page)).toContainText(src.length.toLocaleString('it-IT'));
});

test('«Per dopo» su un link vero lo salva ancora', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, pagina(`<a id="v" href="${LINK}">Leggi l'articolo</a>`));
  const prima = await app.evaluate(async () => (await globalThis.SN_SAVED_PAGES.list()).map((p) => p.url));
  expect(prima).not.toContain(LINK);
  const menu = await menuSu(page, '#v', { x: 6, y: 6 });
  await menu.scegli('Per dopo');
  await expect.poll(() => app.evaluate(async () => (await globalThis.SN_SAVED_PAGES.list()).map((p) => p.url))).toContain(LINK);
});
