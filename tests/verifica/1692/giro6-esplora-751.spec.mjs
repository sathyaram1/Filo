// Esplorazione del giro 6 di #1692, #751: la domanda scritta senza crediti, dopo il riscatto.
import { createServer } from 'node:http';
import { test, expect } from '../../fixtures/electron.mjs';

let server;
const stato = { redeemed: false };
function json(res, status, body) { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(body)); }

test.beforeAll(async () => {
  server = createServer((req, res) => {
    req.on('data', () => {});
    req.on('end', () => {
      const url = req.url.split('?')[0];
      if (url === '/accounts:signUp') return json(res, 200, { idToken: 'anon-id-token', refreshToken: 'anon-refresh', expiresIn: '3600', localId: 'anon-uid-1' });
      if (url === '/token') return json(res, 200, { id_token: 'anon-id-token', refresh_token: 'anon-refresh', expires_in: '3600', user_id: 'anon-uid-1' });
      if (url === '/walletState') return json(res, 200, { result: stato.redeemed ? { hasWallet: true, pseudonym: 'abcdef0123456789', balance: { credits: 5000 }, invites: [] } : { hasWallet: false, invitesOpen: true, configured: true } });
      if (url === '/walletPendingInvite') return json(res, 200, { result: { status: 'none' } });
      if (url === '/walletRedeem') { stato.redeemed = true; return json(res, 200, { result: { status: 'ok', key: 'sk-or-v1-test-personal', pseudonym: 'abcdef0123456789', credits: 5000, entryCredits: 5000, migrated: 0, localRequested: 0, inviteCodes: [] } }); }
      return json(res, 404, { error: { message: 'not found ' + url } });
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  process.env.FILO_FUNCTIONS_BASE = base;
  process.env.FILO_IDENTITY_ENDPOINT = `${base}/accounts:signUp`;
  process.env.FILO_SECURE_TOKEN_ENDPOINT = `${base}/token`;
});
test.afterAll(async () => {
  delete process.env.FILO_FUNCTIONS_BASE; delete process.env.FILO_IDENTITY_ENDPOINT; delete process.env.FILO_SECURE_TOKEN_ENDPOINT;
  await new Promise((r) => server.close(r));
});

test.use({ accoglienzaFatta: true });

test('P1 dopo il riscatto la domanda scritta senza crediti non resta sola a schermo', async ({ app, shell }) => {
  test.setTimeout(120_000);
  let home = null;
  await expect.poll(() => { home = app.windows().find((w) => w.url().startsWith('filo://newtab')); return !!home; }, { timeout: 25_000 }).toBe(true);
  await home.waitForLoadState('domcontentloaded').catch(() => {});
  await expect(home.locator('#homeMessage')).toContainText(/codice d.invito/i, { timeout: 30_000 });
  await app.evaluate(() => {
    const P = globalThis.SN_PROVIDERS;
    const finto = async ({ attempts, messages, onDelta }) => {
      if (JSON.stringify(messages || []).includes('preparare la dashboard')) return { text: JSON.stringify({ message: '', suggestions: [{ icon: 'web', text: 'Riprendi la tesi', action: { type: 'NAVIGA', url: 'https://tesi.test/' }, importance: 3 }] }), model: attempts[0].model, provider: attempts[0].provider, usage: {} };
      try { onDelta && onDelta('RISPOSTA-ALLA-DOMANDA'); } catch (_) {}
      return { text: 'RISPOSTA-ALLA-DOMANDA', model: attempts[0].model, provider: attempts[0].provider, usage: {}, toolCalls: [], finishReason: 'stop' };
    };
    P.completeWithFallback = finto;
    P.streamCompleteWithFallback = finto;
  });
  await home.fill('#input', 'ciao, cosa sai fare?');
  await home.press('#input', 'Enter');
  await expect(home.locator('#bubbles button', { hasText: 'Apri Crediti' })).toBeVisible({ timeout: 20_000 });
  await home.locator('#bubbles button', { hasText: 'Apri Crediti' }).click();
  let crediti = null;
  await expect.poll(() => { crediti = app.windows().find((w) => w.url().startsWith('filo://credits')); return !!crediti; }, { timeout: 15_000 }).toBe(true);
  await crediti.waitForLoadState('domcontentloaded');
  await expect(crediti.locator('#redeemForm')).toBeVisible({ timeout: 20_000 });
  await crediti.fill('#inviteCode', 'ABCD-EFGH');
  await crediti.click('#redeemBtn');
  await expect(crediti.locator('#redeemMsg')).toContainText('riscattato', { timeout: 20_000 });
  await shell.locator('.tab').first().click();
  await expect(home.locator('#bubbles button', { hasText: 'Apri Crediti' })).toHaveCount(0, { timeout: 20_000 });
  await home.waitForTimeout(4000);
  const bolle = await home.locator('#bubbles').evaluate((b) => [...b.querySelectorAll('.dash-bubble')].filter((x) => x.offsetParent !== null).map((x) => x.textContent.trim().slice(0, 60)));
  console.log('bolle dopo il riscatto', JSON.stringify(bolle), 'stato', await home.locator('body').getAttribute('data-state'));
  await home.screenshot({ path: 'tests/.shots/1692-g6-751.png' });
  const domandaSola = bolle.some((t) => t.includes('cosa sai fare')) && !bolle.some((t) => t.includes('RISPOSTA-ALLA-DOMANDA'));
  expect(domandaSola, 'la domanda resta sola senza risposta').toBe(false);
});
