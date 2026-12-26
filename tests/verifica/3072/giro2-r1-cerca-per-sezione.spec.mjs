// #3072, giro 2. r1: in Gestione la ricerca trova le voci anche col nome della sezione che si legge sopra di loro.
import { test, expect } from '../../fixtures/electron.mjs';
import { apriScheda, GESTIONE } from '../../helpers/gestione.mjs';
import { accendi, spegni, azzera, daOwner } from './finto.mjs';

test.beforeAll(accendi);
test.beforeEach(() => azzera());
test.afterAll(spegni);

test('r1 cercare il nome di una sezione mostra le sue voci', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  await daOwner(app);
  const g = await openTab(GESTIONE);
  await apriScheda(g, 'partenze');
  await expect(g.locator('.mg-pz-riga[data-voce="theme"]')).toBeVisible({ timeout: 15_000 });
  const sezioni = await g.locator('.mg-pz-gruppo').evaluateAll((l) => l.map((s) => ({
    nome: s.querySelector('h2').textContent, voci: s.querySelectorAll('.mg-pz-riga').length,
  })));
  expect(sezioni.length).toBeGreaterThan(5);
  const mancanti = [];
  for (const { nome, voci } of sezioni) {
    await g.locator('#pzCerca').fill(nome);
    const viste = await g.locator('.mg-pz-gruppo').evaluateAll((l, n) => {
      const s = l.find((x) => x.querySelector('h2').textContent === n);
      return s.querySelectorAll('.mg-pz-riga:not([hidden])').length;
    }, nome);
    if (viste < voci) mancanti.push(`${nome}: ${viste} di ${voci}`);
  }
  expect(mancanti).toEqual([]);
});
