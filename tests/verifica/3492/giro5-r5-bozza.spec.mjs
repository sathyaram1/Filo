// Verifica #3492 giro 5, rilievo 5: ciò che si sta scrivendo nel lettore si salva da solo.
import { test, expect } from '../../fixtures/electron.mjs';
import { apri, chiudi, trascrizioneFinta, trascrivi, vocale } from './lettore.mjs';

test('r5 una correzione non ancora confermata sopravvive alla chiusura della scheda', async ({ app, shell }) => {
  await trascrizioneFinta(app);
  const file = vocale();
  let p = await apri(app, file);
  await trascrivi(p);
  await p.locator('.au-frase', { hasText: 'muro' }).first().dblclick();
  await p.keyboard.press('End');
  await p.keyboard.type(' E mezzo.');
  await p.waitForTimeout(3000);
  await chiudi(app, shell);
  p = await apri(app, file);
  await expect(p.locator('#scorre')).toContainText('E mezzo');
});

test('r5 una domanda scritta a metà sopravvive alla ricarica della scheda', async ({ app }) => {
  const p = await apri(app, vocale());
  await p.locator('#chiedi').fill('domanda a metà');
  await p.waitForTimeout(2000);
  await p.reload();
  await expect(p.locator('#chiedi')).toHaveValue('domanda a metà');
});
