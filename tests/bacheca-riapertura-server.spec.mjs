// #1076 — «Ancora rotto?» lo fa il server, per chi ha il posto. Il cammino vero: la bacheca chiede al main, il main
// chiama la funzione `bachecaRiapri` con l'identità dell'installazione e dal client non scrive niente; senza posto la
// scheda lo dice prima che si scriva una riga. Server e identità anonima simulati da un HTTP locale (come
// wallet-credits.spec.mjs); l'accesso Google è patchato.

import { createServer } from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { test, expect } from './fixtures/electron.mjs';

const SHOTS = path.join(process.cwd(), 'tests', '.shots');
let server;
let riaperture = [];
let rispostaRiapri = null;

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
      const auth = req.headers.authorization || '';
      let body = {};
      try { body = raw ? JSON.parse(raw) : {}; } catch (_) { body = {}; }
      if (url === '/accounts:signUp') return json(res, 200, { idToken: 'anon-id-token', refreshToken: 'anon-refresh', expiresIn: '3600', localId: 'anon-uid-1' });
      if (url === '/token') return json(res, 200, { id_token: 'anon-id-token', refresh_token: 'anon-refresh', expires_in: '3600', user_id: 'anon-uid-1' });
      if (auth !== 'Bearer anon-id-token') return json(res, 401, { error: { message: 'no auth' } });
      if (url === '/bachecaRiapri') {
        riaperture.push(body.data);
        return json(res, 200, { result: rispostaRiapri || { ok: true, feedbackId: 'fb-figlio', num: '#1201' } });
      }
      if (url === '/walletState') {
        return json(res, 200, { result: { configured: true, posto: 'si', hasWallet: true, pseudonym: 'abcdef0123456789' } });
      }
      json(res, 404, { error: { message: 'not found ' + url } });
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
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

test.beforeEach(() => { riaperture = []; rispostaRiapri = null; });

const FIX = {
  _id: 'fb-rotto',
  name: 'Il pulsante Condividi non risponde',
  status: 'done',
  resolvedInVersion: '0.2.70',
  seq: 91, subSeq: 0,
  createdAt: '2026-06-20T10:00:00Z',
  votes: {},
};

// Un utente qualunque con l'accesso Google (non l'owner), e la scheda pubblica come la legge il main.
async function utente(app, { posto }) {
  await app.evaluate((_e, { posto, fix }) => {
    const M = process.getBuiltinModule('module');
    const k = Object.keys(M._cache).find((x) => /auth[\\/]google-auth\.js$/.test(x));
    const ga = M._cache[k].exports;
    ga.isAdmin = () => false;
    ga.isSignedIn = () => true;
    ga.getUid = async () => 'uid-google';
    ga.getIdToken = async () => 'token-google';
    globalThis.SN_WALLET_MAIN.haPortafoglio = () => posto;
    globalThis.SN_FEEDBACK.getPublic = async () => ({ ...fix });
    globalThis.SN_MANAGE_REVIEW.canReopen = () => true;
    globalThis.__scritture = [];
    globalThis.SN_FEEDBACK.castReopenRequest = async (...a) => { globalThis.__scritture.push(['reopen', ...a]); return {}; };
    globalThis.SN_FEEDBACK.castVote = async (...a) => { globalThis.__scritture.push(['vote', ...a]); return {}; };
    globalThis.SN_FEEDBACK.submit = async (...a) => { globalThis.__scritture.push(['submit', ...a]); return { id: 'x' }; };
  }, { posto, fix: FIX });
}

async function bacheca(openTab) {
  const page = await openTab('filo://board/board.html');
  await page.waitForFunction(() => window.__boardTest && window.SN_MANAGE_REVIEW, null, { timeout: 15_000 });
  await page.evaluate((fix) => {
    window.__boardTest.setReleasedVersion('0.2.71');
    window.__boardTest.setData([fix]);
  }, FIX);
  const card = page.locator('.bd-card').first();
  await expect(card).toBeVisible({ timeout: 10_000 });
  return { page, card };
}

async function scatta(page, nome) {
  fs.mkdirSync(SHOTS, { recursive: true });
  for (const tema of ['light', 'dark']) {
    await page.evaluate((t) => document.documentElement.setAttribute('data-sn-theme', t), tema);
    await page.screenshot({ path: path.join(SHOTS, `bacheca-riapertura-${nome}-${tema}.png`) });
  }
}

test('col posto «Ancora rotto?» va al server con l\'identità dell\'installazione, e dal client non si scrive niente', async ({ app, openTab }) => {
  await utente(app, { posto: true });
  const { page, card } = await bacheca(openTab);
  await card.locator('.bd-reopen-link').click();
  const testo = 'Premo Condividi e non si apre niente. <b>ancora</b> 🙂';
  await card.locator('.bd-reopen-text').fill(testo);
  const t0 = Date.now();
  await card.locator('.bd-reopen-actions button', { hasText: 'Invia' }).click();

  const ok = card.locator('.bd-reopen-ok');
  await expect(ok).toHaveText('Grazie! Segnalazione inviata: il miglioramento torna in lavorazione.', { timeout: 15_000 });
  console.log(`[misura] riapertura dal clic alla conferma: ${Date.now() - t0} ms`);
  expect(riaperture).toEqual([{ id: FIX._id, text: testo }]);
  // Il segnale e il feedback collegato li scrive il server: dal client nessuna scrittura.
  expect(await app.evaluate(() => globalThis.__scritture)).toEqual([]);
  await scatta(page, 'ok');
});

test('il server rifiuta: la frase giusta sulla scheda, e il testo resta per riprovare', async ({ app, openTab }) => {
  rispostaRiapri = { ok: false, reason: 'rate_limited' };
  await utente(app, { posto: true });
  const { card } = await bacheca(openTab);
  await card.locator('.bd-reopen-link').click();
  await card.locator('.bd-reopen-text').fill('Ancora rotto.');
  await card.locator('.bd-reopen-actions button', { hasText: 'Invia' }).click();
  await expect(card.locator('.bd-reopen-err')).toHaveText('Troppi tentativi di fila: riprova fra un minuto.', { timeout: 15_000 });
  await expect(card.locator('.bd-reopen-text')).toHaveValue('Ancora rotto.');
});

test('senza posto la scheda lo dice al clic, prima di far scrivere, e non parte niente', async ({ app, openTab }) => {
  await utente(app, { posto: false });
  const { page, card } = await bacheca(openTab);
  // La riga in cima non invita a votare chi non può.
  await expect(page.locator('#bdAuthMsg')).toHaveText('Per votare e segnalare serve il tuo posto in Filo, e non è ancora pronto.', { timeout: 10_000 });
  await card.locator('.bd-reopen-link').click();
  await expect(card.locator('.bd-card-msg')).toContainText('serve il tuo posto in Filo', { timeout: 10_000 });
  await expect(card.locator('.bd-reopen-form')).toBeHidden();
  // Anche il voto: la frase sulla scheda, nessuna scrittura.
  await card.locator('.bd-vote-works').click();
  await expect(card.locator('.bd-card-msg')).toHaveText('Per votare serve il tuo posto in Filo, e non è ancora pronto.', { timeout: 10_000 });
  await expect(card.locator('.bd-vote-works .bd-vote-count')).toHaveText('0');
  expect(riaperture).toEqual([]);
  expect(await app.evaluate(() => globalThis.__scritture)).toEqual([]);
  await scatta(page, 'senza-posto');
});
