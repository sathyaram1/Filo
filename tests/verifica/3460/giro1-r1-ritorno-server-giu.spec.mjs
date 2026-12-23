// Verifica #3460, giro 1: chi torna dopo una pausa (posto liberato, chiave spenta) mentre il server dei posti non risponde.
// Non ha mai messo una chiave sua: l'errore non può dirgli di controllarla, e col server tornato il Riprova risponde.

import { createServer } from 'node:http';
import { test, expect } from '../../fixtures/electron.mjs';

const VECCHIA = 'sk-or-v1-test-vecchia';
const NUOVA = 'sk-or-v1-test-nuova';
const CHIAVE_SBAGLIATA = /rifiutato la tua chiave/;

let server;
let base = '';
let viva = VECCHIA;
let dentro = false;
let postiGiu = false;

function json(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(body));
}
const comune = { configured: true, sogliaLeggera: 90, frenoComune: { acceso: false, fino: null } };

test.use({ envInPiu: { FILO_TEST_INGRESSO_LIBERO: '1', FILO_TEST_RICONTROLLO_MS: '2000' } });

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
      if (url === '/walletState') {
        return json(res, 200, { result: dentro
          ? { ...comune, posto: 'si', hasWallet: true, pseudonym: 'abcdef0123456789' }
          : { ...comune, posto: 'no', hasWallet: false } });
      }
      if (url === '/walletRedeem') {
        if (postiGiu) return json(res, 200, { result: { status: 'provider_error' } });
        dentro = true;
        return json(res, 200, { result: { status: 'ok', key: viva, pseudonym: 'abcdef0123456789' } });
      }
      if (url === '/api/v1/key') {
        if (bearer !== viva) return json(res, 401, { error: { message: 'User not found.' } });
        return json(res, 200, { data: { label: 'filo', limit: 11, limit_remaining: 8, limit_reset: 'weekly', usage: 3 } });
      }
      if (url === '/api/v1/chat/completions') {
        if (JSON.stringify(body.messages || []).includes('preparare la dashboard')) { req.socket.destroy(); return; }
        if (bearer !== viva) return json(res, 401, { error: { message: 'User not found.', code: 401 } });
        if (body.stream !== true) {
          return json(res, 200, { id: 'g', provider: 'Fake', choices: [{ message: { content: 'RISPOSTA-OK' }, finish_reason: 'stop' }], usage: { prompt_tokens: 1, completion_tokens: 1, cost: 0.0001 } });
        }
        res.writeHead(200, { 'Content-Type': 'text/event-stream' });
        res.write(`data: ${JSON.stringify({ id: 'g', provider: 'Fake', choices: [{ delta: { content: 'RISPOSTA-OK dalla chat.' } }] })}\n\n`);
        res.write(`data: ${JSON.stringify({ choices: [{ delta: {}, finish_reason: 'stop' }], usage: { prompt_tokens: 1, completion_tokens: 1, cost: 0.0001 } })}\n\n`);
        res.write('data: [DONE]\n\n');
        return res.end();
      }
      json(res, 404, { error: { message: `not found ${url}` } });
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

test.beforeEach(() => { viva = VECCHIA; dentro = false; postiGiu = false; });

// Dentro da prima, poi il giro del server libera il posto e spegne la chiave, e il server dei posti non risponde.
async function tornaColServerGiu(app, shell) {
  await app.evaluate((_, b) => {
    const vero = globalThis.fetch;
    globalThis.fetch = (url, init) => vero(String(url).replace(/^https:\/\/openrouter\.ai/, b), init);
    const D = globalThis.__filoDefaults;
    const orig = D.get;
    D.get = () => ({ ...orig(), apiKeys: {} });
  }, base);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  await expect.poll(() => app.windows().some((w) => w.url().startsWith('filo://newtab')), { timeout: 15_000 }).toBe(true);
  const h = app.windows().find((w) => w.url().startsWith('filo://newtab'));
  await expect.poll(() => app.evaluate(() => globalThis.SN_INGRESSO_MAIN.posto().stato), { timeout: 20_000 }).toBe('ok');
  await expect.poll(() => app.evaluate(() => globalThis.SN_LIMITE_MAIN.stato().stato), { timeout: 15_000 }).toBe('normale');
  dentro = false;
  viva = NUOVA;
  postiGiu = true;
  return h;
}

async function chiedi(h, testo) {
  const bolle = h.locator('.dash-bubble-filo');
  const prima = await bolle.count();
  await h.locator('#input').fill(testo);
  await h.locator('#sendBtn').click();
  return bolle.nth(prima);
}

test('r1 col server dei posti giù, chi torna non legge che la sua chiave è sbagliata', async ({ app, shell }) => {
  test.setTimeout(90_000);
  const h = await tornaColServerGiu(app, shell);
  const bolla = await chiedi(h, 'sono tornato');
  await expect(bolla.getByText('Riprova')).toBeVisible({ timeout: 30_000 });
  await expect(bolla).not.toContainText(CHIAVE_SBAGLIATA);
});

test('r1 col server dei posti tornato, la domanda rifatta subito risponde', async ({ app, shell }) => {
  test.setTimeout(90_000);
  const h = await tornaColServerGiu(app, shell);
  const bolla = await chiedi(h, 'sono tornato');
  await expect(bolla.getByText('Riprova')).toBeVisible({ timeout: 30_000 });
  postiGiu = false;
  await expect(await chiedi(h, 'riprovo')).toContainText('RISPOSTA-OK', { timeout: 30_000 });
});
