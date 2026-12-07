// #1282.1 giro 1 — l'«Annulla» della chat cerca la pagina per id soltanto: tolta per sempre, risalvata e tolta di
// nuovo, è fra le «Tolte di recente» con un altro id, e il bottone dice che non c'è più.
import { test, expect } from '../../helpers/reteFinta.mjs';
import { home, modelloFinto, ripristina, chiedi } from '../../helpers/chatFinta.mjs';

const tolte = (app) => app.evaluate(async () => (await globalThis.SN_SAVED_PAGES.listaTolte()).map((p) => p.url));
const salvate = (app) => app.evaluate(async () => (await globalThis.SN_SAVED_PAGES.list()).map((p) => p.url));

test('r1 dalla chat: tolta per sempre, poi risalvata e tolta di nuovo: l\'«Annulla» la rimette invece di dire che non c\'è più', async ({ app, rete }) => {
  test.setTimeout(90_000);
  const RICETTA = rete.pagina('articolo.test', '/ricette/carbonara2', '<title>Carbonara</title><p>ok</p>');
  const K = await app.evaluate(() => globalThis.SN_CONST.STORAGE_KEYS);
  await app.evaluate(async (_e, { K, lista }) => {
    await globalThis.chrome.storage.local.set({ [K.SAVED_PAGES]: lista, [K.SAVED_PAGES_TOLTE]: [] });
  }, { K, lista: [{ id: 'p1', url: RICETTA, title: 'Pasta alla carbonara', favicon: '', thumbnail: '', savedAt: '2026-12-01T10:00:00.000Z' }] });
  try {
    await modelloFinto(app, [{ toolCalls: [{ id: 't1', name: 'TOGLI_SALVATA', arguments: JSON.stringify({ id: 'p1' }) }] }]);
    const page = await home(app);
    await chiedi(page, 'togli dalle salvate quella della carbonara');
    const annulla = page.locator('.dash-action-btn', { hasText: 'Annulla' });
    await expect(annulla).toHaveCount(1, { timeout: 20_000 });
    await app.evaluate(async (_e, u) => {
      const S = globalThis.SN_SAVED_PAGES;
      await S.dimentica('p1');
      const v = await S.save({ url: u, title: 'Pasta alla carbonara' });
      await S.remove(v.id);
    }, RICETTA);
    expect(await tolte(app)).toEqual([RICETTA]);
    await annulla.click();
    await expect.poll(() => salvate(app), { timeout: 5000 }).toEqual([RICETTA]);
    await expect(page.locator('.dash-action-btn', { hasText: 'non c’è più' })).toHaveCount(0);
  } finally {
    await ripristina(app);
  }
});
