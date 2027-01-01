// #4268 giro 2, r4: a «il computer è lento» con la memoria piena Filo usa ciò che ha letto, e non dice che è in ordine.
import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto } from '../../helpers/chatFinta.mjs';
import { computer } from './computer.mjs';

test('r4 memoria piena e disco largo: al modello della chat arriva la memoria, non «è in ordine»', async ({ app }) => {
  await computer(app, { liberi: 300, installatori: [], cache: 0, avvii: [] });
  await app.evaluate(() => {
    const GB = 1024 ** 3;
    globalThis.SN_SALUTE_MAIN.imposta({ leggi: async () => ({
      quando: Date.now(), disco: { liberi: 300 * GB, totali: 476 * GB }, file: [], avvii: [], programmi: [],
      memoria: { totale: 8 * GB, usata: 7.8 * GB }, consumi: [{ nome: 'teams', memoria: 5 * GB }], driver: { vecchi: 9 }, batteria: 41,
    }) });
  });
  const casa = await home(app);
  await modelloFinto(app, [{ toolCalls: [{ id: 'a', name: 'computer', arguments: JSON.stringify({ azione: 'salute', operazione: 'guarda' }) }] }, { text: 'Guardato.' }]);
  await casa.locator('#input').fill('il computer è lento');
  await casa.locator('#input').press('Enter');
  await expect(casa.locator('.dash-bubble', { hasText: 'Guardato.' }).first()).toBeVisible({ timeout: 15_000 });
  const esito = await app.evaluate(() => globalThis.__chatFinta_calls.flat().filter((m) => m.role === 'tool').map((m) => String(m.content)).join('\n'));
  expect(esito).not.toContain('è in ordine');
  expect(esito).toMatch(/memoria/i);
});
