// #437 — prendere l'indirizzo di qualcosa che non è un indirizzo (javascript:, testo qualsiasi) non riempie gli appunti
// e lo dice. Nel menu a icone prendere l'indirizzo è Condividi (#3069.5). Un'immagine scritta nella pagina (data:image/)
// invece si copia, per decisione di #456: tests/copia-dal-menu.spec.mjs.
// Le prove asseriscono il comportamento: gli appunti restano la sentinella scritta dal test, e arriva un avviso.

import { test, expect } from './fixtures/electron.mjs';
import { menuDi } from './helpers/menuContestuale.mjs';

const SENTINELLA = 'FILO-437-appunti-intatti';

// PNG 1×1: il contenuto di un filmato senza indirizzo.
const PX = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';

function pageHtml(body) {
  return `<!doctype html><html><body style="padding:24px;font:16px sans-serif">${body}</body></html>`;
}

async function seedClipboard(app) {
  await app.evaluate(({ clipboard }, testo) => clipboard.writeText(testo), SENTINELLA);
}

function readClipboard(app) {
  return app.evaluate(({ clipboard }) => clipboard.readText());
}

async function openMenuOn(page, selector) {
  await page.locator(selector).click({ button: 'right', position: { x: 8, y: 8 } });
  const menu = menuDi(page);
  await expect(menu.locator('.sn-menu')).toBeVisible();
  return menu;
}

// L'indirizzo dell'elemento: il clic sull'aeroplanino (sul link il collegamento, su un'immagine sola il suo indirizzo).
const prendiIndirizzo = (menu) => menu.scegli('Condividi');

test('#437 Condividi su un link javascript: non riempie gli appunti e avvisa', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, pageHtml(
    '<a id="finto" href="javascript:apriGalleria(42)">Guarda la galleria</a>',
  ));
  await seedClipboard(app);

  const menu = await openMenuOn(page, '#finto');
  await prendiIndirizzo(menu);

  await expect(page.locator('.sn-toast')).toContainText(/non è un indirizzo/i);
  await expect.poll(() => readClipboard(app), { timeout: 5000 }).toBe(SENTINELLA);
  await page.screenshot({ path: 'tests/.shots/copy-url-not-an-address.png' }).catch(() => {});
});

test('#437 l\'indirizzo di un\'immagine con sorgente javascript: non riempie gli appunti e avvisa', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, pageHtml(
    '<img id="rotta" src="javascript:caricaFoto()" width="120" height="120" style="background:#e07b39">',
  ));
  await seedClipboard(app);

  const menu = await openMenuOn(page, '#rotta');
  await prendiIndirizzo(menu);

  await expect(page.locator('.sn-toast')).toContainText(/non è un indirizzo/i);
  await expect.poll(() => readClipboard(app), { timeout: 5000 }).toBe(SENTINELLA);
});

test('#437 un filmato senza indirizzo si condivide dalla pagina, mai con la sua stringa data:', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, pageHtml(
    `<video id="v" src="${PX}" width="320" height="180" style="background:#333"></video>`,
  ));
  await seedClipboard(app);

  const menu = await openMenuOn(page, '#v');
  await prendiIndirizzo(menu);

  await expect.poll(() => readClipboard(app), { timeout: 5000 }).toBe(page.url());
});

test('#437 "Condividi link" su un href che non è un indirizzo non riempie gli appunti', async ({ app, openTab, testServer }) => {
  // Senza sistema di condivisione nativo "Condividi link" ripiega sulla copia:
  // è lo stesso cammino, e deve dire la stessa cosa.
  const page = await testServer.openReady(openTab, pageHtml(
    '<a id="finto" href="javascript:condividi()">Condividi questo</a>',
  ));
  await seedClipboard(app);

  const menu = await openMenuOn(page, '#finto');
  await menu.locator('button', { hasText: 'Condividi link' }).first().click();

  await expect(page.locator('.sn-toast')).toBeVisible();
  await expect.poll(() => readClipboard(app), { timeout: 5000 }).toBe(SENTINELLA);
});

// ─── nessuna regressione: gli indirizzi veri si copiano come prima ───────────

test('#437 gli indirizzi veri finiscono ancora negli appunti', async ({ app, openTab, testServer }) => {
  const href = 'https://example.com/articolo-vero';
  const page = await testServer.openReady(openTab, pageHtml(
    `<a id="vero" href="${href}">Un collegamento vero</a>
     <img id="foto" src="/foto.png" width="120" height="120" style="background:#e07b39">`,
  ));
  const fotoUrl = new URL('/foto.png', page.url()).href;

  await seedClipboard(app);
  const menuLink = await openMenuOn(page, '#vero');
  await prendiIndirizzo(menuLink);
  await expect.poll(() => readClipboard(app), { timeout: 8000 }).toBe(href);

  await page.keyboard.press('Escape');
  await seedClipboard(app);
  const menuImg = await openMenuOn(page, '#foto');
  await prendiIndirizzo(menuImg);
  await expect.poll(() => readClipboard(app), { timeout: 8000 }).toBe(fotoUrl);
});
