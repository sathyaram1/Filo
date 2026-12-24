import { test, expect } from './fixtures/electron.mjs';

const K = 'filo.editor.collection';
test('esplora editor', async ({ app, openTab }) => {
  test.setTimeout(120000);
  const main = (fn) => app.evaluate(async (_e, k) => (await globalThis.chrome.storage.local.get(k))[k], K);
  await app.evaluate(async (_e, k) => { await globalThis.chrome.storage.local.set({ [k]: { version: 2, activeId: null, files: [] } }); }, K);
  const page = await openTab('filo://editor/editor.html');
  await page.waitForSelector('#doc');
  await page.waitForTimeout(1500);
  const c = await main();
  console.log('dopo apertura', JSON.stringify(c.files.map((f) => f.meta.title)));
  await page.click('#docSwitch');
  console.log('elenco', await page.locator('.ed-doc-item').allTextContents());
  expect(1).toBe(1);
});
