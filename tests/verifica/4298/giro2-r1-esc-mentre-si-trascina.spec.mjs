// #4298, verifica giro 2: Esc mentre si trascina un'app non annulla lo spostamento. Nella home sì.
import { copyFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { test, expect } from '../../fixtures/electron.mjs';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';

const nella = (p, id) => p.locator(`.gp-app[data-id="${id}"]`);
const ordine = (p) => p.evaluate(() => [...document.querySelectorAll('.gp-app')].map((n) => n.dataset.id).join(' '));
const centro = async (l) => { const b = await l.boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2]; };
async function apri(app, openTab) {
  await openTab('filo://newtab/');
  const foto = join(cartellaTemporanea('foto-'), 'caffe.jpg');
  copyFileSync(join(process.cwd(), 'tests', 'fixtures', 'marchi', 'foto-caffe.jpg'), foto);
  await app.evaluate(({ BrowserWindow }, url) => { BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.openTab(url, { fileDelComputer: true }); }, pathToFileURL(foto).href);
  let p = null;
  await expect.poll(() => !!(p = app.windows().find((w) => w.url().includes('foto.html?f='))), { timeout: 20_000 }).toBe(true);
  await expect.poll(() => p.evaluate(() => !!window.SN_FOTO_RITOCCO?.attiva()?.pronta()), { timeout: 15_000 }).toBe(true);
  await p.locator('.pd-striscia').click();
  await expect(nella(p, 'condividi')).toBeInViewport({ ratio: 1 });
  return p;
}

test('r1 Esc mentre si trascina un\'app la lascia dov\'era', async ({ app, openTab }) => {
  const p = await apri(app, openTab);
  const prima = await ordine(p);
  await p.mouse.move(...await centro(nella(p, 'copri')));
  await p.mouse.down();
  await p.mouse.move(...await centro(nella(p, 'condividi')), { steps: 8 });
  await expect(p.locator('.gp-fantasma')).toHaveCount(1);
  await p.keyboard.press('Escape');
  await expect.soft(p.locator('.gp-fantasma')).toHaveCount(0);
  await p.mouse.up();
  await p.waitForTimeout(500);
  expect(await ordine(p)).toBe(prima);
});
