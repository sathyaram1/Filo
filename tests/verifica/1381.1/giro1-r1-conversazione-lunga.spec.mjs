// #1381.1 giro 1, rilievo 1: una conversazione lunga trascinata nel campo arriva al modello senza le ultime risposte.

import { test, expect } from '../../fixtures/electron.mjs';
import { configura, conversazione, apriPronta, chiedi, chiamate } from './aiuto.mjs';

test('r1 una conversazione di qualche turno lungo trascinata nel campo porta al modello anche la sua ultima risposta', async ({ app, openTab }) => {
  test.setTimeout(60_000);
  await configura(app);
  // Tre turni da 12.000 caratteri: una conversazione a due o tre modelli ci arriva in poche domande.
  const lunga = (n) => `${'Parola lunga di prova. '.repeat(520)} fine ${n}`;
  await conversazione(app, 'Confronto lungo', [
    ['Prima domanda', lunga(1)],
    ['Seconda domanda', lunga(2)],
    ['Terza domanda', `${lunga(3)} ULTIMA-RISPOSTA-XYZ`],
  ]);
  const page = await apriPronta(openTab, 'nuova');
  const voce = page.locator('.cp-voce[data-id]', { hasText: 'Confronto lungo' });
  await voce.hover();
  await page.waitForTimeout(400);
  await voce.dragTo(page.locator('#domanda'));
  await expect(page.locator('#riferimenti .cp-rif b')).toHaveText('Confronto lungo');
  await chiedi(page, 'Cosa dice l\'ultima risposta?');
  await expect.poll(async () => (await chiamate(app)).length, { timeout: 10_000 }).toBe(1);
  const domanda = (await chiamate(app)).at(-1).messages.at(-1).content;
  expect(domanda).toContain('Terza domanda');
  expect(domanda).toContain('ULTIMA-RISPOSTA-XYZ');
});
