// #4472 giro 1, r1 — due Home aperte una dopo l'altra, una domanda diversa in ognuna: i nomi delle schede devono distinguerle.
import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, chiedi } from '../../helpers/chatFinta.mjs';
import { chiudiLaRete } from '../../helpers/copione.mjs';

const nomi = (shell) => shell.evaluate(() => [...document.querySelectorAll('#tabs .tab .title')].map((t) => t.textContent));

test('r1 una seconda Home con un\'altra domanda non prende il nome della prima', async ({ app, shell }) => {
  await chiudiLaRete(app);
  await modelloFinto(app, [{ text: 'Va bene, ecco.' }]);
  const prima = await home(app);
  await chiedi(prima, 'Ricetta del ragù');
  await expect(prima.locator('#bubbles')).toContainText('Va bene, ecco', { timeout: 15_000 });
  await shell.evaluate(() => window.filoShell.tabs.open('filo://newtab/'));
  await expect.poll(() => nomi(shell)).toEqual(['Ricetta del ragù', 'Home']);
  const seconda = await home(app);
  // La Home nuova ha finito di leggere il filo: mostra lo scambio dell'altra.
  await expect(seconda.locator('#bubbles')).toContainText('Va bene, ecco', { timeout: 15_000 });
  await chiedi(seconda, 'IVA Bianchi: quando si paga?');
  await expect.poll(() => nomi(shell), { timeout: 10_000, message: 'la seconda Home doveva dire di cosa si è scritto lì' })
    .toEqual(['Ricetta del ragù', expect.stringMatching(/^IVA Bianchi/)]);
});
