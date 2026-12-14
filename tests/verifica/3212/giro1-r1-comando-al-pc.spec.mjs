// Verifica #3212 giro 1: il sì a un lavoro locale del server in Gestione dice il comando da lanciare sul PC, e
// la frase resta leggibile dopo la rilettura dell'elenco che non porta più la richiesta consumata.

import { test, expect } from '../../fixtures/electron.mjs';
import { apriScheda } from '../../helpers/gestione.mjs';

const MANAGE = 'filo://manage/manage.html';
const GIORNO = 24 * 60 * 60 * 1000;
const COMANDO = 'Rilancia la fusione del server dal PC (npm run orchestra -- fusioni-server).';

async function serverFinto(app) {
  await app.evaluate((_e, cfg) => {
    const rq = process.mainModule.require;
    const auth = rq(rq('node:path').join(process.cwd(), 'src/main/auth/google-auth.js'));
    auth.isAdmin = () => true;
    auth.isSignedIn = () => true;
    auth.getIdToken = async () => 'token-di-prova';
    const vero = globalThis.__fetchVeroV3212 || globalThis.fetch;
    globalThis.__fetchVeroV3212 = vero;
    let usata = false;
    globalThis.fetch = async (url, init) => {
      if (!String(url).endsWith('/ownerMergeApprovals')) return vero(url, init);
      const data = (JSON.parse(String(init && init.body || '{}')).data) || {};
      let result = { ok: true };
      // Come il server vero: una richiesta usata non è più fra quelle in attesa.
      if (data.op === 'list') {
        result = {
          ok: true, pending: usata ? [] : [cfg.req], failed: [], ttlMs: 7 * 86400000,
          recent: usata ? [{ ...cfg.req, used: true, usedAtMs: Date.now(), decidedAtMs: Date.now() }] : [],
        };
      } else if (data.op === 'approve') {
        usata = true;
        result = { ok: true, result: 'server', esito: 'al_pc', detail: cfg.comando };
      }
      return new Response(JSON.stringify({ result }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    };
  }, {
    comando: COMANDO,
    req: {
      id: 'cd34ef56ab12cd34ef56ab12', branch: 'claude/lavoro-locale-server', repo: 'server', sha: 'b2c3d4e5'.repeat(5),
      who: 'owner@esempio', blocks: [{ gate: 'guard_the_guards', label: 'Tocca aree protette', items: ['firestore.rules'], more: 0 }],
      createdAtMs: Date.now() - 60_000, expiresAtMs: Date.now() + GIORNO, expired: false, used: false, discarded: false,
    },
  });
}

test('r1 il sì a un lavoro locale del server in Gestione dice il comando, e resta leggibile dopo la rilettura', async ({ app, openTab }) => {
  await serverFinto(app);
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
  await expect(page.locator('#mgMergeApprovalsOrphans .sn-mac-status')).toContainText('npm run orchestra -- fusioni-server', { timeout: 10_000 });
  await page.screenshot({ path: 'tests/.shots/v3212-al-pc-subito.png' }).catch(() => {});

  // La rilettura che segue il sì toglie la card: il comando da lanciare deve restare scritto da qualche parte.
  await page.waitForTimeout(3000);
  await page.screenshot({ path: 'tests/.shots/v3212-al-pc-dopo.png' }).catch(() => {});
  await expect(page.locator('body'), 'il comando da lanciare sul PC sparisce con la card').toContainText('fusioni-server');
});
