// Giro 2 di #2825, rilievo 3: col server in manutenzione e la rete che va, l'avviso dopo «Invia» non dà la colpa alla rete.
import { test, expect } from '../../fixtures/electron.mjs';

test('r3 mandato in manutenzione, il feedback in partenza non dice che manca la rete', async ({ app, openTab }) => {
  await app.evaluate(() => {
    const vera = globalThis.fetch;
    const j = (status, corpo) => new Response(JSON.stringify(corpo), { status, headers: { 'Content-Type': 'application/json' } });
    globalThis.fetch = async (input, init = {}) => {
      const u = String((input && input.url) || input);
      if (!u.includes('firestore.googleapis.com')) return vera(input, init);
      if (u.includes('config/manutenzione')) return j(200, { fields: { attivo: { booleanValue: true } } });
      if (init.method === 'PATCH' || u.includes(':commit')) return j(403, { error: { status: 'PERMISSION_DENIED', message: 'Missing or insufficient permissions.' } });
      return j(404, { error: { status: 'NOT_FOUND', message: 'Document not found.' } });
    };
  });
  const page = await openTab('filo://newtab/');
  await page.waitForFunction(() => document.documentElement.dataset.filoContentScripts === '1');
  await page.evaluate(() => window.SN_FEEDBACK_UI.open());
  await page.locator('.sn-fb-text').fill('La barra resta a schermo intero');
  await page.locator('.sn-fb-send').click();
  const avviso = page.locator('.sn-toast').filter({ hasText: 'in partenza' });
  await expect(avviso).toHaveCount(1, { timeout: 25_000 });
  await expect(avviso).not.toContainText('rete', { timeout: 1000 });
});
