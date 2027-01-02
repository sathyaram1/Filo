// Le app di Gestione che non sono liste: ognuna apre il suo pannello e carica il suo dato quando si apre, Automazioni
// porta il numero delle fusioni senza pratica, e l'ultima app usata torna alla riapertura già caricata.
import { test, expect } from './fixtures/electron.mjs';
import { apriScheda, schedaAperta, contoScheda } from './helpers/gestione.mjs';

const MANAGE = 'filo://manage/manage.html';
const ora = Date.now();
const richiesta = (id) => ({
  id, branch: `claude/${id}`, sha: 'abcdef1234567890abcdef1234567890abcdef12', who: 'owner@example.invalid', origin: 'local', num: '',
  blocks: [{ gate: 'guard_the_guards', label: 'Tocca le guardie di sicurezza', items: ['src/main/auth/config.js'] }],
  createdAtMs: ora - 180000, expiresAtMs: ora + 6 * 86400000, expired: false, used: false, discarded: false, outcome: '',
});

async function apri(page) {
  await page.waitForLoadState('domcontentloaded');
  await page.waitForFunction(() => window.__mgTest && window.__mgTest.whenReady && window.filo);
  await page.evaluate(() => window.__mgTest.whenReady());
}

// Registra i tipi di messaggio verso il main e risponde da owner, così i caricamenti pigri partono davvero.
async function registraChiamate(page, pending = []) {
  await page.evaluate((pending) => {
    window.__chiamate = [];
    const orig = window.filo.message.bind(window.filo);
    window.filo.message = async (msg) => {
      const t = msg && msg.type;
      window.__chiamate.push(t);
      if (t === 'auth_status') return { ok: true, signedIn: true, isAdmin: true, profile: null };
      if (t === 'merge_approvals_get') return { ok: true, pending, failed: [], recent: [], preapproved: [], ttlMs: 1 };
      if (t === 'worker_log_get') return { ok: true, entries: [] };
      return orig(msg);
    };
  }, pending);
  await page.evaluate(() => window.__mgTest.setAdmin(true));
}
const chiamate = (page) => page.evaluate(() => window.__chiamate.slice());

test('ogni app apre il suo pannello', async ({ openTab }) => {
  const page = await openTab(MANAGE);
  await apri(page);
  const panelDi = {
    automation: 'panel-automation', compiti: 'panel-compiti', ricorrenti: 'panel-ricorrenti', log: 'panel-log', fbstats: 'panel-fbstats', stats: 'panel-stats', queue: 'panel-list', domande: 'panel-domande',
    utenti: 'panel-utenti', contatori: 'panel-contatori', predefiniti: 'panel-predefiniti',
  };
  for (const [tab, panel] of Object.entries(panelDi)) {
    await apriScheda(page, tab);
    await expect(page.locator(`#${panel}`), tab).toBeVisible();
    await expect(page.locator('.mg-panel--active'), tab).toHaveCount(1);
  }
});

test('un’app carica il suo dato quando si apre, e il Log si rilegge a ogni apertura', async ({ openTab }) => {
  const page = await openTab(MANAGE);
  await apri(page);
  await registraChiamate(page);

  await page.evaluate(() => { window.__chiamate.length = 0; });
  await apriScheda(page, 'automation');
  await expect.poll(() => chiamate(page)).toContain('merge_approvals_get');

  await apriScheda(page, 'log');
  await expect.poll(() => chiamate(page)).toContain('worker_log_get');
  await apriScheda(page, 'inbox');
  // La lettura del log in volo ignora una seconda richiesta: si aspetta che finisca.
  await page.waitForTimeout(500);
  await page.evaluate(() => { window.__chiamate.length = 0; });
  await apriScheda(page, 'log');
  await expect.poll(() => chiamate(page)).toContain('worker_log_get');
});

test('Automazioni porta il numero delle fusioni senza pratica in attesa, e senza non ne porta', async ({ openTab }) => {
  const page = await openTab(MANAGE);
  await apri(page);
  await registraChiamate(page, [richiesta('r1'), richiesta('r2')]);
  await page.evaluate(() => window.__mgTest.setData([]));
  await page.evaluate(() => window.__mgTest.loadMergeApprovals());
  await expect.poll(() => contoScheda(page, 'automation')).toBe('2');
  expect(await page.evaluate(() => window.__mgTest.conto('automation').titolo)).toMatch(/2 fusioni/);

  await registraChiamate(page);
  await page.evaluate(() => window.__mgTest.loadMergeApprovals());
  await expect.poll(() => contoScheda(page, 'automation')).toBe('');
});

test('l’ultima app usata torna alla riapertura con la sua vista caricata; una che non esiste più apre Aspettano', async ({ app, openTab }) => {
  await app.evaluate(({ ipcMain }) => {
    globalThis.__letture = 0;
    const orig = ipcMain._invokeHandlers.get('filo:message');
    ipcMain.removeHandler('filo:message');
    ipcMain.handle('filo:message', async (event, msg) => {
      if (msg && msg.type === 'auth_status') return { ok: true, signedIn: true, isAdmin: true, profile: null };
      if (msg && msg.type === 'worker_log_get') { globalThis.__letture += 1; return { ok: true, entries: [] }; }
      return orig(event, msg);
    });
  });
  const page = await openTab(MANAGE);
  await apri(page);
  await apriScheda(page, 'log');
  await expect.poll(() => app.evaluate(() => globalThis.__letture)).toBeGreaterThan(0);

  await app.evaluate(() => { globalThis.__letture = 0; });
  await page.reload();
  await apri(page);
  expect(await schedaAperta(page)).toBe('log');
  await expect(page.locator('#panel-log')).toBeVisible();
  await expect.poll(() => app.evaluate(() => globalThis.__letture)).toBeGreaterThan(0);

  await page.evaluate(() => localStorage.setItem('filo_manage_app', 'models'));
  await page.reload();
  await apri(page);
  expect(await schedaAperta(page)).toBe('waiting');
  await expect(page.locator('#panel-list')).toBeVisible();
});
