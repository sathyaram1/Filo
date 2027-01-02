import { test, expect } from '@playwright/test';
import { conGestione, CONTA, N } from './_gestione.mjs';

// Cinque campi cifrati per feedback: ognuno si apre una volta sola.
test('r5 — alla prima apertura ogni feedback cifrato si apre una volta sola', async () => {
  test.setTimeout(120_000);
  await conGestione([{ nome: 'Quanti', capito: 'Tutti.', codice: CONTA }], async ({ app, page }) => {
    await page.evaluate(() => window.__mgTest.whenReady());
    expect(await app.evaluate(() => globalThis.__filoChiaroGestione.aperteInTutto())).toBeLessThanOrEqual(N * 5);
  });
});
