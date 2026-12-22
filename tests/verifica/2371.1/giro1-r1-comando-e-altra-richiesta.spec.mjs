// Verifica #2371.1, giro 1: un comando secco con un'altra richiesta a parole, senza «chi/quando/quel…», chiude ancora il
// turno senza risposta; «spiega …» senza «mi» lo fa solo da questo ramo.
import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, chiedi } from '../../helpers/chatFinta.mjs';

const TEMA = { toolCalls: [{ id: 't1', name: 'IMPOSTA_PREFERENZA', arguments: JSON.stringify({ chiave: 'tema', valore: 'scuro' }) }] };

for (const frase of [
  'metti il tema scuro e spiega il feedback di prima',
  'metti il tema scuro e che significa il feedback?',
  'metti il tema scuro e aiutami a capire il feedback',
  'metti il tema scuro e consigliami un film',
]) {
  test(`r1 «${frase}»: il tema cambia e l'altra richiesta ha la sua risposta`, async ({ app }) => {
    test.setTimeout(60_000);
    const chat = await home(app);
    await modelloFinto(app, [TEMA, { text: 'Ecco la risposta alla seconda parte.' }]);
    await chiedi(chat, frase);
    await expect.poll(async () => (await app.evaluate(() => globalThis.SN_STORAGE.getSettings())).theme, { timeout: 15_000 }).toBe('dark');
    await expect(chat.locator('.dash-bubble-filo', { hasText: 'risposta alla seconda parte' }), 'turno chiuso senza risposta').toBeVisible({ timeout: 10_000 });
  });
}
