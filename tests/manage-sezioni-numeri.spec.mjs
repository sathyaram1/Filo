// #1237, #761.1: il numero di una sezione porta dove stanno le cose contate; a zero si apre la scheda ricordata.
// Routine col numero delle fusioni senza pratica apre Automazioni, che porta anche lei quel numero.
import { test, expect } from './fixtures/electron.mjs';
import { apriScheda } from './helpers/gestione.mjs';

const MANAGE = 'filo://manage/manage.html';
const base = { clientId: 'tester@example.com', createdAt: '2026-10-01T08:00:00Z', images: [], subSeq: 0, text: 'x' };
const fb = (id, seq, status, extra) => ({ ...base, _id: id, seq, name: `Segnalazione ${seq}`, status, ...extra });
const ora = Date.now();
const richiesta = (id) => ({
  id, branch: `claude/${id}`, sha: 'abcdef1234567890abcdef1234567890abcdef12', who: 'owner@example.invalid', origin: 'local', num: '',
  blocks: [{ gate: 'guard_the_guards', label: 'Tocca le guardie di sicurezza', items: ['src/main/auth/config.js'] }],
  createdAtMs: ora - 180000, expiresAtMs: ora + 6 * 86400000, expired: false, used: false, discarded: false, outcome: '',
});

async function apri(page, { pending = [] } = {}) {
  await page.waitForLoadState('domcontentloaded');
  await page.waitForFunction(() => window.__mgTest && window.__mgTest.whenReady && window.filo);
  await page.evaluate(() => window.__mgTest.whenReady());
  await page.evaluate((pending) => {
    const orig = window.filo.message.bind(window.filo);
    window.filo.message = async (msg) => {
      const t = msg && msg.type;
      if (t === 'auth_status') return { ok: true, signedIn: true, isAdmin: true, profile: null };
      if (t === 'merge_approvals_get') return { ok: true, pending, failed: [], recent: [], preapproved: [], ttlMs: 1 };
      if (t === 'worker_log_get') return { ok: true, entries: [] };
      return orig(msg);
    };
  }, pending);
  await page.evaluate(() => window.__mgTest.setAdmin(true));
}
const sezione = (page, s) => page.locator(`.mg-sezione[data-sezione="${s}"]`);
const attiva = (page, tab) => expect(page.locator(`.mg-tab[data-tab="${tab}"]`)).toHaveClass(/mg-tab--active/);

test('Feedback col numero apre i Ricevuti, non la scheda ricordata; a zero apre la ricordata', async ({ openTab }) => {
  const page = await openTab(MANAGE);
  await apri(page);
  await page.evaluate((items) => window.__mgTest.setData(items), [fb('i1', 1, 'unlabeled'), fb('i2', 2, 'unlabeled'), fb('r1', 3, 'done')]);
  await expect(sezione(page, 'feedback').locator('.mg-sezione-count')).toHaveText('(2)');

  await apriScheda(page, 'resolved');
  await page.locator('.mg-sezione[data-sezione="routine"]').click();
  await sezione(page, 'feedback').click();
  await attiva(page, 'inbox');
  await expect(page.locator('.mg-item[data-id="i1"]')).toBeVisible();

  // Senza niente da guardare torna alla scheda ricordata.
  await page.evaluate((items) => window.__mgTest.setData(items), [fb('r1', 3, 'done')]);
  await apriScheda(page, 'resolved');
  await page.locator('.mg-sezione[data-sezione="routine"]').click();
  await sezione(page, 'feedback').click();
  await attiva(page, 'resolved');
});

test('Routine col numero delle fusioni in attesa apre Automazioni, e la scheda porta lo stesso numero', async ({ openTab }) => {
  const page = await openTab(MANAGE);
  await apri(page, { pending: [richiesta('r1'), richiesta('r2')] });
  await page.evaluate((items) => window.__mgTest.setData(items), [fb('i1', 1, 'unlabeled')]);
  await page.evaluate(() => window.__mgTest.loadMergeApprovals());
  await expect(sezione(page, 'routine').locator('.mg-sezione-count')).toHaveText('(2)');

  await apriScheda(page, 'log');
  await sezione(page, 'feedback').click();
  await sezione(page, 'routine').click();
  await attiva(page, 'automation');
  await expect(page.locator('.mg-tab[data-tab="automation"] .mg-tab-count')).toHaveText('(2)');
  await expect(page.locator('.mg-tab[data-tab="automation"]')).toHaveAttribute('title', /2 fusioni/);
});

test('Automazioni senza fusioni in attesa non porta numeri', async ({ openTab }) => {
  const page = await openTab(MANAGE);
  await apri(page);
  await page.evaluate((items) => window.__mgTest.setData(items), [fb('i1', 1, 'unlabeled')]);
  await page.evaluate(() => window.__mgTest.loadMergeApprovals());
  await sezione(page, 'routine').click();
  await expect(page.locator('.mg-tab[data-tab="automation"]')).toHaveText('Automazioni');
});
