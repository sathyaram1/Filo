// #1353, #3148 — il riscatto di un invito, dalla pagina o da un link, dice che Filo è pronto senza cifre.
// Server dei posti e identità sono un HTTP locale: le variabili vanno nell'ambiente prima che la fixture lanci Electron.

import { createServer } from 'node:http';
import { test, expect } from './fixtures/electron.mjs';

const FACTORY_KEY = 'sk-or-v1-fabbrica-1353';

let server;
let base = '';
let redeemed = false;

function json(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(body));
}

test.beforeAll(async () => {
  server = createServer((req, res) => {
    req.resume();
    req.on('end', () => {
      const url = req.url.split('?')[0];
      if (url === '/accounts:signUp') {
        return json(res, 200, { idToken: 'anon-id-token', refreshToken: 'anon-refresh', expiresIn: '3600', localId: 'anon-uid-1353' });
      }
      if (url === '/token') {
        return json(res, 200, { id_token: 'anon-id-token', refresh_token: 'anon-refresh', expires_in: '3600', user_id: 'anon-uid-1353' });
      }
      if (url === '/walletState') {
        if (!redeemed) return json(res, 200, { result: { hasWallet: false, invitesOpen: true, configured: true } });
        return json(res, 200, {
          result: {
            hasWallet: true, pseudonym: 'abcdef0123456789',
            balance: { credits: 5000, creditsGranted: 5000, eurUsd: 1.2, eurPerCredit: 0.0007 },
            stale: false, dailyCredits: 100, grants: [{ at: '2026-10-20T10:00:00.000Z', credits: 5000, why: 'entry' }], invites: [],
          },
        });
      }
      if (url === '/walletRedeem') {
        redeemed = true;
        return json(res, 200, {
          result: { status: 'ok', key: 'sk-or-v1-test-personal', pseudonym: 'abcdef0123456789', credits: 5000, entryCredits: 5000, migrated: 0, localRequested: 0, inviteCodes: [] },
        });
      }
      json(res, 404, { error: { message: 'not found ' + url } });
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
  process.env.FILO_FUNCTIONS_BASE = base;
  process.env.FILO_IDENTITY_ENDPOINT = `${base}/accounts:signUp`;
  process.env.FILO_SECURE_TOKEN_ENDPOINT = `${base}/token`;
  process.env.FILO_DEFAULT_OPENROUTER_KEY = FACTORY_KEY;
});

test.afterAll(async () => {
  delete process.env.FILO_FUNCTIONS_BASE;
  delete process.env.FILO_IDENTITY_ENDPOINT;
  delete process.env.FILO_SECURE_TOKEN_ENDPOINT;
  delete process.env.FILO_DEFAULT_OPENROUTER_KEY;
  await new Promise((r) => server.close(r));
});

test.beforeEach(() => { redeemed = false; });

async function versoIlFinto(app) {
  await app.evaluate((_, b) => {
    const vero = globalThis.fetch;
    globalThis.fetch = (url, init) => vero(String(url).replace(/^https:\/\/openrouter\.ai/, b), init);
  }, base);
}

test('il riscatto dalla pagina dice che Filo è pronto', async ({ app, openTab }) => {
  await versoIlFinto(app);
  expect(await app.evaluate(() => globalThis.SN_WALLET_MAIN.keySource())).toBe('factory');
  const page = await openTab('filo://credits/credits.html');
  await expect(page.locator('#redeemForm')).toBeVisible({ timeout: 15_000 });
  await page.fill('#inviteCode', 'ABCD-EFGH');
  await page.click('#redeemBtn');
  await expect(page.locator('#redeemMsg')).toHaveText('Invito riscattato: Filo è pronto.', { timeout: 10_000 });
});

test('l\'invito arrivato da un link: il benvenuto nella pagina Uso di Filo dice che Filo è pronto', async ({ app, openTab }) => {
  await versoIlFinto(app);
  const out = await app.evaluate(() => globalThis.SN_WALLET_MAIN.redeemFromInvite('ABCD-EFGH'));
  expect(out.ok, JSON.stringify(out)).toBe(true);
  const page = await openTab('filo://credits/credits.html');
  // La frase d'ingresso la scrive il modulo (#1593.1): qui si controlla che arrivi intera, e senza cifre (#3148).
  const attesa = await app.evaluate(() => globalThis.SN_WALLET.entryNoticeText());
  expect(attesa).toBe('L’invito ha funzionato: Filo è pronto.');
  await expect(page.locator('#walletNote')).toHaveText(attesa, { timeout: 15_000 });
});
