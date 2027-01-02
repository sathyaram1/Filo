import { test, expect } from '@playwright/test';
import { conGestione, N } from './_gestione.mjs';

test('r3 — un’app che ha smesso di contare si riconosce nella griglia', async () => {
  test.setTimeout(120_000);
  const codice = `function calcola(feedback) { if (feedback.length > ${N}) throw new Error('rotta'); return { numero: { valore: feedback.length } }; }`;
  await conGestione([{ nome: 'Quanti', capito: 'Tutti i feedback.', codice }], async ({ page, chiedi, arriva, cella }) => {
    const id = await chiedi('quanti feedback ci sono', 'Quanti');
    await expect(cella(id).locator('.ga-numero')).toHaveText(String(N));
    const aspetto = () => cella(id).evaluate((e) => e.className + e.innerHTML);
    const prima = await aspetto();
    await arriva();
    await expect(page.locator('#panel-app')).toContainText('Non riesce a contare', { timeout: 20_000 });
    await expect.poll(aspetto, { timeout: 5000 }).not.toBe(prima);
  });
});
