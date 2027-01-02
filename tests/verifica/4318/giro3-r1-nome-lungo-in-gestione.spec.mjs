// Giro 3: il nome lungo di un'app di Gestione scritta a parole si legge tutto nell'elenco del «+», o nell'hover.
import { test, expect } from '@playwright/test';
import { join } from 'node:path';
import { chiudiApp } from '../../fixtures/electron.mjs';
import { cartellaTemporanea, togliCartella } from '../../helpers/percorsi.mjs';
import { gestioneGrande, avviaGrande } from '../../helpers/gestioneGrande.mjs';
import { primaFinestra } from '../../helpers/primaFinestra.mjs';

const NOME = 'Feedback arrivati di notte dagli utenti col telefono Android';

test('r1 il nome di 60 caratteri di un’app di Gestione si legge intero nell’elenco', async () => {
  test.setTimeout(120_000);
  const userData = cartellaTemporanea('filo-giro3-');
  const app = await avviaGrande(userData, gestioneGrande(360, join(userData, 'documenti-finti.json')));
  try {
    await app.evaluate((_e, nome) => {
      const M = process.mainModule.require(`${process.cwd()}/src/main/services/appGestione.js`);
      const codice = 'function calcola(f) { return { numero: { valore: f.length, ids: f.map((x) => x.id) } }; }';
      M.imposta({ scrive: { stima: async () => 0.001, chiama: async () => ({ text: JSON.stringify({ nome, capito: 'Conta.', codice }), usd: 0 }) } });
    }, NOME);
    const shell = await primaFinestra(app);
    await shell.evaluate(() => window.filoShell.tabs.open('filo://manage/manage.html'));
    let page = null;
    await expect.poll(() => { page = app.windows().find((w) => w.url().startsWith('filo://manage')) || null; return !!page; }, { timeout: 20_000 }).toBe(true);
    await expect(page.locator('.gp-app[data-id="inbox"]')).toBeVisible({ timeout: 20_000 });
    await page.locator('.gp-piu').click();
    await page.getByPlaceholder('Cosa vuoi sapere?').fill('quanti arrivano di notte');
    await page.keyboard.press('Enter');
    await expect(page.locator('#panel-app .ga-titolo')).toHaveText(NOME, { timeout: 20_000 });
    await page.locator('.gp-piu').click();
    const voce = page.locator('.gp-elenco .gp-voce', { hasText: NOME });
    await voce.hover();
    const letto = await voce.evaluate((b, nome) => {
      const n = b.querySelector('.ev-nome');
      return n.scrollHeight <= n.clientHeight + 1 || [b.title, b.dataset.tip].some((t) => String(t || '').includes(nome));
    }, NOME);
    expect(letto, 'il nome è tagliato e l’hover non lo dice').toBe(true);
  } finally {
    await chiudiApp(app).catch(() => {});
    togliCartella(userData);
  }
});
