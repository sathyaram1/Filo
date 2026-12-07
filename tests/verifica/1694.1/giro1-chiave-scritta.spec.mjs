// Verifica #1694.1, giro 1: nelle Opzioni la chiave propria scritta e poi tolta nel campo della pagina stessa
// (non da un'altra pagina): la cifra accanto al modello e l'avviso sotto la catena devono cambiare insieme.

import { createServer } from 'node:http';
import { test, expect } from '../../fixtures/electron.mjs';

const OPTIONS_URL = 'filo://options/options.html';
const CHAT = 'Home — chat con Filo';
const PERSONAL_KEY = 'sk-or-v1-test-personal';
const CHIUSO = 'openai/gpt-5';
const CATALOGO = [
  { id: CHIUSO, pricing: { prompt: '0.00000125', completion: '0.00001' } },
  { id: 'deepseek/deepseek-v4-pro', pricing: { prompt: '0.0000004', completion: '0.0000008' } },
  { id: 'deepseek/deepseek-v4-flash', pricing: { prompt: '0.00000009', completion: '0.00000018' } },
  { id: 'anthropic/claude-haiku-4.5', pricing: { prompt: '0.000001', completion: '0.000005' } },
];

let server;
let base = '';
let redeemed = false;
const json = (res, status, body) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(body)); };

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
      if (url === '/walletState') {
        if (!redeemed) return json(res, 200, { result: { hasWallet: false, invitesOpen: true, configured: true } });
        return json(res, 200, { result: { hasWallet: true, pseudonym: 'abcdef0123456789', balance: { credits: 4990, creditsGranted: 5000, limitUsd: 4.2, usageUsd: 0.01, remainingUsd: 4.19, eurUsd: 1.2, eurPerCredit: 0.0007 }, stale: false, dailyCredits: 100, invites: [] } });
      }
      if (url === '/walletRedeem') {
        redeemed = true;
        return json(res, 200, { result: { status: 'ok', key: PERSONAL_KEY, pseudonym: 'abcdef0123456789', credits: 5000, entryCredits: 5000, migrated: 0, localRequested: 0, inviteCodes: [] } });
      }
      if (url === '/api/v1/models') return json(res, 200, { data: req.url.includes('output_modalities') ? [] : CATALOGO });
      if (url.startsWith('/v1/projects/') && url.endsWith(':commit')) return json(res, 200, { writeResults: (body.writes || []).map(() => ({})) });
      return json(res, 404, { error: { message: `not found ${url}` } });
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
  process.env.FILO_FUNCTIONS_BASE = base;
  process.env.FILO_IDENTITY_ENDPOINT = `${base}/accounts:signUp`;
  process.env.FILO_SECURE_TOKEN_ENDPOINT = `${base}/token`;
});

test.afterAll(async () => {
  delete process.env.FILO_FUNCTIONS_BASE;
  delete process.env.FILO_IDENTITY_ENDPOINT;
  delete process.env.FILO_SECURE_TOKEN_ENDPOINT;
  await new Promise((r) => server.close(r));
});

const cellaDi = (page, nome) => page.locator('#modelsGrid > div').filter({ has: page.locator('label', { hasText: nome }) });

test('Opzioni: la chiave scritta nel campo e poi tolta cambia insieme cifra e avviso, in entrambi i versi', async ({ app, shell, openTab }) => {
  test.setTimeout(120_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  await app.evaluate((_, b) => {
    const vero = globalThis.fetch;
    globalThis.fetch = (url, init) => vero(String((url && url.url) || url).replace(/^https:\/\/openrouter\.ai/, b).replace(/^https:\/\/firestore\.googleapis\.com/, b), init);
  }, base);
  const crediti = await openTab('filo://credits/credits.html');
  await expect(crediti.locator('#redeemForm')).toBeVisible({ timeout: 15_000 });
  await crediti.fill('#inviteCode', 'abcd-efgh');
  await crediti.click('#redeemBtn');
  await expect(crediti.locator('#redeemMsg')).toContainText('riscattato', { timeout: 10_000 });
  await app.evaluate(async (_, chiuso) => {
    const C = globalThis.SN_CONST;
    const T = globalThis.SN_TEST_MODELS;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false,
      apiKeys: { openrouter: '' },
      modelRegistry: { ...T.registry, gpt: { provider: 'openrouter', model: chiuso, inputs: ['text'], outputs: ['text'] } },
      models: { ...T.models, [C.ACTIONS.FILO_CHAT]: 'gpt, deepseek' },
    });
  }, CHIUSO);

  const page = await openTab(OPTIONS_URL);
  await expect(page.locator('#useDefaultModels')).not.toBeChecked({ timeout: 8_000 });
  const chat = cellaDi(page, CHAT);
  const cifra = chat.locator('.sn-chain-cost').first();
  const avviso = chat.locator('.sn-chain-warn');
  await expect(cifra).toHaveText('non coi crediti', { timeout: 15_000 });
  await expect(avviso).toContainText('non parte coi crediti', { timeout: 10_000 });

  // Scritta qui la chiave: paga l'utente, la cifra in dollari e niente avviso.
  await page.locator('#apiKey').fill('sk-or-v1-mia');
  await page.locator('#apiKey').blur();
  await expect.poll(() => app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).apiKeys.openrouter), { timeout: 10_000 }).toBe('sk-or-v1-mia');
  await expect(cifra).toHaveText(/\$/, { timeout: 10_000 });
  await expect(avviso).toBeHidden({ timeout: 10_000 });

  // Tolta qui la chiave: tornano insieme «non coi crediti» e l'avviso.
  await page.locator('#apiKey').fill('');
  await page.locator('#apiKey').blur();
  await expect.poll(() => app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).apiKeys.openrouter), { timeout: 10_000 }).toBe('');
  await expect(cifra).toHaveText('non coi crediti', { timeout: 10_000 });
  await expect(avviso).toContainText('non parte coi crediti', { timeout: 10_000 });
  await chat.scrollIntoViewIfNeeded();
  await page.screenshot({ path: 'tests/.shots/verifica-1694-1-chiave-tolta.png' }).catch(() => {});
});
