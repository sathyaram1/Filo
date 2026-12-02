// Esplorazione della verifica #2778: la bacheca dopo l'accesso, fotografata in chiaro e in scuro.

import { test, expect } from '../../fixtures/electron.mjs';

const FIX = {
  _id: 'fb-a', name: 'Fix A', status: 'done', priority: 3, resolvedInVersion: '0.2.71',
  seq: 77, subSeq: 0, clientId: 'x@example.com', createdAt: '2026-06-20T10:00:00Z', votes: {},
};

test('bacheca dopo l\'accesso', async ({ app, openTab }) => {
  await app.evaluate(() => {
    const M = process.getBuiltinModule('module');
    const k = Object.keys(M._cache).find((x) => /auth[\\/]google-auth\.js$/.test(x));
    const ga = M._cache[k].exports;
    ga.signIn = async () => ({ email: 'u@example.com' });
    ga.isSignedIn = () => true;
    ga.getUid = async () => 'uid-1';
    ga.getProfile = () => ({ email: 'u@example.com' });
  });
  const page = await openTab('filo://board/board.html');
  await page.waitForFunction(() => window.__boardTest, null, { timeout: 15_000 });
  await page.locator('#bdLoading').waitFor({ state: 'hidden', timeout: 15_000 });
  await page.evaluate((a) => { window.__boardTest.setReleasedVersion('0.2.71'); window.__boardTest.setData([a]); }, FIX);
  const msg = page.locator('#bdAuthMsg');
  await expect(msg).toHaveText('Accesso fatto: vota i miglioramenti qui sotto.');
  await expect(page.locator('#bdSignIn')).toBeHidden();
  await page.screenshot({ path: 'tests/.shots/2778-chiaro.png' });
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.screenshot({ path: 'tests/.shots/2778-scuro.png' });
});
