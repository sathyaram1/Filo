// Verifica #1282.2 giro 1, rilievo 1: l'«Annulla» in chat che ha detto una volta «non c'è più» resta spento per
// sempre, anche quando la stessa pagina, risalvata e ritolta, è di nuovo fra le «Tolte di recente».

import { test, expect } from '../../helpers/reteFinta.mjs';
import { home, modelloFinto, ripristina, chiedi } from '../../helpers/chatFinta.mjs';

test('r1 «non c’è più» detto una volta, poi risalvata e ritolta: l\'«Annulla» in chat la rimette', async ({ app, rete }) => {
  test.setTimeout(90_000);
  const RICETTA = rete.pagina('articolo.test', '/ricette/carbonara', '<title>Carbonara</title><p>ok</p>');
  const LAGO = rete.pagina('sito.test', '/lazio/bolsena', '<title>Bolsena</title><p>ok</p>');
  await app.evaluate(async (_e, p) => {
    const K = globalThis.SN_CONST.STORAGE_KEYS;
    await globalThis.chrome.storage.local.set({ [K.SAVED_PAGES]: p, [K.SAVED_PAGES_TOLTE]: [] });
  }, [
    { id: 'p1', url: RICETTA, title: 'Pasta alla carbonara', favicon: '', thumbnail: '', savedAt: '2026-10-03T10:00:00.000Z' },
    { id: 'p2', url: LAGO, title: 'Campeggio sul lago di Bolsena', favicon: '', thumbnail: '', savedAt: '2026-10-02T10:00:00.000Z' },
  ]);
  try {
    await modelloFinto(app, [{ toolCalls: [{ id: 't1', name: 'TOGLI_SALVATA', arguments: JSON.stringify({ id: 'p1' }) }] }]);
    const chat = await home(app);
    await chiedi(chat, 'togli dalle salvate quella della carbonara');
    const annulla = chat.locator('.dash-action-btn', { hasText: 'Annulla' });
    await expect(annulla).toHaveCount(1, { timeout: 20_000 });
    await app.evaluate(() => globalThis.SN_SAVED_PAGES.dimentica('p1'));
    await annulla.click();
    await expect(chat.locator('.dash-action-btn', { hasText: 'non c’è più' })).toHaveCount(1, { timeout: 5000 });

    const inTolte = await app.evaluate(async (_e, u) => {
      const SP = globalThis.SN_SAVED_PAGES;
      const v = await SP.save({ url: u, title: 'Pasta alla carbonara' });
      await SP.remove(v.id);
      return (await SP.listaTolte()).some((p) => p.url === u);
    }, RICETTA);
    expect(inTolte).toBe(true);
    await chat.reload();
    await expect(chat.locator('#input')).toBeVisible({ timeout: 8000 });

    const bottone = chat.locator('.dash-action-btn').filter({ hasText: /Annulla|non c’è più|Rimessa/ });
    await expect(bottone).toHaveCount(1, { timeout: 10_000 });
    await expect(bottone).toBeEnabled({ timeout: 5000 });
    await bottone.click();
    await expect(chat.locator('.dash-action-btn', { hasText: 'Rimessa in lista' })).toHaveCount(1, { timeout: 5000 });
    expect(await app.evaluate(async () => (await globalThis.SN_SAVED_PAGES.list()).map((p) => p.url))).toContain(RICETTA);
  } finally {
    await ripristina(app);
  }
});
