// Verifica #1970.1 giro 1: chi ha la chiave personale ma nessun saldo letto, col server che rifiuta il token con un 401
// senza corpo JSON, vede la frase sull'installazione non riconosciuta e un Riprova che riporta i crediti.
import { createServer } from 'node:http';
import { test, expect } from '../../fixtures/electron.mjs';

let server;
let emessi = 0;
let accetta = false;
const stati = [];

function json(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(body));
}

test.beforeAll(async () => {
  server = createServer((req, res) => {
    req.on('data', () => {});
    req.on('end', () => {
      const url = req.url.split('?')[0];
      if (url === '/accounts:signUp') { emessi += 1; return json(res, 200, { idToken: `v-tok-${emessi}`, refreshToken: 'v-refresh', expiresIn: '3600', localId: 'v-uid' }); }
      if (url === '/token') { emessi += 1; return json(res, 200, { id_token: `v-tok-${emessi}`, refresh_token: 'v-refresh', expires_in: '3600', user_id: 'v-uid' }); }
      if (url === '/walletState') {
        stati.push(1);
        if (accetta) return json(res, 200, { result: { hasWallet: true, configured: true, pseudonym: 'fedcba9876543210', balance: { credits: 4321 }, dailyCredits: 100, invites: [] } });
      }
      res.writeHead(401, { 'Content-Type': 'text/plain' });
      res.end('Unauthorized');
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  process.env.FILO_FUNCTIONS_BASE = base;
  process.env.FILO_IDENTITY_ENDPOINT = `${base}/accounts:signUp`;
  process.env.FILO_SECURE_TOKEN_ENDPOINT = `${base}/token`;
});

test.afterAll(async () => {
  for (const k of ['FILO_FUNCTIONS_BASE', 'FILO_IDENTITY_ENDPOINT', 'FILO_SECURE_TOKEN_ENDPOINT']) delete process.env[k];
  await new Promise((r) => server.close(r));
});

test('chiave personale senza saldo letto: frase, niente invito, Riprova riporta i crediti', async ({ app, openTab }) => {
  await app.evaluate(async () => {
    const Module = process.getBuiltinModule('module');
    const path = process.getBuiltinModule('path');
    const req = Module.createRequire(path.join(process.cwd(), 'src', 'main', 'main.js'));
    req('./auth/wallet-store').save({ key: 'sk-or-v1-verifica', pseudonym: 'fedcba9876543210' });
  });
  const page = await openTab('filo://credits/credits.html');
  const nota = page.locator('#walletNote');
  const riprova = page.locator('#walletRetryBtn');
  await expect(nota).toContainText('non riconosce questa installazione', { timeout: 15_000 });
  await expect(riprova).toBeVisible();
  await expect(page.locator('#redeemForm')).toBeHidden();

  accetta = true;
  const t0 = Date.now();
  await riprova.click();
  await expect(page.locator('#balance')).toContainText('4.321', { timeout: 15_000 });
  console.log(`Riprova → saldo in ${Date.now() - t0} ms`);
  await expect(nota).not.toContainText('non riconosce');
  await expect(riprova).toBeHidden();
});
