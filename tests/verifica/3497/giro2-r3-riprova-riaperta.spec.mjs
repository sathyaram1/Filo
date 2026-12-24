// #3497, giro 2, r3: finiti i crediti, si torna quando ci sono di nuovo: riaperta la chat, il disegno si riprova dal suo tasto.
import { test, expect } from '../../fixtures/electron.mjs';
import { home, chiedi } from '../../helpers/chatFinta.mjs';
import { accendi, spegni, coiCrediti, stato } from './giro2-finto-openrouter.mjs';

test.beforeAll(accendi);
test.afterAll(spegni);
test.beforeEach(() => { stato.azzera(); });

test('r3 chat riaperta con un disegno non riuscito: «Riprova» c\'è ancora e lo rifà', async ({ app }) => {
  test.setTimeout(120_000);
  await coiCrediti(app);
  const h = await home(app);
  const riprova = h.locator('.dash-riprova-immagine');
  stato.risposta = [500, { error: { code: 500, message: 'Internal Server Error' } }];
  await chiedi(h, 'disegnami un gatto');
  await expect(riprova).toHaveCount(1, { timeout: 40_000 });
  const id = await app.evaluate(() => globalThis.SN_FILO_CHATS.list().then((l) => l.filter((c) => !c.app)[0].id));
  await app.evaluate((_e, c) => globalThis.SN_CLOSE_FILO_CHAT(c), id);
  await h.goto(`filo://dashboard/dashboard.html?chat=${encodeURIComponent(id)}`);
  await expect(h.locator('.dash-bubble-user', { hasText: 'disegnami un gatto' })).toBeVisible({ timeout: 8_000 });
  await expect(h.locator('.dash-bubble-filo').last()).toContainText('non sono riuscito a disegnarla');
  await expect(riprova).toHaveCount(1, { timeout: 5_000 });
  stato.risposta = null;
  await riprova.click();
  await expect(h.locator('.dash-bubble-filo .filo-galleria-img[data-generata="1"]')).toHaveCount(1, { timeout: 30_000 });
});
