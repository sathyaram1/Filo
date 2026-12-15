// Esplorazione #3212 giro 2: dopo il sì a un lavoro locale del server, senza toccare niente.
import { test, expect } from '../../fixtures/electron.mjs';
import { apriScheda } from '../../helpers/gestione.mjs';

const MANAGE = 'filo://manage/manage.html';
const GIORNO = 24 * 60 * 60 * 1000;
const COMANDO = 'Rilancia la fusione del server dal PC (npm run orchestra -- fusioni-server).';

async function serverFinto(app, esito) {
  await app.evaluate((_e, cfg) => {
    const rq = process.mainModule.require;
    const auth = rq(rq('node:path').join(process.cwd(), 'src/main/auth/google-auth.js'));
    auth.isAdmin = () => true;
    auth.isSignedIn = () => true;
    auth.getIdToken = async () => 'token-di-prova';
    const vero = globalThis.__fetchVeroE || globalThis.fetch;
    globalThis.__fetchVeroE = vero;
    let usata = false;
    globalThis.__chiamate = [];
    globalThis.fetch = async (url, init) => {
      if (!String(url).endsWith('/ownerMergeApprovals')) return vero(url, init);
      const data = (JSON.parse(String(init && init.body || '{}')).data) || {};
      globalThis.__chiamate.push(data.op);
      let result = { ok: true };
      if (data.op === 'list') {
        result = usata
          ? { ok: true, pending: [], failed: [], recent: [{ ...cfg.req, used: true, decidedAtMs: Date.now() }], ttlMs: 7 * 86400000 }
          : { ok: true, pending: [cfg.req], failed: [], recent: [], ttlMs: 7 * 86400000 };
      } else if (data.op === 'approve') {
        result = usata ? { ok: false, reason: 'already_used', detail: 'Questa richiesta è già stata usata.' }
          : { ok: true, result: 'server', esito: cfg.esito, detail: cfg.esito === 'al_pc' ? cfg.comando : undefined };
        usata = true;
      }
      return new Response(JSON.stringify({ result }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    };
  }, {
    esito,
    comando: COMANDO,
    req: {
      id: 'ab12cd34ef56ab12cd34ef58', repo: 'server', branch: 'claude/lavoro-server', sha: 'a1b2c3d4'.repeat(5), who: 'owner@esempio',
      blocks: [{ gate: 'guard_the_guards', label: 'Tocca aree protette', items: ['firestore.rules'], more: 0 }],
      createdAtMs: Date.now() - 60_000, expiresAtMs: Date.now() + GIORNO, expired: false, used: false, discarded: false,
    },
  });
}

for (const esito of ['al_pc', 'rimandato']) {
  test(`esplora ${esito}: dopo il sì, fermo sulla scheda`, async ({ app, openTab }) => {
    await serverFinto(app, esito);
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
    const t0 = Date.now();
    await expect(page.locator('#mgMergeApprovalsOrphans .sn-mac-status')).toContainText('Approvata', { timeout: 10_000 });
    console.log(esito, 'frase dopo ms', Date.now() - t0, await page.locator('#mgMergeApprovalsOrphans .sn-mac-status').innerText());
    for (const ms of [1500, 4000, 8000]) {
      await page.waitForTimeout(ms);
      const card = await page.locator('#mgMergeApprovalsOrphans .sn-mac-card').count();
      const st = await page.locator('#mgMergeApprovalsOrphans .sn-mac-status').allInnerTexts();
      const dis = await btn.count() ? await btn.isDisabled().catch(() => 'n/a') : 'assente';
      const recenti = await page.locator('.sn-mac-recent-what').allInnerTexts();
      console.log(esito, 'dopo', ms, 'card', card, 'stato', JSON.stringify(st), 'tasto spento', dis, 'recenti', JSON.stringify(recenti),
        'chiamate', JSON.stringify(await app.evaluate(() => globalThis.__chiamate)));
    }
    await page.screenshot({ path: `tests/.shots/3212-g2-esplora-${esito}.png` });
  });
}
