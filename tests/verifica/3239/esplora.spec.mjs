// Esplorazione, si cancella.
import { createServer } from 'node:http';
import { mkdirSync, writeFileSync } from 'node:fs';
import { test, expect } from '../../fixtures/electron.mjs';

const KEY = 'sk-or-v1-test-personal';
let server; let base = ''; const corpi = [];
let dentro = false; let attesa = false; let resto = 8;
const json = (res, s, b) => { res.writeHead(s, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(b)); };
const base0 = { configured: true, sogliaLeggera: 90, frenoComune: { acceso: false, fino: null } };
test.use({ envInPiu: { FILO_TEST_INGRESSO_LIBERO: '1' } });
const SHOTS = 'tests/.shots/3239';
mkdirSync(SHOTS, { recursive: true });

test.beforeAll(async () => {
  server = createServer((req, res) => {
    let raw = '';
    req.on('data', (c) => { raw += c; });
    req.on('end', () => {
      const url = req.url.split('?')[0];
      const bearer = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '');
      let body = {}; try { body = JSON.parse(raw || '{}'); } catch (_) {}
      if (url === '/accounts:signUp') return json(res, 200, { idToken: 't', refreshToken: 'r', expiresIn: '3600', localId: 'u1' });
      if (url === '/token') return json(res, 200, { id_token: 't', refresh_token: 'r', expires_in: '3600', user_id: 'u1' });
      if (url === '/walletPendingInvite') return json(res, 200, { result: { status: 'none' } });
      if (url === '/walletState') {
        if (dentro) return json(res, 200, { result: { ...base0, posto: 'si', hasWallet: true, pseudonym: 'abcdef0123456789' } });
        if (attesa) return json(res, 200, { result: { ...base0, posto: 'attesa', hasWallet: false, posizione: 3, motivo: 'pieno' } });
        return json(res, 200, { result: { ...base0, posto: 'no', hasWallet: false } });
      }
      if (url === '/walletRedeem' && attesa) return json(res, 200, { result: { status: 'attesa', posizione: 3, motivo: 'pieno' } });
      if (url === '/walletRedeem') { dentro = true; return json(res, 200, { result: { status: 'ok', key: KEY, pseudonym: 'abcdef0123456789' } }); }
      if (url === '/api/v1/key') {
        if (bearer !== KEY) return json(res, 401, { error: { message: 'User not found.' } });
        return json(res, 200, { data: { label: 'filo', limit: 11, limit_remaining: resto, limit_reset: 'weekly', usage: 11 - resto } });
      }
      if (url === '/api/v1/chat/completions') {
        corpi.push(JSON.stringify(body));
        if (body.stream !== true) return json(res, 200, { id: 'g', provider: 'Fake', choices: [{ message: { content: 'OK.' }, finish_reason: 'stop' }], usage: { prompt_tokens: 12, completion_tokens: 5, cost: 0.0002 } });
        res.writeHead(200, { 'Content-Type': 'text/event-stream' });
        res.write(`data: ${JSON.stringify({ id: 'g', provider: 'Fake', choices: [{ delta: { content: 'RISPOSTA-OK dalla chat.' } }] })}\n\n`);
        res.write(`data: ${JSON.stringify({ choices: [{ delta: {}, finish_reason: 'stop' }], usage: { prompt_tokens: 12, completion_tokens: 5, cost: 0.0002 } })}\n\n`);
        res.write('data: [DONE]\n\n');
        return res.end();
      }
      json(res, 404, { error: { message: 'nf' } });
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
  process.env.FILO_FUNCTIONS_BASE = base;
  process.env.FILO_IDENTITY_ENDPOINT = `${base}/accounts:signUp`;
  process.env.FILO_SECURE_TOKEN_ENDPOINT = `${base}/token`;
});
test.afterAll(async () => { await new Promise((r) => server.close(r)); });
test.beforeEach(() => { corpi.length = 0; dentro = false; attesa = false; resto = 8; });

async function prepara(app) {
  await app.evaluate((_, b) => {
    if (!globalThis.__v) {
      const vero = globalThis.fetch; globalThis.__v = vero;
      globalThis.fetch = (url, init) => vero(String(url).replace(/^https:\/\/openrouter\.ai/, b), init);
    }
    const D = globalThis.__filoDefaults; const orig = D.get;
    D.get = () => ({ ...orig(), apiKeys: {} });
  }, base);
}
async function home(app) {
  const fine = Date.now() + 15000;
  while (Date.now() < fine) {
    const w = app.windows().find((x) => x.url().startsWith('filo://newtab'));
    if (w) { await w.waitForLoadState('domcontentloaded'); return w; }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('no home');
}
const posto = (app) => app.evaluate(() => globalThis.SN_INGRESSO_MAIN.posto().stato);
const RE = /credit[io]|saldo|out.?of.?credits|rimedio_/ig;

test('contesto intero della chat e tempi', async ({ app, shell }) => {
  test.setTimeout(120000);
  await prepara(app);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8000 });
  const h = await home(app);
  await expect.poll(() => posto(app), { timeout: 20000 }).toBe('ok');
  for (const [i, q] of ['quanti crediti ho?', 'quanto mi resta questa settimana?', 'come faccio durare di più i crediti?'].entries()) {
    const n = await h.locator('.dash-bubble-filo').count();
    const t0 = Date.now();
    await h.locator('#input').fill(q);
    await h.locator('#sendBtn').click();
    await expect.poll(() => h.locator('.dash-bubble-filo').count(), { timeout: 30000 }).toBeGreaterThan(n);
    await expect(h.locator('.dash-bubble-filo').last()).toContainText('RISPOSTA-OK', { timeout: 30000 });
    console.log(q, Date.now() - t0, 'ms');
    await h.screenshot({ path: `${SHOTS}/chat-${i}.png` });
  }
  const chat = corpi.filter((c) => c.includes('quanti crediti ho'));
  writeFileSync(`${SHOTS}/corpo.json`, JSON.stringify(chat.map((c) => JSON.parse(c)), null, 1));
  for (const c of corpi) for (const m of c.matchAll(RE)) console.log('TROVATO:', c.slice(Math.max(0, m.index - 80), m.index + 80));
  const s = JSON.stringify(corpi);
  console.log(s.match(/USO DELLA SETTIMANA.{0,500}/)?.[0]);
});

test('home in lista d’attesa e in preparazione', async ({ app, shell }) => {
  test.setTimeout(60000);
  attesa = true;
  await prepara(app);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8000 });
  const h = await home(app);
  await expect.poll(() => posto(app), { timeout: 20000 }).toBe('attesa');
  await h.waitForTimeout(2500);
  await h.screenshot({ path: `${SHOTS}/home-attesa.png` });
  console.log(await h.evaluate(() => document.body.innerText.slice(0, 1500)));
});

test('schermate', async ({ app, shell, openTab }) => {
  test.setTimeout(120000);
  await prepara(app);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8000 });
  await expect.poll(() => posto(app), { timeout: 20000 }).toBe('ok');
  for (const tema of ['light', 'dark']) {
    await app.evaluate(async (_, t) => { await globalThis.SN_STORAGE.updateSettings({ theme: t }); }, tema);
    const p = await openTab('filo://preferences/preferences.html');
    await p.waitForTimeout(1500);
    const sec = p.locator('#sec-uso-filo, #sec-avviso-crediti, #sec-crediti').first();
    if (await sec.count()) { await sec.scrollIntoViewIfNeeded().catch(() => {}); }
    await p.screenshot({ path: `${SHOTS}/pref-${tema}.png` });
    const o = await openTab('filo://options/options.html');
    await o.waitForTimeout(2500);
    await o.screenshot({ path: `${SHOTS}/opzioni-${tema}.png`, fullPage: true });
    const c = await openTab('filo://credits/credits.html');
    await c.waitForTimeout(1500);
    await c.screenshot({ path: `${SHOTS}/uso-${tema}.png` });
  }
});
