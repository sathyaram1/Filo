import { test, expect } from '../../fixtures/electron.mjs';
import { avvia, collegati, mostrati, ferma, CUFFIE } from './avvio.mjs';

test.afterEach(({ app }) => ferma(app));

test('r2 cuffie collegate da Filo («Audio su…») e staccate subito dopo: lo staccato compare', async ({ app }) => {
  await avvia(app);
  await collegati(app, []);
  // Come fa bluetoothAccesi.js quando collega da sé e lo dice col suo avviso.
  await app.evaluate(() => globalThis.SN_AVVISI_CENTRO_MAIN.taci(['A']));
  await collegati(app, [CUFFIE]);
  await app.evaluate(() => globalThis.SN_AVVISI_CENTRO_MAIN.libera(['A']));
  expect(await mostrati(app), 'il collegamento lo dice «Audio su…»').toEqual([]);
  await collegati(app, []);
  await expect.poll(() => mostrati(app), { timeout: 5000 }).toEqual(['staccato']);
});
