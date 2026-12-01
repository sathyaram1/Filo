// #2786.1 — il pannello del «+» aperto su una finestra bassa: esplorazione.
import { test, expect } from './fixtures/electron.mjs';
import { join, resolve, dirname } from 'node:path';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { home } from './helpers/chatFinta.mjs';
import { homeIntera } from './helpers/tastiHome.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SHOTS = join(ROOT, 'tests', '.shots');
mkdirSync(SHOTS, { recursive: true });

test('esplora', async ({ app }) => {
  await homeIntera(app);
  const page = await home(app);
  await page.reload();
  await page.waitForLoadState('domcontentloaded');
  await expect(page.locator('#altroPiu')).toBeVisible({ timeout: 10_000 });
  console.log('H', await page.evaluate(() => [innerWidth, innerHeight]));
  await page.screenshot({ path: join(SHOTS, '2786-1-prima.png') });
  await page.locator('#altroPiu').click();
  await page.waitForTimeout(600);
  await page.screenshot({ path: join(SHOTS, '2786-1-aperto.png') });
  const info = await page.evaluate(() => {
    const r = (s) => { const n = document.querySelector(s); if (!n) return null; const b = n.getBoundingClientRect(); return [Math.round(b.top), Math.round(b.bottom), Math.round(b.left), Math.round(b.right)]; };
    const col = document.querySelector('#right');
    return { piu: r('#altroPiu'), pannello: r('#altroFuori'), x: r('#altroFuoriChiudi'), tieni: r('#tieni'), right: r('#right'), scroll: [col.scrollTop, col.scrollHeight, col.clientHeight], fuori: [...document.querySelectorAll('#altroFuori .dash-altro-app')].map((n) => n.dataset.id), vista: [...document.querySelectorAll('.dash-altro-griglia.vista .dash-altro-app')].map((n) => n.dataset.id || n.id) };
  });
  console.log('INFO', JSON.stringify(info));
});
