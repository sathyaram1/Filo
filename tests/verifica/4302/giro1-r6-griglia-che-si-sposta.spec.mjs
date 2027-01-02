import { test, expect } from '@playwright/test';
import { conGestione, CONTA } from './_gestione.mjs';

test('r6 — la griglia resta dov’è passando da un’app corta a una che scorre', async () => {
  test.setTimeout(120_000);
  await conGestione([{ nome: 'Quanti', capito: 'Tutti.', codice: CONTA }], async ({ page, cella }) => {
    const x = async (scheda) => {
      await page.evaluate((t) => window.__mgTest.setTab(t), scheda);
      await expect(page.locator(`#panel-${scheda}`)).toBeVisible();
      await page.waitForTimeout(1500);
      return (await cella('inbox').boundingBox()).x;
    };
    const ferma = await x('utenti');
    expect(await x('automation')).toBe(ferma);
  });
});
