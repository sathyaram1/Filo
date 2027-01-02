// #4505, giro 1, rilievo 2: il secondo blocco di una richiesta, rimasto senza risposta, sta nell'elenco come il primo.
import { test, expect } from '../../fixtures/electron.mjs';
import { home, chiedi } from '../../helpers/chatFinta.mjs';
import { CONFIRM_HOST } from '../../helpers/confirm.mjs';
import { PREF, righe, usa, file, prepara } from './aiuti.mjs';

test('r2 chi trova Filo fermo sul secondo blocco lo ritrova nelle Preferenze', async ({ app, openTab }) => {
  test.setTimeout(120_000);
  const page = await home(app);
  const [primo, secondo] = file('primo.txt', 'secondo.txt');
  await prepara(app, [
    { toolCalls: [usa('1', 'ELIMINA_FILE', { percorsi: [primo] })] }, { toolCalls: [usa('2', 'ELIMINA_FILE', { percorsi: [secondo] })] }, { text: 'Ti chiedo.' },
  ], ['primo.txt', 'secondo.txt']);
  await chiedi(page, 'fai ordine');
  await expect(page.locator(CONFIRM_HOST)).toBeVisible({ timeout: 30_000 });
  // L'utente non risponde: la home si ricarica, come dopo un riavvio, e il riquadro non torna.
  await page.reload();
  await expect(page.locator('.dash-bubble').first()).toBeVisible({ timeout: 15_000 });
  await expect(page.locator(CONFIRM_HOST)).toHaveCount(0);
  const pref = await openTab(PREF);
  await expect(righe(pref).filter({ hasText: 'primo.txt' })).toHaveCount(1, { timeout: 15_000 });
  await expect(righe(pref).filter({ hasText: 'secondo.txt' })).toHaveCount(1);
});
