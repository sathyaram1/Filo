// #3460.1, giro 1: chi torna dopo una pausa mentre il server dei posti è fermo.
//   r1: la pagina Uso di Filo, aperta dal pulsante sotto l'errore, non deve dire che Filo risponde come sempre;
//   r2: un server che accetta la richiesta e non risponde mai non deve lasciare la chat muta.
// Un HTTP locale finge identità, funzioni wallet* e OpenRouter, come in tests/limite-ingresso-libero.spec.mjs.

import { createServer } from 'node:http';
import { test, expect } from '../../fixtures/electron.mjs';

const VECCHIA = 'sk-or-v1-test-personal';
const FRASE = 'Adesso Filo non riesce a richiedere il tuo posto';

let server;
let base = '';
let modo = '';         // '' risponde, 'giu' 503, 'muto' non risponde mai
let spenta = false;    // il giro ha liberato il posto: OpenRouter rifiuta la chiave

const json = (res, status, body) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(body)); };

test.use({ envInPiu: { FILO_TEST_INGRESSO_LIBERO: '1' } });

test.beforeAll(async () => {
  server = createServer((req, res) => {
    req.resume();
    req.on('end', () => {
      const url = req.url.split('?')[0];
      if (url === '/accounts:signUp') return json(res, 200, { idToken: 'anon', refreshToken: 'r', expiresIn: '3600', localId: 'u1' });
      if (url === '/token') return json(res, 200, { id_token: 'anon', refresh_token: 'r', expires_in: '3600', user_id: 'u1' });
      if (url.startsWith('/wallet')) {
        if (modo === 'giu') return json(res, 503, { error: { message: 'giù' } });
        if (modo === 'muto') return undefined;
        if (url === '/walletRedeem') return json(res, 200, { result: { status: 'ok', key: VECCHIA, pseudonym: 'abcdef0123456789' } });
        if (url === '/walletPendingInvite') return json(res, 200, { result: { status: 'none' } });
        return json(res, 200, { result: { configured: true, sogliaLeggera: 90, frenoComune: { acceso: false, fino: null }, posto: 'no', hasWallet: false } });
      }
      if (spenta) return json(res, 401, { error: { message: 'User not found.', code: 401 } });
      if (url === '/api/v1/key') return json(res, 200, { data: { limit: 11, limit_remaining: 10, limit_reset: 'weekly', usage: 1 } });
      return json(res, 404, { error: { message: 'non serve' } });
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
  process.env.FILO_FUNCTIONS_BASE = base;
  process.env.FILO_IDENTITY_ENDPOINT = `${base}/accounts:signUp`;
  process.env.FILO_SECURE_TOKEN_ENDPOINT = `${base}/token`;
});
test.afterAll(async () => {
  for (const k of ['FILO_FUNCTIONS_BASE', 'FILO_IDENTITY_ENDPOINT', 'FILO_SECURE_TOKEN_ENDPOINT']) delete process.env[k];
  server.closeAllConnections();
  await new Promise((r) => server.close(r));
});
test.beforeEach(() => { modo = ''; spenta = false; });

async function giaDentro(app, shell) {
  await app.evaluate((_, b) => {
    const vero = globalThis.fetch;
    globalThis.fetch = (url, init) => vero(String(url).replace(/^https:\/\/openrouter\.ai/, b), init);
    const D = globalThis.__filoDefaults;
    const orig = D.get;
    D.get = () => ({ ...orig(), apiKeys: {} });
  }, base);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  await expect.poll(() => app.evaluate(() => globalThis.SN_LIMITE_MAIN.stato().stato), { timeout: 25_000 }).toBe('normale');
  const h = app.windows().find((x) => x.url().startsWith('filo://newtab'));
  await h.waitForLoadState('domcontentloaded');
  return h;
}
async function chiedi(h, testo) {
  await h.locator('#input').fill(testo);
  await h.locator('#sendBtn').click();
  return h.locator('.dash-bubble-filo').first();
}

test('r1: col posto perso e il server giù la pagina Uso di Filo non dice «Rispondo coi modelli di sempre» e offre Riprova', async ({ app, shell, openTab }) => {
  test.setTimeout(90_000);
  const h = await giaDentro(app, shell);
  spenta = true;
  modo = 'giu';
  await expect(await chiedi(h, 'sono tornato')).toContainText(FRASE, { timeout: 30_000 });
  const uso = await openTab('filo://credits/credits.html');
  await expect(uso.locator('#stato')).not.toHaveText('', { timeout: 15_000 });
  await expect(uso.locator('#stato')).not.toContainText('Rispondo coi modelli di sempre', { timeout: 5_000 });
  await expect(uso.locator('#riprova')).toBeVisible();
});

test('r2: se il server dei posti accetta la richiesta e non risponde mai, la chat lo dice entro 45 secondi', async ({ app, shell }) => {
  test.setTimeout(120_000);
  const h = await giaDentro(app, shell);
  spenta = true;
  modo = 'muto';
  await expect(await chiedi(h, 'sono tornato')).toContainText(FRASE, { timeout: 45_000 });
});
