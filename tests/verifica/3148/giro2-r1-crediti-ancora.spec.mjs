// Verifica #3148, giro 2. r1: accanto ai modelli delle Opzioni il costo non si dice più in crediti, e una risposta
// pagata dalla chiave di Filo non scala più un saldo locale né manda una riga al registro d'uso. Server e OpenRouter
// finti come nel giro 1.

import { createServer } from 'node:http';
import { test, expect } from '../../fixtures/electron.mjs';

const PERSONAL_KEY = 'sk-or-v1-test-personal';
const PSEUDONYM = 'abcdef0123456789';
const CATALOGO = [
  { id: 'deepseek/deepseek-v4-pro', pricing: { prompt: '0.0000004', completion: '0.0000008' } },
  { id: 'deepseek/deepseek-v4-flash', pricing: { prompt: '0.00000009', completion: '0.00000018' } },
  { id: 'google/gemma-4-31b-it', pricing: { prompt: '0.0000001', completion: '0.0000003' } },
  { id: 'google/gemma-4-26b-a4b-it', pricing: { prompt: '0.00000004', completion: '0.00000012' } },
  { id: 'anthropic/claude-haiku-4.5', pricing: { prompt: '0.000001', completion: '0.000005' } },
];

let server;
let base = '';

function json(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(body));
}
const base0 = { configured: true, sogliaLeggera: 90, frenoComune: { acceso: false, fino: null } };

test.use({ envInPiu: { FILO_TEST_INGRESSO_LIBERO: '1' } });

test.beforeAll(async () => {
  server = createServer((req, res) => {
    let raw = '';
    req.on('data', (c) => { raw += c; });
    req.on('end', () => {
      const url = req.url.split('?')[0];
      const bearer = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '');
      let body = {};
      try { body = raw ? JSON.parse(raw) : {}; } catch (_) { body = {}; }
      if (url === '/accounts:signUp') return json(res, 200, { idToken: 'anon-id-token', refreshToken: 'anon-refresh', expiresIn: '3600', localId: 'anon-uid-1' });
      if (url === '/token') return json(res, 200, { id_token: 'anon-id-token', refresh_token: 'anon-refresh', expires_in: '3600', user_id: 'anon-uid-1' });
      if (url === '/walletPendingInvite') return json(res, 200, { result: { status: 'none' } });
      if (url === '/walletState') return json(res, 200, { result: { ...base0, posto: 'si', hasWallet: true, pseudonym: PSEUDONYM } });
      if (url === '/walletRedeem') return json(res, 200, { result: { status: 'ok', key: PERSONAL_KEY, pseudonym: PSEUDONYM } });
      if (url === '/api/v1/models') return json(res, 200, { data: req.url.includes('output_modalities') ? [] : CATALOGO });
      if (url === '/api/v1/key') {
        if (bearer !== PERSONAL_KEY) return json(res, 401, { error: { message: 'User not found.' } });
        return json(res, 200, { data: { label: 'filo', limit: 11, limit_remaining: 8, limit_reset: 'weekly', usage: 3 } });
      }
      if (url === '/api/v1/chat/completions') {
        const msgs = Array.isArray(body.messages) ? body.messages : [];
        if (JSON.stringify(msgs).includes('preparare la dashboard')) { req.socket.destroy(); return; }
        if (body.stream !== true) {
          return json(res, 200, { id: 'gen-1', provider: 'Fake', choices: [{ message: { content: 'RISPOSTA-OK.' }, finish_reason: 'stop' }], usage: { prompt_tokens: 12, completion_tokens: 5, cost: 0.02 } });
        }
        res.writeHead(200, { 'Content-Type': 'text/event-stream' });
        res.write(`data: ${JSON.stringify({ id: 'gen-1', provider: 'Fake', choices: [{ delta: { content: 'RISPOSTA-OK dalla chat.' } }] })}\n\n`);
        res.write(`data: ${JSON.stringify({ choices: [{ delta: {}, finish_reason: 'stop' }], usage: { prompt_tokens: 12, completion_tokens: 5, cost: 0.02 } })}\n\n`);
        res.write('data: [DONE]\n\n');
        return res.end();
      }
      if (url === '/api/v1/generation') return json(res, 404, { error: { message: 'not yet' } });
      json(res, 404, { error: { message: 'not found ' + url } });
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

async function prepara(app) {
  await app.evaluate((_, b) => {
    if (!globalThis.__filoFetchVero) {
      const vero = globalThis.fetch;
      globalThis.__filoFetchVero = vero;
      globalThis.fetch = (url, init) => vero(String((url && url.url) || url).replace(/^https:\/\/openrouter\.ai/, b), init);
    }
    const D = globalThis.__filoDefaults;
    const orig = globalThis.__filoDefaultsOrigGet || D.get;
    globalThis.__filoDefaultsOrigGet = orig;
    D.get = () => ({ ...orig(), apiKeys: {} });
  }, base);
}

async function home(app) {
  const scadenza = Date.now() + 15_000;
  while (Date.now() < scadenza) {
    const w = app.windows().find((x) => x.url().startsWith('filo://newtab'));
    if (w) { await w.waitForLoadState('domcontentloaded'); return w; }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('home non trovata');
}

const posto = (app) => app.evaluate(() => globalThis.SN_INGRESSO_MAIN.posto());
const CREDITI = /\bcredit[oi]\b/i;

test('r1 nelle Opzioni il costo accanto al modello della chat non è scritto in crediti', async ({ app, shell, openTab }) => {
  test.setTimeout(90_000);
  await prepara(app);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  await expect.poll(() => posto(app).then((p) => p.stato), { timeout: 20_000 }).toBe('ok');
  await app.evaluate(async () => {
    const T = globalThis.SN_TEST_MODELS;
    await globalThis.SN_STORAGE.updateSettings({ useDefaultModels: false, modelRegistry: T.registry, models: T.models, apiKeys: { openrouter: '' } });
  });
  const page = await openTab('filo://options/options.html');
  const chat = page.locator('#modelsGrid > div').filter({ has: page.locator('label', { hasText: 'Home — chat con Filo' }) });
  const costo = chat.locator('.sn-chain-cost').first();
  await expect(costo).toHaveText(/\S/, { timeout: 10_000 });
  await expect.poll(async () => (await costo.textContent()) || '', { timeout: 10_000 }).not.toBe('…');
  await costo.scrollIntoViewIfNeeded();
  await page.screenshot({ path: 'tests/.shots/verifica-3148-giro2-opzioni-costo.png' });
  const testo = `${await costo.textContent()} | ${await costo.getAttribute('title')}`;
  expect(CREDITI.test(testo), `costo accanto al modello: ${testo}`).toBe(false);
});

test('r1 quello che Filo legge su di sé e la pagina della trasparenza non promettono crediti', async ({ app, shell, openTab }) => {
  test.setTimeout(60_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  // Per frase: «non mostra dollari né crediti» dice la cosa giusta.
  const trovati = await app.evaluate(() => globalThis.SN_CAPABILITIES.CAPABILITIES.flatMap((c) => (
    `${c.desc || ''} ${c.invoke || ''} ${c.doesNot || ''}`.match(/[^.]*\bcrediti\b[^.]*/gi) || [])
    .filter((f) => !/dollari né crediti/i.test(f)).map((f) => `${c.id}: ${f.trim().slice(0, 160)}`)));
  const p = await openTab('filo://transparency/transparency.html');
  await p.waitForLoadState('domcontentloaded');
  await p.waitForTimeout(1500);
  const righe = await p.evaluate(() => document.body.innerText.split('\n').map((r) => r.trim()).filter((r) => /\bcrediti\b/i.test(r)));
  for (const r of righe) trovati.push(`trasparenza: ${r.slice(0, 160)}`);
  expect(trovati, trovati.join('\n')).toEqual([]);
});

test('r1 una risposta pagata dalla chiave di Filo non scala un saldo locale e non scrive il registro d’uso', async ({ app, shell }) => {
  test.setTimeout(90_000);
  await prepara(app);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const h = await home(app);
  await expect.poll(() => posto(app).then((p) => p.stato), { timeout: 20_000 }).toBe('ok');
  const saldo = () => app.evaluate(async () => (globalThis.SN_CREDITS ? (await globalThis.SN_CREDITS.getPublic()).balance : null));
  const prima = await saldo();
  await h.locator('#input').fill('ciao, come va?');
  await h.locator('#sendBtn').click();
  await expect(h.locator('.dash-bubble-filo').last()).toContainText('RISPOSTA-OK', { timeout: 30_000 });
  await h.waitForTimeout(1500);
  const dopo = await saldo();
  const registro = await app.evaluate(() => globalThis.SN_WALLET_MAIN.usageLogStatus());
  expect.soft({ prima, dopo }, 'il saldo locale dei crediti non si muove più').toEqual({ prima, dopo: prima });
  expect.soft(registro.pending + registro.written + registro.discarded, `righe del registro d’uso: ${JSON.stringify(registro)}`).toBe(0);
});
