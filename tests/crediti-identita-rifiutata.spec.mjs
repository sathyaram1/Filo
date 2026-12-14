// #1970.1: il server dei crediti rifiuta il token dell'installazione. La pagina Crediti dice che non la riconosce, non
// propone l'invito e offre Riprova, che bussa una volta sola; quando il server la riconosce, i crediti tornano.
// Server dei crediti e dei token sono un HTTP locale.

import { createServer } from 'node:http';
import { mkdirSync } from 'node:fs';
import { test, expect } from './fixtures/electron.mjs';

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
    let raw = '';
    req.on('data', (c) => { raw += c; });
    req.on('end', () => {
      const url = req.url.split('?')[0];
      if (url === '/accounts:signUp') { emessi += 1; return json(res, 200, { idToken: `anon-tok-${emessi}`, refreshToken: 'anon-refresh', expiresIn: '3600', localId: 'anon-uid-1' }); }
      if (url === '/token') { emessi += 1; return json(res, 200, { id_token: `anon-tok-${emessi}`, refresh_token: 'anon-refresh', expires_in: '3600', user_id: 'anon-uid-1' }); }
      if (url === '/walletState') {
        stati.push(String(req.headers.authorization || ''));
        if (accetta) return json(res, 200, { result: { hasWallet: true, configured: true, pseudonym: 'abcdef0123456789', balance: { credits: 1234 }, dailyCredits: 100, invites: [] } });
      }
      return json(res, 401, { error: { message: 'Unauthenticated', status: 'UNAUTHENTICATED' } });
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  process.env.FILO_FUNCTIONS_BASE = base;
  process.env.FILO_IDENTITY_ENDPOINT = `${base}/accounts:signUp`;
  process.env.FILO_SECURE_TOKEN_ENDPOINT = `${base}/token`;
});

test.beforeEach(() => { accetta = false; stati.length = 0; });

test.afterAll(async () => {
  for (const k of ['FILO_FUNCTIONS_BASE', 'FILO_IDENTITY_ENDPOINT', 'FILO_SECURE_TOKEN_ENDPOINT']) delete process.env[k];
  await new Promise((r) => server.close(r));
});

test('identità rifiutata senza saldo letto: la frase al posto dell’invito, e Riprova bussa una volta sola', async ({ openTab }) => {
  const page = await openTab('filo://credits/credits.html');
  const nota = page.locator('#walletNote');
  const riprova = page.locator('#walletRetryBtn');
  await expect(nota).toContainText('Il server dei crediti non riconosce questa installazione', { timeout: 15_000 });
  await expect(riprova).toBeVisible();
  await expect(page.locator('#redeemForm')).toBeHidden();
  mkdirSync('tests/.shots', { recursive: true });
  await page.screenshot({ path: 'tests/.shots/crediti-identita-rifiutata.png' });

  // Ferme da sole: riaperta la pagina, la frase resta e il server non sente niente.
  await page.waitForTimeout(3000);
  const ferme = stati.length;
  expect(ferme).toBeLessThanOrEqual(4);
  await page.reload();
  await expect(nota).toContainText('non riconosce questa installazione', { timeout: 15_000 });
  await page.waitForTimeout(1000);
  expect(stati).toHaveLength(ferme);

  // Un invito arrivato da un link dice la stessa causa, non «controlla la connessione».
  const riscatto = await page.evaluate(() => chrome.runtime.sendMessage({ type: 'wallet_redeem', code: 'ABCD-EFGH' }));
  expect(riscatto.ok).toBe(false);
  expect(riscatto.message).toContain('non riconosce questa installazione');

  // Riprova con il server che rifiuta ancora: un tentativo solo, e la frase torna.
  await riprova.click();
  await expect.poll(() => stati.length).toBe(ferme + 1);
  await expect(nota).toContainText('non riconosce questa installazione');
  await expect(riprova).toBeEnabled();
  await page.waitForTimeout(1000);
  expect(stati).toHaveLength(ferme + 1);

  // Il server la riconosce: Riprova riporta i crediti.
  accetta = true;
  await riprova.click();
  await expect(page.locator('#balance')).toContainText('1.234', { timeout: 15_000 });
  await expect(nota).not.toContainText('non riconosce');
  await expect(riprova).toBeHidden();
});

test('identità rifiutata con un saldo letto prima: resta il saldo, con la frase giusta invece di «non risponde»', async ({ app, openTab }) => {
  await app.evaluate(async () => {
    const Module = process.getBuiltinModule('module');
    const path = process.getBuiltinModule('path');
    const req = Module.createRequire(path.join(process.cwd(), 'src', 'main', 'main.js'));
    const ws = req('./auth/wallet-store');
    ws.save({ key: 'sk-or-v1-prova-personale', pseudonym: 'abcdef0123456789' });
    ws.saveLastServer({ hasWallet: true, configured: true, pseudonym: 'abcdef0123456789', balance: { credits: 777 }, dailyCredits: 100, invites: [] });
  });
  const page = await openTab('filo://credits/credits.html');
  const nota = page.locator('#walletNote');
  await expect(nota).toContainText('Ultimo saldo letto: il server dei crediti non riconosce questa installazione', { timeout: 15_000 });
  await expect(nota).not.toContainText('non risponde');
  await expect(page.locator('#balance')).toContainText('777');
  await expect(page.locator('#walletRetryBtn')).toBeVisible();
  await expect(page.locator('#redeemForm')).toBeHidden();
  mkdirSync('tests/.shots', { recursive: true });
  await page.screenshot({ path: 'tests/.shots/crediti-identita-rifiutata-saldo.png' });
});
