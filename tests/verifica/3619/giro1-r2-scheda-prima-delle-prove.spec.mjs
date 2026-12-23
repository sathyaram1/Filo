// #3619, giro 1, rilievo 2: il blocco trovato prima della fila arriva all'owner senza la prova degli unit, e il suo sì
// manda alle prove invece di fondere. La scheda lo deve dire prima del clic, non dopo.

import { test, expect } from '../../fixtures/electron.mjs';
import { apriScheda } from '../../helpers/gestione.mjs';

const GIORNO = 24 * 60 * 60 * 1000;

test('r2 la scheda di un lavoro fermato prima delle prove dice che il sì manda alle prove', async ({ app, openTab }) => {
  await app.evaluate((_e, req) => {
    const rq = process.mainModule.require;
    const auth = rq(rq('node:path').join(process.cwd(), 'src/main/auth/google-auth.js'));
    auth.isAdmin = () => true;
    auth.isSignedIn = () => true;
    auth.getIdToken = async () => 'token-di-prova';
    const vero = globalThis.fetch;
    globalThis.fetch = async (url, init) => {
      if (!String(url).endsWith('/ownerMergeApprovals')) return vero(url, init);
      const result = { ok: true, pending: [req], failed: [], recent: [], ttlMs: 7 * 86400000 };
      return new Response(JSON.stringify({ result }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    };
  }, {
    id: 'ab12cd34ef56ab12cd34ef56', branch: 'worker/uno', sha: 'a1b2c3d4'.repeat(5), who: 'secaudit · fusione dal server', origin: 'routine',
    blocks: [{ gate: 'guard_the_guards', label: 'Tocca aree protette', items: ['scripts/lib/guardia-uno.mjs'], more: 0 }],
    createdAtMs: Date.now() - 60_000, expiresAtMs: Date.now() + GIORNO, expired: false, used: false, discarded: false,
  });
  const page = await openTab('filo://manage/manage.html');
  await page.waitForLoadState('domcontentloaded');
  await page.waitForFunction(() => window.__mgTest && window.filo);
  await page.evaluate(() => window.__mgTest.whenReady());
  await page.evaluate(() => window.__mgTest.setAdmin(true));
  await page.evaluate(() => window.__mgTest.setData([]));
  await page.evaluate(() => window.__mgTest.loadMergeApprovals());
  await apriScheda(page, 'automation');
  const card = page.locator('#mgMergeApprovalsOrphans .sn-mac-card');
  await expect(card).toBeVisible({ timeout: 10_000 });
  await card.screenshot({ path: 'tests/.shots/3619-scheda.png' });
  const tasto = card.locator('.sn-mac-btn-go');
  expect(`${await card.innerText()} ${await tasto.getAttribute('title')}`).toMatch(/\bunit\b/i);
});
