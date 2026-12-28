// #3760, giro 3 — «mettimi, per favore, il tema scuro»: il verbo col pronome attaccato, con la cortesia in mezzo, è un
// comando solo e non costa una chiamata.
import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, chiedi, chiamateAlModello, ripristina } from '../../helpers/chatFinta.mjs';

const scuro = { id: 't1', name: 'IMPOSTA_PREFERENZA', arguments: '{"chiave":"tema","valore":"scuro"}' };
const timer = { id: 't2', name: 'TIMER', arguments: '{"secondi":600,"etichetta":"Pasta"}' };
const tema = (app) => app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).theme);

for (const [frase, toolCalls] of [
  ['mettimi, per favore, il tema scuro', [scuro]],
  ['mettimi, se riesci, il tema scuro', [scuro]],
  ['mettimi, per favore, il tema scuro e un timer di 10 minuti', [scuro, timer]],
]) {
  test(`r1 «${frase}»: una chiamata sola`, async ({ app }) => {
    test.setTimeout(60_000);
    await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ theme: 'light' }));
    const page = await home(app);
    await modelloFinto(app, [{ text: '', toolCalls }, { text: 'Giro di troppo.' }]);
    await chiedi(page, frase);
    await expect.poll(() => tema(app), { timeout: 15_000 }).toBe('dark');
    await page.waitForTimeout(1_500);
    const n = (await chiamateAlModello(app)).length;
    await ripristina(app);
    expect(n).toBe(1);
  });
}
