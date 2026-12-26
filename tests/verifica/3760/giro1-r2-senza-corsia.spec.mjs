// #3760, giro 1 — corsia veloce spenta: il modello fa solo la prima di due cose, e la seconda deve partire anche se il
// messaggio è in inglese o senza una «e» in mezzo.
import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, chiedi, ripristina } from '../../helpers/chatFinta.mjs';

const tema = (app) => app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).theme);
const TIMER = { id: 't1', name: 'promemoria', arguments: '{"azione":"timer","secondi":600}' };
const SCURO = { id: 'p1', name: 'impostazioni', arguments: '{"azione":"imposta","chiave":"tema","valore":"scuro"}' };

for (const [titolo, frase] of [
  ['in italiano con la «e»', 'metti un timer di 10 minuti e metti il tema scuro'],
  ['r2 in inglese', 'set a timer for 10 minutes and turn on dark mode'],
  ['r2 senza «e»', 'timer 10 minuti metti il tema scuro'],
]) {
  test(`${titolo}: dopo il timer cambia anche il tema`, async ({ app }) => {
    test.setTimeout(60_000);
    await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ theme: 'light' }));
    const page = await home(app);
    await modelloFinto(app, [{ text: '', toolCalls: [TIMER] }, { text: '', toolCalls: [SCURO] }, { text: 'Fatto tutto.' }]);
    await chiedi(page, frase);
    await expect.poll(async () => (await app.evaluate(async () => (await globalThis.SN_FILO_MEMORY.listTimers()).length)), { timeout: 10_000 }).toBe(1);
    await expect.poll(() => tema(app), { timeout: 8_000, message: 'la seconda richiesta non è partita, e nessuno lo dice' }).toBe('dark');
    await ripristina(app);
  });
}
