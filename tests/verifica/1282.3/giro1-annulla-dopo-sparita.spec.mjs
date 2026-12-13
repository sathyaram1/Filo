// Verifica #1282.3, giro 1: l'«Annulla» in chat dopo «non c'è più» riprova a ogni clic, senza riaprire la chat, e
// non mette doppioni quando la pagina è già di nuovo in lista.

import { test, expect } from '../../helpers/reteFinta.mjs';
import { home, modelloFinto, ripristina, chiedi } from '../../helpers/chatFinta.mjs';

const salvate = (app) => app.evaluate(async () => (await globalThis.SN_SAVED_PAGES.list()).map((p) => p.url));
const tolte = (app) => app.evaluate(async () => (await globalThis.SN_SAVED_PAGES.listaTolte()).map((p) => p.url));

async function preparaChat(app, rete) {
  const RICETTA = rete.pagina('articolo.test', '/ricette/carbonara', '<title>Carbonara</title><p>ok</p>');
  const LAGO = rete.pagina('sito.test', '/lago', '<title>Lago</title><p>ok</p>');
  await app.evaluate(async (_e, p) => {
    const K = globalThis.SN_CONST.STORAGE_KEYS;
    await globalThis.chrome.storage.local.set({ [K.SAVED_PAGES]: p, [K.SAVED_PAGES_TOLTE]: [] });
  }, [
    { id: 'p1', url: RICETTA, title: 'Carbonara', favicon: '', thumbnail: '', savedAt: '2026-10-03T10:00:00.000Z', category: null, categoryConfidence: null },
    { id: 'p2', url: LAGO, title: 'Lago', favicon: '', thumbnail: '', savedAt: '2026-10-02T10:00:00.000Z', category: null, categoryConfidence: null },
  ]);
  await modelloFinto(app, [
    { toolCalls: [{ id: 't1', name: 'TOGLI_SALVATA', arguments: JSON.stringify({ id: 'p1' }) }] },
    { text: 'Tolta.' },
  ]);
  const page = await home(app);
  await chiedi(page, 'togli la carbonara dalle salvate');
  const bottone = page.locator('.dash-bubble-filo .dash-action-btn');
  await expect(bottone).toHaveText('↺ Annulla', { timeout: 20_000 });
  expect((await app.evaluate(async () => globalThis.SN_SAVED_PAGES.dimentica('p1'))).ok).toBe(true);
  await bottone.click();
  await expect(bottone).toHaveText(/non c’è più/, { timeout: 5000 });
  return { page, bottone, RICETTA, LAGO };
}

test('nella stessa chat, senza riaprirla: risalvata e ritolta, il clic successivo la rimette', async ({ app, rete }) => {
  test.setTimeout(90_000);
  try {
    const { bottone, RICETTA, LAGO } = await preparaChat(app, rete);
    await expect(bottone).toBeEnabled();
    await app.evaluate(async (_e, u) => {
      const SP = globalThis.SN_SAVED_PAGES;
      const v = await SP.save({ url: u, title: 'Carbonara' });
      await SP.remove(v.id);
    }, RICETTA);
    expect(await tolte(app)).toEqual([RICETTA]);
    await bottone.click();
    await expect(bottone).toHaveText('↺ Rimessa in lista', { timeout: 5000 });
    expect((await salvate(app)).sort()).toEqual([LAGO, RICETTA].sort());
    expect(await tolte(app)).toEqual([]);
  } finally {
    await ripristina(app);
  }
});

test('dopo «non c’è più», con la pagina risalvata e ancora in lista, il clic non la mette due volte', async ({ app, rete }) => {
  test.setTimeout(90_000);
  try {
    const { bottone, RICETTA } = await preparaChat(app, rete);
    await app.evaluate(async (_e, u) => { await globalThis.SN_SAVED_PAGES.save({ url: u, title: 'Carbonara' }); }, RICETTA);
    await bottone.click();
    await expect(bottone).not.toHaveText('↺ Annulla', { timeout: 5000 });
    await expect(bottone).not.toHaveText(/non riuscito/);
    expect((await salvate(app)).filter((u) => u === RICETTA)).toHaveLength(1);
  } finally {
    await ripristina(app);
  }
});
