import { test, expect } from '@playwright/test';
import { conGestione, CONTA, N } from './_gestione.mjs';

test('r4 — un’app che non finisce il calcolo non ritarda i numeri delle altre', async () => {
  test.setTimeout(180_000);
  await conGestione([
    { nome: 'Quanti', capito: 'Tutti i feedback.', codice: CONTA },
    { nome: 'Infinita', capito: 'Non finisce.', codice: 'function calcola(feedback) { while (feedback.length > 10) {} return { numero: { valore: 1 } }; }' },
  ], async ({ page, chiedi, arriva, cella }) => {
    const id = await chiedi('quanti feedback ci sono', 'Quanti');
    await chiedi('una che non finisce', 'Infinita');
    await expect(page.locator('#panel-app')).toContainText('Il calcolo non finisce', { timeout: 40_000 });
    const t0 = Date.now();
    await arriva();
    await expect(cella(id).locator('.ga-numero')).toHaveText(String(N + 1), { timeout: 60_000 });
    expect(Date.now() - t0).toBeLessThan(5000);
  });
});
