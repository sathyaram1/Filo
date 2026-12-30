// #3917, giro 1, r1: il commento scritto nella casella sopra i tasti parte col tasto pieno, come partiva con «→ Fila».
import { test, expect } from '../../fixtures/electron.mjs';

const MANAGE = 'filo://manage/manage.html';
const COMMENTO = 'Fallo solo per i Ricevuti, non per la Fila.';

function pratica(over = {}) {
  return Object.assign({
    _id: 'routine-1', name: 'Rilievo di una routine', text: 'Testo.', seq: 3917, subSeq: 0, statusPublic: 'open',
    clientId: 'routine:verifier', senderProof: 'server', status: 'design', statusReason: 'chiede_fiducia', fiducia: 'non_fidato',
    pipeline: { stage: 'nascita', action: 'human_review', skipped: 'chiede_fiducia', reasons: ['chiede_fiducia'] },
    createdAt: '2026-12-11T19:49:54Z', images: [],
  }, over);
}

async function apri(page, fb, risposta) {
  await page.waitForLoadState('domcontentloaded');
  await page.waitForFunction(() => window.__mgTest && window.filo);
  await page.evaluate(() => window.__mgTest.whenReady());
  await page.evaluate((risp) => {
    window.__commenti = [];
    const orig = window.filo.message.bind(window.filo);
    window.filo.message = async (msg) => {
      const t = msg && msg.type;
      if (t === 'auth_status') return { ok: true, signedIn: true, isAdmin: true, profile: null };
      if (msg && typeof msg.reviewComment === 'string' && msg.reviewComment) window.__commenti.push(msg.reviewComment);
      if (t === 'fiducia_segna') return Object.assign({ ok: true, fiducia: 'fidato' }, risp);
      if (t === 'feedback_update') return { ok: true };
      return orig(msg);
    };
  }, risposta);
  await page.evaluate((x) => { window.__mgTest.setAdmin(true); window.__mgTest.setData([x]); window.__mgTest.setTab('inbox'); window.__mgTest.openDetail(x._id); }, fb);
}

test('r1: il commento scritto prima di «Fidato e in coda» arriva a chi lavora', async ({ openTab }) => {
  const page = await openTab(MANAGE);
  await apri(page, pratica(), { inCoda: true });
  await page.locator('#mgAcceptComment').fill(COMMENTO);
  await page.locator('#mgFidatoInCodaBtn').click();
  await expect(page.locator('#mgToast')).toContainText('è fidato, ed è nella Fila.');
  expect(await page.evaluate(() => window.__commenti)).toEqual([COMMENTO]);
});

test('r1: se il server lo lascia non fidato, il commento resta nella casella', async ({ openTab }) => {
  const page = await openTab(MANAGE);
  await apri(page, pratica(), { fiducia: 'non_fidato' });
  await page.locator('#mgAcceptComment').fill(COMMENTO);
  await page.locator('#mgFidatoInCodaBtn').click();
  await expect(page.locator('#mgActionMsg')).toContainText('Resta non fidato');
  await expect(page.locator('#mgAcceptComment')).toHaveValue(COMMENTO);
});

test('r1: il controllo, con «→ Fila» il commento parte', async ({ openTab }) => {
  const page = await openTab(MANAGE);
  await apri(page, pratica(), { inCoda: true });
  await page.locator('#mgAcceptComment').fill(COMMENTO);
  await page.locator('#mgAcceptBtn').click();
  await expect.poll(() => page.evaluate(() => window.__commenti)).toEqual([COMMENTO]);
});
