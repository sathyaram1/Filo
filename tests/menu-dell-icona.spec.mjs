// #2556 — il menu di un'icona del tasto destro (varianti, combinazione, blocca, che cosa fa, la chat), il trascinamento
// che scambia e blocca, l'ordine dall'uso e l'anteprima al passaggio. Le combinazioni a menu chiuso: combinazioni.spec.mjs.

import { test, expect } from './fixtures/electron.mjs';
import { menuDi } from './helpers/menuContestuale.mjs';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const SHOTS = resolve(dirname(fileURLToPath(import.meta.url)), '.shots');
mkdirSync(SHOTS, { recursive: true });
const LAYOUT = fileURLToPath(new URL('../src/main/services/layoutIcone.js', import.meta.url));

const SITO = `<!doctype html><html><head><title>Icona</title></head>
  <body style="margin:0;padding:40px;font:16px sans-serif;height:1400px;background:#fdf6e3">
  <p id="testo">Un paragrafo di prova da selezionare col mouse.</p>
  <p><a id="vai" href="https://esempio.it/pagina">un collegamento</a></p>
  <p><textarea id="campo" rows="3" cols="50">Una frase scritta nel campo, da tagliare.</textarea></p>
  <div id="riquadro" style="width:300px;height:120px;background:#cde">riquadro</div>
  </body></html>`;

const disposizione = (app) => app.evaluate(async () => (await globalThis.chrome.storage.local.get('sn_icon_layout')).sn_icon_layout || null);
const ICONE = '.sn-menu:not(.sn-menu-sub) .sn-menu-griglia [data-sn-icon-id]';
const inVista = (menu) => menu.locator(ICONE)
  .evaluateAll((els) => els.filter((e) => e.getClientRects().length && !e.closest('.sn-menu-altro')).map((e) => e.dataset.snIconId));

async function trascina(menu, da, a) {
  const [p, q] = [await da.boundingBox(), await a.boundingBox()];
  await menu.mouse.move(p.x + p.width / 2, p.y + p.height / 2);
  await menu.mouse.down();
  await menu.mouse.move(p.x + p.width / 2 + 8, p.y + p.height / 2 + 2, { steps: 3 });
  await menu.mouse.move(q.x + q.width / 2, q.y + q.height / 2, { steps: 6 });
  await menu.mouse.up();
}

test('il menu dell\'icona dice cosa fa, blocca e sblocca, e una combinazione già presa dice di chi è', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, SITO);
  const menu = menuDi(page);
  await page.locator('#vai').click({ button: 'right' });
  const icona = menu.locator(ICONE).first();
  await expect(icona).toBeVisible();
  const id = await icona.getAttribute('data-sn-icon-id');
  await icona.click({ button: 'right' });
  const sub = menu.sottomenu;
  await expect(sub).toBeVisible();
  await expect(sub.locator('.sn-menu-info').filter({ hasText: /\w{3}/ }).first()).toBeVisible();
  await expect(sub).toContainText('Altro: chiedi a Filo');
  await page.screenshot({ path: resolve(SHOTS, 'menu-dell-icona.png') });
  await menu.superficie.screenshot({ path: resolve(SHOTS, 'menu-dell-icona-strato.png') });

  // Blocca e sblocca sul posto.
  await sub.locator('.sn-menu-item', { hasText: 'Blocca qui' }).click();
  await expect(sub.locator('.sn-menu-item', { hasText: 'Sblocca' })).toBeVisible();
  expect((await disposizione(app)).bloccate).toContain(id);
  await sub.locator('.sn-menu-item', { hasText: 'Sblocca' }).click();
  await expect(sub.locator('.sn-menu-item', { hasText: 'Blocca qui' })).toBeVisible();
  expect((await disposizione(app)).bloccate).not.toContain(id);

  // Il tasto destro su una voce del menu dell'icona non fa niente.
  await sub.locator('.sn-menu-item').first().click({ button: 'right' });
  await expect(menu.sottomenu).toHaveCount(1);

  // Una combinazione di Filo: detto subito, e da chi.
  await sub.locator('.sn-menu-combinazione').click();
  await expect(sub.locator('.sn-menu-combinazione')).toContainText('Premi i tasti');
  await menu.tastiera.press('Control+T');
  await expect(sub.locator('.sn-menu-combinazione-no')).toContainText('Ctrl+T');
  await menu.superficie.screenshot({ path: resolve(SHOTS, 'menu-dell-icona-presa.png') });
  // Esc annulla la scelta, non chiude il menu.
  await menu.tastiera.press('Escape');
  await expect(sub).toBeVisible();
});

test('trascinata su un\'altra le due si scambiano e la trascinata resta bloccata', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, SITO);
  const menu = menuDi(page);
  await page.locator('#vai').click({ button: 'right' });
  await expect(menu.piu).toBeVisible();
  const prima = await inVista(menu);
  expect(prima.length).toBeGreaterThan(2);
  const di = (id) => menu.locator(`.sn-menu:not(.sn-menu-sub) .sn-menu-griglia [data-sn-icon-id="${id}"]`);
  await trascina(menu, di(prima[0]), di(prima[2]));
  const voluto = [prima[2], prima[1], prima[0], ...prima.slice(3)];
  await expect.poll(() => inVista(menu)).toEqual(voluto);
  await expect.poll(async () => (await disposizione(app))?.bloccate || []).toEqual([prima[0]]);
  // Sul «+»: va fra le rare.
  await trascina(menu, di(prima[1]), menu.piu);
  await expect.poll(() => inVista(menu)).not.toContain(prima[1]);
  await page.keyboard.press('Escape');
  await page.locator('#vai').click({ button: 'right' });
  await expect(menu.piu).toBeVisible();
  expect((await inVista(menu)).slice(0, 2)).toEqual([prima[2], prima[0]]);
});

test('un\'azione usata molto si avvicina al clic il giorno dopo, mai a menu aperto e non in giornata', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, SITO);
  const menu = menuDi(page);
  await page.locator('#vai').click({ button: 'right' });
  await expect(menu.piu).toBeVisible();
  const prima = await inVista(menu);
  expect(prima.length).toBeGreaterThan(2);
  const ultima = prima.at(-1);
  await page.keyboard.press('Escape');
  const usa = async (n) => {
    for (let i = 0; i < n; i++) await app.evaluate((_e, [file, id]) => process.mainModule.require(file).usata('link', id), [LAYOUT, ultima]);
  };
  await usa(12);
  await page.locator('#vai').click({ button: 'right' });
  await expect(menu.piu).toBeVisible();
  expect(await inVista(menu), 'nello stesso giorno non si muove niente').toEqual(prima);
  // Il giorno dopo.
  await app.evaluate(async () => {
    const { sn_icon_usi: u } = await globalThis.chrome.storage.local.get('sn_icon_usi');
    await globalThis.chrome.storage.local.set({ sn_icon_usi: { ...u, giorno: '2020-01-01' } });
  });
  await usa(1);
  await page.waitForTimeout(300);
  expect(await inVista(menu), 'a menu aperto non si muove niente').toEqual(prima);
  await page.keyboard.press('Escape');
  await page.locator('#vai').click({ button: 'right' });
  await expect.poll(async () => (await inVista(menu))[0]).toBe(ultima);
});

test('l\'anteprima: il testo tagliato sbiadisce dopo un attimo, il resto ha il contorno, e uscendo sparisce', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, SITO);
  const menu = menuDi(page);
  await page.locator('#campo').evaluate((t) => { t.focus(); t.setSelectionRange(4, 25); });
  const b = await page.locator('#campo').boundingBox();
  await page.mouse.click(b.x + 80, b.y + 14, { button: 'right' });
  const taglia = menu.icona('cut');
  await expect(taglia).toBeAttached();
  if (!(await taglia.isVisible())) await menu.piu.click();
  await taglia.hover();
  await expect(menu.nome).toContainText('Taglia', { timeout: 120 });
  await expect(menu.locator('.sn-menu-velo[data-sn-effetto="cut"]')).toHaveCount(1);
  await menu.superficie.screenshot({ path: resolve(SHOTS, 'anteprima-taglia-strato.png') });
  await expect(page.locator('#campo')).toHaveValue('Una frase scritta nel campo, da tagliare.');
  await menu.icona('copy').hover();
  await expect(menu.locator('.sn-menu-velo')).toHaveCount(0);
  await page.keyboard.press('Escape');

  // «Apri in una scheda nuova» segna il posto nella fila delle schede.
  await page.locator('#vai').click({ button: 'right' });
  await menu.icona('openTab').hover();
  const fila = app.windows().find((w) => /index\.html/.test(w.url()));
  await expect(fila.locator('.link-posto')).toBeVisible();
  await fila.screenshot({ path: resolve(SHOTS, 'anteprima-scheda.png') });
  await menu.icona('share').hover();
  await expect(fila.locator('.link-posto')).toBeHidden();
});
