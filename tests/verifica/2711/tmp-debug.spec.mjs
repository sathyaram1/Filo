import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, ripristina } from '../../helpers/chatFinta.mjs';

test('debug righe', async ({ app }) => {
  test.setTimeout(60_000);
  const page = await home(app);
  await modelloFinto(app, [
    { toolCalls: [{ id: 'b1', name: 'BARRA_SITI', arguments: JSON.stringify({ operazione: 'aggiungi', elemento: 'youtube.com', nome: 'YouTube' }) }] },
    { text: 'Fatto, YouTube è fra le app.' },
    { toolCalls: [{ id: 'b2', name: 'BARRA_SITI', arguments: JSON.stringify({ operazione: 'sposta', elemento: 'YouTube', verso: 'cima' }) }] },
    { text: 'In cima.' },
    { toolCalls: [{ id: 'b3', name: 'CARTA_HOME', arguments: JSON.stringify({ operazione: 'sposta', carta: 'YouTube', posto: 5 }) }] },
    { text: 'Al quinto posto.' },
  ]);
  try {
    for (const [d, r] of [['aggiungi youtube alle app', 'YouTube è fra le app'], ['mettilo in cima', 'In cima.'], ['mettilo al quinto posto', 'Al quinto posto.']]) {
      await page.locator('#input').fill(d);
      await page.locator('#sendBtn').click();
      await expect(page.locator('.dash-bubble-filo', { hasText: r })).toBeVisible({ timeout: 10_000 });
      await page.waitForTimeout(800);
      console.log('---- dopo', d, '\n', await page.locator('#bubbles').innerText());
    }
  } finally { await ripristina(app).catch(() => {}); }
});
