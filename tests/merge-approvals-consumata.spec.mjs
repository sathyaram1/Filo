// #2199.7: un sì che il server prende senza fondere («torna alle routine», «torna a te») consuma la richiesta. In
// Gestione la card non deve offrire di nuovo «Approva e fondi»: il secondo sì cancellava la frase con «già stata usata».

import { test, expect } from './fixtures/electron.mjs';
import { apriScheda } from './helpers/gestione.mjs';

const MANAGE = 'filo://manage/manage.html';
const GIORNO = 24 * 60 * 60 * 1000;

async function serverFinto(app, approva, { usataEsce = false } = {}) {
  await app.evaluate((_e, cfg) => {
    const rq = process.mainModule.require;
    const auth = rq(rq('node:path').join(process.cwd(), 'src/main/auth/google-auth.js'));
    auth.isAdmin = () => true;
    auth.isSignedIn = () => true;
    auth.getIdToken = async () => 'token-di-prova';
    const vero = globalThis.__fetchVeroConsumata || globalThis.fetch;
    globalThis.__fetchVeroConsumata = vero;
    globalThis.__siMandati = 0;
    let usata = false;
    globalThis.fetch = async (url, init) => {
      if (!String(url).endsWith('/ownerMergeApprovals')) return vero(url, init);
      const data = (JSON.parse(String(init && init.body || '{}')).data) || {};
      let result = { ok: true };
      // L'elenco tiene la richiesta anche dopo il sì: è la finestra prima che la Gestione lo rilegga.
      // Con `usataEsce`, come il server vero, una richiesta usata non è più fra quelle in attesa.
      if (data.op === 'list') result = { ok: true, pending: cfg.usataEsce && usata ? [] : [cfg.req], failed: [], recent: [], ttlMs: 7 * 86400000 };
      else if (data.op === 'approve') {
        globalThis.__siMandati += 1;
        result = usata ? { ok: false, rejected: true, reason: 'already_used', detail: 'richiesta già stata usata' } : cfg.approva;
        usata = true;
      }
      return new Response(JSON.stringify({ result }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    };
  }, {
    approva,
    usataEsce,
    req: {
      id: 'ab12cd34ef56ab12cd34ef56', branch: 'claude/lavoro-server', sha: 'a1b2c3d4'.repeat(5), who: 'owner@esempio',
      blocks: [{ gate: 'guard_the_guards', label: 'Tocca aree protette', items: ['firestore.rules'], more: 0 }],
      createdAtMs: Date.now() - 60_000, expiresAtMs: Date.now() + GIORNO, expired: false, used: false, discarded: false,
    },
  });
}

async function apriAutomazioni(app, openTab) {
  const page = await openTab(MANAGE);
  await page.waitForLoadState('domcontentloaded');
  await page.waitForFunction(() => window.__mgTest && window.filo);
  await page.evaluate(() => window.__mgTest.whenReady());
  await page.evaluate(() => window.__mgTest.setAdmin(true));
  await page.evaluate(() => window.__mgTest.setData([]));
  await page.evaluate(() => window.__mgTest.loadMergeApprovals());
  await apriScheda(page, 'automation');
  return page;
}

async function siConsumato(app, openTab, esito, frase) {
    await serverFinto(app, { ok: true, result: 'server', esito });
    const page = await apriAutomazioni(app, openTab);
    const btn = page.locator('#mgMergeApprovalsOrphans .sn-mac-btn-go');
    const stato = page.locator('#mgMergeApprovalsOrphans .sn-mac-status');
    await expect(btn).toBeVisible({ timeout: 10_000 });
    await btn.click();
    await btn.click();
    await expect(stato).toContainText(frase, { timeout: 10_000 });
    await expect(btn, 'la richiesta è consumata: niente secondo sì').toBeDisabled();
    await expect(page.locator('#mgMergeApprovalsOrphans .sn-mac-btn-quiet')).toBeDisabled();
    await page.locator('#mgMergeApprovalsOrphans .sn-mac-card').screenshot({ path: `tests/.shots/merge-approvals-consumata-${esito}.png` }).catch(() => {});

    // La rilettura che porta ancora la richiesta ridisegna la card: resta spenta, con la sua frase.
    await page.evaluate(() => window.__mgTest.loadMergeApprovals());
    await page.waitForTimeout(500);
    await expect(stato).toContainText(frase);
    await expect(btn).toBeDisabled();
    expect(await app.evaluate(() => globalThis.__siMandati)).toBe(1);
}

// Titoli scritti per intero: la prova dei test nuovi riconosce i casi dal titolo.
test('dopo il sì «torna alle routine» la card non chiede un altro sì, anche ridisegnata, e la frase resta', async ({ app, openTab }) => {
  await siConsumato(app, openTab, 'rimandato', /torna alle routine/);
});

test('dopo il sì «torna a te» la card non chiede un altro sì, anche ridisegnata, e la frase resta', async ({ app, openTab }) => {
  await siConsumato(app, openTab, 'all_owner', /torna a te/);
});

// #2199.10: il comando da lanciare sul PC è un passo dell'owner: la card non se ne va con lui un secondo dopo il sì.
test('dopo il sì a un lavoro locale del server il comando da lanciare resta sulla card spenta', async ({ app, openTab }) => {
  const comando = 'Rilancia la fusione del server dal PC (npm run orchestra -- fusioni-server).';
  await serverFinto(app, { ok: true, result: 'server', esito: 'al_pc', detail: comando }, { usataEsce: true });
  const page = await apriAutomazioni(app, openTab);
  const btn = page.locator('#mgMergeApprovalsOrphans .sn-mac-btn-go');
  const stato = page.locator('#mgMergeApprovalsOrphans .sn-mac-status');
  await expect(btn).toBeVisible({ timeout: 10_000 });
  await btn.click();
  await btn.click();
  await expect(stato).toContainText('Approvata. ' + comando, { timeout: 10_000 });
  // Oltre il secondo e poco dopo il quale la card di un esito riuscito rilegge l'elenco.
  await page.waitForTimeout(3000);
  await expect(stato).toContainText('npm run orchestra -- fusioni-server');
  await expect(btn).toBeDisabled();
  expect(await app.evaluate(() => globalThis.__siMandati)).toBe(1);
});
