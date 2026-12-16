// Verifica di #3225, giro 2: esplorazione dei tasti sulle pratiche che chiedono la fiducia, per mittente.
import { test, expect } from '../../fixtures/electron.mjs';

const MANAGE = 'filo://manage/manage.html';

function fb(over = {}) {
  return Object.assign({
    _id: 's-1', name: 'Il giro di stanotte si è fermato', text: 'Testo scritto da un processo.',
    seq: 3224, subSeq: 0, status: 'design', statusReason: 'chiede_fiducia', statusPublic: 'open',
    clientId: 'local:claude', senderProof: 'admin', fiducia: 'non_fidato', createdAt: '2026-12-14T07:00:00Z', images: [],
    pipeline: { stage: 'nascita', action: 'human_review', skipped: 'chiede_fiducia', reasons: ['chiede_fiducia', 'chiede_fiducia'] },
  }, over);
}

async function apri(page, lista, inviati) {
  await page.waitForLoadState('domcontentloaded');
  await page.waitForFunction(() => window.__mgTest && window.filo);
  await page.evaluate(() => window.__mgTest.whenReady());
  await page.evaluate(() => {
    window.__inviati = [];
    const orig = window.filo.message.bind(window.filo);
    window.filo.message = async (msg) => {
      const t = msg && msg.type;
      window.__inviati.push(JSON.parse(JSON.stringify(msg || {})));
      if (t === 'auth_status') return { ok: true, signedIn: true, isAdmin: true, profile: null };
      if (t === 'fiducia_segna') return { ok: true, fiducia: 'fidato', inCoda: true };
      if (t === 'feedback_update') return { ok: true };
      if (t === 'merge_approvals_get') return { ok: true, pending: [], failed: [], recent: [], preapproved: [], ttlMs: 1 };
      return orig(msg);
    };
  });
  await page.evaluate((l) => { window.__mgTest.setAdmin(true); window.__mgTest.setData(l); }, lista);
  await page.evaluate(() => window.__mgTest.setTab('inbox'));
}

for (const [nome, chi] of [
  ['sessione', {}],
  ['routine', { clientId: 'routine:verifier', senderProof: 'server' }],
  ['manutentore', { clientId: 'routine:manutentore', senderProof: 'server' }],
]) {
  test(`esplora ${nome}`, async ({ openTab }) => {
    const page = await openTab(MANAGE);
    await apri(page, [fb(chi)]);
    await page.locator('.mg-item').first().click();
    await page.waitForTimeout(500);
    await page.screenshot({ path: `tests/.shots/verifica-3225-g2-${nome}.png` });
    const tasti = await page.locator('#mgActionsRow button:visible, #mgFiduciaBtn:visible').evaluateAll((bs) => bs.map((b) => `${b.id}|${b.className}|${b.textContent}|${b.title}`));
    console.log(nome, JSON.stringify(tasti, null, 1));
    console.log(nome, 'dettaglio', (await page.locator('#mgDetail').innerText()).slice(0, 1500));
    const coda = page.locator('#mgActionsRow button:visible', { hasText: 'Fila' }).first();
    if (await coda.count()) {
      await coda.click();
      await page.waitForTimeout(800);
      const inv = await page.evaluate(() => window.__inviati.filter((m) => /feedback_update|fiducia/.test(m.type)));
      console.log(nome, 'dopo → Fila', JSON.stringify(inv));
    }
    expect(true).toBe(true);
  });
}
