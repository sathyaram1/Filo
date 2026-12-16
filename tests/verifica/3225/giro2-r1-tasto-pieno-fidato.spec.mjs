// Verifica di #3225, giro 2: su ogni pratica che chiede la fiducia (sessione, routine, manutentore) il tasto pieno
// dei Ricevuti è il gesto che la fa fidata e la mette in coda, non «→ Fila» che la manda in coda senza fiducia (r1).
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

async function apri(page, lista) {
  await page.waitForLoadState('domcontentloaded');
  await page.waitForFunction(() => window.__mgTest && window.filo);
  await page.evaluate(() => window.__mgTest.whenReady());
  await page.evaluate(() => {
    window.__inviati = [];
    const orig = window.filo.message.bind(window.filo);
    window.filo.message = async (msg) => {
      const t = msg && msg.type;
      window.__inviati.push(String(t || ''));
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
  ['una routine', { clientId: 'routine:verifier', senderProof: 'server' }],
  ['il manutentore', { clientId: 'routine:manutentore', senderProof: 'server' }],
]) {
  test(`r1 su una pratica aperta da ${nome} che chiede la fiducia il tasto pieno la fa fidata e la mette in coda`, async ({ openTab }) => {
    const page = await openTab(MANAGE);
    await apri(page, [fb(chi)]);
    await page.locator('.mg-item').first().click();
    const pieno = page.locator('#mgActionsRow button.sn-btn:not(.sn-btn-secondary):visible');
    await expect(pieno).toHaveCount(1);
    await pieno.click();
    await expect(page.locator('.mg-tab[data-tab="queue"]')).toHaveText('Fila (1)');
    const inviati = await page.evaluate(() => window.__inviati);
    expect(inviati).toContain('fiducia_segna');
  });
}
