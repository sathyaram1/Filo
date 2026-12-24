// #3072, giro 1. r1: «Ogni voce delle Preferenze ha "Torna alla partenza" nel tasto destro».
// r2: in Gestione l'owner vede ogni impostazione col suo valore di partenza, anche quelle che da lì non si cambiano.
import { test, expect } from '../../fixtures/electron.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';
import { apriScheda, GESTIONE } from '../../helpers/gestione.mjs';
import { accendi, spegni, azzera, daOwner } from './finto.mjs';

test.beforeAll(accendi);
test.beforeEach(() => azzera());
test.afterAll(spegni);

const VOCI = {
  'il colore delle schede': (p) => p.locator('#tabcol-opacita_tab'),
  'un colore dell\'aspetto': (p) => p.locator('#tok-accent'),
  'una scorciatoia di Filo': (p) => p.locator('#sec-scorciatoie .sc-tasti').first(),
  'il livello di autonomia': (p) => p.locator('label:has(#autonomia-automatico)').first(),
  'i siti col tasto destro loro': (p) => p.getByText('uno.it', { exact: true }).first(),
};

for (const [nome, dove] of Object.entries(VOCI)) {
  test(`r1 ${nome}: il tasto destro offre «Torna alla partenza»`, async ({ app, openTab }) => {
    test.setTimeout(90_000);
    await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({
      menuDelSito: { siti: ['uno.it'] }, tabColor: { opacita_tab: 0.2 }, autonomia: { livello: 'conservativo' },
      themeTokens: { accent: '#112233' }, scorciatoie: { spiega: 'Alt+J' },
    }));
    const page = await openTab('filo://preferences/preferences.html');
    await page.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1');
    const el = dove(page);
    await expect(el).toBeAttached({ timeout: 10_000 });
    await page.evaluate(() => document.querySelectorAll('details').forEach((d) => { d.open = true; }));
    await el.scrollIntoViewIfNeeded();
    await el.click({ button: 'right' });
    await expect(menuDi(page).principale).toBeVisible({ timeout: 8_000 });
    await expect(menuDi(page).voce('Torna alla partenza')).not.toHaveCount(0, { timeout: 3_000 });
  });
}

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
