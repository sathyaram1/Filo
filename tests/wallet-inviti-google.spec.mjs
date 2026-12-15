// #1120 — i rifiuti nuovi del riscatto (inviter_not_linked, network_cap) arrivano all'utente con la loro frase.
// Server e identità simulati come in wallet-credits.spec.mjs.

import { createServer } from 'node:http';
import { test, expect } from './fixtures/electron.mjs';
import { CONFIRM_HOST, confirmText } from './helpers/confirm.mjs';

let server;
let redeemed = false;
let linked = false;
let rifiuto = null;
let inAttesa = null;
let giaUsato = false;
const CODICI = ['AAAA-2222', 'BBBB-3333', 'CCCC-4444'];

function json(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(body));
}

test.beforeAll(async () => {
  server = createServer((req, res) => {
    let raw = '';
    req.on('data', (c) => { raw += c; });
    req.on('end', () => {
      const url = req.url.split('?')[0];
      let body = {};
      try { body = raw ? JSON.parse(raw) : {}; } catch (_) { body = {}; }
      if (url === '/accounts:signUp') return json(res, 200, { idToken: 'anon-id-token', refreshToken: 'anon-refresh', expiresIn: '3600', localId: 'anon-uid-1' });
      if (url === '/token') return json(res, 200, { id_token: 'anon-id-token', refresh_token: 'anon-refresh', expires_in: '3600', user_id: 'anon-uid-1' });
      if ((req.headers.authorization || '') !== 'Bearer anon-id-token') return json(res, 401, { error: { message: 'no auth' } });
      if (url === '/walletState') {
        if (!redeemed) return json(res, 200, { result: { hasWallet: false, invitesOpen: true, configured: true } });
        return json(res, 200, {
          result: {
            hasWallet: true, pseudonym: 'abcdef0123456789',
            balance: { credits: 5000, creditsGranted: 5000, limitUsd: 4.2, usageUsd: 0, remainingUsd: 4.2, eurUsd: 1.2, eurPerCredit: 0.0007 },
            stale: false, dailyCredits: 100, grants: [],
            canInvite: linked && !giaUsato, invitesLocked: giaUsato ? 'google_used' : (linked ? null : 'need_google'),
            invites: linked && !giaUsato ? CODICI.map((code) => ({ code, used: 0, max: 3, uses: [] })) : [],
          },
        });
      }
      if (url === '/walletRedeem') {
        if (rifiuto) return json(res, 200, { result: rifiuto });
        const code = String((body.data && body.data.code) || '').replace(/[^A-Z0-9]/gi, '').toUpperCase();
        if (code !== 'ABCDEFGH') return json(res, 200, { result: { status: 'invalid_code' } });
        redeemed = true;
        return json(res, 200, {
          result: {
            status: 'ok', key: 'sk-or-v1-test-personal', pseudonym: 'abcdef0123456789', credits: 5000, entryCredits: 5000,
            migrated: 0, localRequested: 0, cutReason: null,
            inviteCodes: linked ? CODICI : [], invitesLocked: linked ? null : 'need_google',
          },
        });
      }
      if (url === '/walletPendingInvite') return json(res, 200, { result: inAttesa || { status: 'none' } });
      json(res, 404, { error: { message: 'not found ' + url } });
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  process.env.FILO_FUNCTIONS_BASE = base;
  process.env.FILO_IDENTITY_ENDPOINT = `${base}/accounts:signUp`;
  process.env.FILO_SECURE_TOKEN_ENDPOINT = `${base}/token`;
});

const T_ATTESA_RETE = 'primo avvio dal link: se dalla connessione sono già entrati in tre, la home dice perché e quando riprovare';
const T_ATTESA_SENZA_GOOGLE = 'primo avvio dal link: il benvenuto dice che Filo è pronto, senza promettere inviti da dare né crediti (#3148)';

test.beforeEach(({}, testInfo) => {
  redeemed = false; linked = false; rifiuto = null; inAttesa = null; giaUsato = false;
  // L'invito in attesa si chiede all'avvio: va pronto prima che la fixture lanci Filo.
  if (testInfo.title === T_ATTESA_RETE || testInfo.title === T_ATTESA_SENZA_GOOGLE) inAttesa = { status: 'ok', code: 'ABCD-EFGH' };
  if (testInfo.title === T_ATTESA_RETE) rifiuto = { status: 'network_cap', reopensAt: new Date(Date.now() + 3 * 60 * 60 * 1000).toISOString(), cap: 3, hours: 24 };
});

async function home(app) {
  const scadenza = Date.now() + 15000;
  for (;;) {
    const p = app.windows().find((w) => { try { return new URL(w.url()).hostname === 'newtab'; } catch (_) { return false; } });
    if (p || Date.now() > scadenza) return p;
    await new Promise((r) => setTimeout(r, 200));
  }
}

test.afterAll(async () => {
  delete process.env.FILO_FUNCTIONS_BASE;
  delete process.env.FILO_IDENTITY_ENDPOINT;
  delete process.env.FILO_SECURE_TOKEN_ENDPOINT;
  await new Promise((r) => server.close(r));
});

test('i rifiuti nuovi del riscatto si spiegano: invito di chi non ha Google, troppe entrate dalla stessa connessione con l\'ora', async ({ openTab }) => {
  const page = await openTab('filo://credits/credits.html');
  await expect(page.locator('#redeemForm')).toBeVisible({ timeout: 15000 });
  const msg = page.locator('#redeemMsg');

  rifiuto = { status: 'inviter_not_linked' };
  await page.fill('#inviteCode', 'abcd-efgh');
  await page.click('#redeemBtn');
  await expect(msg).toContainText('non ha ancora collegato il suo account Google');
  await expect(msg).toHaveClass(/is-error/);

  const riapre = new Date(Date.now() + 2 * 60 * 60 * 1000);
  rifiuto = { status: 'network_cap', reopensAt: riapre.toISOString(), cap: 3, hours: 24 };
  await page.click('#redeemBtn');
  await expect(msg).toContainText('Da questa connessione sono già entrate 3 persone nelle ultime 24 ore');
  const ora = await page.evaluate((iso) => new Date(iso).toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' }), riapre.toISOString());
  await expect(msg).toContainText(ora);
  await expect(msg).toContainText('Il tuo codice resta valido');
  await expect(page.locator('#redeemForm')).toBeVisible();
});

test(T_ATTESA_RETE, async ({ app, openTab }) => {
  const h = await home(app);
  expect(h, 'la home è aperta all\'avvio').toBeTruthy();
  await expect(h.locator(CONFIRM_HOST)).toBeVisible({ timeout: 40000 });
  const detto = await confirmText(h);
  expect(detto).toContain('Da questa connessione sono già entrate 3 persone nelle ultime 24 ore');
  expect(detto).toContain('Il tuo codice resta valido');
  const page = await openTab('filo://credits/credits.html');
  await expect(page.locator('#redeemForm')).toBeVisible({ timeout: 15000 });
});

test(T_ATTESA_SENZA_GOOGLE, async ({ app }) => {
  const h = await home(app);
  expect(h, 'la home è aperta all\'avvio').toBeTruthy();
  await expect(h.locator(CONFIRM_HOST)).toBeVisible({ timeout: 40000 });
  const detto = await confirmText(h);
  expect(detto).toContain('invito ha funzionato');
  expect(detto).toContain('Filo è pronto');
  expect(detto).not.toContain('inviti');
  expect(detto).not.toContain('crediti');
});
