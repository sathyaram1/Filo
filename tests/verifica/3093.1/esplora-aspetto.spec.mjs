// Esplorazione: l'aspetto del rifiuto col numero sotto i tasti, temi chiaro e scuro. Non resta nel ramo.
import { test, expect } from '../../fixtures/electron.mjs';

const MANAGE = 'filo://manage/manage.html';

test('aspetto del rifiuto per testo lungo', async ({ openTab, app: electronApp }) => {
  const page = await openTab(MANAGE);
  await page.waitForLoadState('domcontentloaded');
  await page.waitForFunction(() => window.__mgTest && window.filo);
  await page.evaluate(() => window.__mgTest.whenReady());
  // Il testo vero del rifiuto, calcolato dal modulo del main.
  const err = await electronApp.evaluate(async () => {
    try { globalThis.SN_FEEDBACK_ENC_ENABLED = true; await globalThis.SN_FEEDBACK.updateStatus('x', { reviewComment: 'a'.repeat(3500) }, {}); return 'passato'; }
    catch (e) { return e.message; }
  });
  await page.evaluate((errore) => {
    const orig = window.filo.message.bind(window.filo);
    window.filo.message = async (msg) => {
      const t = msg && msg.type;
      if (t === 'auth_status') return { ok: true, signedIn: true, isAdmin: true, profile: null };
      if (t === 'merge_approvals_get') return { ok: true, pending: [], failed: [], recent: [], preapproved: [], ttlMs: 1 };
      if (t === 'feedback_update') return { ok: false, error: errore, rifiutato: true };
      return orig(msg);
    };
  }, err);
  const fb = {
    _id: 'fb-1', name: 'Bocciato dal controllo', text: 'Il tasto salva nel posto sbagliato.',
    seq: 3093, subSeq: 1, status: 'design', statusReason: 'secaudit', statusPublic: 'open', fiducia: 'fidato',
    clientId: 'owner:test', createdAt: '2026-11-10T08:00:00Z', images: [], branch: 'worker/fb-1', notes: 'Report.',
    livelli: { l4: { esito: 'fail', at: '2026-11-17T10:00:00.000Z' } },
  };
  await page.evaluate((l) => { window.__mgTest.setAdmin(true); window.__mgTest.setData(l); window.__mgTest.setTab('inbox'); window.__mgTest.openDetail('fb-1'); }, [fb]);
  await page.locator('#mgAcceptComment').fill('Correggi così. '.repeat(240));
  await page.locator('#mgAcceptBtn').click();
  await expect(page.locator('#mgOwnerBar')).toContainText('troppo lungo');
  console.log('rifiuto:', err);
  for (const tema of ['dark', 'light']) {
    await page.evaluate((t) => document.documentElement.setAttribute('data-sn-theme', t), tema);
    await page.waitForTimeout(150);
    await page.screenshot({ path: `tests/.shots/verifica-3093.1-${tema}.png` });
  }
});
