// Esplorazione temporanea: quali «crediti» restano nella richiesta della chat.
import { createServer } from 'node:http';
import { test } from './fixtures/electron.mjs';

const PERSONAL_KEY = 'sk-or-v1-test-personal';
let server;
let base = '';
const corpi = [];
function json(res, status, body) { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(body)); }
test.use({ envInPiu: { FILO_TEST_INGRESSO_LIBERO: '1' } });
test.beforeAll(async () => {
  server = createServer((req, res) => {
    let raw = '';
    req.on('data', (c) => { raw += c; });
    req.on('end', () => {
      const url = req.url.split('?')[0];
      let body = {};
      try { body = raw ? JSON.parse(raw) : {}; } catch (_) { body = {}; }
      if (url === '/accounts:signUp') return json(res, 200, { idToken: 'a', refreshToken: 'r', expiresIn: '3600', localId: 'u' });
      if (url === '/token') return json(res, 200, { id_token: 'a', refresh_token: 'r', expires_in: '3600', user_id: 'u' });
      if (url === '/walletPendingInvite') return json(res, 200, { result: { status: 'none' } });
      if (url === '/walletState') return json(res, 200, { result: { configured: true, sogliaLeggera: 90, frenoComune: { acceso: false }, posto: 'si', hasWallet: true, pseudonym: 'abcdef0123456789' } });
      if (url === '/walletRedeem') return json(res, 200, { result: { status: 'ok', key: PERSONAL_KEY, pseudonym: 'abcdef0123456789' } });
      if (url === '/api/v1/key') return json(res, 200, { data: { limit: 11, limit_remaining: 8, limit_reset: 'weekly' } });
      if (url === '/api/v1/chat/completions') {
        const msgs = JSON.stringify(body.messages || []);
        if (msgs.includes('preparare la dashboard')) { req.socket.destroy(); return; }
        corpi.push(msgs);
        res.writeHead(200, { 'Content-Type': 'text/event-stream' });
        res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: 'OK' } }] })}\n\n`);
        res.write(`data: ${JSON.stringify({ choices: [{ delta: {}, finish_reason: 'stop' }], usage: { prompt_tokens: 1, completion_tokens: 1, cost: 0 } })}\n\n`);
        res.write('data: [DONE]\n\n');
        return res.end();
      }
      json(res, 404, {});
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
  process.env.FILO_FUNCTIONS_BASE = base;
  process.env.FILO_IDENTITY_ENDPOINT = `${base}/accounts:signUp`;
  process.env.FILO_SECURE_TOKEN_ENDPOINT = `${base}/token`;
});
test.afterAll(async () => { await new Promise((r) => server.close(r)); });

test('debug', async ({ app }) => {
  test.setTimeout(90_000);
  await app.evaluate((_, b) => {
    const vero = globalThis.fetch;
    globalThis.fetch = (url, init) => vero(String(url).replace(/^https:\/\/openrouter\.ai/, b), init);
    const D = globalThis.__filoDefaults; const o = D.get; D.get = () => ({ ...o(), apiKeys: {} });
  }, base);
  let h = null;
  for (let i = 0; i < 150 && !h; i++) { h = app.windows().find((x) => x.url().startsWith('filo://newtab')); if (!h) await new Promise((r) => setTimeout(r, 100)); }
  await new Promise((r) => setTimeout(r, 8000));
  await h.locator('#input').fill('quanto mi resta questa settimana?');
  await h.locator('#sendBtn').click();
  await new Promise((r) => setTimeout(r, 12000));
  const d = corpi.find((c) => c.includes('quanto mi resta')) || '';
  console.log('MATCHES', JSON.stringify(d.match(/.{80}\bcrediti\b.{40}/gi)));
});
