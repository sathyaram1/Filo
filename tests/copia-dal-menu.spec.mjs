// #1714 — le copie del tasto destro dove il sito non ha gli appunti (pagina http, riquadro di un altro sito) scrivono
// dal main; se anche il main dice no, l'avviso lo dice. «Salva link per dopo» e l'indirizzo di un'immagine data: (#1341).
// Regola: scriviNegliAppunti in src/content/actions.js.

import { test, expect } from './fixtures/electron.mjs';
import { menuDi } from './helpers/menuContestuale.mjs';

const SENTINELLA = 'FILO-1714-appunti-di-prima';
const TESTO = 'Il gatto dorme sul divano rosso';
const LINK = 'http://esempio.test/articolo-1714';
// PNG 1×1: un'immagine scritta nella pagina.
const PX = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';

const pagina = (body) => `<!doctype html><html><body style="margin:0;padding:24px;font:16px sans-serif">${body}</body></html>`;
const appunti = (app) => app.evaluate(({ clipboard }) => clipboard.readText());
const semina = (app) => app.evaluate(({ clipboard }, t) => clipboard.writeText(t), SENTINELLA);

function vociInCronologia(app, testo) {
  return app.evaluate(async (_e, t) => {
    // La cronologia ha un file suo (#1258): la tiene services/cronologiaAppunti.js, caricato alla prima copia.
    const list = globalThis.__filoAppunti ? await globalThis.__filoAppunti.leggi() : [];
    return (Array.isArray(list) ? list : []).filter((v) => v && v.text === t).length;
  }, testo);
}

// Gli appunti del sistema che non si lasciano scrivere dal main: il caso in cui nessuna strada riesce.
function mainCheRifiuta(app) {
  return app.evaluate(({ clipboard }) => {
    const no = () => { throw new Error('appunti occupati'); };
    clipboard.writeText = no;
    clipboard.write = no;
  });
}

async function seleziona(dove, selettore) {
  await dove.locator(selettore).evaluate((el) => {
    const r = document.createRange();
    r.selectNodeContents(el);
    const s = getSelection(); s.removeAllRanges(); s.addRange(r);
  });
}

async function menuSu(dove, selettore, posizione = { x: 10, y: 8 }) {
  await dove.locator(selettore).click({ button: 'right', position: posizione });
  const menu = menuDi(dove);
  await expect(menu.principale).toBeVisible();
  return menu;
}

const avviso = (dove) => dove.locator('.sn-toast').last();

test('su una pagina http Copia del tasto destro mette il testo negli appunti, una volta in cronologia, e lo dice', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, pagina(`<p id="t">${TESTO}</p>`), { pubblico: true });
  // La premessa del difetto: qui la pagina non ha gli appunti.
  expect(await page.evaluate(() => window.isSecureContext)).toBe(false);
  await semina(app);
  await seleziona(page, '#t');
  const menu = await menuSu(page, '#t');
  await menu.voce('Copia').first().click();
  await expect.poll(() => appunti(app)).toBe(TESTO);
  await expect(avviso(page)).toBeVisible();
  await expect.poll(() => vociInCronologia(app, TESTO)).toBe(1);
});

test('su una pagina http Taglia toglie il testo dal campo e lo mette negli appunti', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, pagina(`<textarea id="c" rows="3" cols="40">${TESTO}</textarea>`), { pubblico: true });
  await semina(app);
  await page.locator('#c').focus();
  await page.locator('#c').evaluate((el) => el.select());
  const menu = await menuSu(page, '#c');
  await menu.voce('Taglia').first().click();
  await expect.poll(() => appunti(app)).toBe(TESTO);
  await expect.poll(() => page.locator('#c').inputValue()).toBe('');
});

test('se nemmeno il main riesce a scrivere gli appunti, Copia lo dice e Taglia lascia il testo dov\'era', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, pagina(`<p id="t">${TESTO}</p><textarea id="c" rows="3" cols="40">${TESTO}</textarea>`), { pubblico: true });
  await semina(app);
  await mainCheRifiuta(app);

  await seleziona(page, '#t');
  let menu = await menuSu(page, '#t');
  await menu.voce('Copia').first().click();
  await expect(avviso(page)).toBeVisible();
  await expect(avviso(page)).toContainText(/appunti/i);
  expect(await appunti(app)).toBe(SENTINELLA);
  expect(await vociInCronologia(app, TESTO)).toBe(0);

  await page.keyboard.press('Escape');
  await page.locator('#c').focus();
  await page.locator('#c').evaluate((el) => el.select());
  menu = await menuSu(page, '#c');
  await menu.voce('Taglia').first().click();
  await expect(avviso(page)).toContainText(/appunti/i);
  expect(await page.locator('#c').inputValue()).toBe(TESTO);
  expect(await appunti(app)).toBe(SENTINELLA);
});

test('nel riquadro di un altro sito Copia sul testo e Condividi sul link copiano', async ({ app, openTab, testServer }) => {
  const dentro = testServer.html(pagina(`<p id="t">${TESTO}</p><p><a id="l" href="${LINK}">leggi l'articolo</a></p>`), { pubblico: true });
  const page = await testServer.openReady(openTab, pagina(`<iframe id="r" src="${dentro}" width="600" height="300"></iframe>`));
  const riquadro = page.frameLocator('#r');
  await expect(riquadro.locator('#l')).toBeVisible();
  await semina(app);

  let menu = await menuSu(riquadro, '#l', { x: 6, y: 6 });
  await menu.scegli('Condividi');
  await expect.poll(() => appunti(app)).toBe(LINK);
  await expect.poll(() => vociInCronologia(app, LINK)).toBe(1);

  await page.keyboard.press('Escape');
  await seleziona(riquadro, '#t');
  menu = await menuSu(riquadro, '#t');
  await menu.voce('Copia').first().click();
  await expect.poll(() => appunti(app)).toBe(TESTO);
  await expect.poll(() => vociInCronologia(app, TESTO)).toBe(1);
});

test('nel riquadro dello stesso sito Copia sul testo copia come prima', async ({ app, openTab, testServer }) => {
  const dentro = testServer.html(pagina(`<p id="t">${TESTO}</p>`));
  const page = await testServer.openReady(openTab, pagina(`<iframe id="r" src="${dentro}" width="600" height="200"></iframe>`));
  const riquadro = page.frameLocator('#r');
  await expect(riquadro.locator('#t')).toBeVisible();
  await semina(app);
  await seleziona(riquadro, '#t');
  const menu = await menuSu(riquadro, '#t');
  await menu.voce('Copia').first().click();
  await expect.poll(() => appunti(app)).toBe(TESTO);
});

test('«Salva link per dopo» su un link javascript: avvisa e non salva niente', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, pagina('<a id="finto" href="javascript:apri(42)">Guarda la galleria</a>'));
  const prima = await app.evaluate(async () => (await globalThis.SN_SAVED_PAGES.list()).length);
  const menu = await menuSu(page, '#finto', { x: 6, y: 6 });
  await menu.scegli('Per dopo');
  await expect(avviso(page)).toContainText(/non è un indirizzo/i);
  await page.waitForTimeout(500);
  expect(await app.evaluate(async () => (await globalThis.SN_SAVED_PAGES.list()).length)).toBe(prima);
});

test('un sito che chiede di salvare per dopo qualcosa che non è un indirizzo viene respinto dal main', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, pagina('<p>pagina</p>'));
  await page.locator('p').click();
  const r = await app.evaluate(async ({ BrowserWindow }, h) => {
    const win = BrowserWindow.getAllWindows().find((w) => w._filoTabs);
    const tab = win._filoTabs.tabs.find((t) => String(t.url || '').includes(h));
    const code = 'chrome.runtime.sendMessage({ type: "save_link", url: "javascript:alert(1)", title: "x" })';
    return tab.view.webContents.executeJavaScriptInIsolatedWorld(999, [{ code }]);
  }, new URL(page.url()).host);
  expect(r).toMatchObject({ ok: false });
  const voci = await app.evaluate(async () => (await globalThis.SN_SAVED_PAGES.list()).map((p) => p.url));
  expect(voci).not.toContain('javascript:alert(1)');
});

test('su un\'immagine dentro un link le due voci dicono quale indirizzo prendono, e ognuna prende il suo', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, pagina(`<a id="a" href="${LINK}"><img id="img" src="/foto-1714.png" width="160" height="120" style="background:#e07b39"></a>`));
  const foto = new URL('/foto-1714.png', page.url()).href;
  await semina(app);
  let menu = await menuSu(page, '#img');
  const condividi = menu.icona('share').first();
  await expect(condividi).toHaveAttribute('aria-label', 'Condividi link');
  await menu.scegli(condividi);
  await expect.poll(() => appunti(app)).toBe(LINK);

  await page.keyboard.press('Escape');
  menu = await menuSu(page, '#img');
  await menu.variante(menu.icona('share').first(), 'Condividi l\'indirizzo dell\'immagine');
  await expect.poll(() => appunti(app)).toBe(foto);
});

test('l\'indirizzo di un\'immagine scritta nella pagina (data:) si copia intero e l\'avviso dice cos\'è', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, pagina(`<img id="img" src="${PX}" width="120" height="120">`));
  await semina(app);
  const menu = await menuSu(page, '#img');
  await menu.scegli('Condividi');
  await expect.poll(() => appunti(app)).toBe(PX);
  await expect(avviso(page)).toContainText(/scritta nella pagina/i);
  await expect(avviso(page)).toContainText(String(PX.length));
  await page.screenshot({ path: 'tests/.shots/copia-dal-menu-data.png' }).catch(() => {});
});
