import { test, expect } from '@playwright/test';
import { conGestione, CONTA } from './_gestione.mjs';

test('r9 — «Numero o parole» porta il cursore nel campo anche a ricerca già aperta', async () => {
  test.setTimeout(120_000);
  await conGestione([{ nome: 'Conta', capito: 'Conta.', codice: CONTA }], async ({ page, cella }) => {
    const campo = page.locator('#mgSearchInput');
    await cella('cerca').click();
    await expect(campo).toBeFocused();
    await page.keyboard.type('178');
    await page.keyboard.press('Enter');
    await page.locator('#mgList .mg-item').first().click();
    await cella('cerca').click();
    await expect(campo).toBeVisible();
    await expect(campo).toBeFocused();
  });
});
