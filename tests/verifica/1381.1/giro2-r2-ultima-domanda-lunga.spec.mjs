// #1381.1 giro 2, rilievo 2: una conversazione la cui ultima domanda è lunga (un documento incollato) trascinata nel
// campo arriva al modello senza la risposta.

import { test, expect } from '../../fixtures/electron.mjs';
import { configura, conversazione, apriPronta, chiedi, chiamate } from './aiuto.mjs';

test('r2 una conversazione con un documento lungo incollato porta al modello anche la risposta', async ({ app, openTab }) => {
  test.setTimeout(60_000);
  await configura(app);
  // Circa 90.000 caratteri: una ventina di pagine, sotto il massimo di una domanda.
  const doc = 'Riga del documento incollato. '.repeat(3000);
  await conversazione(app, 'Riassunto documento', [[`Riassumi questo: ${doc}`, 'RIASSUNTO-XYZ il documento parla di righe.']]);
  const page = await apriPronta(openTab, 'nuova');
  const voce = page.locator('.cp-voce[data-id]', { hasText: 'Riassunto documento' });
  await voce.hover();
  await page.waitForTimeout(400);
  await voce.dragTo(page.locator('#domanda'));
  await expect(page.locator('#riferimenti .cp-rif b')).toHaveText('Riassunto documento');
  await chiedi(page, 'Continua dal riassunto');
  await expect.poll(async () => (await chiamate(app)).length, { timeout: 10_000 }).toBe(1);
  expect((await chiamate(app)).at(-1).messages.at(-1).content).toContain('RIASSUNTO-XYZ');
});
