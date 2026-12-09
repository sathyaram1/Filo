// Verifica #3002 giro 1: la pausa del Deck builder si riapre da sola, provata su strade diverse da quella del lavoro.
import { createServer } from 'node:http';
import { test, expect } from '../../fixtures/electron.mjs';

test.use({ inPausaAperte: false });

const OWNER_EMAIL = 'owner@prova.test';
const UTENTE_EMAIL = 'utente@prova.test';
const PAUSA_MAZZI = 'Il Deck builder è in pausa: tornerà più avanti';

let server;
let base = '';
const docs = {};

function b64url(s) { return Buffer.from(s).toString('base64').replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_'); }
function jwt(uid, extra = {}) {
  return `${b64url(JSON.stringify({ alg: 'none' }))}.${b64url(JSON.stringify({ user_id: uid, sub: uid, ...extra }))}.firma`;
}
function json(res, status, body) { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(body)); }

test.beforeAll(async () => {
  server = createServer((req, res) => {
    let raw = '';
    req.on('data', (c) => { raw += c; });
    req.on('end', () => {
      const url = req.url.split('?')[0];
      if (url === '/accounts:signUp') return json(res, 200, { idToken: jwt('anon-1'), refreshToken: 'rt-anon', expiresIn: '3600', localId: 'anon-1' });
      if (url === '/token') {
        const rt = new URLSearchParams(raw).get('refresh_token');
        const email = rt === 'rt-owner' ? OWNER_EMAIL : UTENTE_EMAIL;
        const uid = rt === 'rt-owner' ? 'owner-1' : 'utente-1';
        return json(res, 200, { id_token: jwt(uid, { email }), refresh_token: rt, expires_in: '3600', user_id: uid });
      }
      if (url.includes('/databases/(default)/documents/')) {
        const doc = url.split('/databases/(default)/documents/')[1];
        if (doc === 'config/bacheca' || doc === 'config/mazzi') {
          if (!docs[doc]) return json(res, 404, { error: { code: 404, status: 'NOT_FOUND' } });
          return json(res, 200, { name: doc, fields: { openToAll: { booleanValue: docs[doc].openToAll } } });
        }
        return json(res, 200, { name: doc, fields: {} });
      }
      json(res, 404, { error: { message: 'not found ' + url } });
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
  process.env.FILO_IDENTITY_ENDPOINT = `${base}/accounts:signUp`;
  process.env.FILO_SECURE_TOKEN_ENDPOINT = `${base}/token`;
  process.env.FILO_ADMIN_EMAILS = OWNER_EMAIL;
});

test.afterAll(async () => {
  for (const k of ['FILO_IDENTITY_ENDPOINT', 'FILO_SECURE_TOKEN_ENDPOINT', 'FILO_ADMIN_EMAILS']) delete process.env[k];
  await new Promise((r) => server.close(r));
});

test.beforeEach(() => {
  docs['config/bacheca'] = { openToAll: false };
  docs['config/mazzi'] = { openToAll: false };
});

async function preparaMain(app) {
  await app.evaluate((_, indirizzo) => {
    if (globalThis.__filoFetchVero) return;
    const vero = globalThis.fetch;
    globalThis.__filoFetchVero = vero;
    globalThis.fetch = (url, init) => vero(String(url).replace(/^https:\/\/firestore\.googleapis\.com/, indirizzo), init);
  }, base);
}

async function rileggi(app) {
  return app.evaluate(async () => {
    const Module = process.getBuiltinModule('module');
    const path = process.getBuiltinModule('path');
    const req = Module.createRequire(path.join(process.cwd(), 'src', 'main', 'main.js'));
    const P = req('./services/inPausa');
    const out = {};
    for (const n of P.NOMI) { await P.cancello(n).rileggiOra(); out[n] = (await P.cancello(n).rileggiOra()).visible; }
    return out;
  });
}

async function entra(app, chi) {
  const admin = await app.evaluate(async ({}, o) => {
    const Module = process.getBuiltinModule('module');
    const path = process.getBuiltinModule('path');
    const req = Module.createRequire(path.join(process.cwd(), 'src', 'main', 'main.js'));
    const cfg = req('./auth/config');
    const store = req('./auth/token-store');
    const ga = req('./auth/google-auth');
    cfg.secureTokenEndpoint = o.tokenEndpoint;
    store.save({ refreshToken: o.chi === 'owner' ? 'rt-owner' : 'rt-utente', email: o.chi === 'owner' ? o.owner : o.utente, name: 'Prova', picture: '' });
    ga.restore();
    await ga.getIdToken();
    return ga.isAdmin();
  }, { tokenEndpoint: process.env.FILO_SECURE_TOKEN_ENDPOINT, chi, owner: OWNER_EMAIL, utente: UTENTE_EMAIL });
  return { admin, ...(await rileggi(app)) };
}

const testo = (p) => p.evaluate(() => document.body.innerText.trim()).catch(() => '');

test('schede in secondo piano e indirizzi con un mazzo: tutte tornano sulla pagina vera, al loro indirizzo', async ({ app, shell, openTab }) => {
  test.setTimeout(120_000);
  await preparaMain(app);
  expect(await entra(app, 'utente')).toEqual({ admin: false, bacheca: false, mazzi: false });
  const a = await openTab('filo://decks/decks.html?x=1#/');
  await expect.poll(() => testo(a), { timeout: 10_000 }).toBe(PAUSA_MAZZI);
  // Un'altra scheda davanti: quella del Deck builder resta in secondo piano.
  const altra = await openTab('filo://history/history.html');
  expect(altra.url()).toMatch(/^filo:\/\/history/);

  expect(await entra(app, 'owner')).toEqual({ admin: true, bacheca: true, mazzi: true });
  await expect(a.locator('#mzPausa')).toHaveCount(0, { timeout: 10_000 });
  await expect(a.locator('h1').first()).toHaveText('Deck builder MTG', { timeout: 10_000 });
  expect(a.url()).toBe('filo://decks/decks.html?x=1#/');

  // L'owner esce di nuovo dal Profilo e rientra: ancora.
  expect((await shell.evaluate(() => window.filoShell.auth.signOut())).ok).toBe(true);
  await expect.poll(() => testo(a), { timeout: 10_000 }).toBe(PAUSA_MAZZI);
  expect(await entra(app, 'owner')).toEqual({ admin: true, bacheca: true, mazzi: true });
  await expect(a.locator('#mzPausa')).toHaveCount(0, { timeout: 10_000 });
  await expect(a.locator('h1').first()).toHaveText('Deck builder MTG', { timeout: 10_000 });
});

for (const attesa of [100, 300, 1000]) {
  test(`sonda: aperta e richiusa dopo ${attesa} ms`, async ({ app, openTab }) => {
    test.setTimeout(60_000);
    await preparaMain(app);
    expect(await entra(app, 'utente')).toEqual({ admin: false, bacheca: false, mazzi: false });
    const d = await openTab('filo://decks/decks.html#/');
    await expect.poll(() => testo(d), { timeout: 10_000 }).toBe(PAUSA_MAZZI);
    docs['config/mazzi'] = { openToAll: true };
    await rileggi(app);
    await new Promise((r) => setTimeout(r, attesa));
    docs['config/mazzi'] = { openToAll: false };
    await rileggi(app);
    await expect.poll(() => testo(d), { timeout: 10_000 }).toBe(PAUSA_MAZZI);
  });
}

test('aperta e richiusa di colpo: chi non è owner resta sulla frase, senza ricariche a vuoto', async ({ app, openTab }) => {
  test.setTimeout(120_000);
  await preparaMain(app);
  expect(await entra(app, 'utente')).toEqual({ admin: false, bacheca: false, mazzi: false });
  const d = await openTab('filo://decks/decks.html#/');
  await expect.poll(() => testo(d), { timeout: 10_000 }).toBe(PAUSA_MAZZI);
  let caricamenti = 0;
  d.on('load', () => { caricamenti++; });

  for (let i = 0; i < 3; i++) {
    docs['config/mazzi'] = { openToAll: true };
    await rileggi(app);
    docs['config/mazzi'] = { openToAll: false };
    await rileggi(app);
  }
  // Resta in pausa: la scheda finisce sulla frase, non sul Deck builder vero.
  await expect.poll(() => testo(d), { timeout: 15_000 }).toBe(PAUSA_MAZZI);
  await new Promise((r) => setTimeout(r, 3000));
  expect(await testo(d)).toBe(PAUSA_MAZZI);
  const fermo = caricamenti;
  await new Promise((r) => setTimeout(r, 3000));
  expect(caricamenti, 'la pausa continua a ricaricarsi').toBe(fermo);
});

test('la Bacheca e la pausa nella stessa finestra: riaperta la Bacheca, il Deck builder resta sulla frase', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  await preparaMain(app);
  expect(await entra(app, 'utente')).toEqual({ admin: false, bacheca: false, mazzi: false });
  const d = await openTab('filo://decks/decks.html#/');
  await expect.poll(() => testo(d), { timeout: 10_000 }).toBe(PAUSA_MAZZI);
  let caricamenti = 0;
  d.on('load', () => { caricamenti++; });
  docs['config/bacheca'] = { openToAll: true };
  expect(await rileggi(app)).toEqual({ bacheca: true, mazzi: false });
  await new Promise((r) => setTimeout(r, 3000));
  expect(caricamenti).toBe(0);
  expect(await testo(d)).toBe(PAUSA_MAZZI);
});
