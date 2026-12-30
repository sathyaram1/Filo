// Verifica #3492 giro 7, rilievo 18: il doppio clic che apre la correzione di una frase non lascia l'audio che va avanti.
import { test, expect } from '../../fixtures/electron.mjs';
import { apri, trascrizioneFinta, trascrivi, vocale } from './lettore.mjs';

test('r18 a audio fermo, correggere una frase col doppio clic non lo fa partire', async ({ app }) => {
  await trascrizioneFinta(app);
  const p = await apri(app, vocale());
  await trascrivi(p);
  const fermo = () => p.evaluate(() => document.getElementById('suono').paused);
  expect(await fermo()).toBe(true);
  await p.locator('.au-frase').nth(1).dblclick();
  await p.waitForTimeout(800);
  await p.keyboard.type('Chiama');
  expect(await fermo(), 'l\'audio suona mentre si scrive').toBe(true);
});
