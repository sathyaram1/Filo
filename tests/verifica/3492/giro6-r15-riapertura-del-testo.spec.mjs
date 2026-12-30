// Verifica #3492 giro 6, rilievo 15: riaperto un parlato trascritto, il testo mostra il punto dove si era arrivati.
import { test, expect } from '../../fixtures/electron.mjs';
import { apri, chiudi, trascrizioneFinta, trascrivi, vocale } from './lettore.mjs';

test('r15 riaprendo una registrazione lunga la frase dove eri è in vista', async ({ app, shell }) => {
  test.setTimeout(120_000);
  await trascrizioneFinta(app);
  const file = vocale(1500);
  const p = await apri(app, file);
  await trascrivi(p);
  await p.locator('.au-frase').nth(40).click();
  await p.waitForTimeout(1500);
  await p.locator('#play').click();
  await p.waitForTimeout(1500);
  await chiudi(app, shell);
  const q = await apri(app, file);
  await expect.poll(() => q.evaluate(() => document.getElementById('suono').currentTime)).toBeGreaterThan(1000);
  await expect(q.locator('.au-frase.ora')).toBeInViewport({ timeout: 5000 });
});
