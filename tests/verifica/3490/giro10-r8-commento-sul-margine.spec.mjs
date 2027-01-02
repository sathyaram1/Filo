import { test, expect } from '../../fixtures/electron.mjs';
import { home } from '../../helpers/chatFinta.mjs';
import { apri } from './aiuti.mjs';

test('r8 — il commento lasciato da altri sul margine destro si legge intero', async ({ app }) => {
  await home(app);
  const p = await apri(app, [{
    testi: [[72, 500, 14, 'Il recesso costa 300 euro']],
    nota: { posto: [520, 700, 540, 720], testo: 'Chiedere al legale se il recesso vale anche per il deposito cauzionale' },
  }]);
  await p.locator('.annotationLayer .textAnnotation').first().hover();
  const aperto = p.locator('.annotationLayer .popup:visible').first();
  await expect(aperto).toContainText('deposito cauzionale');
  await p.waitForTimeout(600);
  const r = await aperto.evaluate((e) => ({ destra: e.getBoundingClientRect().right, schermo: innerWidth }));
  expect(r.destra, 'sta tutto sullo schermo').toBeLessThanOrEqual(r.schermo);
});
