// #3173: una richiesta sola. Un controllo di sicurezza bocciato su un lavoro che tocca anche file che vogliono il sì
// alla fusione: il pentagono mostra il rilievo e quei file, e un tasto solo vale salto e sì (il sì lo applica il server). Canale verso il main
// sostituito come in livelli-forme.spec.mjs: si prova il codice vero di lettura e disegno della pagina.

import { test, expect } from './fixtures/electron.mjs';

const MANAGE = 'filo://manage/manage.html';
const SHA = 'f00d'.repeat(10);
const GUARDIE = 'Il lavoro tocca anche file che vogliono il tuo sì alla fusione: scripts/merge-gate.mjs, server: functions/src/l5/gates.js. Se salti il controllo, il salto vale anche come quel sì: non ti verrà chiesto di nuovo per queste modifiche.';

const bocciato = (l4) => ({
  _id: 'fb-3173-unica', text: 'Il cancello non tiene i gesti.', name: 'Gesti persi', seq: 3173, subSeq: 0,
  status: 'design', statusReason: 'secaudit', clientId: 'owner@example.com', createdAt: '2026-12-13T08:00:00Z', images: [],
  livelli: { l4: Object.assign({ esito: 'fail', at: '2026-12-13T09:00:00Z', sha: SHA }, l4) },
});

async function apri(page, feedbacks) {
  await page.waitForLoadState('domcontentloaded');
  await page.waitForFunction(() => window.__mgTest && window.filo);
  await page.evaluate(() => window.__mgTest.whenReady());
  await page.evaluate(() => {
    window.__chiamate = [];
    const orig = window.filo.message.bind(window.filo);
    window.filo.message = async (msg) => {
      const t = msg && msg.type;
      if (t === 'auth_status') return { ok: true, signedIn: true, isAdmin: true, profile: null };
      if (t === 'merge_approvals_get') return { ok: true, pending: [], failed: [], recent: [], preapproved: [], ttlMs: 7 * 24 * 60 * 60 * 1000 };
      if (t === 'merge_approval_approve') { window.__chiamate.push(msg); return { ok: true, result: 'merged' }; }
      if (t === 'livello4_salta') { window.__chiamate.push(msg); return { ok: true, esito: 'attesa_server', sha: 'f00df00df00d' }; }
      return orig(msg);
    };
  });
  await page.evaluate(() => window.__mgTest.setAdmin(true));
  await page.evaluate((fbs) => window.__mgTest.setData(fbs), feedbacks);
  await page.evaluate(() => window.__mgTest.loadMergeApprovals());
}

test('controllo bocciato con file delle guardie: rilievo e file nel pentagono, un tasto solo che vale salto e sì', async ({ openTab }) => {
  const fb = bocciato({ testo: `Il fix tocca la prova di tenuta.\n\n${GUARDIE}`, conSi: true });
  const page = await openTab(MANAGE);
  await apri(page, [fb]);
  await page.evaluate((id) => window.__mgTest.openDetail(id), fb._id);
  await page.locator('#mgLivelliRow .mg-forma[data-livello="l4"]').click();

  const lato = page.locator('#mgSideBody');
  await expect(lato).toContainText('prova di tenuta');
  await expect(lato).toContainText('scripts/merge-gate.mjs');
  await expect(lato).toContainText('functions/src/l5/gates.js');
  const btn = page.locator('#mgSaltaL4Btn');
  await expect(btn).toHaveText('Salta e approva');
  await expect(lato.locator('.mg-liv-azioni button')).toHaveCount(1);
  await page.screenshot({ path: 'tests/.shots/richiesta-unica-3173.png' });

  await btn.click();
  await expect(btn).toHaveText('Confermi?');
  await btn.click();
  await expect.poll(() => page.evaluate(() => window.__chiamate.length)).toBe(1);
  const c = await page.evaluate(() => window.__chiamate[0]);
  expect([c.type, c.feedbackId, c.sha]).toEqual(['livello4_salta', fb._id, SHA]);
  // Nessuna seconda richiesta: il sì alla fusione non si chiede a parte.
  expect(await page.evaluate(() => window.__chiamate.filter((x) => x.type === 'merge_approval_approve').length)).toBe(0);
  await expect(btn).toHaveText('Salta e approva');
});

test('senza file delle guardie il tasto resta «Salta il controllo»', async ({ openTab }) => {
  const fb = bocciato({ testo: 'Pezzo estraneo.', conSi: false });
  const page = await openTab(MANAGE);
  await apri(page, [fb]);
  await page.evaluate((id) => window.__mgTest.openDetail(id), fb._id);
  await page.locator('#mgLivelliRow .mg-forma[data-livello="l4"]').click();
  await expect(page.locator('#mgSaltaL4Btn')).toHaveText('Salta il controllo');
});
