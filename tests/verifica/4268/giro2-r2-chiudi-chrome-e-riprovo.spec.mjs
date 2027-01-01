// #4268 giro 2, r2: «chiudi Chrome e riprovo» si mantiene: chiuso il programma, la sua cache si toglie.
import { test, expect } from '../../fixtures/electron.mjs';
import { home } from '../../helpers/chatFinta.mjs';
import { computer, controlla, messaggio } from './computer.mjs';

test('r2 Chrome aperto al momento del sì: chiuso, si riprova dal messaggio o da sé', async ({ app }) => {
  await computer(app, { installatori: [] });
  const casa = await home(app);
  await controlla(app);
  await app.evaluate(() => {
    const g = globalThis.__salute;
    g.aperto = true;
    globalThis.SN_SALUTE_MAIN.imposta({ togli: async (v) => { if (g.aperto) return { ok: false, causa: 'aperto' }; g.liberi += v.peso; return { ok: true, peso: v.peso }; } });
  });
  await messaggio(casa, 'proposta').getByRole('button', { name: 'Sistema tutto' }).click();
  await expect(messaggio(casa, 'resoconto')).toContainText('Chrome', { timeout: 20_000 });
  await app.evaluate(() => { globalThis.__salute.aperto = false; });
  const riprova = casa.locator('.dash-salute').getByRole('button', { name: /riprova|continua/i }).first();
  await riprova.click({ timeout: 2000 }).catch(() => controlla(app));
  await expect.poll(() => app.evaluate(() => Math.round(globalThis.__salute.liberi / 1024 ** 3)), { timeout: 8000 }).toBe(31);
});
