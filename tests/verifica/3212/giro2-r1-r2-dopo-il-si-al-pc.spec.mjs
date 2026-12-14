// Verifica #3212 giro 2: dopo il sì a un lavoro locale del server, in Gestione.
// r1: il comando da lanciare sul PC si ritrova dopo che la card se n'è andata (fra le decisioni recenti).
// r2: la richiesta decisa non si conta più fra quelle che aspettano il via libera.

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

async function siAlPc(app, openTab) {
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
  return page;
}

test('r1 il comando da lanciare sul PC si ritrova dopo un giro fra le schede di Gestione', async ({ app, openTab }) => {
  const page = await siAlPc(app, openTab);
  // Il giro fra le schede rilegge l'elenco: la card della richiesta usata se ne va.
  await apriScheda(page, 'log');
  await expect(page.locator('.sn-mac-recent-what').first()).toBeVisible({ timeout: 10_000 });
  await page.screenshot({ path: 'tests/.shots/3212-g2-r1-log.png' }).catch(() => {});
  const nelLog = await page.locator('body').innerText();
  await apriScheda(page, 'automation');
  await page.waitForTimeout(1500);
  const inAutomazioni = await page.locator('body').innerText();
  expect(nelLog.includes('npm run orchestra -- fusioni-server') || inAutomazioni.includes('npm run orchestra -- fusioni-server'),
    'il passo che resta all’owner si legge ancora in Automazioni o fra le decisioni recenti').toBe(true);
});

test('r2 dopo il sì la sezione Routine non conta più la richiesta come in attesa del via libera', async ({ app, openTab }) => {
  const page = await siAlPc(app, openTab);
  await page.waitForTimeout(500);
  await page.screenshot({ path: 'tests/.shots/3212-g2-r2-contatore.png' }).catch(() => {});
  const conto = page.locator('.mg-sezione[data-sezione="routine"] .mg-sezione-count');
  await expect(conto, 'la card dice «Una fusione decisa»: il conto non la tiene fra quelle che aspettano').toHaveText('');
});
