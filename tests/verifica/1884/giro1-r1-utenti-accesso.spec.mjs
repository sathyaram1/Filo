// Verifica #1884 giro 1, rilievo 1: in Gestione → Inviti e utenti un rinnovo della sessione che il servizio dei token
// respinge (un proxy che risponde 403) deve dire che il servizio d'accesso non risponde, non dare la colpa al server
// dei crediti. Server dei crediti e dei token sono un HTTP locale, come in wallet-token-rifiutato.spec.mjs.

import { createServer } from 'node:http';
import { test, expect } from '../../fixtures/electron.mjs';
import { GESTIONE } from '../../helpers/gestione.mjs';

const OWNER_EMAIL = 'owner@prova.test';
let server;
let tokenGuasto = false;
let viste = 0;

function b64url(s) { return Buffer.from(s).toString('base64url'); }
function jwt(corpo) { return `${b64url(JSON.stringify({ alg: 'none' }))}.${b64url(JSON.stringify(corpo))}.firma`; }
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
        if (tokenGuasto) {
          res.writeHead(403, { 'Content-Type': 'text/html' });
          return res.end('<html><body>403 Forbidden</body></html>');
        }
        // Sotto il minuto il token nasce già scaduto: ogni chiamata passa dal rinnovo.
        return json(res, 200, { id_token: jwt({ user_id: 'owner-1', sub: 'owner-1', email: OWNER_EMAIL }), refresh_token: rt, expires_in: '30' });
      }
      if (url === '/walletState') return json(res, 200, { result: { hasWallet: false, invitesOpen: true, configured: true } });
      if (url === '/walletOverview') { viste += 1; return json(res, 500, { error: { message: 'non doveva arrivare', status: 'INTERNAL' } }); }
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

async function entraOwner(app) {
  return app.evaluate(async ({}, o) => {
    const Module = process.getBuiltinModule('module');
    const path = process.getBuiltinModule('path');
    const req = Module.createRequire(path.join(process.cwd(), 'src', 'main', 'main.js'));
    req('./auth/config').secureTokenEndpoint = o.tokenEndpoint;
    req('./auth/token-store').save({ refreshToken: 'rt-owner', email: o.email, name: 'Owner di prova', picture: '' });
    const ga = req('./auth/google-auth');
    ga.restore();
    await ga.getIdToken();
    return ga.isAdmin();
  }, { tokenEndpoint: process.env.FILO_SECURE_TOKEN_ENDPOINT, email: OWNER_EMAIL });
}

test('r1 Inviti e utenti: il rinnovo della sessione respinto dice che il servizio d’accesso non risponde, non il server dei crediti', async ({ app, openTab }) => {
  expect(await entraOwner(app)).toBe(true);
  tokenGuasto = true;
  const page = await openTab(`${GESTIONE}#utenti`);
  const totali = page.locator('#ownerTotals');
  await expect(totali.getByRole('button')).toBeVisible({ timeout: 15_000 });
  // La chiamata non è mai partita: il guasto è dell'accesso.
  expect(viste).toBe(0);
  await expect(totali).toContainText('servizio di accesso');
  await expect(totali).not.toContainText('server dei crediti');
});
