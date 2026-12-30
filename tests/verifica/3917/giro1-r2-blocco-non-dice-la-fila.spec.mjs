// #3917, giro 1, r2: «Segna fidati tutti» mette nella Fila come il gesto singolo, e lo dice come lui.
import { test, expect } from '../../fixtures/electron.mjs';

const MANAGE = 'filo://manage/manage.html';
const pratica = (n) => ({
  _id: `p${n}`, name: `Rilievo ${n}`, text: 'Testo.', seq: 4000 + n, subSeq: 0, statusPublic: 'open',
  clientId: 'routine:verifier', senderProof: 'server', status: 'design', statusReason: 'chiede_fiducia', fiducia: 'non_fidato',
  pipeline: { stage: 'nascita', action: 'human_review', skipped: 'chiede_fiducia', reasons: ['chiede_fiducia'] },
  createdAt: '2026-12-11T19:49:54Z', images: [],
});

test('r2: in blocco, il messaggio dice che sono nella Fila', async ({ openTab }) => {
  const page = await openTab(MANAGE);
  await page.waitForLoadState('domcontentloaded');
  await page.waitForFunction(() => window.__mgTest && window.filo);
  await page.evaluate(() => window.__mgTest.whenReady());
  await page.evaluate((list) => {
    const orig = window.filo.message.bind(window.filo);
    window.filo.message = async (msg) => {
      const t = msg && msg.type;
      if (t === 'auth_status') return { ok: true, signedIn: true, isAdmin: true, profile: null };
      if (t === 'fiducia_segna_blocco') return { ok: true, esiti: msg.feedbackIds.map((feedbackId) => ({ feedbackId, ok: true, inCoda: true })) };
      return orig(msg);
    };
    window.__mgTest.setAdmin(true); window.__mgTest.setData(list); window.__mgTest.setTab('inbox');
  }, [pratica(1), pratica(2)]);
  await page.getByText(/Solo non fidate/).click();
  const tasto = page.locator('#mgFidatiBtn');
  await expect(tasto).toContainText('(2)');
  console.log('titolo:', await tasto.getAttribute('title'));
  await tasto.click();
  await tasto.click();
  await expect(page.locator('#mgFidatiMsg')).toContainText('2 segnati fidati');
  await page.screenshot({ path: 'tests/.shots/a3917-blocco.png' });
  await page.evaluate(() => window.__mgTest.setTab('queue'));
  await expect(page.locator('.mg-item[data-id="p1"]')).toBeVisible();
  await page.evaluate(() => window.__mgTest.setTab('inbox'));
  console.log('messaggio:', await page.locator('#mgFidatiMsg').textContent());
  await expect(page.locator('#mgFidatiMsg')).toContainText('Fila');
});
