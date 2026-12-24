// #3072, giro 1. r1: «Ogni voce delle Preferenze ha "Torna alla partenza" nel tasto destro».
import { test, expect } from '../../fixtures/electron.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';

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
