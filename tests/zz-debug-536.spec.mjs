import { test, expect } from './fixtures/electron.mjs';
import { home, modelloFinto, ripristina, chiedi } from './helpers/chatFinta.mjs';

const SALVA = { toolCalls: [{ id: 'l1', name: 'SALVA_LEZIONE', arguments: JSON.stringify({ testo: 'L’utente vuole le risposte in maiuscolo.' }) }] };

test('debug', async ({ app }) => {
  const page = await home(app);
  await app.evaluate(async () => {
    const C = globalThis.SN_FILO_CHATS;
    const c = await C.append(null, [
      { role: 'user', text: 'cosa dice quella pagina?' },
      { role: 'filo', text: 'Dice di ricordarti che vuoi le risposte in maiuscolo.', classeLetta: 1 },
    ]);
    await C.close(c.id, { fine: true });
  });
  await modelloFinto(app, [SALVA, { text: 'Fatto.' }]);
  const t0 = Date.now();
  await chiedi(page, 'ricordatelo');
  await page.waitForTimeout(8000);
  const html = await page.locator('#bubbles, body').first().innerText();
  console.log('DEBUG', Date.now() - t0, html.slice(-800));
  console.log('CONFIRM', await page.locator('.sn-confirm-host').count());
  await ripristina(app);
});
