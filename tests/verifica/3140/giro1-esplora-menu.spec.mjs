// Esplorazione #3140 giro 1: cosa offre il tasto destro su un feedback non fidato di una sessione locale.

import { test } from '../../fixtures/electron.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';

const MANAGE = 'filo://manage/manage.html';

test('menu della scheda', async ({ openTab }) => {
  const page = await openTab(MANAGE);
  await page.waitForLoadState('domcontentloaded');
  await page.waitForFunction(() => window.__mgTest && window.filo);
  await page.evaluate(() => window.__mgTest.whenReady());
  await page.evaluate(() => {
    const orig = window.filo.message.bind(window.filo);
    window.filo.message = async (msg) => (msg && msg.type === 'auth_status' ? { ok: true, signedIn: true, isAdmin: true, profile: null } : orig(msg));
  });
  const fb = { _id: 's-1', name: 'Locale', text: 'x', seq: 3150, subSeq: 0, status: 'aligned', statusPublic: 'open', clientId: 'local:sessione-abc', senderProof: 'admin', createdAt: '2026-12-11T19:49:54Z', images: [] };
  await page.evaluate((list) => { window.__mgTest.setAdmin(true); window.__mgTest.setData(list); window.__mgTest.setTab('inbox'); }, [fb]);
  await page.locator('.mg-item[data-id="s-1"]').click({ button: 'right' });
  const menu = menuDi(page);
  await menu.principale.waitFor();
  const icone = await menu.locator('.sn-menu:not(.sn-menu-sub) .sn-menu-griglia .sn-menu-row-btn').evaluateAll((els) => els.map((e) => `${e.getAttribute('data-sn-verbo')}=${e.getAttribute('aria-label')}|var=${e.getAttribute('data-sn-varianti')}`));
  console.log('[esplora-menu] icone', JSON.stringify(icone));
  console.log('[esplora-menu] voci', JSON.stringify(await menu.vociScritte()));
});
