// #3072, giro 1. r2: in Gestione l'owner vede ogni impostazione col suo valore di partenza, anche quelle che da lì non si
// cambiano.
import { test, expect } from '../../fixtures/electron.mjs';
import { apriScheda, GESTIONE } from '../../helpers/gestione.mjs';
import { accendi, spegni, azzera, daOwner } from './finto.mjs';

test.beforeAll(accendi);
test.beforeEach(() => azzera());
test.afterAll(spegni);

test('r2 in Gestione una voce che si cambia solo con una versione nuova mostra il suo valore di partenza', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  await daOwner(app);
  const g = await openTab(GESTIONE);
  await apriScheda(g, 'partenze');
  const riga = (v) => g.locator(`.mg-pz-riga[data-voce="${v}"]`);
  await expect(riga('theme')).toBeVisible({ timeout: 15_000 });
  const attesi = await app.evaluate(() => Object.fromEntries(['security.blockPopups', 'autonomia.livello', 'terminal.enabled']
    .map((p) => [p, globalThis.SN_ELENCO_IMPOSTAZIONI.leggibile(p, globalThis.SN_ELENCO_IMPOSTAZIONI.partenzaDelCodice(p))])));
  for (const [v, valore] of Object.entries(attesi)) {
    const detto = await riga(v).evaluate((r) => [r, ...r.querySelectorAll('*')].map((n) => `${n.textContent} ${n.title || ''}`).join(' '));
    expect(detto.toLowerCase(), v).toContain(valore.toLowerCase());
  }
});
