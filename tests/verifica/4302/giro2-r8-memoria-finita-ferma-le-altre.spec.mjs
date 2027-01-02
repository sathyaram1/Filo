import { test, expect } from '@playwright/test';
import { conGestione, CONTA, N } from './_gestione.mjs';

const BOMBA = 'function calcola(feedback) { if (feedback.length < 10) return { numero: { valore: 1 } }; const a = []; for (;;) a.push(new Array(5e6).fill(Math.random())); }';

test('r8 — un’app che finisce la memoria non ferma i numeri delle altre', async () => {
  test.setTimeout(200_000);
  await conGestione([{ nome: 'Bomba', capito: 'Esplode.', codice: BOMBA }, { nome: 'Conta', capito: 'Conta.', codice: CONTA }], async ({ page, chiedi, arriva, cella }) => {
    await chiedi('bomba', 'Bomba');
    await expect(page.locator('#panel-app')).toContainText('Non riesce a contare', { timeout: 60_000 });
    const id = await chiedi('conta', 'Conta');
    await expect(cella(id).locator('.ga-numero')).toHaveText(String(N), { timeout: 60_000 });
    await arriva();
    await expect(cella(id).locator('.ga-numero')).toHaveText(String(N + 1), { timeout: 10_000 });
  });
});
