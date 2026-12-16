// Verifica di #3225, giro 1: «Segna fidato» dai Ricevuti mette in coda. Dopo il gesto la pratica non dice più che
// aspetta il sì (r2), e nei Ricevuti un gesto solo fa «fidato e in coda» (r3).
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

// Il server risponde come fa adesso: fidato, e in coda nello stesso gesto.
async function apri(page, lista) {
  await page.waitForLoadState('domcontentloaded');
  await page.waitForFunction(() => window.__mgTest && window.filo);
  await page.evaluate(() => window.__mgTest.whenReady());
  await page.evaluate(() => {
    const orig = window.filo.message.bind(window.filo);
    window.filo.message = async (msg) => {
      const t = msg && msg.type;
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

// «Segna fidato» si prova su un rilievo di routine (lì è il tasto del gesto), «Fidato e in coda» su una sessione locale.
const DI_ROUTINE = { clientId: 'routine:verifier', senderProof: 'server' };
for (const [via, tasto, chi] of [['«Segna fidato»', '#mgFiduciaBtn', DI_ROUTINE], ['«Fidato e in coda»', '#mgFidatoInCodaBtn', {}]]) {
  test(`r2 dopo ${via} la pratica, ormai fidata e nella Fila, non dice più che aspetta il tuo «Segna fidato»`, async ({ openTab }) => {
    const page = await openTab(MANAGE);
    await apri(page, [fb(chi)]);
    await page.locator('.mg-item').first().click();
    await page.locator(tasto).click();
    await expect(page.locator('.mg-tab[data-tab="queue"]')).toHaveText('Fila (1)');
    await page.evaluate(() => window.__mgTest.setTab('queue'));
    await page.locator('.mg-item').first().click();
    await expect(page.locator('#mgFiduciaBtn')).toHaveText('🤝 Fidato');
    await page.screenshot({ path: 'tests/.shots/verifica-3225-r2-fila.png' });
    await expect(page.locator('#mgDetail')).not.toContainText('aspetta il tuo «Segna fidato»');
  });
}

test('r3 nei Ricevuti, su chi chiede la fiducia, un tasto solo lo fa fidato e lo mette in coda', async ({ openTab }) => {
  const page = await openTab(MANAGE);
  await apri(page, [fb()]);
  await page.locator('.mg-item').first().click();
  await page.screenshot({ path: 'tests/.shots/verifica-3225-r3-ricevuti.png' });
  // «Segna fidato» mette già in coda (#3225): «Fidato e in coda» accanto fa la stessa cosa.
  const tasti = page.locator('#mgFiduciaBtn:visible, #mgFidatoInCodaBtn:visible');
  await expect(tasti).toHaveCount(1);
  // Quello che resta dice che mette anche in coda, nel nome o nel suggerimento.
  const detto = await tasti.first().evaluate((b) => `${b.textContent} ${b.title}`);
  expect(detto).toMatch(/in coda|nella Fila/i);
});
