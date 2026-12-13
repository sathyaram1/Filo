// Verifica #1878, rilievo 1: una risposta fermata a metà resta nella richiesta (prefisso stabile) ma ci sta due volte,
// la copia salvata e quella della scheda, per tutti i turni dopo. Modello finto e nessuna rete.

import { test, expect } from '../../fixtures/electron.mjs';
import { modello, chiamate, apriHome, scrivi, sempreInCoda } from './aiuti.mjs';

test('r1 una risposta fermata a metà, poi due messaggi: resta al suo posto, una volta sola', async ({ app, openTab }) => {
  test.setTimeout(180_000);
  await modello(app, [{ text: 'Ciao!' }, { scorre: 'C\'era una volta' }, { text: 'Va bene.' }, { text: 'Prego.' }]);
  const home = await apriHome(openTab);
  await scrivi(app, home, 'ciao');
  await home.locator('#input').fill('raccontami una storia lunga');
  await home.locator('#sendBtn').click();
  await expect(home.locator('.dash-bubble-filo', { hasText: 'C\'era una volta' })).toBeVisible({ timeout: 15_000 });
  await home.waitForTimeout(800);
  await home.locator('#stopBtn').click();
  await expect(home.locator('#sendBtn')).toBeVisible({ timeout: 15_000 });
  await scrivi(app, home, 'basta così');
  await scrivi(app, home, 'grazie');
  const ch = await chiamate(app);
  expect(ch).toHaveLength(4);
  sempreInCoda(ch);
  for (const i of [2, 3]) {
    expect(JSON.stringify(ch[i]).match(/C'era una volta/g), `richiesta ${i + 1}: la parte scritta arriva al modello una volta sola`).toHaveLength(1);
  }
});
