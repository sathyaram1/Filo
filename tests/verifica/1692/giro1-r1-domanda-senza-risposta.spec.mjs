// #1692 giro 1, r1: a intervista già fatta, arrivati i crediti la risposta «serve un codice d'invito» se ne va ma la
// domanda scritta prima resta a schermo senza risposta. Server dei crediti finto, come in accoglienza-home-aperta.
import { createServer } from 'node:http';
import { test, expect } from '../../fixtures/electron.mjs';

test.use({ accoglienzaFatta: true });

let server;
const stato = { redeemed: false };
const json = (res, status, body) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(body)); };

test.beforeAll(async () => {
  server = createServer((req, res) => {
    req.on('data', () => {});
    req.on('end', () => {
      const url = req.url.split('?')[0];
      if (url === '/accounts:signUp') return json(res, 200, { idToken: 'anon-id-token', refreshToken: 'anon-refresh', expiresIn: '3600', localId: 'anon-uid-1' });
      if (url === '/token') return json(res, 200, { id_token: 'anon-id-token', refresh_token: 'anon-refresh', expires_in: '3600', user_id: 'anon-uid-1' });
      if (url === '/walletState') return json(res, 200, { result: stato.redeemed ? { hasWallet: true, pseudonym: 'abcdef0123456789', balance: { credits: 5000 }, invites: [] } : { hasWallet: false, invitesOpen: true, configured: true } });
      if (url === '/walletPendingInvite') return json(res, 200, { result: { status: 'none' } });
      if (url === '/walletRedeem') {
        stato.redeemed = true;
        return json(res, 200, { result: { status: 'ok', key: 'sk-or-v1-test-personal', pseudonym: 'abcdef0123456789', credits: 5000, entryCredits: 5000, migrated: 0, localRequested: 0, inviteCodes: [] } });
      }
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
  delete process.env.FILO_FUNCTIONS_BASE;
  delete process.env.FILO_IDENTITY_ENDPOINT;
  delete process.env.FILO_SECURE_TOKEN_ENDPOINT;
  await new Promise((r) => server.close(r));
});

test.beforeEach(() => { stato.redeemed = false; });

async function homeSenzaCrediti(app) {
  let home = null;
  const scadenza = Date.now() + 25_000;
  while (Date.now() < scadenza && !home) {
    home = app.windows().find((w) => w.url().startsWith('filo://newtab')) || null;
    if (!home) await new Promise((r) => setTimeout(r, 200));
  }
  expect(home).toBeTruthy();
  await home.waitForLoadState('domcontentloaded').catch(() => {});
  await expect(home.locator('#homeMessage')).toContainText(/codice d.invito/i, { timeout: 30_000 });
  await app.evaluate(() => {
    const P = globalThis.SN_PROVIDERS;
    const finto = async ({ attempts, messages }) => {
      const dash = JSON.stringify(messages || []).includes('preparare la dashboard');
      return { text: dash ? JSON.stringify({ message: 'HOME-DAL-MODELLO', suggestions: [] }) : 'Posso cercare, scrivere e ricordare.', model: attempts[0].model, provider: attempts[0].provider, usage: {} };
    };
    P.completeWithFallback = finto;
    P.streamCompleteWithFallback = finto;
  });
  await home.fill('#input', 'ciao, cosa sai fare?');
  await home.press('#input', 'Enter');
  await expect(home.locator('#bubbles button', { hasText: 'Apri Crediti' })).toBeVisible({ timeout: 20_000 });
  return home;
}

// La domanda a schermo ha una risposta di Filo dopo di sé, o non c'è più: mai una domanda sola, a Filo fermo.
const domandaSola = (home) => home.locator('#bubbles').evaluate((b) => {
  const bolle = [...b.querySelectorAll('.dash-bubble')].filter((x) => x.offsetParent !== null);
  const k = bolle.findIndex((x) => x.classList.contains('dash-bubble-user') && /cosa sai fare/.test(x.textContent));
  return k >= 0 && !bolle.slice(k + 1).some((x) => x.classList.contains('dash-bubble-filo'));
});

test('r1 riscatto da «Apri Crediti»: la domanda scritta senza crediti non resta a schermo senza risposta', async ({ app, shell }) => {
  test.setTimeout(120_000);
  const home = await homeSenzaCrediti(app);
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
  await home.waitForTimeout(3000);
  await home.screenshot({ path: 'tests/.shots/1692-v-r1-dopo-riscatto.png' });
  expect(await domandaSola(home), 'la domanda resta a schermo senza risposta').toBe(false);
});

test('r1 chiave propria dalle Impostazioni: la domanda scritta senza crediti non resta a schermo senza risposta', async ({ app }) => {
  test.setTimeout(120_000);
  const home = await homeSenzaCrediti(app);
  const opzioni = { tab: { id: 5, url: 'filo://options/options.html' }, url: 'filo://options/options.html' };
  await app.evaluate(async (_, s) => globalThis.SN_HANDLE_MESSAGE({ type: 'update_settings', settings: { apiKeys: { openrouter: 'sk-or-v1-mia' } } }, s), opzioni);
  await expect(home.locator('#bubbles button', { hasText: 'Apri Crediti' })).toHaveCount(0, { timeout: 20_000 });
  await home.waitForTimeout(3000);
  expect(await domandaSola(home), 'la domanda resta a schermo senza risposta').toBe(false);
});
