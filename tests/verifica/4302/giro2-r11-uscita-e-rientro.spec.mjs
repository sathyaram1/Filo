import { test, expect } from '@playwright/test';
import { conGestione, CONTA, N } from './_gestione.mjs';

test('r11 — uscita e rientro dell’owner con Gestione aperta: le app scritte tornano a contare', async () => {
  test.setTimeout(120_000);
  await conGestione([{ nome: 'Conta', capito: 'Conta.', codice: CONTA }], async ({ app, page, chiedi, arriva, cella }) => {
    const id = await chiedi('conta', 'Conta');
    await expect(cella(id).locator('.ga-numero')).toHaveText(String(N));
    // Ciò che l'uscita dall'account fa nel main; la pagina resta aperta.
    await app.evaluate(() => {
      globalThis.__filoAuth.isAdmin = () => false;
      globalThis.__filoChiaroGestione.dimentica();
      globalThis.__filoAppGestione.motore.dimentica();
    });
    await page.waitForTimeout(1000);
    await app.evaluate(() => { globalThis.__filoAuth.isAdmin = () => true; });
    await arriva();
    await expect(cella('inbox').locator('.ga-numero')).toHaveText('121', { timeout: 10_000 });
    await expect(cella(id).locator('.ga-numero')).toHaveText(String(N + 1), { timeout: 10_000 });
  });
});
