// #2199.6 giro 2: il sì a un lavoro locale del server (esito «al_pc») porta col server il comando da rilanciare; la
// Gestione in Filo deve dirlo all'owner. Main lo legge già dalla risposta: il passaggio comune non deve perderlo.

import { test, expect } from '../../fixtures/electron.mjs';
import { apriScheda } from '../../helpers/gestione.mjs';

const MANAGE = 'filo://manage/manage.html';
const ID = 'cd34ef56ab12cd34ef56ab12';
const GIORNO = 24 * 60 * 60 * 1000;
const COMANDO = 'npm run server:fondi -- --ramo claude/lavoro-locale';

function richiesta() {
  return {
    id: ID, branch: 'claude/lavoro-locale', sha: 'b2c3d4e5'.repeat(5), who: 'owner@esempio',
    blocks: [{ gate: 'guard_the_guards', label: 'Tocca aree protette', items: ['firestore.rules'], more: 0 }],
    createdAtMs: Date.now() - 60_000, expiresAtMs: Date.now() + GIORNO, expired: false, used: false, discarded: false,
  };
}

async function serverFinto(app, approva) {
  await app.evaluate((_e, cfg) => {
    const rq = process.mainModule.require;
    const auth = rq(rq('node:path').join(process.cwd(), 'src/main/auth/google-auth.js'));
    auth.isAdmin = () => true;
    auth.isSignedIn = () => true;
    auth.getIdToken = async () => 'token-di-prova';
    const vero = globalThis.__fetchVeroG2 || globalThis.fetch;
    globalThis.__fetchVeroG2 = vero;
    let usata = false;
    globalThis.fetch = async (url, init) => {
      if (!String(url).endsWith('/ownerMergeApprovals')) return vero(url, init);
      const data = (JSON.parse(String(init && init.body || '{}')).data) || {};
      let result;
      if (data.op === 'list') result = { ok: true, pending: usata ? [] : [cfg.req], failed: [], recent: [], ttlMs: 7 * 86400000 };
      else if (data.op === 'approve') {
        result = usata ? { ok: false, rejected: true, reason: 'already_used', detail: 'richiesta già stata usata' } : cfg.approva;
        usata = true;
      } else result = { ok: true };
      return new Response(JSON.stringify({ result }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    };
  }, { req: richiesta(), approva });
}

test('r1 il sì a un lavoro locale del server: Gestione in Filo dice il comando da rilanciare sul PC', async ({ app, openTab }) => {
  await serverFinto(app, { ok: true, result: 'server', esito: 'al_pc', detail: `Rilancia la fusione del server dal PC (${COMANDO}): porta su main questa punta col tuo sì.` });
  const page = await openTab(MANAGE);
  await page.waitForLoadState('domcontentloaded');
  await page.waitForFunction(() => window.__mgTest && window.filo);
  await page.evaluate(() => window.__mgTest.whenReady());
  await page.evaluate(() => window.__mgTest.setAdmin(true));
  await page.evaluate(() => window.__mgTest.setData([]));
  await page.evaluate(() => window.__mgTest.loadMergeApprovals());
  await apriScheda(page, 'automation');
  const btn = page.locator('#mgMergeApprovalsOrphans .sn-mac-btn-go');
  await expect(btn).toBeVisible({ timeout: 10_000 });
  await btn.click();
  await btn.click();
  const stato = page.locator('#mgMergeApprovalsOrphans .sn-mac-status');
  await expect(stato).toContainText(/Approvata/, { timeout: 10_000 });
  await expect(stato).toContainText(COMANDO);
});
