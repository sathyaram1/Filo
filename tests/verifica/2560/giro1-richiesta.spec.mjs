// Verifica #2560, giro 1: l'owner apre Gestione → Automazioni con le due routine server in pausa e lavoro pronto, legge
// chi aspetta e fino a quando, toglie una pausa e la richiesta arriva al server. Il server è un HTTP locale: la strada
// fra la pagina, il main e la funzione è quella vera.

import { createServer } from 'node:http';
import { test, expect } from '../../fixtures/electron.mjs';
import { apriScheda } from '../../helpers/gestione.mjs';

const OWNER_EMAIL = 'owner@prova.test';
const H = 60 * 60 * 1000;
let server;
const tolte = [];
const ferme = new Map();
let inizio = 0;

const b64url = (s) => Buffer.from(s).toString('base64url');
const jwt = (uid, extra = {}) => `${b64url(JSON.stringify({ alg: 'none' }))}.${b64url(JSON.stringify({ user_id: uid, sub: uid, ...extra }))}.firma`;
function json(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(body));
}

test.beforeAll(async () => {
  inizio = Date.now();
  ferme.set('serverA', { finoMs: inizio + 3 * H, perche: 'network', dettaglio: 'fetch failed', strikes: 3, account: 'A', oggi: 4 });
  ferme.set('serverB', { finoMs: inizio + 4 * H, perche: 'dead_round', dettaglio: '', strikes: 2, account: 'B', oggi: 6 });
  server = createServer((req, res) => {
    let raw = '';
    req.on('data', (c) => { raw += c; });
    req.on('end', () => {
      const url = req.url.split('?')[0];
      let d = {};
      try { d = JSON.parse(raw).data || {}; } catch (_) { d = {}; }
      if (url === '/accounts:signUp') return json(res, 200, { idToken: jwt('anon-1'), refreshToken: 'rt-anon', expiresIn: '3600', localId: 'anon-1' });
      if (url === '/token') return json(res, 200, { id_token: jwt('owner-1', { email: OWNER_EMAIL }), refresh_token: 'rt-owner', expires_in: '3600', user_id: 'owner-1' });
      if (url === '/routineLog' && d.op === 'pause') {
        const fermo = ferme.size === 2 ? { fermo: { ripresaMs: inizio + 3 * H, pronti: 1, urgenti: 1 } } : {};
        return json(res, 200, { result: { ok: true, oraMs: Date.now(), pause: Object.fromEntries(ferme), voci: { server: { perche: 'server_paused', percheMs: inizio, ...fermo } } } });
      }
      if (url === '/ownerManutentore' && d.op === 'pausa.togli') {
        tolte.push(d);
        if (!ferme.delete(d.voce)) return json(res, 400, { error: { status: 'INVALID_ARGUMENT', message: `${d.voce} non è in pausa`, details: { reason: 'niente_da_togliere' } } });
        return json(res, 200, { result: { ok: true, voce: d.voce, eraFinoMs: 1, colpi: 2 } });
      }
      return json(res, 404, { error: { message: `not found ${url}` } });
    });
  });
  await new Promise((r) => { server.listen(0, '127.0.0.1', r); });
  const base = `http://127.0.0.1:${server.address().port}`;
  Object.assign(process.env, { FILO_FUNCTIONS_BASE: base, FILO_IDENTITY_ENDPOINT: `${base}/accounts:signUp`, FILO_SECURE_TOKEN_ENDPOINT: `${base}/token`, FILO_ADMIN_EMAILS: OWNER_EMAIL });
});

test.afterAll(async () => {
  for (const k of ['FILO_FUNCTIONS_BASE', 'FILO_IDENTITY_ENDPOINT', 'FILO_SECURE_TOKEN_ENDPOINT', 'FILO_ADMIN_EMAILS']) delete process.env[k];
  await new Promise((r) => { server.close(r); });
});

const entraOwner = (app) => app.evaluate(async (_, o) => {
  const Module = process.getBuiltinModule('module');
  const path = process.getBuiltinModule('path');
  const req = Module.createRequire(path.join(process.cwd(), 'src', 'main', 'main.js'));
  req('./auth/config').secureTokenEndpoint = o.tokenEndpoint;
  req('./auth/token-store').save({ refreshToken: 'rt-owner', email: o.owner, name: 'Prova', picture: '' });
  const ga = req('./auth/google-auth');
  ga.restore();
  await ga.getIdToken();
  return ga.isAdmin();
}, { tokenEndpoint: process.env.FILO_SECURE_TOKEN_ENDPOINT, owner: OWNER_EMAIL });

test('l’owner legge chi aspetta e fino a quando, toglie una pausa e il server la riceve', async ({ app, openTab }) => {
  expect(await entraOwner(app)).toBe(true);
  const page = await openTab('filo://manage/manage.html');
  await page.waitForFunction(() => window.__mgTest && window.filo && window.SN_ROUTINE_SESSIONI);
  await apriScheda(page, 'automation');
  const blocco = page.locator('#mgServerPausa');
  await expect(blocco).toContainText(/Un lavoro del server pronto, a priorità 3, aspetta: si riparte (domani )?alle \d{2}:\d{2}\./);
  await expect(blocco).toContainText('claude.ai non raggiungibile');
  await blocco.scrollIntoViewIfNeeded();
  await page.screenshot({ path: 'tests/.shots/verifica-2560-prima.png' });

  const a = blocco.locator('[data-voce="serverA"]');
  await a.getByRole('button', { name: 'Togli la pausa' }).click();
  await expect(a).toContainText('pausa tolta, riprova entro dieci minuti');
  expect(tolte).toEqual([{ op: 'pausa.togli', voce: 'serverA' }]);
  await expect(blocco).not.toContainText('aspetta:');
  await expect(blocco.locator('[data-voce="serverB"]')).toContainText('in pausa fino');
  await page.screenshot({ path: 'tests/.shots/verifica-2560-dopo.png' });

  // Riaperta la scheda conta quello che dice il server: A non è più in pausa, B sì.
  await apriScheda(page, 'inbox');
  await apriScheda(page, 'automation');
  await expect(a).toHaveCount(0);
  await expect(blocco.locator('[data-voce="serverB"]')).toContainText('in pausa fino');

  // Finita da un'altra parte mentre la pagina era aperta: non è un errore.
  ferme.delete('serverB');
  await blocco.locator('[data-voce="serverB"]').getByRole('button', { name: 'Togli la pausa' }).click();
  await expect(blocco.locator('[data-voce="serverB"]')).toContainText('non era più in pausa');
});
