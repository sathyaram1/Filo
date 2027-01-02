// #4508, giro 2: «Guardate» dice quante volte il guardiano ha giudicato un'azione, e la percentuale di «Bloccate» è su quelle.
// Una volta in cui non ha risposto non è un giudizio.
import { test, expect } from '../../fixtures/electron.mjs';
import { apriContatori } from './_contatoriFinti.mjs';

test('r6 «Guardate» e la percentuale di «Bloccate» non contano i silenzi del guardiano', async ({ app, openTab }) => {
  const page = await apriContatori(app, openTab);
  const celle = page.locator('#mgCtAzioni tr.mg-ct-riga', { hasText: 'Mette file nel cestino' }).locator('td');
  await expect(celle.nth(7)).toHaveText('32');
  await expect(celle.nth(8)).toHaveText('8 (25%)');
});
