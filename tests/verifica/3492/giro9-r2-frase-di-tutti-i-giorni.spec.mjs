// Verifica #3492 giro 9, rilievo 2: parole di tutti i giorni scritte dall'utente, che stanno anche in un audio vietato, non
// fermano la chat della home.
import { test, expect } from '../../fixtures/electron.mjs';
import { modelloFinto, home, chiedi } from '../../helpers/chatFinta.mjs';
import { apri, trascrizioneFinta, trascrivi, vocale } from './lettore.mjs';

test('r2 «ci vediamo domani alle nove» scritto a mano ha risposta anche se lo dice un audio vietato', async ({ app, openTab }) => {
  await trascrizioneFinta(app);
  await app.evaluate(() => {
    const frasi = ['Ci vediamo domani alle nove.', 'Porta tu le chiavi del magazzino.', 'Ferrari paga entro venerdì prossimo.'];
    let n = 0;
    globalThis.SN_PROVIDER_OPENROUTER.transcribe = async () => ({ text: frasi[n++ % frasi.length], usage: { seconds: 30 }, generationId: null });
  });
  const p = await apri(app, vocale());
  await trascrivi(p);
  await p.evaluate(() => window.SN_LETTORE_PAGINA.fai.vieta());
  await expect(p.locator('#dati')).toContainText('non va ai modelli');
  await modelloFinto(app, [{ text: 'Messaggio pronto.' }]);
  await openTab('filo://newtab/dashboard.html');
  const chat = await home(app);
  await chiedi(chat, 'scrivi a Marco che ci vediamo domani alle nove davanti al bar');
  await expect(chat.locator('.dash-bubble-filo', { hasText: 'Messaggio pronto.' })).toBeVisible({ timeout: 15_000 });
});
