// Verifica #3212 giro 2: dopo un sì che il server prende senza fondere, in Gestione.
// r1: la frase che dice dove è andato il lavoro (il comando per il PC, «torna alle routine») si ritrova dopo una rilettura dell'elenco.
// r2: la richiesta decisa non si conta più fra quelle che aspettano il via libera.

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
        result = { ok: true, result: 'server', esito: cfg.esito, ...(cfg.esito === 'al_pc' ? { detail: cfg.comando } : {}) };
        usata = true;
      }
      return new Response(JSON.stringify({ result }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    };
  }, {
    esito,
    comando: COMANDO,
    req: {
      id: 'ab12cd34ef56ab12cd34ef57', repo: 'server', branch: 'claude/lavoro-server', sha: 'a1b2c3d4'.repeat(5), who: 'owner@esempio',
      blocks: [{ gate: 'guard_the_guards', label: 'Tocca aree protette', items: ['firestore.rules'], more: 0 }],
      createdAtMs: Date.now() - 60_000, expiresAtMs: Date.now() + GIORNO, expired: false, used: false, discarded: false,
    },
  });
}

async function siPreso(app, openTab, esito, frase) {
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
  await expect(page.locator('#mgMergeApprovalsOrphans .sn-mac-status')).toContainText(frase, { timeout: 10_000 });
  return page;
}

for (const [esito, frase] of [['al_pc', 'npm run orchestra -- fusioni-server'], ['rimandato', 'il lavoro torna alle routine']]) {
  test(`r1 ${esito}: la frase su dove è andato il lavoro si ritrova dopo un giro fra le schede di Gestione`, async ({ app, openTab }) => {
    const page = await siPreso(app, openTab, esito, frase);
    // Il giro fra le schede rilegge l'elenco: la card della richiesta usata se ne va.
    await apriScheda(page, 'log');
    await expect(page.locator('.sn-mac-recent-what').first()).toBeVisible({ timeout: 10_000 });
    await page.screenshot({ path: `tests/.shots/3212-g2-r1-${esito}-log.png` }).catch(() => {});
    const nelLog = await page.locator('body').innerText();
    await apriScheda(page, 'automation');
    await page.waitForTimeout(1500);
    const inAutomazioni = await page.locator('body').innerText();
    expect(nelLog.includes(frase) || inAutomazioni.includes(frase),
      'la frase si legge ancora in Automazioni o fra le decisioni recenti').toBe(true);
  });
}

test('r2 dopo il sì la sezione Routine non conta più la richiesta come in attesa del via libera', async ({ app, openTab }) => {
  const page = await siPreso(app, openTab, 'al_pc', 'npm run orchestra');
  await page.waitForTimeout(500);
  await page.screenshot({ path: 'tests/.shots/3212-g2-r2-contatore.png' }).catch(() => {});
  const conto = page.locator('.mg-sezione[data-sezione="routine"] .mg-sezione-count');
  await expect(conto, 'la card dice che la fusione è decisa: il conto non la tiene fra quelle che aspettano').toHaveText('');
});
