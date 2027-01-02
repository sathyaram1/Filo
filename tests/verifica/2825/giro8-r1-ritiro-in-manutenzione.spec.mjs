// Giro 8 di #2825: «Ritira» (arrivato da main) col server in manutenzione.
import { test, expect } from '../../fixtures/electron.mjs';

const FIX = {
  _id: 'fb-rotto', name: 'Il pulsante Condividi non risponde', status: 'done', resolvedInVersion: '0.2.70',
  seq: 91, subSeq: 0, createdAt: '2026-06-20T10:00:00Z', votes: {},
};

async function serverFinto(app, { acceso }) {
  await app.evaluate((_e, { acceso, fix }) => {
    const s = globalThis.__server = { acceso, feedback: [], ritiri: [], riaperture: [] };
    const vera = globalThis.fetch;
    const j = (status, corpo) => new Response(JSON.stringify(corpo), { status, headers: { 'Content-Type': 'application/json' } });
    const chiuso = () => j(503, { error: { status: 'UNAVAILABLE', message: globalThis.SN_MANUTENZIONE.FRASE, details: { reason: 'manutenzione' } } });
    globalThis.fetch = async (input, init = {}) => {
      const u = String((input && input.url) || input);
      if (u.includes('firestore.googleapis.com')) {
        if (u.includes('config/manutenzione')) return j(200, { fields: { attivo: { booleanValue: s.acceso } } });
        if (init.method === 'PATCH' || u.includes(':commit')) return j(403, { error: { status: 'PERMISSION_DENIED', message: 'Missing or insufficient permissions.' } });
        return j(404, { error: { status: 'NOT_FOUND', message: 'Document not found.' } });
      }
      if (/\/accounts:signUp\b/.test(u)) return j(200, { idToken: 'tok-installazione', refreshToken: 'r', expiresIn: '3600', localId: 'uid-installazione' });
      const nome = (/\/(feedbackSubmit|feedbackRitira|bachecaRiapri)$/.exec(u) || [])[1];
      if (!nome) return vera(input, init);
      if (s.acceso) { s.respinti = (s.respinti || 0) + 1; return chiuso(); }
      const { data } = JSON.parse(init.body);
      if (nome === 'feedbackSubmit') { s.feedback.push(data.id); return j(200, { result: { ok: true, stato: 'in_coda', id: data.id, num: 2901 } }); }
      if (nome === 'feedbackRitira') { s.ritiri.push(data.id); return j(200, { result: { ok: true, stato: 'ritirata' } }); }
      s.riaperture.push(data);
      return j(200, { result: { ok: true, feedbackId: 'fb-figlio', num: '#1201' } });
    };
    const M = process.getBuiltinModule('module');
    const modulo = (re) => M._cache[Object.keys(M._cache).find((x) => re.test(x))].exports;
    Object.assign(modulo(/auth[\\/]google-auth\.js$/), { isAdmin: () => false, isSignedIn: () => true, getUid: async () => 'uid-google', getIdToken: async () => 'tok' });
    globalThis.SN_WALLET_MAIN.haPortafoglio = () => true;
    globalThis.SN_FEEDBACK.getPublic = async () => ({ ...fix });
    globalThis.SN_MANAGE_REVIEW.canReopen = () => true;
  }, { acceso, fix: FIX });
}
const server = (app) => app.evaluate(() => JSON.parse(JSON.stringify(globalThis.__server)));
const imposta = (app, campi) => app.evaluate((_e, c) => { Object.assign(globalThis.__server, c); }, campi);

async function manda(page, testo) {
  await expect.poll(() => page.evaluate(() => typeof window.SN_FEEDBACK_UI?.open)).toBe('function');
  await page.evaluate(() => window.SN_FEEDBACK_UI.open());
  await page.locator('.sn-fb-text').fill(testo);
  await page.locator('.sn-fb-send').click();
  await expect(page.locator('.sn-fb-modal')).toHaveCount(0, { timeout: 20_000 });
}
async function ritira(riga) {
  if (!(await riga.locator('.bd-mia-ritira').isVisible())) await riga.locator('.bd-mia-testa').click();
  await riga.locator('.bd-mia-ritira').click();
  await expect(riga.locator('.bd-mia-ritira')).toHaveText('Confermi?');
  await riga.locator('.bd-mia-ritira').click();
}

test('r1 in manutenzione ritirare una segnalazione già arrivata dice che è la manutenzione, non la connessione', async ({ app, openTab }) => {
  await serverFinto(app, { acceso: false });
  const page = await openTab('filo://board/board.html');
  await manda(page, 'Mandata per sbaglio');
  const riga = page.locator('#bdMie .bd-mia').first();
  await expect(riga.locator('.bd-mia-stato')).toHaveText('in coda', { timeout: 20_000 });
  await imposta(app, { acceso: true });
  await ritira(riga);
  const esito = riga.locator('.bd-mia-esito');
  await expect(esito).not.toHaveText('');
  console.log('[r1] esito:', await esito.textContent());
  await page.screenshot({ path: 'tests/.shots/giro8-ritiro-manutenzione.png' });
  await expect(esito).toContainText('manutenzione');
  await expect(esito).not.toContainText('connessione');
});

test('r0 un «Ancora rotto?» in attesa ritirato dalla riga non parte a manutenzione finita', async ({ app, openTab }) => {
  await serverFinto(app, { acceso: true });
  const page = await openTab('filo://board/board.html');
  await page.waitForFunction(() => window.__boardTest && window.SN_MANAGE_REVIEW);
  await page.evaluate((fix) => { window.__boardTest.setReleasedVersion('0.2.71'); window.__boardTest.setData([fix]); }, FIX);
  const card = page.locator('.bd-card').first();
  await card.locator('.bd-reopen-link').click();
  await card.locator('.bd-reopen-text').fill('Non si apre niente');
  await card.locator('.bd-reopen-actions button', { hasText: 'Invia' }).click();
  await expect(card.locator('.bd-reopen-attesa')).toBeVisible();
  const riga = page.locator('#bdMie .bd-mia').first();
  await expect(riga.locator('.bd-mia-stato')).toHaveText('in partenza');
  await ritira(riga);
  await expect(riga.locator('.bd-mia-stato')).toHaveText('ritirata');
  await expect(card.locator('.bd-reopen-attesa')).toHaveCount(0);
  await page.screenshot({ path: 'tests/.shots/giro8-ancora-rotto-ritirato.png' });
  // Un feedback mandato adesso fa da segnale che le code sono ripassate.
  await manda(page, 'Segnale');
  await imposta(app, { acceso: false });
  await expect.poll(async () => (await server(app)).feedback.length, { timeout: 60_000 }).toBe(1);
  await page.waitForTimeout(22_000);
  expect((await server(app)).riaperture).toEqual([]);
});

test('r0 un feedback in attesa ritirato in manutenzione non parte, e il ritiro arriva al server da solo', async ({ app, openTab }) => {
  await serverFinto(app, { acceso: true });
  const page = await openTab('filo://board/board.html');
  await manda(page, 'Ci ripenso');
  const riga = page.locator('#bdMie .bd-mia').first();
  test.setTimeout(120_000);
  await expect(riga.locator('.bd-mia-stato')).toHaveText('in partenza');
  await expect.poll(async () => (await server(app)).respinti || 0, { timeout: 20_000 }).toBeGreaterThan(0);
  await ritira(riga);
  await expect(riga.locator('.bd-mia-stato')).toHaveText('ritirata');
  await imposta(app, { acceso: false });
  await expect.poll(async () => (await server(app)).ritiri.length, { timeout: 60_000 }).toBe(1);
  expect((await server(app)).feedback).toEqual([]);
});
