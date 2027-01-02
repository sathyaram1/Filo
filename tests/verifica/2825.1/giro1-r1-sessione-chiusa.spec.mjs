// #2825.1, giro 1, r1: un «Ancora rotto?» in attesa, a manutenzione finita e con l'accesso chiuso, deve dire cosa aspetta.
import { test, expect } from '../../fixtures/electron.mjs';

const FIX = {
  _id: 'fb-rotto', name: 'Il pulsante Condividi non risponde', status: 'done', resolvedInVersion: '0.2.70',
  seq: 91, subSeq: 0, createdAt: '2026-06-20T10:00:00Z', votes: {},
};

test('r1 — finita la manutenzione, chi è uscito dall’account non legge ancora che il server è in manutenzione', async ({ app, openTab }) => {
  await app.evaluate((_e, fix) => {
    const M = process.getBuiltinModule('module');
    const modulo = (re) => M._cache[Object.keys(M._cache).find((x) => re.test(x))].exports;
    const s = globalThis.__srv = { acceso: true, dentro: true, chieste: 0, riaperture: 0 };
    const vera = globalThis.fetch;
    const j = (status, corpo) => new Response(JSON.stringify(corpo), { status, headers: { 'Content-Type': 'application/json' } });
    globalThis.fetch = async (input, init = {}) => {
      const u = String((input && input.url) || input);
      if (u.includes('config/manutenzione')) return j(200, { fields: { attivo: { booleanValue: s.acceso } } });
      if (u.includes('firestore.googleapis.com')) return j(404, { error: { status: 'NOT_FOUND', message: 'Document not found.' } });
      if (/\/bachecaRiapri$/.test(u)) {
        if (s.acceso) return j(503, { error: { status: 'UNAVAILABLE', message: globalThis.SN_MANUTENZIONE.FRASE, details: { reason: 'manutenzione' } } });
        s.riaperture += 1;
        return j(200, { result: { ok: true, feedbackId: 'fb-figlio', num: '#1201' } });
      }
      return vera(input, init);
    };
    Object.assign(modulo(/auth[\\/]google-auth\.js$/), {
      isAdmin: () => false, isSignedIn: () => { if (!s.dentro) s.chieste += 1; return s.dentro; }, getUid: async () => 'u', getIdToken: async () => 'tok',
    });
    Object.assign(modulo(/auth[\\/]anon-auth\.js$/), { getUid: async () => 'ui', getIdToken: async () => 'tok-i' });
    globalThis.SN_WALLET_MAIN.haPortafoglio = () => true;
    globalThis.SN_FEEDBACK.getPublic = async () => ({ ...fix });
    globalThis.SN_MANAGE_REVIEW.canReopen = () => true;
  }, FIX);
  const page = await openTab('filo://board/board.html');
  await page.waitForFunction(() => window.__boardTest && window.SN_MANAGE_REVIEW);
  await page.evaluate((fix) => { window.__boardTest.setReleasedVersion('0.2.71'); window.__boardTest.setData([fix]); }, FIX);
  const card = page.locator('.bd-card').first();
  await card.locator('.bd-reopen-link').click();
  await card.locator('.bd-reopen-text').fill('Premo Condividi e non si apre niente');
  await card.locator('.bd-reopen-actions button', { hasText: 'Invia' }).click();
  await expect(card.locator('.bd-reopen-attesa')).toContainText('manutenzione');

  await app.evaluate(() => { Object.assign(globalThis.__srv, { dentro: false, acceso: false }); });
  // Due giri della coda: il server c'è, e manca solo l'accesso.
  await page.waitForTimeout(45_000);
  console.log(JSON.stringify(await app.evaluate(() => globalThis.__srv)), await card.innerText(), '|', await page.locator('.bd-mia').allInnerTexts());
  await expect(page.locator('body')).not.toContainText('Il server è in manutenzione');
});
