// #4505, giro 1, rilievo 3: approvato un evento dall'elenco, la riga dice cosa resta da fare, come la home.
import { test, expect } from '../../fixtures/electron.mjs';
import { modello, gmailDietro } from '../../helpers/postaInChat.mjs';
import { PREF, righe, chiama, giro, faiIlGiro, mailDiOggi } from './aiuti.mjs';

test('r3 l\'evento approvato dice a schermo che va ancora salvato nel calendario', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(120_000);
  await modello(app, [{ text: 'ok' }]);
  await giro(app, [
    chiama('posta_letta', { riassunto: 'La visita è fissata.', fatti: [] }),
    chiama('promemoria', { azione: 'evento', titolo: 'Controllo', data: '2029-10-22', ora: '15:45', luogo: 'via Roma 3' }),
  ]);
  await gmailDietro(app, shell, openTab, testServer, { posta: [mailDiOggi()] });
  await faiIlGiro(app);
  const pref = await openTab(PREF);
  await expect(righe(pref)).toHaveCount(1, { timeout: 15_000 });
  await righe(pref).getByRole('button', { name: 'Approva' }).click();
  // «Il calendario ha l'evento davanti: salvalo lì», o «Il computer non ha aperto nessun calendario. L'evento è nel file …».
  await expect(pref.locator('body')).toContainText(/Il calendario ha l'evento davanti|non ha aperto nessun calendario/, { timeout: 20_000 });
});
