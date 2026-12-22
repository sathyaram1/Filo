// Pacchetto #1694 (#591.4, #591.1, #830.3) nelle Opzioni: accanto al limite di spesa la riga dice che vale per la
// chiave propria e cosa vuol dire 0 o vuoto, e la spesa mostrata è quella che il limite conta; coi crediti riscattati
// e senza chiave, un modello che i crediti non pagano non porta un costo in crediti ma lo dice. Senza il fix: nessuna
// riga, la spesa coi crediti nel conto, «≈ N crediti» accanto a gpt-5.
// Il finto server è quello di tests/crediti-solo-politica.spec.mjs, ridotto, più il listino di OpenRouter.

import { createServer } from 'node:http';
import { test, expect } from './fixtures/electron.mjs';

const OPTIONS_URL = 'filo://options/options.html';
const CHAT = 'Home — chat con Filo';
const PERSONAL_KEY = 'sk-or-v1-test-personal';
const CHIUSO = 'openai/gpt-5';
const CATALOGO = [
  { id: CHIUSO, pricing: { prompt: '0.00000125', completion: '0.00001' } },
  { id: 'deepseek/deepseek-v4-pro', pricing: { prompt: '0.0000004', completion: '0.0000008' } },
  { id: 'deepseek/deepseek-v4-flash', pricing: { prompt: '0.00000009', completion: '0.00000018' } },
  { id: 'anthropic/claude-haiku-4.5', pricing: { prompt: '0.000001', completion: '0.000005' } },
];

let server;
let base = '';
let redeemed = false;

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
      let body = {};
      try { body = raw ? JSON.parse(raw) : {}; } catch (_) { body = {}; }
      if (url === '/accounts:signUp') return json(res, 200, { idToken: 'anon-id-token', refreshToken: 'anon-refresh', expiresIn: '3600', localId: 'anon-uid-1' });
      if (url === '/token') return json(res, 200, { id_token: 'anon-id-token', refresh_token: 'anon-refresh', expires_in: '3600', user_id: 'anon-uid-1' });
      if (url === '/walletState') {
        if (!redeemed) return json(res, 200, { result: { hasWallet: false, invitesOpen: true, configured: true } });
        return json(res, 200, { result: { hasWallet: true, pseudonym: 'abcdef0123456789', balance: { credits: 4990, creditsGranted: 5000, limitUsd: 4.2, usageUsd: 0.01, remainingUsd: 4.19, eurUsd: 1.2, eurPerCredit: 0.0007 }, stale: false, dailyCredits: 100, invites: [] } });
      }
      if (url === '/walletRedeem') {
        redeemed = true;
        return json(res, 200, { result: { status: 'ok', key: PERSONAL_KEY, pseudonym: 'abcdef0123456789', credits: 5000, entryCredits: 5000, migrated: 0, localRequested: 0, inviteCodes: [] } });
      }
      if (url === '/api/v1/models') return json(res, 200, { data: req.url.includes('output_modalities') ? [] : CATALOGO });
      if (url.startsWith('/v1/projects/') && url.endsWith(':commit')) return json(res, 200, { writeResults: (body.writes || []).map(() => ({})) });
      return json(res, 404, { error: { message: `not found ${url}` } });
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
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

test.beforeEach(() => { redeemed = false; });

async function redirectHosts(app) {
  await app.evaluate((_, b) => {
    if (globalThis.__filoFetchVero) return;
    const vero = globalThis.fetch;
    globalThis.__filoFetchVero = vero;
    globalThis.fetch = (url, init) => vero(String((url && url.url) || url).replace(/^https:\/\/openrouter\.ai/, b).replace(/^https:\/\/firestore\.googleapis\.com/, b), init);
  }, base);
}

const cellaDi = (page, nome) => page.locator('#modelsGrid > div').filter({ has: page.locator('label', { hasText: nome }) });

test('il limite di spesa: la riga sotto il campo dice che vale per la tua chiave e che 0 o vuoto lo spengono; la spesa accanto è quella della chiave', async ({ app, openTab }) => {
  test.setTimeout(60_000);
  await app.evaluate(async () => {
    const C = globalThis.SN_COSTS;
    await C.record({ action: 'filo_chat', provider: 'openrouter', model: 'x', usage: { costUsd: 3, keySource: 'personal' }, usdToEur: 1 });
    await C.record({ action: 'filo_chat', provider: 'openrouter', model: 'x', usage: { costUsd: 0.5, keySource: 'own' }, usdToEur: 1 });
  });
  const page = await openTab(OPTIONS_URL);
  const campo = page.locator('#monthlyLimit');
  const riga = page.locator('#monthlyLimit-desc');
  await expect(campo).toHaveValue('5', { timeout: 8_000 });
  await expect(riga).toHaveText('Vale per quello che paghi con la tua chiave: la chiave di Filo ha il suo limite della settimana. 0 o vuoto: nessun limite.');
  await expect(page.locator('#lbl-spent')).toHaveText('Speso con la tua chiave questo mese');
  await expect(page.locator('#spentBox')).toHaveText('0,5000 €', { timeout: 8_000 });
  await expect(page.locator('#spentBox')).toHaveAttribute('title', 'In tutto, chiave di Filo compresa: 3,5000 €');
  await campo.scrollIntoViewIfNeeded();
  await page.screenshot({ path: 'tests/.shots/1694-limite-acceso.png' }).catch(() => {});

  await campo.fill('0');
  await expect(riga).toHaveText(/^Nessun limite: con la tua chiave non c'è un tetto\./);
  await page.screenshot({ path: 'tests/.shots/1694-limite-spento.png' }).catch(() => {});
  await campo.fill('');
  await expect(riga).toHaveText(/^Nessun limite/);
  await campo.fill('7');
  await expect(riga).toHaveText(/^Vale per quello che paghi con la tua chiave/);

  await campo.blur();
  await expect.poll(() => app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).monthlyLimitEur), { timeout: 8_000 }).toBe(7);

  // Cambiato da un'altra pagina (o a parole): la riga segue il valore.
  const altra = await openTab('filo://credits/credits.html');
  await altra.evaluate(() => chrome.runtime.sendMessage({ type: 'update_settings', settings: { monthlyLimitEur: 0 } }));
  await expect(campo).toHaveValue('0', { timeout: 8_000 });
  await expect(riga).toHaveText(/^Nessun limite/);
});

test('crediti riscattati, nessuna chiave: gpt-5 sulla chat non mostra «≈ N crediti» ma dice che coi crediti non si usa', async ({ app, shell, openTab }) => {
  test.setTimeout(90_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  await redirectHosts(app);
  const crediti = await openTab('filo://credits/credits.html');
  await expect(crediti.locator('#redeemForm')).toBeVisible({ timeout: 15_000 });
  await crediti.fill('#inviteCode', 'abcd-efgh');
  await crediti.click('#redeemBtn');
  await expect(crediti.locator('#redeemMsg')).toContainText('riscattato', { timeout: 10_000 });
  await app.evaluate(async (_, chiuso) => {
    const C = globalThis.SN_CONST;
    const T = globalThis.SN_TEST_MODELS;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false,
      apiKeys: { openrouter: '' },
      modelRegistry: { ...T.registry, gpt: { provider: 'openrouter', model: chiuso, inputs: ['text'], outputs: ['text'] } },
      models: { ...T.models, [C.ACTIONS.FILO_CHAT]: 'gpt, deepseek' },
    });
  }, CHIUSO);

  const page = await openTab(OPTIONS_URL);
  await expect(page.locator('#useDefaultModels')).not.toBeChecked({ timeout: 8_000 });
  const chat = cellaDi(page, CHAT);
  const costi = chat.locator('.sn-chain-cost');
  await expect(costi.first()).toHaveText('solo con la tua chiave', { timeout: 15_000 });
  await expect(costi.first()).toHaveAttribute('title', /^Con la chiave di Filo questo modello non si usa: per usarlo metti una tua chiave OpenRouter/);
  // Il ripiego che la chiave di Filo usa tiene la sua cifra.
  await expect(costi.nth(1)).toHaveText(/^≈ [\d,.]+ \$$/);
  await expect(chat.locator('.sn-chain-warn')).toHaveText('Con «gpt» questa funzione non parte con la chiave di Filo: per usarlo metti una tua chiave OpenRouter nella pagina Uso di Filo.', { timeout: 10_000 });
  await chat.scrollIntoViewIfNeeded();
  await page.screenshot({ path: 'tests/.shots/1694-modello-non-coi-crediti.png' }).catch(() => {});

  // Nella tendina, lo stesso al posto della cifra.
  await chat.locator('.sn-chain-input').nth(1).focus();
  const pop = chat.locator('.sn-chain-seg').nth(1).locator('.sn-chain-pop');
  await expect(pop).toBeVisible({ timeout: 4_000 });
  const opzione = pop.locator('.sn-select-option[data-value="gpt"]');
  await opzione.scrollIntoViewIfNeeded();
  await page.screenshot({ path: 'tests/.shots/1694-tendina.png' }).catch(() => {});
  await expect(opzione.locator('.sn-chain-opt-cost')).toHaveText('solo con la tua chiave');
  await page.keyboard.press('Escape');

  // Messa una chiave propria, paga l'utente: la cifra torna, in dollari, e l'avviso se ne va.
  await crediti.evaluate(() => chrome.runtime.sendMessage({ type: 'update_settings', settings: { apiKeys: { openrouter: 'sk-or-v1-mia' } } }));
  await expect(costi.first()).toHaveText(/\$/, { timeout: 10_000 });
  await expect(chat.locator('.sn-chain-warn')).toBeHidden({ timeout: 10_000 });
});
