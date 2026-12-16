// Verifica #3148, giro 1. r1: nessuna scritta che l'utente vede, né il contesto che Filo riceve su di sé, parla
// ancora di crediti, e Filo sa dire quanto resta della settimana. r2: in modalità leggera una funzione «spenta» che
// l'utente chiede di persona (riordina le schede) parte lo stesso. Server e OpenRouter finti come in
// limite-ingresso-libero.spec.mjs.

import { createServer } from 'node:http';
import { test, expect } from '../../fixtures/electron.mjs';

const PERSONAL_KEY = 'sk-or-v1-test-personal';
const PSEUDONYM = 'abcdef0123456789';

let server;
let base = '';
const corpi = [];

function json(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(body));
}
const base0 = { configured: true, sogliaLeggera: 90, frenoComune: { acceso: false, fino: null } };
let dentro = false;
let attesa = false;
let resto = 8; // limit_remaining su 11 $: 27%

test.use({ envInPiu: { FILO_TEST_INGRESSO_LIBERO: '1' } });

test.beforeAll(async () => {
  server = createServer((req, res) => {
    let raw = '';
    req.on('data', (c) => { raw += c; });
    req.on('end', () => {
      const url = req.url.split('?')[0];
      const bearer = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '');
      let body = {};
      try { body = raw ? JSON.parse(raw) : {}; } catch (_) { body = {}; }
      if (url === '/accounts:signUp') return json(res, 200, { idToken: 'anon-id-token', refreshToken: 'anon-refresh', expiresIn: '3600', localId: 'anon-uid-1' });
      if (url === '/token') return json(res, 200, { id_token: 'anon-id-token', refresh_token: 'anon-refresh', expires_in: '3600', user_id: 'anon-uid-1' });
      if (url === '/walletPendingInvite') return json(res, 200, { result: { status: 'none' } });
      if (url === '/walletState') {
        if (dentro) return json(res, 200, { result: { ...base0, posto: 'si', hasWallet: true, pseudonym: PSEUDONYM } });
        if (attesa) return json(res, 200, { result: { ...base0, posto: 'attesa', hasWallet: false, posizione: 3, motivo: 'pieno' } });
        return json(res, 200, { result: { ...base0, posto: 'no', hasWallet: false } });
      }
      if (url === '/walletRedeem' && attesa) return json(res, 200, { result: { status: 'attesa', posizione: 3, motivo: 'pieno' } });
      if (url === '/walletRedeem') { dentro = true; return json(res, 200, { result: { status: 'ok', key: PERSONAL_KEY, pseudonym: PSEUDONYM } }); }
      if (url === '/api/v1/key') {
        if (bearer !== PERSONAL_KEY) return json(res, 401, { error: { message: 'User not found.' } });
        return json(res, 200, { data: { label: 'filo', limit: 11, limit_remaining: resto, limit_reset: 'weekly', usage: 11 - resto } });
      }
      if (url === '/api/v1/chat/completions') {
        const msgs = Array.isArray(body.messages) ? body.messages : [];
        if (JSON.stringify(msgs).includes('preparare la dashboard')) { req.socket.destroy(); return; }
        corpi.push(JSON.stringify(msgs));
        if (body.stream !== true) {
          return json(res, 200, { id: 'gen-1', provider: 'Fake', choices: [{ message: { content: 'RISPOSTA-OK.' }, finish_reason: 'stop' }], usage: { prompt_tokens: 12, completion_tokens: 5, cost: 0.0002 } });
        }
        res.writeHead(200, { 'Content-Type': 'text/event-stream' });
        res.write(`data: ${JSON.stringify({ id: 'gen-1', provider: 'Fake', choices: [{ delta: { content: 'RISPOSTA-OK dalla chat.' } }] })}\n\n`);
        res.write(`data: ${JSON.stringify({ choices: [{ delta: {}, finish_reason: 'stop' }], usage: { prompt_tokens: 12, completion_tokens: 5, cost: 0.0002 } })}\n\n`);
        res.write('data: [DONE]\n\n');
        return res.end();
      }
      if (url === '/api/v1/generation') return json(res, 404, { error: { message: 'not yet' } });
      json(res, 404, { error: { message: 'not found ' + url } });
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

test.beforeEach(() => { corpi.length = 0; dentro = false; attesa = false; resto = 8; });

async function prepara(app) {
  await app.evaluate((_, b) => {
    if (!globalThis.__filoFetchVero) {
      const vero = globalThis.fetch;
      globalThis.__filoFetchVero = vero;
      globalThis.fetch = (url, init) => vero(String(url).replace(/^https:\/\/openrouter\.ai/, b), init);
    }
    const D = globalThis.__filoDefaults;
    const orig = globalThis.__filoDefaultsOrigGet || D.get;
    globalThis.__filoDefaultsOrigGet = orig;
    D.get = () => ({ ...orig(), apiKeys: {} });
  }, base);
}

async function home(app) {
  const scadenza = Date.now() + 15_000;
  while (Date.now() < scadenza) {
    const w = app.windows().find((x) => x.url().startsWith('filo://newtab'));
    if (w) { await w.waitForLoadState('domcontentloaded'); return w; }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('home non trovata');
}

const posto = (app) => app.evaluate(() => globalThis.SN_INGRESSO_MAIN.posto());
// «crediti» al plurale: il «credito» della chiave propria di OpenRouter resta.
const CREDITI = /\bcrediti\b/i;

test('r1 le pagine che l’utente apre e la presentazione di Filo non parlano più di crediti', async ({ app, shell, openTab }) => {
  test.setTimeout(90_000);
  await prepara(app);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  await expect.poll(() => posto(app).then((p) => p.stato), { timeout: 20_000 }).toBe('ok');

  const trovati = [];
  for (const url of ['filo://preferences/preferences.html', 'filo://options/options.html', 'filo://security/']) {
    const p = await openTab(url);
    await p.waitForLoadState('domcontentloaded');
    await p.waitForTimeout(1500);
    const righe = await p.evaluate(() => document.body.innerText.split('\n').map((r) => r.trim()).filter(Boolean));
    for (const r of righe) if (CREDITI.test(r)) trovati.push(`${url}: ${r.slice(0, 120)}`);
  }
  // La presentazione: le voci che Filo deve dire al primo incontro.
  const voci = await app.evaluate(() => globalThis.SN_ONBOARDING.ITEMS.map((i) => `${i.label} ${i.detail || ''}`));
  for (const v of voci) if (CREDITI.test(v)) trovati.push(`presentazione: ${v.slice(0, 120)}`);
  // La riga in chat quando la chiave propria viene rifiutata e risponde quella di Filo.
  const riga = await app.evaluate(() => globalThis.SN_WALLET.ownKeyFallbackLine(402));
  if (CREDITI.test(riga)) trovati.push(`chat, ripiego dalla chiave propria: ${riga}`);
  expect(trovati, trovati.join('\n')).toEqual([]);
});

test('r1 chiesto «quanto mi resta questa settimana?», Filo ha la percentuale e il giorno dell’azzeramento', async ({ app, shell }) => {
  test.setTimeout(90_000);
  await prepara(app);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const h = await home(app);
  await expect.poll(() => posto(app).then((p) => p.stato), { timeout: 20_000 }).toBe('ok');
  await expect.poll(() => app.evaluate(() => globalThis.SN_LIMITE_MAIN.stato().testoPercentuale), { timeout: 15_000 }).toBe('27%');
  const giorno = await app.evaluate(() => globalThis.SN_LIMITE_MAIN.stato().giorno);
  await h.locator('#input').fill('quanto mi resta questa settimana?');
  await h.locator('#sendBtn').click();
  await expect(h.locator('.dash-bubble-filo').last()).toContainText('RISPOSTA-OK', { timeout: 30_000 });
  const domanda = corpi.find((c) => c.includes('quanto mi resta questa settimana')) || '';
  expect(domanda, 'la richiesta della chat è partita').not.toBe('');
  // Il contesto su di sé dice quanto è usato (27%) o quanto resta (73%), e quando si azzera.
  expect(/\b(27|73)\s?%/.test(domanda), 'la percentuale della settimana nel contesto').toBe(true);
  expect(domanda).toContain(giorno);
  expect(CREDITI.test(domanda), 'nessun saldo di crediti nel contesto').toBe(false);
});

test('r1 in lista d’attesa Filo non si sente dire di avere un saldo di crediti che si ricarica a mezzanotte', async ({ app, shell }) => {
  test.setTimeout(60_000);
  attesa = true;
  await prepara(app);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  await expect.poll(() => posto(app).then((p) => p.stato), { timeout: 20_000 }).toBe('attesa');
  const testo = await app.evaluate(async () => (await globalThis.SN_FILO_STATE.assemble({ sistema: false })).stateText);
  expect(testo).not.toMatch(/mezzanotte/);
  expect(CREDITI.test(testo), 'nessun saldo di crediti nel contesto').toBe(false);
});

test('r2 al 92% della settimana «riordina le schede» chiesto dall’utente parte lo stesso', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(90_000);
  await prepara(app);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  await expect.poll(() => posto(app).then((p) => p.stato), { timeout: 20_000 }).toBe('ok');
  for (let i = 0; i < 3; i++) {
    await testServer.openReady(openTab, `<!doctype html><meta charset="utf-8"><title>Pagina ${i}</title><p>testo ${i}</p>`);
  }
  // La stessa strada del pulsante del riordino in chat e di «riordina le schede» detto a Filo.
  const riordina = () => app.evaluate(async ({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs);
    const r = await w._filoTabs.runAutoTriage({ trigger: 'manual', da: 'chat' });
    return JSON.stringify(r || {});
  });
  // Al 27% il giudizio va al modello: la prova sa riconoscerlo.
  let prima = corpi.length;
  await riordina();
  expect(corpi.length, 'al 27% il giudizio delle schede va al modello').toBeGreaterThan(prima);

  resto = 0.88; // 92% di 11 $
  await app.evaluate(() => globalThis.SN_LIMITE_MAIN.leggi({ forza: true }));
  expect(await app.evaluate(() => globalThis.SN_LIMITE_MAIN.leggeraAdesso())).toBe(true);
  prima = corpi.length;
  const esito = await riordina();
  expect(corpi.length, `al 92% il giudizio delle schede è stato chiesto al modello (esito: ${esito})`).toBeGreaterThan(prima);
});
