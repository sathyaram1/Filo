// #3140 giro 1: «Fidato e in coda» deve fare quello che fanno «Segna fidato» e poi «→ In coda», commento compreso:
// il commento scritto nella casella sopra i tasti arriva con «→ In coda» e deve arrivare anche col gesto unico.

import { test, expect } from '../../fixtures/electron.mjs';

const MANAGE = 'filo://manage/manage.html';

function pratica(over = {}) {
  return Object.assign({
    _id: 'sessione-3140-v', name: 'Feedback di una sessione locale', text: 'Testo scritto da una sessione locale.',
    seq: 3150, subSeq: 0, status: 'aligned', statusPublic: 'open',
    clientId: 'local:sessione-abc', senderProof: 'admin', createdAt: '2026-12-11T19:49:54Z', images: [],
  }, over);
}

async function apri(page, fbs) {
  await page.waitForLoadState('domcontentloaded');
  await page.waitForFunction(() => window.__mgTest && window.filo);
  await page.evaluate(() => window.__mgTest.whenReady());
  await page.evaluate(() => {
    window.__gesti = [];
    const orig = window.filo.message.bind(window.filo);
    window.filo.message = async (msg) => {
      const t = msg && msg.type;
      if (t === 'auth_status') return { ok: true, signedIn: true, isAdmin: true, profile: null };
      if (t === 'fiducia_segna') { window.__gesti.push({ type: t }); return { ok: true, fiducia: 'fidato' }; }
      if (t === 'feedback_update') { window.__gesti.push({ type: t, status: msg.status, reviewComment: msg.reviewComment }); return { ok: true }; }
      return orig(msg);
    };
  });
  await page.evaluate((list) => { window.__mgTest.setAdmin(true); window.__mgTest.setData(list); window.__mgTest.setTab('inbox'); }, fbs);
}

test('r1 il commento scritto prima di «Fidato e in coda» arriva con la messa in coda, come con «→ In coda»', async ({ openTab }) => {
  const page = await openTab(MANAGE);
  const fb = pratica();
  await apri(page, [fb]);
  await page.evaluate((id) => window.__mgTest.openDetail(id), fb._id);
  const casella = page.locator('#mgAcceptComment');
  await expect(casella).toBeVisible();
  await casella.fill('Fallo partire dalla pagina Download');
  await page.locator('#mgFidatoInCodaBtn').click();
  await expect(page.locator('#mgToast')).toContainText('è fidato, ed è In coda');
  const gesti = await page.evaluate(() => window.__gesti);
  const coda = gesti.find((g) => g.type === 'feedback_update');
  expect(coda && coda.status).toBe('todo');
  expect(coda && coda.reviewComment).toBe('Fallo partire dalla pagina Download');
});
