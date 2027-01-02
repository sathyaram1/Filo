import { test, expect } from '@playwright/test';
import { conGestione, CONTA } from './_gestione.mjs';

const ROTTA = 'function calcola(feedback) { if (feedback.length > 10) return feedback[0].x.y; return { numero: { valore: 1 } }; }';

test('r5 — un’app che non riesce a contare non dice anche che sta contando', async () => {
  test.setTimeout(120_000);
  await conGestione([{ nome: 'Conta', capito: 'Conta.', codice: CONTA }, { nome: 'Rotta', capito: 'Rotta.', codice: ROTTA }], async ({ page, chiedi }) => {
    await chiedi('conta', 'Conta');
    await page.locator('#panel-app').getByPlaceholder('Cambia…').fill('contali in un altro modo');
    await page.keyboard.press('Enter');
    await expect(page.locator('#panel-app')).toContainText('Non riesce a contare', { timeout: 20_000 });
    await expect(page.locator('#panel-app')).not.toContainText('Sta contando', { timeout: 5000 });
  });
});
