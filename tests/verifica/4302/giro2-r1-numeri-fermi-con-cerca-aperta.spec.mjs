import { test, expect } from '@playwright/test';
import { conGestione, CONTA } from './_gestione.mjs';

test('r1 — con Cerca aperta i numeri della griglia seguono i feedback che arrivano', async () => {
  test.setTimeout(120_000);
  await conGestione([{ nome: 'Conta', capito: 'Conta.', codice: CONTA }], async ({ page, cella, arriva }) => {
    await cella('cerca').click();
    await expect(page.locator('#mgSearchInput')).toBeFocused();
    await arriva();
    await expect(cella('inbox').locator('.ga-numero')).toHaveText('121', { timeout: 8000 });
  });
});
