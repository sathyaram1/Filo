import { test, expect } from './fixtures/electron.mjs';

const K = 'filo.editor.collection';
test('esplora editor', async ({ app, openTab }) => {
  test.setTimeout(120000);
  const main = () => app.evaluate(async (_e, k) => (await globalThis.chrome.storage.local.get(k))[k], K);
  await app.evaluate(async (_e, k) => { await globalThis.chrome.storage.local.set({ [k]: { version: 2, activeId: null, files: [] } }); }, K);
  const page = await openTab('filo://editor/editor.html');
  await page.waitForSelector('#doc');
  await page.waitForTimeout(1500);
  const c = await main();
  await page.click('#docSwitch');
  const e = await page.locator('.ed-doc-item').allTextContents();
  const { writeFileSync } = await import('node:fs');
  writeFileSync('/tmp/claude-0/-home-user/9194c568-ab7c-5077-b143-ed0c0ca4bf2b/scratchpad/esplora.json', JSON.stringify({ c, e }, null, 1));
  expect(1).toBe(1);
});
