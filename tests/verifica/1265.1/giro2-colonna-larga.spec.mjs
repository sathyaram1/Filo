// Verifica #1265.1 giro 2: una combinazione più larga dell'attesa, e il tema scuro.
import { test, expect } from '../../fixtures/electron.mjs';
import { mkdirSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const SHOTS = join(resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..'), 'tests', '.shots');
const PREFERENZE = 'filo://preferences/preferences.html';
const tasti = (page, id) => page.locator(`#scorciatoieFilo .sc-riga[data-azione="${id}"] .sc-tasti`);
const rip = (page, id) => page.locator(`#scorciatoieFilo .sc-riga[data-azione="${id}"] .sc-ripristina`);
const chiedi = (app, v) => app.evaluate((_e, x) => globalThis.SN_EXECUTE_FILO_ACTION(
  { type: 'IMPOSTA_PREFERENZA', chiave: 'scorciatoia', valore: x }, { sender: null }), v);
const scelte = (app) => app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).scorciatoie || {});

for (const tema of ['light', 'dark']) {
  test(`combinazione più larga dell'attesa (${tema}): il ↺ resta fermo all'inizio e alla fine dell'ascolto, e prende il primo clic`, async ({ app, openTab }) => {
    let scelta = '';
    for (const c of ['Ctrl+Alt+Shift+PagGiù', 'Ctrl+Alt+Shift+PageDown', 'Ctrl+Alt+Shift+F11', 'Ctrl+Alt+Shift+Y']) {
      if ((await chiedi(app, `Traduci: ${c}`)).executed) { scelta = c; break; }
    }
    expect(scelta).not.toBe('');
    const page = await openTab(PREFERENZE);
    await page.emulateMedia({ colorScheme: tema });
    const t = tasti(page, 'translate-selection');
    const r = rip(page, 'translate-selection');
    await expect(r).toBeVisible();
    await r.scrollIntoViewIfNeeded();
    const misura = await page.evaluate(() => {
      const m = document.querySelector('#scorciatoieFilo .sc-misura');
      const b = document.querySelector('#scorciatoieFilo .sc-riga[data-azione="translate-selection"] .sc-tasti');
      return { misura: m ? m.getBoundingClientRect().width : -1, riga: b.getBoundingClientRect().width };
    });
    console.log('scelta', scelta, JSON.stringify(misura));
    const xPrima = (await r.boundingBox()).x;
    mkdirSync(SHOTS, { recursive: true });
    await page.locator('#sec-scorciatoie').screenshot({ path: join(SHOTS, `v1265-1-larga-${tema}-ferma.png`) });
    await t.click();
    await expect(t).toHaveText('Premi i tasti…');
    await page.locator('#sec-scorciatoie').screenshot({ path: join(SHOTS, `v1265-1-larga-${tema}-ascolto.png`) });
    expect(Math.abs((await r.boundingBox()).x - xPrima), 'il ↺ è scivolato all\'inizio dell\'ascolto').toBeLessThan(1);
    await page.keyboard.press('Escape');
    await expect(t).not.toHaveText('Premi i tasti…');
    expect(Math.abs((await r.boundingBox()).x - xPrima), 'il ↺ è scivolato alla fine dell\'ascolto').toBeLessThan(1);
    await t.click();
    await expect(t).toHaveText('Premi i tasti…');
    await r.click();
    await expect.poll(async () => (await scelte(app))['translate-selection'] || '').toBe('');
  });
}
