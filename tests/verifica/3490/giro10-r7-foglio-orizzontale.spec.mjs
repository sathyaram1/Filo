import { test, expect } from '../../fixtures/electron.mjs';
import { home } from '../../helpers/chatFinta.mjs';
import { apri, vaiPagina } from './aiuti.mjs';

test('r7 — un foglio orizzontale fra quelli verticali si apre dal suo lato sinistro', async ({ app }) => {
  await home(app);
  const verticale = { testi: [[72, 500, 14, 'Verticale']] };
  const p = await apri(app, [verticale, verticale, { w: 842, h: 595, testi: [[72, 500, 14, 'Tabella dei consumi']] }, verticale]);
  await vaiPagina(p, 3);
  await p.waitForTimeout(800);
  const sinistra = await p.locator('.page[data-page-number="3"]').evaluate((e) => e.getBoundingClientRect().left);
  expect(sinistra, 'il bordo sinistro del foglio è sullo schermo').toBeGreaterThanOrEqual(0);
});
