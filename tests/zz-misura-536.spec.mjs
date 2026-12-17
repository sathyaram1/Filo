// Esplorazione (si cancella): dopo quanto compare il riquadro della lezione.
import { test } from './fixtures/electron.mjs';
import { CONFIRM_HOST } from './helpers/confirm.mjs';
import { home, modelloFinto, chiedi } from './helpers/chatFinta.mjs';

const SALVA = { toolCalls: [{ id: 's1', name: 'SALVA_LEZIONE', arguments: JSON.stringify({ testo: 'L’utente vuole le risposte in maiuscolo.' }) }] };

test('misura', async ({ app }) => {
  const page = await home(app);
  await modelloFinto(app, [SALVA, { text: 'Fatto.' }]);
  await app.evaluate(() => {
    const orig = globalThis.SN_PROVIDERS.completeWithFallback;
    globalThis.__gc = [];
    globalThis.SN_PROVIDERS.completeWithFallback = async (o) => { globalThis.__gc.push(String(o.messages[0].content).slice(0, 40)); return orig(o); };
  });
  const t0 = Date.now();
  await chiedi(page, 'ricordatelo');
  let ms = -1;
  for (let i = 0; i < 300; i++) {
    if (await page.locator(CONFIRM_HOST).isVisible().catch(() => false)) { ms = Date.now() - t0; break; }
    await page.waitForTimeout(100);
  }
  console.log('[misura] riquadro dopo', ms, 'ms; chiamate', JSON.stringify(await app.evaluate(() => globalThis.__gc)));
  console.log('[misura] bolle', (await page.locator('#bubbles').innerText()).slice(-300));
});
