import { test, expect } from '@playwright/test';
import { conGestione, CONTA } from './_gestione.mjs';

for (const [strada, apri] of [
  ['dal «+»', async (page) => {
    await page.locator('.gp-piu').click();
    await page.locator('.gp-voce[data-id="priorita"]').click();
  }],
  ['col tasto destro', async (page, cella) => {
    await cella('priorita').click({ button: 'right', position: { x: 4, y: 4 } });
    await page.getByText('Apri', { exact: true }).click();
  }],
]) {
  test(`r8 — «Code per priorità» si apre ${strada}`, async () => {
    test.setTimeout(120_000);
    await conGestione([{ nome: 'Quanti', capito: 'Tutti.', codice: CONTA }], async ({ page, cella }) => {
      await cella('archived').click({ position: { x: 20, y: 12 } });
      const archiviati = Number(await cella('archived').locator('.ga-numero').innerText());
      await expect(page.locator('#mgList .mg-item')).toHaveCount(archiviati);
      await apri(page, cella);
      await expect(page.locator('#mgList .mg-item')).toHaveCount(Number(await cella('queue').locator('.ga-numero').innerText()));
    });
  });
}
