// #3072, giro 5, r1: un elenco di siti rifiutato in Gestione resta scritto, e l'avviso dice quale sito non va.
import { test, expect } from '../../fixtures/electron.mjs';
import { accendi, spegni, azzera, stato, riga, gestioneDaOwner } from './finto.mjs';

test.beforeAll(accendi);
test.beforeEach(() => azzera());
test.afterAll(spegni);

test('r1 un sito scritto male non cancella gli altri appena scritti, e l\'avviso lo nomina', async ({ app, openTab }) => {
  const page = await gestioneDaOwner(app, openTab);
  const siti = riga(page, 'blocklist').locator('textarea');
  await siti.fill('uno.it\ndue.it\ntre');
  await siti.blur();
  await expect(page.locator('.mg-toast.show')).toContainText('Non l’ho cambiata');
  await expect(siti).toHaveValue(/uno\.it\s+due\.it/);
  await expect(page.locator('.mg-toast')).toContainText('tre');
});

test('r1 un guasto del server non cancella l\'elenco appena scritto', async ({ app, openTab }) => {
  const page = await gestioneDaOwner(app, openTab);
  stato.guasto = 500;
  const siti = riga(page, 'blocklist').locator('textarea');
  await siti.fill('uno.it\ndue.it');
  await siti.blur();
  await expect(page.locator('.mg-toast.show')).toContainText('Non l’ho cambiata');
  await expect(siti).toHaveValue(/uno\.it\s+due\.it/);
});
