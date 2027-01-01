// #4268 giro 2, r3: Windows fermo da 13 mesi si dice anche quando c'è un piano da proporre.
import { test, expect } from '../../fixtures/electron.mjs';
import { home } from '../../helpers/chatFinta.mjs';
import { computer, controlla, messaggio } from './computer.mjs';

test('r3 disco pieno e aggiornamenti fermi senza un errore di spazio registrato: la proposta nomina Windows', async ({ app }) => {
  await computer(app);
  await app.evaluate(() => {
    const GB = 1024 ** 3;
    globalThis.SN_SALUTE_MAIN.imposta({ leggi: async () => ({
      quando: Date.now(), disco: { liberi: 3 * GB, totali: 476 * GB }, avvii: [], programmi: [], antivirus: { attivo: true },
      aggiornamenti: { ultimo: Date.now() - 400 * 86400000, falliti: [] },
      file: [{ id: 'c-chrome', tipo: 'cache', nome: 'Chrome', programma: 'Chrome', peso: 28 * GB, parti: [] }],
    }) });
  });
  const casa = await home(app);
  expect(await controlla(app)).toBe('detto');
  await expect(messaggio(casa, 'proposta')).toContainText(/Windows.*13 mesi/);
});
