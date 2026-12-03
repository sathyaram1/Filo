// Verifica #1282 giro 1, rilievo 1: tolta a parole, rimessa a parole, poi l'«Annulla» della prima riga in chat.
// La pagina è in lista: il bottone deve dirlo, non «Annulla non riuscito: riprova».

import { test, expect } from '../../helpers/reteFinta.mjs';
import { home, modelloFinto, ripristina, chiedi } from '../../helpers/chatFinta.mjs';

const salvate = (app) => app.evaluate(async () => (await globalThis.SN_SAVED_PAGES.list()).map((p) => p.id));

test('r1 l\'«Annulla» di una pagina tolta a parole e già rimessa a parole non dice che non è riuscito', async ({ app, rete }) => {
  test.setTimeout(90_000);
  const LAGO = rete.pagina('sito.test', '/lazio/bolsena-piazzole-sul-lago', '<title>Bolsena</title><p>ok</p>');
  const SAPONE = rete.pagina('example.org', '/fai-da-te/sapone', '<title>Sapone</title><p>ok</p>');
  await app.evaluate(async (_e, p) => {
    const K = globalThis.SN_CONST.STORAGE_KEYS;
    await globalThis.chrome.storage.local.set({ [K.SAVED_PAGES]: p, [K.SAVED_PAGES_TOLTE]: [] });
  }, [
    { id: 'p2', url: LAGO, title: 'Campeggio sul lago di Bolsena', favicon: '', thumbnail: '', savedAt: '2026-10-02T10:00:00.000Z' },
    { id: 'p3', url: SAPONE, title: 'Sapone di Marsiglia', favicon: '', thumbnail: '', savedAt: '2026-10-01T10:00:00.000Z' },
  ]);
  try {
    await modelloFinto(app, [
      { toolCalls: [{ id: 't1', name: 'TOGLI_SALVATA', arguments: JSON.stringify({ id: 'p2' }) }] },
      { toolCalls: [{ id: 't2', name: 'TOGLI_SALVATA', arguments: JSON.stringify({ id: 'p2', rimetti: true }) }] },
      { text: 'Rimessa.' },
    ]);
    const page = await home(app);
    await chiedi(page, 'togli dalle salvate quella del campeggio');
    const annulla = page.locator('.dash-action-btn', { hasText: 'Annulla' });
    await expect(annulla).toHaveCount(1, { timeout: 20_000 });
    expect(await salvate(app)).toEqual(['p3']);

    await chiedi(page, 'no, rimettila');
    await expect.poll(() => salvate(app), { timeout: 20_000 }).toEqual(['p2', 'p3']);

    // L'utente non sa che la rimessa a parole ha già fatto il lavoro dell'Annulla: lo preme.
    await annulla.first().click();
    await expect(page.locator('.dash-action-btn', { hasText: 'non riuscito' })).toHaveCount(0, { timeout: 5000 });
    await expect(page.locator('.dash-action-btn', { hasText: 'Rimessa in lista' })).toHaveCount(1);
    expect(await salvate(app)).toEqual(['p2', 'p3']);
  } finally {
    await ripristina(app);
  }
});
