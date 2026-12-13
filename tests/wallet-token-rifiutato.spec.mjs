// #1970: il server rifiuta il token dell'owner sulla vista dei crediti. Filo lo rinnova una volta e riprova una volta,
// poi si ferma: niente più chiamate col token rifiutato, nella pagina «Inviti e utenti» la frase della sessione e
// «Accedi di nuovo», che rifà l'accesso e rilegge la vista. Server dei crediti e dei token sono un HTTP locale.

import { createServer } from 'node:http';
import { mkdirSync } from 'node:fs';
import { test, expect } from './fixtures/electron.mjs';
import { GESTIONE } from './helpers/gestione.mjs';

const OWNER_EMAIL = 'owner@prova.test';
let server;
let rinnovi = 0;
const viste = [];

function b64url(s) { return Buffer.from(s).toString('base64url'); }
function jwt(corpo) { return `${b64url(JSON.stringify({ alg: 'none' }))}.${b64url(JSON.stringify(corpo))}.firma`; }
function corpoDi(token) {
  try { return JSON.parse(Buffer.from(String(token).split('.')[1], 'base64url').toString('utf8')); } catch (_) { return {}; }
}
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
      if (url === '/accounts:signUp') return json(res, 200, { idToken: jwt({ user_id: 'anon-1', sub: 'anon-1' }), refreshToken: 'rt-anon', expiresIn: '3600', localId: 'anon-1' });
      if (url === '/token') {
        const rt = new URLSearchParams(raw).get('refresh_token');
        if (rt === 'rt-anon') return json(res, 200, { id_token: jwt({ user_id: 'anon-1', sub: 'anon-1' }), refresh_token: rt, expires_in: '3600' });
        rinnovi += 1;
        // Ogni rinnovo dà un token diverso; quelli della sessione rifatta (rt-owner-nuovo) il server li accetta.
        return json(res, 200, { id_token: jwt({ user_id: 'owner-1', sub: 'owner-1', email: OWNER_EMAIL, n: rinnovi, rt }), refresh_token: rt, expires_in: '3600' });
      }
      if (url === '/walletState') return json(res, 200, { result: { hasWallet: false, invitesOpen: true, configured: true } });
      if (url === '/walletOverview') {
        const token = String(req.headers.authorization || '').replace(/^Bearer /, '');
        viste.push({ n: corpoDi(token).n, versione: req.headers['x-filo-versione'] || '' });
        if (corpoDi(token).rt !== 'rt-owner-nuovo') return json(res, 401, { error: { message: 'Unauthenticated', status: 'UNAUTHENTICATED' } });
        return json(res, 200, {
          result: {
            config: { invitesRemaining: 9, entryCredits: 5000, dailyCredits: 100, eurUsd: 1.2, eurUsdAt: '2026-09-10', maxGrantUsd: 50 },
            totals: { users: 1, totalLimitUsd: 4.2, maxGrantUsd: 50 },
            ownerInvites: [],
            users: [{ pseudonym: 'abcdef0123456789', balance: { credits: 5000, creditsGranted: 5000, usageUsd: 0 }, invitedBy: 'owner', createdAt: '2026-09-10T08:00:00.000Z', usage: { rows: 0 } }],
          },
        });
      }
      json(res, 200, { result: {} });
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  process.env.FILO_FUNCTIONS_BASE = base;
  process.env.FILO_IDENTITY_ENDPOINT = `${base}/accounts:signUp`;
  process.env.FILO_SECURE_TOKEN_ENDPOINT = `${base}/token`;
  process.env.FILO_ADMIN_EMAILS = OWNER_EMAIL;
});

test.afterAll(async () => {
  for (const k of ['FILO_FUNCTIONS_BASE', 'FILO_IDENTITY_ENDPOINT', 'FILO_SECURE_TOKEN_ENDPOINT', 'FILO_ADMIN_EMAILS']) delete process.env[k];
  await new Promise((r) => server.close(r));
});

// La sessione dell'owner scritta nel deposito; `signIn` rifà l'accesso con un refresh token che il server accetta.
async function simulaOwner(app) {
  return app.evaluate(async ({}, o) => {
    const Module = process.getBuiltinModule('module');
    const path = process.getBuiltinModule('path');
    const req = Module.createRequire(path.join(process.cwd(), 'src', 'main', 'main.js'));
    const cfg = req('./auth/config');
    const store = req('./auth/token-store');
    const ga = req('./auth/google-auth');
    cfg.secureTokenEndpoint = o.tokenEndpoint;
    store.save({ refreshToken: 'rt-owner-vecchio', email: o.email, name: 'Owner di prova', picture: '' });
    ga.restore();
    await ga.getIdToken();
    ga.signIn = async () => {
      globalThis.__accessiRifatti = (globalThis.__accessiRifatti || 0) + 1;
      store.save({ refreshToken: 'rt-owner-nuovo', email: o.email, name: 'Owner di prova', picture: '' });
      ga.restore();
      await ga.getIdToken();
      return ga.getProfile();
    };
    return ga.isAdmin();
  }, { tokenEndpoint: process.env.FILO_SECURE_TOKEN_ENDPOINT, email: OWNER_EMAIL });
}

test('token rifiutato: un rinnovo e una riprova, poi ferme con «Accedi di nuovo», che rifà l’accesso e rilegge la vista', async ({ app, openTab }) => {
  expect(await simulaOwner(app)).toBe(true);
  const versione = await app.evaluate(({ app: a }) => a.getVersion());
  const page = await openTab(`${GESTIONE}#utenti`);
  const totali = page.locator('#ownerTotals');
  await expect(totali.getByRole('button')).toBeVisible({ timeout: 15_000 });
  mkdirSync('tests/.shots', { recursive: true });
  await totali.screenshot({ path: 'tests/.shots/wallet-token-rifiutato.png' });
  await expect(totali).toContainText('La sessione è scaduta, rifai l’accesso.');
  const accedi = totali.getByRole('button', { name: 'Accedi di nuovo' });
  await expect(accedi).toBeVisible();
  await expect(totali.getByRole('button', { name: 'Riprova' })).toHaveCount(0);

  // Il controllo da solo dei sei secondi e la pagina: il token di partenza e un rinnovato, una volta a testa per chi
  // era già partito (se partono insieme, due e due).
  await page.waitForTimeout(7000);
  const primo = viste[0].n;
  expect([...new Set(viste.map((v) => v.n))]).toEqual([primo, primo + 1]);
  expect(viste.length).toBeLessThanOrEqual(4);
  expect(rinnovi).toBe(primo + 1);
  expect(viste.every((v) => v.versione === versione)).toBe(true);
  // Altre letture, dalla pagina e dalla home: ferme, senza bussare e senza rinnovi.
  const fermi = viste.length;
  const errore = await page.evaluate(async () => (await chrome.runtime.sendMessage({ type: 'wallet_owner_overview' }))?.error || '');
  expect(errore).toMatch(/sessione scaduta/);
  expect(viste).toHaveLength(fermi);
  expect(rinnovi).toBe(primo + 1);

  await accedi.click();
  await expect(page.locator('#ownerNumeri .sn-wallet-numero').first()).toContainText('1', { timeout: 15_000 });
  expect(await app.evaluate(() => globalThis.__accessiRifatti)).toBe(1);
  expect(viste).toHaveLength(fermi + 1);
  await expect(totali).not.toContainText('La sessione è scaduta');
});
