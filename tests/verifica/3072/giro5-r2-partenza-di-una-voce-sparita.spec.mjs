// #3072, giro 5, r2: la partenza di un'impostazione che una versione nuova ha tolto si può togliere da Gestione.
import { test, expect } from '../../fixtures/electron.mjs';
import { accendi, spegni, azzera, metti, stato, gestioneDaOwner } from './finto.mjs';

test.beforeAll(accendi);
test.beforeEach(() => azzera());
test.afterAll(spegni);

test('r2 il valore di un\'impostazione che Filo non ha più si toglie, e l\'avviso sparisce', async ({ app, openTab }) => {
  metti({ 'vecchiaVoce.attiva': true });
  const page = await gestioneDaOwner(app, openTab);
  const avviso = page.locator('#pzScartate');
  await expect(avviso).toContainText('vecchiaVoce.attiva');
  await avviso.getByRole('button', { name: 'Togli il valore' }).click({ timeout: 5_000 });
  await expect.poll(() => Object.keys(stato.partenze)).toEqual([]);
  await expect(avviso).toBeHidden();
});
