// Esplorazione del giro 2 di #3212: il comando del lavoro locale del server dopo il sì, in Gestione.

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
    const vero = globalThis.__fetchVeroG2 || globalThis.fetch;
    globalThis.__fetchVeroG2 = vero;
    let usata = false;
    globalThis.fetch = async (url, init) => {
      if (!String(url).endsWith('/ownerMergeApprovals')) return vero(url, init);
      const data = (JSON.parse(String(init && init.body || '{}')).data) || {};
      let result = { ok: true };
      // Come il server vero: la richiesta usata esce dall'attesa ed entra fra le decisioni recenti.
      if (data.op === 'list') {
        result = usata
          ? { ok: true, pending: [], failed: [], recent: [{ ...cfg.req, used: true, decidedAtMs: Date.now() }], ttlMs: 7 * 86400000 }
          : { ok: true, pending: [cfg.req], failed: [], recent: [], ttlMs: 7 * 86400000 };
      } else if (data.op === 'approve') {
        result = { ok: true, result: 'server', esito: 'al_pc', detail: cfg.comando };
        usata = true;
      }
      return new Response(JSON.stringify({ result }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    };
  }, {
    comando: COMANDO,
    req: {
      id: 'ab12cd34ef56ab12cd34ef57', repo: 'server', branch: 'claude/lavoro-server', sha: 'a1b2c3d4'.repeat(5), who: 'owner@esempio',
      blocks: [{ gate: 'guard_the_guards', label: 'Tocca aree protette', items: ['firestore.rules'], more: 0 }],
      createdAtMs: Date.now() - 60_000, expiresAtMs: Date.now() + GIORNO, expired: false, used: false, discarded: false,
    },
  });
}

test('il comando da lanciare sul PC si ritrova dopo un giro fra le schede di Gestione', async ({ app, openTab }) => {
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
  await expect(page.locator('#mgMergeApprovalsOrphans .sn-mac-status')).toContainText('npm run orchestra', { timeout: 10_000 });
  await page.screenshot({ path: 'tests/.shots/3212-g2-dopo-si.png' }).catch(() => {});

  await apriScheda(page, 'log');
  await page.waitForTimeout(1500);
  await page.screenshot({ path: 'tests/.shots/3212-g2-log.png' }).catch(() => {});
  const nelLog = await page.locator('body').innerText();
  await apriScheda(page, 'automation');
  await page.waitForTimeout(1500);
  await page.screenshot({ path: 'tests/.shots/3212-g2-ritorno.png' }).catch(() => {});
  const testo = await page.locator('body').innerText();
  console.log('LOG contiene comando:', nelLog.includes('npm run orchestra'), '| Automazioni contiene comando:', testo.includes('npm run orchestra'));
  console.log('recenti:', await page.locator('.sn-mac-recent-what').allInnerTexts().catch(() => []));
  expect(nelLog.includes('npm run orchestra') || testo.includes('npm run orchestra'), 'il comando si ritrova').toBe(true);
});
