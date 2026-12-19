// #2220, #3082 — le copie del tasto destro arrivano negli appunti anche col menu nello strato, dove la pagina non ha il
// fuoco: il testo con la sua formattazione (#1434.2) e l'immagine li scrive il main, la pagina solo se il main dice no.

import { test, expect } from './fixtures/electron.mjs';
import { menuDi } from './helpers/menuContestuale.mjs';
import { nelMondoDiFilo, statoDi } from './helpers/riquadri.mjs';

// Un PNG 8x8 valido: Chromium decodifica l'immagine prima di metterla negli appunti, e uno rotto li lascia vuoti.
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAAfElEQVR4nAXBkQIAIAxF0T4sjuM4jsePx+PxOI7vZ3VOwzrqeCc62anO7bzesIEGPohBDmpwB280bKKJT2KSk5rcyZsNW2jhi1jkohZ38VbDNtr4Jja5qc3dvN2wgw5+iEMe6nAP7zTMkOFGGGmUcY1nDRMSLkKkKHHF0wef/nCBGwtw9wAAAABJRU5ErkJggg==', 'base64');
// Il 2x2 con il blocco dei dati guasto (controllo zlib sbagliato) che usano altre prove: un sito può servirne uno così.
const PNG_ROTTO = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAFklEQVQImWP8z8DwnwEJMDKgAQYGAH8IBAFwbpVFAAAAAElFTkSuQmCC', 'base64');

const SITO = (img) => `<!doctype html><html><head><title>Appunti</title></head>
  <body style="margin:0;padding:40px;font:16px sans-serif">
  <p id="testo">Un pezzo <b>in grassetto</b> e uno normale.</p>
  <img id="foto" src="${img}" width="160" height="90" alt="Un quadratino">
  </body></html>`;

async function apri(app, openTab, testServer, png = PNG) {
  const page = await testServer.openReady(openTab, SITO(testServer.asset(png, 'image/png')));
  await page.waitForFunction(() => document.getElementById('foto').complete);
  await app.evaluate(({ clipboard }) => clipboard.clear());
  return page;
}

// Gli appunti della pagina chiusi nel mondo di Filo: quello che arriva negli appunti l'ha scritto il main.
const senzaAppuntiDellaPagina = (app, page) => nelMondoDiFilo(app, page, () => {
  const no = () => Promise.reject(new DOMException('Document is not focused.', 'NotAllowedError'));
  navigator.clipboard.write = no;
  navigator.clipboard.writeText = no;
  return true;
});

const avviso = (app, page, testo) =>
  expect.poll(async () => (await statoDi(app, page, '.sn-toast'))?.testo || '', { timeout: 8000 }).toContain(testo);

// Il contenuto degli appunti per tipo, letto dal main: quello che trova chi incolla in un altro programma.
const negliAppunti = (app, tipo) => app.evaluate(async ({ clipboard }, t) => {
  for (const voce of await clipboard.read()) {
    if (!voce.types.includes(t)) continue;
    const blob = await voce.getType(t);
    return t.startsWith('image/') ? Buffer.from(await blob.arrayBuffer()).length : await blob.text();
  }
  return null;
}, tipo);

async function copiaImmagine(page) {
  const menu = menuDi(page);
  await page.locator('#foto').click({ button: 'right' });
  const copia = menu.locator('.sn-menu-row:not(.sn-menu-altro) [data-sn-verbo="copy"]');
  await expect(copia).toHaveAttribute('aria-label', 'Copia immagine');
  await copia.click();
}

async function copiaSelezione(page) {
  await page.evaluate(() => {
    const r = document.createRange();
    r.selectNodeContents(document.getElementById('testo'));
    getSelection().removeAllRanges();
    getSelection().addRange(r);
  });
  const t = await page.locator('#testo').boundingBox();
  await page.mouse.click(t.x + 30, t.y + t.height / 2, { button: 'right' });
  await menuDi(page).locator('.sn-menu-griglia [data-sn-verbo="copy"]').click();
}

test('«Copia immagine» dal tasto destro mette l\'immagine negli appunti (#3082)', async ({ app, openTab, testServer }) => {
  const page = await apri(app, openTab, testServer);
  await copiaImmagine(page);
  await expect.poll(() => app.evaluate(({ clipboard }) => clipboard.has('image/png')), { timeout: 15_000 }).toBe(true);
  expect(await negliAppunti(app, 'image/png')).toBeGreaterThan(0);
  await avviso(app, page, 'Copiato');
});

test('l\'immagine la scrive il main anche quando la pagina non può (#3082)', async ({ app, openTab, testServer }) => {
  const page = await apri(app, openTab, testServer);
  await senzaAppuntiDellaPagina(app, page);
  await copiaImmagine(page);
  await expect.poll(() => app.evaluate(({ clipboard }) => clipboard.has('image/png')), { timeout: 15_000 }).toBe(true);
  await avviso(app, page, 'Copiato');
});

test('un\'immagine che non si lascia copiare lo dice, invece di un «Copiato» con gli appunti vuoti', async ({ app, openTab, testServer }) => {
  const page = await apri(app, openTab, testServer, PNG_ROTTO);
  await copiaImmagine(page);
  await avviso(app, page, 'Non sono riuscito a copiare l\'immagine');
  expect(await app.evaluate(({ clipboard }) => clipboard.has('image/png'))).toBe(false);
});

test('«Copia» di una selezione col grassetto porta negli appunti anche la formattazione, scritta dal main (#2220)', async ({ app, openTab, testServer }) => {
  const page = await apri(app, openTab, testServer);
  await senzaAppuntiDellaPagina(app, page);
  await copiaSelezione(page);
  await expect.poll(() => negliAppunti(app, 'text/plain'), { timeout: 15_000 }).toBe('Un pezzo in grassetto e uno normale.');
  expect(await negliAppunti(app, 'text/html')).toMatch(/<b>in grassetto<\/b>/);
  await avviso(app, page, 'Copiato');
});
