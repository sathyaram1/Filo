// Verifica #1692.1 giro 1: la domanda scritta senza crediti riceve la sua risposta quando i crediti arrivano da una
// pagina Crediti aperta a mano, e resta nel filo per il turno dopo; due domande senza crediti non restano sole.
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
  await expect.poll(() => { home = app.windows().find((w) => w.url().startsWith('filo://newtab')) || null; return !!home; }, { timeout: 25_000 }).toBe(true);
  await home.waitForLoadState('domcontentloaded').catch(() => {});
  await expect(home.locator('#input')).toBeVisible({ timeout: 30_000 });
  // Ogni chiamata al modello si registra; le risposte di chat dicono a quale domanda rispondono.
  await app.evaluate(() => {
    globalThis.__chiamate = [];
    const finto = async ({ attempts, messages, onDelta }) => {
      const tutto = JSON.stringify(messages || []);
      if (tutto.includes('preparare la dashboard')) return { text: JSON.stringify({ message: 'HOME', suggestions: [] }), model: attempts[0].model, provider: attempts[0].provider, usage: {} };
      globalThis.__chiamate.push(messages);
      const ultima = [...(messages || [])].reverse().find((m) => m.role === 'user');
      const testo = `Risposta numero ${globalThis.__chiamate.length}.`;
      try { onDelta && onDelta(testo); } catch (_) {}
      return { text: testo, model: attempts[0].model, provider: attempts[0].provider, usage: {}, toolCalls: [], reasoningDetails: [], finishReason: 'stop', _ultima: ultima };
    };
    globalThis.SN_PROVIDERS.completeWithFallback = finto;
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = finto;
  });
  return home;
}

async function scrivi(home, testo) {
  const prima = await home.locator('#bubbles button', { hasText: 'Apri Uso di Filo' }).count();
  await home.fill('#input', testo);
  await home.press('#input', 'Enter');
  await expect(home.locator('.dash-bubble-user', { hasText: testo })).toHaveCount(1, { timeout: 10_000 });
  await expect.poll(() => home.locator('#bubbles button', { hasText: 'Apri Uso di Filo' }).count(), { timeout: 20_000 }).toBeGreaterThan(prima - 1);
  await expect(home.locator('#sendBtn')).toBeVisible({ timeout: 20_000 });
}

async function riscattaInUnaSchedaNuova(openTab, shell) {
  const crediti = await openTab('filo://credits/credits.html');
  await expect(crediti.locator('#redeemForm')).toBeVisible({ timeout: 20_000 });
  await crediti.fill('#inviteCode', 'ABCD-EFGH');
  await crediti.click('#redeemBtn');
  await expect(crediti.locator('#redeemMsg')).toContainText('riscattato', { timeout: 20_000 });
  await shell.locator('.tab').first().click();
}

test('domanda senza crediti, riscatto da una pagina Crediti aperta a mano: la risposta arriva e il turno dopo la ricorda', async ({ app, shell, openTab }) => {
  test.setTimeout(150_000);
  const home = await homeSenzaCrediti(app);
  await scrivi(home, 'ciao, cosa sai fare?');
  await expect(home.locator('#bubbles button', { hasText: 'Apri Uso di Filo' })).toBeVisible();
  await riscattaInUnaSchedaNuova(openTab, shell);
  await expect(home.locator('#bubbles button', { hasText: 'Apri Uso di Filo' })).toHaveCount(0, { timeout: 20_000 });
  await expect(home.locator('.dash-bubble-filo', { hasText: 'Risposta numero 1.' })).toBeVisible({ timeout: 20_000 });
  await expect(home.locator('.dash-bubble-user', { hasText: 'ciao, cosa sai fare?' })).toHaveCount(1);
  await expect(home.locator('#sendBtn')).toBeVisible({ timeout: 10_000 });
  await home.waitForTimeout(2000);
  expect(await app.evaluate(() => globalThis.__chiamate.length), 'una chiamata sola per la domanda').toBe(1);

  await home.fill('#input', 'e in pratica?');
  await home.press('#input', 'Enter');
  await expect(home.locator('.dash-bubble-filo', { hasText: 'Risposta numero 2.' })).toBeVisible({ timeout: 20_000 });
  const seconda = JSON.stringify(await app.evaluate(() => globalThis.__chiamate[1]));
  expect(seconda, 'la domanda di prima è nel filo').toContain('cosa sai fare');
  expect(seconda, 'la sua risposta anche').toContain('Risposta numero 1.');
  expect(seconda, 'la risposta senza crediti no').not.toMatch(/codice d.invito/i);
});

test('due domande senza crediti: arrivati i crediti nessuna delle due resta a schermo senza risposta', async ({ app, shell, openTab }) => {
  test.setTimeout(150_000);
  const home = await homeSenzaCrediti(app);
  await scrivi(home, 'ciao');
  await scrivi(home, 'cosa sai fare?');
  await riscattaInUnaSchedaNuova(openTab, shell);
  await expect(home.locator('#bubbles button', { hasText: 'Apri Uso di Filo' })).toHaveCount(0, { timeout: 20_000 });
  await expect(home.locator('.dash-bubble-filo', { hasText: 'Risposta numero 1.' })).toBeVisible({ timeout: 20_000 });
  await expect(home.locator('#sendBtn')).toBeVisible({ timeout: 10_000 });
  await home.waitForTimeout(2000);
  const ordine = await home.evaluate(() => [...document.querySelectorAll('#bubbles .dash-bubble')]
    .map((b) => (b.classList.contains('dash-bubble-user') ? 'U:' : 'F:') + b.textContent.trim().slice(0, 40)));
  const domandeMandate = JSON.stringify(await app.evaluate(() => globalThis.__chiamate[0]));
  // Ogni domanda a schermo o ha una risposta dopo di sé, o il modello l'ha avuta davanti.
  const sole = ordine.filter((r, i) => r.startsWith('U:') && !(ordine[i + 1] || '').startsWith('F:'))
    .filter((r) => !domandeMandate.includes(r.slice(2)));
  expect(sole, `a schermo: ${ordine.join(' | ')}`).toEqual([]);
});
