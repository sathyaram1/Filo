// Esplorazione della verifica di #3225: nei Ricevuti il feedback che chiede la fiducia, e «Segna fidato» che mette in coda.
import { test, expect } from '../../fixtures/electron.mjs';

const MANAGE = 'filo://manage/manage.html';

function fb(over = {}) {
  return Object.assign({
    _id: 's-3224', name: 'Il giro di stanotte si è fermato', text: 'Testo scritto da una sessione locale.',
    seq: 3224, subSeq: 0, status: 'design', statusReason: 'chiede_fiducia', statusPublic: 'open',
    clientId: 'local:claude', senderProof: 'admin', fiducia: 'non_fidato', createdAt: '2026-12-14T07:00:00Z', images: [],
    pipeline: { stage: 'nascita', action: 'human_review', skipped: 'chiede_fiducia', reasons: ['chiede_fiducia', 'chiede_fiducia'] },
  }, over);
}

const DERIVATO = fb({
  _id: 'r-3230', name: 'Il menu esce dallo schermo', seq: 3230, subSeq: 1, clientId: 'routine:verifier', senderProof: 'server',
  status: 'aligned', statusReason: 'origine_chiusa', origineId: 'o-3229',
  pipeline: { stage: 'nascita', action: 'human_review', skipped: 'chiede_fiducia', reasons: ['chiede_fiducia', 'origine_chiusa'], origine: { id: 'o-3229', num: '3229', stato: 'chiusa' } },
});

async function apri(page, lista, tab = 'inbox') {
  await page.waitForLoadState('domcontentloaded');
  await page.waitForFunction(() => window.__mgTest && window.filo);
  await page.evaluate(() => window.__mgTest.whenReady());
  await page.evaluate(() => {
    window.__fiducia = [];
    window.__updates = [];
    const orig = window.filo.message.bind(window.filo);
    window.filo.message = async (msg) => {
      const t = msg && msg.type;
      if (t === 'auth_status') return { ok: true, signedIn: true, isAdmin: true, profile: null };
      if (t === 'fiducia_segna') { window.__fiducia.push(msg); return { ok: true, fiducia: 'fidato', inCoda: true }; }
      if (t === 'feedback_update') { window.__updates.push(msg); return { ok: true }; }
      if (t === 'merge_approvals_get') return { ok: true, pending: [], failed: [], recent: [], preapproved: [], ttlMs: 1 };
      return orig(msg);
    };
  });
  await page.evaluate((l) => { window.__mgTest.setAdmin(true); window.__mgTest.setData(l); }, lista);
  await page.evaluate((t) => window.__mgTest.setTab(t), tab);
}

test('esplora: come appaiono nei Ricevuti', async ({ openTab }) => {
  const page = await openTab(MANAGE);
  await apri(page, [fb(), DERIVATO]);
  await page.locator('.mg-item').first().click();
  await page.waitForTimeout(400);
  await page.screenshot({ path: 'tests/.shots/v3225-sessione.png' });
  console.log('SESSIONE ITEM:', await page.locator('.mg-item').first().innerText());
  console.log('SESSIONE DETAIL:', (await page.locator('#mgDetail').innerText()).slice(0, 800));
  console.log('SESSIONE ACTIONS:', await page.locator('#mgActions').innerText());
  await page.locator('.mg-item').nth(1).click();
  await page.waitForTimeout(400);
  await page.screenshot({ path: 'tests/.shots/v3225-derivato.png' });
  console.log('DERIVATO ITEM:', await page.locator('.mg-item').nth(1).innerText());
  console.log('DERIVATO DETAIL:', (await page.locator('#mgDetail').innerText()).slice(0, 800));
});

test('esplora: «Fidato e in coda» e poi la Fila', async ({ openTab }) => {
  const page = await openTab(MANAGE);
  await apri(page, [fb()]);
  await page.locator('.mg-item').first().click();
  await page.locator('#mgFidatoInCodaBtn').click();
  await page.waitForTimeout(800);
  console.log('FIDUCIA CALLS:', JSON.stringify(await page.evaluate(() => window.__fiducia)), 'UPDATES:', JSON.stringify(await page.evaluate(() => window.__updates)));
  await page.evaluate(() => window.__mgTest.setTab('queue'));
  await page.waitForTimeout(300);
  await page.locator('.mg-item').first().click();
  await page.waitForTimeout(400);
  await page.screenshot({ path: 'tests/.shots/v3225-fila-dopo-gesto.png' });
  console.log('FILA ITEM:', await page.locator('.mg-item').first().innerText());
  console.log('FILA DETAIL:', (await page.locator('#mgDetail').innerText()).slice(0, 800));
});

test('esplora: «Segna fidato» e poi la Fila', async ({ openTab }) => {
  const page = await openTab(MANAGE);
  await apri(page, [fb()]);
  await page.locator('.mg-item').first().click();
  await page.locator('#mgFiduciaBtn').click();
  await page.waitForTimeout(800);
  await page.evaluate(() => window.__mgTest.setTab('queue'));
  await page.waitForTimeout(300);
  await page.locator('.mg-item').first().click();
  await page.waitForTimeout(400);
  console.log('FILA2 ITEM:', await page.locator('.mg-item').first().innerText());
  console.log('FILA2 DETAIL:', (await page.locator('#mgDetail').innerText()).slice(0, 800));
});
