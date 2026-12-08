// #1801.3 giro 5 — una risposta di Filo che spiega il miglio nautico scrive «1.852 metri» e «1,852 km»: nella
// domanda dopo, il fattore che il modello mette nel conto (1.852, punto decimale come chiedono le istruzioni)
// non è di nessuno dei due in dubbio, e il conto deve uscire. Testi presi da una risposta vera di DeepSeek V4 Pro.
import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, chiedi } from '../../helpers/chatFinta.mjs';

const PRIMA = '12 miglia nautiche sono **[[calc: 12 * 1.852]] km**.\n\nIl **miglio nautico** corrisponde esattamente a **1.852 metri**: '
  + 'la circonferenza della Terra divisa per 360° e poi per 60 dà circa 1,852 km.';
const SECONDA = '30 miglia nautiche sono [[calc: 30 * 1.852]] km.';

test('r1 nella home «e 30 miglia nautiche?» dopo la spiegazione del miglio nautico dà 55,56 km, non un trattino', async ({ app }) => {
  test.setTimeout(90_000);
  await modelloFinto(app, [{ text: PRIMA }, { text: SECONDA }]);
  const page = await home(app);
  await chiedi(page, 'Quanti km sono 12 miglia nautiche? spiegami anche quanto è lungo un miglio nautico');
  await expect(page.locator('.dash-bubble-filo', { hasText: '22,224 km' })).toBeVisible({ timeout: 20_000 });
  await chiedi(page, 'e 30 miglia nautiche?');
  await expect(page.locator('.dash-bubble-filo', { hasText: '30 miglia nautiche sono' })).toBeVisible({ timeout: 20_000 });
  await expect(page.locator('.dash-bubble-filo', { hasText: '30 miglia nautiche sono' })).toContainText('55,56 km');
});
