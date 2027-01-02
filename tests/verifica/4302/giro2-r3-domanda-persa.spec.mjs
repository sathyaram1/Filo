import { test, expect } from '@playwright/test';
import { conGestione, CONTA } from './_gestione.mjs';

const R = [{ nome: 'Conta', capito: 'Conta.', codice: CONTA }];
const SECONDA = 'quante fusioni a settimana per origine';

test('r3 — la seconda domanda, scritta mentre Filo scrive la prima app, non si perde', async () => {
  test.setTimeout(120_000);
  await conGestione(R, async ({ app, page }) => {
    await app.evaluate((_e, r) => {
      globalThis.__chieste = 0;
      process.mainModule.require(`${process.cwd()}/src/main/services/appGestione.js`).imposta({ scrive: { stima: async () => 0, chiama: async () => {
        globalThis.__chieste += 1;
        await new Promise((ok) => setTimeout(ok, 4000));
        return { text: JSON.stringify(r), usd: 0 };
      } } });
    }, R[0]);
    await page.locator('.gp-piu').click();
    const campo = page.getByPlaceholder('Cosa vuoi sapere?');
    await campo.fill('quanti feedback ci sono');
    await page.keyboard.press('Enter');
    await expect(page.locator('.ga-nuova')).toContainText('sta scrivendo');
    await campo.fill(SECONDA);
    await page.keyboard.press('Enter');
    await expect.poll(() => page.evaluate(() => window.__mgTest.scritte().length), { timeout: 20_000 }).toBeGreaterThan(0);
    await page.waitForTimeout(1000);
    // O Filo ha preso anche la seconda, o la frase è ancora nel campo.
    if (await app.evaluate(() => globalThis.__chieste) > 1) return;
    if (!(await campo.isVisible())) await page.locator('.gp-piu').click();
    await expect(campo).toHaveValue(SECONDA, { timeout: 3000 });
  });
});

test('r3 — la domanda non ancora inviata si ritrova se la pagina si ricarica', async () => {
  test.setTimeout(120_000);
  await conGestione(R, async ({ page, cella }) => {
    await page.locator('.gp-piu').click();
    await page.getByPlaceholder('Cosa vuoi sapere?').pressSequentially(SECONDA);
    await page.waitForTimeout(1500);
    await page.reload();
    await expect(cella('inbox').locator('.ga-numero')).toHaveText('120', { timeout: 30_000 });
    const campo = page.getByPlaceholder('Cosa vuoi sapere?');
    if (!(await campo.isVisible())) await page.locator('.gp-piu').click();
    await expect(campo).toHaveValue(SECONDA, { timeout: 5000 });
  });
});
