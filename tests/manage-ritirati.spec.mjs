// #3137: fra gli archiviati di Gestione, un feedback ritirato dalla sessione che l'ha aperto (owner-feedback.mjs
// --ritira, motivo «ritirato») si distingue da uno archiviato dall'owner, e si ripristina come gli altri.

import { test, expect } from './fixtures/electron.mjs';

const MANAGE = 'filo://manage/manage.html';

function fb(over = {}) {
  return Object.assign({
    _id: 'rit-1', name: 'Una correzione aperta due volte', text: 'Superato.',
    seq: 3070, subSeq: 0, status: 'archived', statusPublic: 'closed', statusReason: 'ritirato',
    clientId: 'local:claude', senderProof: 'admin', fiducia: 'fidato',
    createdAt: '2026-12-11T07:00:00Z', images: [],
  }, over);
}

async function apri(page, lista) {
  await page.waitForLoadState('domcontentloaded');
  await page.waitForFunction(() => window.__mgTest && window.filo);
  await page.evaluate(() => window.__mgTest.whenReady());
  await page.evaluate(() => {
    const orig = window.filo.message.bind(window.filo);
    window.filo.message = async (msg) => {
      if (msg && msg.type === 'auth_status') return { ok: true, signedIn: true, isAdmin: true, profile: null };
      if (msg && msg.type === 'feedback_update') return { ok: true };
      return orig(msg);
    };
  });
  await page.evaluate((l) => { window.__mgTest.setAdmin(true); window.__mgTest.setData(l); }, lista);
  await page.evaluate(() => window.__mgTest.setTab('archived'));
}

test('fra gli archiviati il ritirato porta «ritirato», l’archiviato dall’owner no', async ({ openTab }) => {
  const page = await openTab(MANAGE);
  const ritirato = fb();
  const dellOwner = fb({ _id: 'arc-1', seq: 2990, name: 'Archiviato a mano', statusReason: '' });
  const utente = fb({ _id: 'ute-1', seq: 3080, name: 'Il tasto non risponde', statusReason: 'ritirato_utente', clientId: 'FENC1:x', senderProof: '', fiducia: 'non_fidato' });
  await apri(page, [ritirato, dellOwner, utente]);

  const riga = page.locator('.mg-item[data-id="rit-1"]');
  await expect(riga).toBeVisible();
  await expect(riga.locator('.mg-ritirato-badge')).toHaveText('ritirato');
  await expect(riga.locator('.mg-ritirato-badge')).toHaveAttribute('title', 'Ritirato dalla sessione che l’ha aperto, non da te');
  await expect(riga).toHaveAttribute('title', /— ritirato dalla sessione che l’ha aperto/);
  await expect(page.locator('.mg-item[data-id="arc-1"] .mg-ritirato-badge')).toHaveCount(0);
  // #1400: ritirato dall'utente che l'ha mandato, il segno lo dice.
  const dellUtente = page.locator('.mg-item[data-id="ute-1"] .mg-ritirato-badge');
  await expect(dellUtente).toHaveText('ritirato');
  await expect(dellUtente).toHaveAttribute('title', 'Ritirato da chi l’ha mandato, non da te');
  await page.screenshot({ path: 'tests/.shots/manage-ritirati.png' });
});
