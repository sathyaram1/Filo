// #3927 giro 1, rilievo 1 — col testo Enorme altri riquadri della home restano lontani da ciò che indicano.

import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, ripristina, chiedi } from '../../helpers/chatFinta.mjs';
import { homeIntera } from '../../helpers/tastiHome.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';
import { segniDi, riquadroDelSegno } from '../../helpers/segniDelCorrettore.mjs';

async function homeGrande(app) {
  await homeIntera(app);
  let page = await home(app);
  await page.evaluate(() => window.filo.message({ type: window.SN_MSG.MSG.UPDATE_SETTINGS, settings: { textScale: 1.5 } }));
  await page.reload();
  page = await home(app);
  await expect.poll(() => page.evaluate(() => document.documentElement.style.zoom)).toBe('1.5');
  await expect(page.locator('#altroPiu')).toBeVisible({ timeout: 10_000 });
  return page;
}
const allaHome = (app, msg) => app.evaluate(({ webContents }, m) => {
  for (const w of webContents.getAllWebContents()) if (w.getURL().startsWith('filo://newtab')) w.send('filo:broadcast', m);
}, msg);
const stacco = (da, lungo, dB, lB) => Math.max(0, dB - (da + lungo), da - (dB + lB));
const lontano = (r, a) => Math.max(stacco(r.x, r.width, a.x, a.width), stacco(r.y, r.height, a.y, a.height));

test('r1 la spiegazione di una parola in corsivo si apre accanto alla parola', async ({ app }) => {
  test.setTimeout(60_000);
  const page = await homeGrande(app);
  await modelloFinto(app, [{ text: 'Quando scrivi un indirizzo il {{DNS|Traduce il nome di un sito nel suo numero.}} risponde subito.' }]);
  try {
    await chiedi(page, 'come fa il browser?');
    const parola = page.locator('.dash-bubble-md .filo-spiega', { hasText: 'DNS' }).last();
    await expect(parola).toBeVisible({ timeout: 15_000 });
    await page.waitForTimeout(800);
    await parola.hover();
    const riquadro = page.locator('.filo-spiega-riquadro').first();
    await expect(riquadro).toBeVisible();
    expect(lontano(await riquadro.boundingBox(), await parola.boundingBox())).toBeLessThan(20);
  } finally { await ripristina(app); }
});

test('r1 la sottolineatura di un errore di scrittura sta sotto la parola, nel campo', async ({ app }) => {
  test.setTimeout(60_000);
  const page = await homeGrande(app);
  await page.locator('#input').click();
  await page.keyboard.type('ciiao come stai ', { delay: 20 });
  await allaHome(app, { type: '_spell:native', word: 'ciiao', suggestions: ['ciao'], segnoPerLeProve: true });
  const segno = await riquadroDelSegno(segniDi(page, '.sn-spell-overlay *', { hasText: 'ciiao' }).first(), { timeout: 10_000 });
  expect(lontano(segno, await page.locator('#input').boundingBox())).toBeLessThan(10);
});

test('r1 trascinando una scheda sul campo, la cornice che dice «lascia qui» sta intorno al campo', async ({ app }) => {
  test.setTimeout(60_000);
  const page = await homeGrande(app);
  await page.evaluate(() => {
    const vera = Element.prototype.attachShadow;
    Element.prototype.attachShadow = function (o) { const s = vera.call(this, o); if (this.localName === 'filo-luce') window.__luce = s; return s; };
  });
  const campo = await page.locator('#inputForm').boundingBox();
  const tipo = await page.evaluate(() => window.SN_MSG.MSG.SCHEDA_TRASCINATA);
  await allaHome(app, { type: tipo, fase: 'sopra', x: Math.round(campo.x + 60), y: Math.round(campo.y + campo.height / 2), scheda: { id: 1, titolo: 'Un sito', url: 'https://example.org/', icona: '' } });
  await expect.poll(() => page.evaluate(() => !!(window.__luce && window.__luce.firstChild))).toBe(true);
  await page.waitForTimeout(400);
  const luce = await page.evaluate(() => { const r = window.__luce.firstChild.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; });
  for (const k of ['x', 'y', 'width', 'height']) expect(Math.abs(luce[k] - campo[k]), `${k}: ${luce[k]} per ${campo[k]}`).toBeLessThan(15);
});

test('r1 il riquadro delle segnalazioni si apre intero nella finestra, col suo Invia', async ({ app }) => {
  test.setTimeout(60_000);
  const page = await homeGrande(app);
  await page.mouse.click(640, 400, { button: 'right' });
  await menuDi(page).scegli('Invia feedback');
  await expect(page.locator('.sn-fb-overlay').first()).toBeVisible({ timeout: 8_000 });
  const invia = page.locator('.sn-fb-overlay button', { hasText: 'Invia' }).last();
  await page.waitForTimeout(600);
  await page.screenshot({ path: 'tests/.shots/audit3927-feedback.png' });
  const r = await invia.boundingBox();
  const vw = await page.evaluate(() => innerWidth);
  expect(r.x + r.width, `Invia: ${JSON.stringify(r)} in una finestra larga ${vw}`).toBeLessThanOrEqual(vw);
});
