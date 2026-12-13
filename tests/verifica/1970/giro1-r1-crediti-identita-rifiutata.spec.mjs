// #1970 giro 1: un tester il cui token d'installazione il server rifiuta sempre. Le chiamate si fermano dopo un rinnovo,
// e la pagina Crediti gli dice che il server non lo riconosce, invece di tacere o proporgli un invito.
import { createServer } from 'node:http';
import { test, expect } from '../../fixtures/electron.mjs';

let server;
let emessi = 0;
const stati = [];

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
      if (url === '/accounts:signUp') { emessi += 1; return json(res, 200, { idToken: `anon-tok-${emessi}`, refreshToken: 'anon-refresh', expiresIn: '3600', localId: 'anon-uid-1' }); }
      if (url === '/token') { emessi += 1; return json(res, 200, { id_token: `anon-tok-${emessi}`, refresh_token: 'anon-refresh', expires_in: '3600', user_id: 'anon-uid-1' }); }
      if (url === '/walletState') stati.push(String(req.headers.authorization || ''));
      return json(res, 401, { error: { message: 'Unauthenticated', status: 'UNAUTHENTICATED' } });
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  process.env.FILO_FUNCTIONS_BASE = base;
  process.env.FILO_IDENTITY_ENDPOINT = `${base}/accounts:signUp`;
  process.env.FILO_SECURE_TOKEN_ENDPOINT = `${base}/token`;
});

test.afterAll(async () => {
  for (const k of ['FILO_FUNCTIONS_BASE', 'FILO_IDENTITY_ENDPOINT', 'FILO_SECURE_TOKEN_ENDPOINT']) delete process.env[k];
  await new Promise((r) => server.close(r));
});

test('r1 token d’installazione rifiutato: chiamate ferme e la pagina Crediti dice che il server non riconosce l’installazione', async ({ openTab }) => {
  const page = await openTab('filo://credits/credits.html');
  await page.waitForTimeout(7000);
  // Un rinnovo solo per chi chiede: poche chiamate, non una raffica.
  expect(stati.length).toBeGreaterThan(0);
  expect(stati.length).toBeLessThanOrEqual(4);
  // Riaperta la pagina, niente più chiamate col token rifiutato.
  const prima = stati.length;
  await page.reload();
  await page.waitForTimeout(2000);
  expect(stati.length).toBe(prima);
  // Il tester deve sapere perché non vede i suoi crediti.
  await expect(page.locator('#walletNote')).toBeVisible();
  await expect(page.locator('#walletNote')).toContainText(/riconosc|rifiut|accesso|accedi/i);
});
