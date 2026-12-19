// Chi è nuovo e riceve un modello con la home già aperta (invito riscattato, invito del primo
// avvio, chiave propria) vede partire lì l'intervista di benvenuto, senza una home scritta dal
// modello per uno sconosciuto. Server dei crediti finto, come in wallet-credits.spec.mjs.
import { createServer } from 'node:http';
import { test, expect } from './fixtures/electron.mjs';

test.use({ accoglienzaFatta: false });

let server;
const stato = { redeemed: false, pendingCode: null, trattieni: false, trattenute: [] };

function json(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(body));
}

test.beforeAll(async () => {
  server = createServer((req, res) => {
    req.on('data', () => {});
    req.on('end', () => {
      const url = req.url.split('?')[0];
      if (url === '/accounts:signUp') return json(res, 200, { idToken: 'anon-id-token', refreshToken: 'anon-refresh', expiresIn: '3600', localId: 'anon-uid-1' });
      if (url === '/token') return json(res, 200, { id_token: 'anon-id-token', refresh_token: 'anon-refresh', expires_in: '3600', user_id: 'anon-uid-1' });
      if (url === '/walletState') return json(res, 200, { result: stato.redeemed ? { hasWallet: true, pseudonym: 'abcdef0123456789', balance: { credits: 5000 }, invites: [] } : { hasWallet: false, invitesOpen: true, configured: true } });
      if (url === '/walletPendingInvite') {
        const rispondi = () => json(res, 200, { result: stato.pendingCode && !stato.redeemed ? { status: 'ok', code: stato.pendingCode } : { status: 'none' } });
        if (stato.trattieni) { stato.trattenute.push(rispondi); return undefined; }
        return rispondi();
      }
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

test.beforeEach(() => {
  stato.redeemed = false;
  stato.pendingCode = null;
  stato.trattieni = false;
  stato.trattenute.length = 0;
});

async function homeCheChiedeIlCodice(app) {
  let home = null;
  const scadenza = Date.now() + 25_000;
  while (Date.now() < scadenza && !home) {
    home = app.windows().find((w) => w.url().startsWith('filo://newtab')) || null;
    if (!home) await new Promise((r) => setTimeout(r, 200));
  }
  expect(home, 'la home si apre all’avvio').toBeTruthy();
  await home.waitForLoadState('domcontentloaded').catch(() => {});
  await expect(home.locator('#homeMessage')).toContainText(/preparando il tuo accesso/i, { timeout: 30_000 });
  // Ogni home scritta dal modello si conta: a chi deve fare l'intervista non ne serve nessuna.
  await app.evaluate(() => {
    const P = globalThis.SN_PROVIDERS;
    globalThis.__homeDalModello = 0;
    const finto = async ({ attempts, messages }) => {
      if (JSON.stringify(messages || []).includes('preparare la dashboard')) globalThis.__homeDalModello += 1;
      return { text: JSON.stringify({ message: 'HOME-DAL-MODELLO', suggestions: [] }), model: attempts[0].model, provider: attempts[0].provider, usage: {} };
    };
    P.completeWithFallback = finto;
    P.streamCompleteWithFallback = finto;
  });
  return home;
}

async function partitaLAccoglienza(app, home) {
  await expect(home.locator('body')).toHaveAttribute('data-state', 'thread', { timeout: 25_000 });
  await expect(home.locator('.dash-bubble-filo').first()).toContainText('Ciao, sono Filo');
  await expect(home.locator('body')).not.toContainText(/preparando il tuo accesso|riscatta l.invito/i);
  expect(await app.evaluate(() => globalThis.__homeDalModello)).toBe(0);
}

test('invito riscattato dalla pagina Crediti: l’intervista parte nella home aperta', async ({ app, shell, openTab }) => {
  test.setTimeout(120_000);
  const home = await homeCheChiedeIlCodice(app);
  const crediti = await openTab('filo://credits/credits.html');
  await expect(crediti.locator('#redeemForm')).toBeVisible({ timeout: 20_000 });
  await crediti.fill('#inviteCode', 'ABCD-EFGH');
  await crediti.click('#redeemBtn');
  await expect(crediti.locator('#redeemMsg')).toContainText('riscattato', { timeout: 20_000 });
  await shell.locator('.tab').first().click();
  await partitaLAccoglienza(app, home);
});

test('invito del primo avvio che arriva a home già aperta: l’intervista parte lì', async ({ app }) => {
  test.setTimeout(120_000);
  stato.pendingCode = 'ABCDEFGH';
  stato.trattieni = true;
  const home = await homeCheChiedeIlCodice(app);
  await expect.poll(() => stato.trattenute.length, { timeout: 30_000 }).toBeGreaterThan(0);
  stato.trattieni = false;
  for (const r of stato.trattenute.splice(0)) r();
  await expect.poll(() => stato.redeemed, { timeout: 20_000 }).toBe(true);
  await partitaLAccoglienza(app, home);
});

test('chiave OpenRouter propria messa dalle Impostazioni: l’intervista parte nella home aperta', async ({ app }) => {
  test.setTimeout(120_000);
  const home = await homeCheChiedeIlCodice(app);
  const opzioni = { tab: { id: 5, url: 'filo://options/options.html' }, url: 'filo://options/options.html' };
  await app.evaluate(async (_, s) => globalThis.SN_HANDLE_MESSAGE({ type: 'update_settings', settings: { apiKeys: { openrouter: 'sk-or-v1-mia' } } }, s), opzioni);
  await partitaLAccoglienza(app, home);
});

// Chi scrive nella home prima di avere i crediti riceve «serve un codice d'invito»: arrivati i crediti, quella
// risposta lascia il posto al benvenuto, e il messaggio scritto prima non entra nell'intervista.
async function scrittoSenzaCrediti(home) {
  await home.fill('#input', 'ciao, cosa sai fare?');
  await home.press('#input', 'Enter');
  await expect(home.locator('#bubbles button', { hasText: 'Apri Uso di Filo' })).toBeVisible({ timeout: 20_000 });
}

async function intervistaDalBenvenuto(app) {
  const thread = await app.evaluate(async () => (await globalThis.SN_FILO_MEMORY.getOnboarding()).thread);
  expect(thread[0]).toMatchObject({ role: 'filo', text: expect.stringContaining('Ciao, sono Filo') });
  expect(JSON.stringify(thread)).not.toContain('cosa sai fare');
}

test('scritto nella home prima dei crediti, riscatto da «Apri Uso di Filo»: tornato alla home, Filo si presenta', async ({ app, shell }) => {
  test.setTimeout(120_000);
  const home = await homeCheChiedeIlCodice(app);
  await scrittoSenzaCrediti(home);
  await home.locator('#bubbles button', { hasText: 'Apri Uso di Filo' }).click();
  let crediti = null;
  await expect.poll(() => { crediti = app.windows().find((w) => w.url().startsWith('filo://credits')); return !!crediti; }, { timeout: 15_000 }).toBe(true);
  await crediti.waitForLoadState('domcontentloaded');
  await expect(crediti.locator('#redeemForm')).toBeVisible({ timeout: 20_000 });
  await crediti.fill('#inviteCode', 'ABCD-EFGH');
  await crediti.click('#redeemBtn');
  await expect(crediti.locator('#redeemMsg')).toContainText('riscattato', { timeout: 20_000 });
  await shell.locator('.tab').first().click();
  await partitaLAccoglienza(app, home);
  await intervistaDalBenvenuto(app);
});

test('scritto nella home prima che arrivi l’invito del primo avvio: poi Filo si presenta lì', async ({ app }) => {
  test.setTimeout(120_000);
  stato.pendingCode = 'ABCDEFGH';
  stato.trattieni = true;
  const home = await homeCheChiedeIlCodice(app);
  await scrittoSenzaCrediti(home);
  await expect.poll(() => stato.trattenute.length, { timeout: 30_000 }).toBeGreaterThan(0);
  stato.trattieni = false;
  for (const r of stato.trattenute.splice(0)) r();
  await expect.poll(() => stato.redeemed, { timeout: 20_000 }).toBe(true);
  await partitaLAccoglienza(app, home);
  await intervistaDalBenvenuto(app);
});

// La chat che risponde coi crediti appena arrivati; la domanda che riceve si conta.
async function chatCheRisponde(app) {
  await app.evaluate(() => {
    globalThis.__domandeAlModello = [];
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = async ({ attempts, messages, onDelta }) => {
      const ultima = [...(messages || [])].reverse().find((m) => m.role === 'user');
      globalThis.__domandeAlModello.push(JSON.stringify(ultima ? ultima.content : ''));
      const text = 'So aprire pagine, cercare e scrivere per te.';
      try { onDelta && onDelta(text); } catch (_) {}
      return { text, model: attempts[0].model, provider: attempts[0].provider, usage: {}, toolCalls: [], reasoningDetails: [], finishReason: 'stop' };
    };
  });
}

// #1692.1 — la domanda scritta senza crediti riceve la sua risposta appena arriva il modello, una volta sola.
async function domandaRisposta(app, home) {
  await expect(home.locator('#bubbles button', { hasText: 'Apri Uso di Filo' })).toHaveCount(0, { timeout: 20_000 });
  await expect(home.locator('.dash-bubble-filo', { hasText: 'So aprire pagine' })).toBeVisible({ timeout: 20_000 });
  await expect(home.locator('.dash-bubble-user', { hasText: 'ciao, cosa sai fare?' })).toHaveCount(1);
  await expect(home.locator('[data-senza-crediti="1"]')).toHaveCount(0);
  await expect(home.locator('#sendBtn')).toBeVisible({ timeout: 10_000 });
  const domande = await app.evaluate(() => globalThis.__domandeAlModello);
  expect(domande.filter((d) => d.includes('cosa sai fare'))).toHaveLength(1);
  await expect(home.locator('body')).not.toContainText(/preparando il tuo accesso|riscatta l.invito/i);
  await expect(home.locator('#homeMessage')).toBeHidden();
  await expect(home.locator('#bubbles')).not.toContainText('Ciao, sono Filo');
}

// #751 — chi l'intervista l'ha già fatta e resta senza crediti: riscattato il codice, «serve un codice d'invito» se ne
// va e la home è quella rifatta col modello; la domanda scritta prima riceve la sua risposta (#1692.1).
test.describe('a intervista già fatta', () => {
  test.use({ accoglienzaFatta: true });

  test('scritto senza crediti, riscatto da «Apri Uso di Filo»: tornato alla home, Filo risponde alla domanda', async ({ app, shell }) => {
    test.setTimeout(120_000);
    const home = await homeCheChiedeIlCodice(app);
    await scrittoSenzaCrediti(home);
    await chatCheRisponde(app);
    await home.locator('#bubbles button', { hasText: 'Apri Uso di Filo' }).click();
    let crediti = null;
    await expect.poll(() => { crediti = app.windows().find((w) => w.url().startsWith('filo://credits')); return !!crediti; }, { timeout: 15_000 }).toBe(true);
    await crediti.waitForLoadState('domcontentloaded');
    await expect(crediti.locator('#redeemForm')).toBeVisible({ timeout: 20_000 });
    // La home che il modello scrive coi crediti appena arrivati (#751: «già rifatta col modello, resta nascosta dietro»).
    await app.evaluate(async () => {
      await globalThis.SN_FILO_MEMORY.setDashboardCache({
        message: '',
        suggestions: [{ icon: 'web', text: 'Riprendi la tesi', action: { type: 'NAVIGA', url: 'https://tesi.test/' }, importance: 3 }],
      });
    });
    await crediti.fill('#inviteCode', 'ABCD-EFGH');
    await crediti.click('#redeemBtn');
    await expect(crediti.locator('#redeemMsg')).toContainText('riscattato', { timeout: 20_000 });
    await shell.locator('.tab').first().click();
    await domandaRisposta(app, home);
    // Non solo lo schermo pulito: la home che il modello ha già scritto è quella che si vede.
    await expect(home.locator('.dash-carta[data-tipo="suggerimenti"] .dash-carta-voce', { hasText: 'Riprendi la tesi' })).toBeVisible({ timeout: 20_000 });
    await home.screenshot({ path: 'tests/.shots/751-home-dopo-il-riscatto.png' });
  });

  test('scritto senza crediti, poi una chiave propria nelle Impostazioni: Filo risponde alla domanda', async ({ app }) => {
    test.setTimeout(120_000);
    const home = await homeCheChiedeIlCodice(app);
    await scrittoSenzaCrediti(home);
    await chatCheRisponde(app);
    const opzioni = { tab: { id: 5, url: 'filo://options/options.html' }, url: 'filo://options/options.html' };
    await app.evaluate(async (_, s) => globalThis.SN_HANDLE_MESSAGE({ type: 'update_settings', settings: { apiKeys: { openrouter: 'sk-or-v1-mia' } } }, s), opzioni);
    await domandaRisposta(app, home);
  });
});

test('una conversazione vera nella home non viene interrotta quando arrivano i crediti', async ({ app }) => {
  test.setTimeout(120_000);
  const home = await homeCheChiedeIlCodice(app);
  await scrittoSenzaCrediti(home);
  await home.evaluate(() => {
    const b = document.createElement('div');
    b.className = 'dash-bubble dash-bubble-filo';
    b.textContent = 'Una risposta vera di Filo.';
    document.getElementById('bubbles').appendChild(b);
  });
  const opzioni = { tab: { id: 5, url: 'filo://options/options.html' }, url: 'filo://options/options.html' };
  await app.evaluate(async (_, s) => globalThis.SN_HANDLE_MESSAGE({ type: 'update_settings', settings: { apiKeys: { openrouter: 'sk-or-v1-mia' } } }, s), opzioni);
  await expect.poll(() => home.evaluate(() => document.getElementById('homeMessage').textContent), { timeout: 20_000 }).not.toMatch(/preparando il tuo accesso/i);
  await home.waitForTimeout(2000);
  await expect(home.locator('#bubbles')).toContainText('Una risposta vera di Filo.');
  await expect(home.locator('#bubbles')).not.toContainText('Ciao, sono Filo');
});
