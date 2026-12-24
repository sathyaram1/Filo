// #3436 giro 2 — il foglio bianco intatto cancellato dall'elenco non è un documento: non va nel cestino e «Annulla» non lo salva.

import { test, expect } from '../../fixtures/electron.mjs';

const CHIAVE = 'filo.editor.collection';
const files = (app) => app.evaluate(async (_e, k) => ((await globalThis.chrome.storage.local.get(k))[k]?.files || []).map((f) => f.meta?.title), CHIAVE);

test('r1 cancellare il foglio bianco non riempie il cestino e non lascia un documento', async ({ app, openTab }) => {
  await app.evaluate(async (_e, k) => { await globalThis.chrome.storage.local.set({ [k]: { version: 2, activeId: null, files: [] } }); }, CHIAVE);
  const page = await openTab('filo://editor/editor.html');
  await page.waitForSelector('#doc');
  await page.waitForTimeout(1200);
  await page.click('#docSwitch');
  await page.locator('.ed-doc-item').first().locator('.ed-doc-del').click();
  await page.waitForTimeout(500);
  const cestino = await page.evaluate(() => JSON.parse(localStorage.getItem('filo.editor.trash') || '[]').map((e) => e.file.meta.title));
  const annulla = page.getByText('Annulla', { exact: true });
  if (await annulla.count()) await annulla.last().click();
  await page.waitForTimeout(500);
  expect({ cestino, archivio: await files(app) }).toEqual({ cestino: [], archivio: [] });
});
