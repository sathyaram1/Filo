import { test, expect } from '@playwright/test';
import { conGestione, CONTA } from './_gestione.mjs';

test('r7 — finito il primo scaricamento, «Aggiornato» dice l’ora', async () => {
  test.setTimeout(120_000);
  // conGestione torna quando i numeri delle liste sono già quelli giusti: i feedback sono tutti letti.
  await conGestione([{ nome: 'Conta', capito: 'Conta.', codice: CONTA }], async ({ cella }) => {
    await expect(cella('aggiornato').locator('.ga-numero')).toHaveText(/^\d\d?:\d\d$/, { timeout: 1500 });
  });
});
