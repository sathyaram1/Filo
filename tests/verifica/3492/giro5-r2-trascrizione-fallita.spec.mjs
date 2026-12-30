// Verifica #3492 giro 5, rilievo 2: una trascrizione non riuscita si può rifare anche dopo aver riaperto il file.
import { test, expect } from '../../fixtures/electron.mjs';
import { apri, chiudi, trascrizioneFinta, trascrivi, vocale } from './lettore.mjs';

test('r2 senza rete la trascrizione non parte: riaperto il file, «Trascrivi» c\'è ancora e funziona', async ({ app, shell }) => {
  await trascrizioneFinta(app, { rotta: true });
  const file = vocale();
  let p = await apri(app, file);
  await p.locator('[data-proposta="trascrivi"]').click({ timeout: 20_000 });
  await p.waitForTimeout(5000);
  await chiudi(app, shell);
  await trascrizioneFinta(app);
  p = await apri(app, file);
  await trascrivi(p);
});
