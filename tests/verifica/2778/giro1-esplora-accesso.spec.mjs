// Esplorazione del giro 1 di #2778: il messaggio della bacheca ad accesso fatto, nei due temi.

import { test, expect } from '../../fixtures/electron.mjs';

test('bacheca ad accesso fatto: messaggio e aspetto', async ({ app, openTab }) => {
  await app.evaluate(() => {
    const M = process.getBuiltinModule('module');
    const k = Object.keys(M._cache).find((x) => /auth[\\/]google-auth\.js$/.test(x));
    const ga = M._cache[k].exports;
    ga.isSignedIn = () => true;
    ga.getUid = async () => 'uid-1';
    ga.getProfile = () => ({ email: 'u@example.com' });
  });
  const page = await openTab('filo://board/board.html');
  await page.waitForFunction(() => window.__boardTest, null, { timeout: 15_000 });
  await page.locator('#bdLoading').waitFor({ state: 'hidden', timeout: 15_000 });
  await page.evaluate(() => {
    window.__boardTest.setReleasedVersion('0.2.71');
    window.__boardTest.setData([{ _id: 'fb-a', name: 'Fix A', status: 'done', priority: 3, resolvedInVersion: '0.2.71',
      seq: 77, subSeq: 0, clientId: 'x@example.com', createdAt: '2026-06-20T10:00:00Z', votes: {} }]);
  });
  await page.reload();
  await page.waitForFunction(() => window.__boardTest, null, { timeout: 15_000 });
  const msg = page.locator('#bdAuthMsg');
  await expect(msg).toBeVisible();
  console.log('MESSAGGIO:', await msg.textContent());
  await expect(page.locator('#bdSignIn')).toBeHidden();
  for (const tema of ['light', 'dark']) {
    await page.emulateMedia({ colorScheme: tema });
    await page.mouse.move(5, 5);
    await page.screenshot({ path: `tests/.shots/2778-accesso-${tema}.png` });
  }
});
