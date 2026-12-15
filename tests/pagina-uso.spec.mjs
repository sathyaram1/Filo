// #3148 — la pagina dell'uso (filo://credits) vista da chi usa Filo: la settimana in percentuale da OpenRouter finto al
// 20%, 92% e 100% con lo stato e il giorno dell'azzeramento, il trattino quando la lettura cade, il codice anonimo dal
// tasto destro della barra, la lista d'attesa con la posizione e il campo del codice. Mai «crediti» né dollari.
// Server e OpenRouter finti come in limite-ingresso-libero.spec.mjs.

import { createServer } from 'node:http';
import { test, expect } from './fixtures/electron.mjs';
import { menuDi } from './helpers/menuContestuale.mjs';

const PERSONAL_KEY = 'sk-or-v1-test-personal';
const PSEUDONYM = 'abcdef0123456789';
const PAGINA = 'filo://credits/credits.html';

let server;
let base = '';
let postoLibero = true;
let dentro = false;
let restoSettimana = 8.8; // limit_remaining su 11 $: 20%
let chiaveRotta = false;  // GET /api/v1/key risponde 500

function json(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(body));
}
const base0 = { configured: true, sogliaLeggera: 90, frenoComune: { acceso: false, fino: null } };

test.use({ envInPiu: { FILO_TEST_INGRESSO_LIBERO: '1', FILO_TEST_RICONTROLLO_MS: '60000' } });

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
        if (!postoLibero) return json(res, 200, { result: { ...base0, posto: 'attesa', hasWallet: false, posizione: 3, motivo: 'pieno' } });
        return json(res, 200, { result: { ...base0, posto: 'no', hasWallet: false } });
      }
      if (url === '/walletRedeem') {
        const code = String((body.data && body.data.code) || '');
        if (code) return json(res, 200, { result: { status: 'invalid_code' } });
        if (dentro) return json(res, 200, { result: { status: 'already_in' } });
        if (postoLibero) { dentro = true; return json(res, 200, { result: { status: 'ok', key: PERSONAL_KEY, pseudonym: PSEUDONYM } }); }
        return json(res, 200, { result: { status: 'attesa', posizione: 3, motivo: 'pieno' } });
      }
      if (url === '/api/v1/key') {
        if (bearer !== PERSONAL_KEY) return json(res, 401, { error: { message: 'User not found.' } });
        if (chiaveRotta) return json(res, 500, { error: { message: 'boom' } });
        return json(res, 200, { data: { label: 'filo', limit: 11, limit_remaining: restoSettimana, limit_reset: 'weekly', usage: 3, usage_weekly: 11 - restoSettimana } });
      }
      // Il saluto della home e ogni altra chiamata ai modelli non sono di queste prove.
      if (url.startsWith('/api/v1/')) { req.socket.destroy(); return; }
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

test.beforeEach(() => {
  postoLibero = true;
  dentro = false;
  restoSettimana = 8.8;
  chiaveRotta = false;
});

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
const posto = (app) => app.evaluate(() => globalThis.SN_INGRESSO_MAIN.posto().stato);
const rileggi = (app) => app.evaluate(() => globalThis.SN_LIMITE_MAIN.leggi({ forza: true }).then(() => null));
// Il giorno e l'ora dell'azzeramento nel fuso di chi legge, come li scrive la pagina.
const azzeramento = (pagina) => pagina.evaluate(() => {
  const L = window.SN_LIMITE_SETTIMANALE;
  const ms = L.prossimoAzzeramento(Date.now());
  return { giorno: L.quando(ms, Date.now()).testo, ora: new Date(ms).toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' }) };
});

async function senzaCreditiNeDollari(pagina) {
  const testo = await pagina.locator('main').innerText();
  expect(testo).not.toMatch(/credit/i);
  expect(testo).not.toMatch(/\$/);
}

test('20%, 92% e 100%: percentuale, stato e giorno dell’azzeramento, aggiornati da soli; il codice anonimo dal tasto destro', async ({ app, shell, openTab }) => {
  test.setTimeout(120_000);
  await prepara(app);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  await expect.poll(() => posto(app), { timeout: 20_000 }).toBe('ok');

  const t0 = Date.now();
  const pagina = await openTab(PAGINA);
  await expect(pagina.locator('#percentuale')).toHaveText('20%', { timeout: 15_000 });
  console.log(`[misura] pagina dell'uso col numero di OpenRouter: ${Date.now() - t0} ms`);
  await expect(pagina.locator('h1')).toHaveText('Uso di Filo');
  const { giorno, ora } = await azzeramento(pagina);
  await expect(pagina.locator('#azzera')).toHaveText(`Si azzera ${giorno} alle ${ora}`);
  await expect(pagina.locator('#stato')).toHaveText('Rispondo coi modelli di sempre.');
  await expect(pagina.locator('#barraPiena')).toHaveAttribute('style', /width: 20%/);
  await expect(pagina.locator('#redeemForm'), 'col posto il codice non serve').toBeHidden();
  await expect(pagina.locator('#ownKeyForm')).toBeVisible();
  await senzaCreditiNeDollari(pagina);
  await pagina.screenshot({ path: 'tests/.shots/3148-uso-20.png' });

  // Il tasto destro sulla barra copia il codice anonimo, con la riga che dice cos'è.
  await pagina.locator('#barra').click({ button: 'right' });
  const menu = menuDi(pagina);
  await expect(menu.principale).toBeVisible({ timeout: 5_000 });
  await expect(menu.locator('.sn-menu')).toContainText('chi gestisce Filo');
  await menu.principale.getByRole('menuitem', { name: 'Copia il codice anonimo' }).click();
  await expect.poll(() => app.evaluate(({ clipboard }) => clipboard.readText())).toBe(PSEUDONYM);
  await expect(pagina.locator('#copiato')).toHaveText('Codice anonimo copiato');

  // 92%: la pagina si aggiorna da sola, e lo stato dice la modalità leggera, fino a quando e perché.
  restoSettimana = 0.88;
  await rileggi(app);
  await expect(pagina.locator('#percentuale')).toHaveText('92%', { timeout: 10_000 });
  await expect(pagina.locator('#stato')).toHaveText(`Fino a ${giorno} rispondo con un modello più leggero. Hai usato più del 90% della settimana.`);
  await senzaCreditiNeDollari(pagina);
  await pagina.waitForTimeout(600); // la barra arriva al suo posto con una transizione
  await pagina.screenshot({ path: 'tests/.shots/3148-uso-92.png' });

  // 100%: il limite, col giorno vero e la strada della chiave propria.
  restoSettimana = 0;
  await rileggi(app);
  await expect(pagina.locator('#percentuale')).toHaveText('100%', { timeout: 10_000 });
  await expect(pagina.locator('#stato')).toHaveText(`Hai raggiunto il limite di questa settimana. Si riparte ${giorno}. Intanto puoi usare una tua chiave OpenRouter.`);
  await expect(pagina.locator('#azzera')).toHaveText(`Si azzera ${giorno} alle ${ora}`);
  await senzaCreditiNeDollari(pagina);
  await pagina.waitForTimeout(600);
  await pagina.screenshot({ path: 'tests/.shots/3148-uso-100.png' });

  // Tema scuro.
  await pagina.evaluate(() => chrome.runtime.sendMessage({ type: self.SN_MSG.MSG.UPDATE_SETTINGS, settings: { theme: 'dark' } }));
  await pagina.reload();
  await expect(pagina.locator('#percentuale')).toHaveText('100%', { timeout: 15_000 });
  await expect.poll(() => pagina.evaluate(() => getComputedStyle(document.body).backgroundColor)).not.toBe('rgb(255, 255, 255)');
  await pagina.waitForTimeout(400);
  await pagina.screenshot({ path: 'tests/.shots/3148-uso-scuro.png' });
});

test('lettura di OpenRouter caduta: trattino e barra vuota, poi Riprova porta il numero', async ({ app, shell, openTab }) => {
  test.setTimeout(90_000);
  chiaveRotta = true;
  await prepara(app);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  await expect.poll(() => posto(app), { timeout: 20_000 }).toBe('ok');
  const pagina = await openTab(PAGINA);
  await expect(pagina.locator('#stato')).toHaveText('Non riesco a leggere l’uso della settimana adesso.', { timeout: 15_000 });
  await expect(pagina.locator('#percentuale')).toHaveText('–');
  await expect(pagina.locator('#barraPiena')).toHaveAttribute('style', /width: 0%/);
  await expect(pagina.locator('#riprova')).toBeVisible();

  chiaveRotta = false;
  await pagina.locator('#riprova').click();
  await expect(pagina.locator('#percentuale')).toHaveText('20%', { timeout: 15_000 });
  await expect(pagina.locator('#riprova')).toBeHidden();
});

test('in lista d’attesa: la posizione e il campo del codice; il tasto destro non offre un codice che non c’è', async ({ app, shell, openTab }) => {
  test.setTimeout(90_000);
  postoLibero = false;
  await prepara(app);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  await expect.poll(() => posto(app), { timeout: 20_000 }).toBe('attesa');
  const pagina = await openTab(PAGINA);
  await expect(pagina.locator('#stato')).toHaveText('Filo è al completo in questo periodo: sei in lista (posizione 3), ti avviso appena c\'è posto. Intanto puoi usare una tua chiave.', { timeout: 15_000 });
  await expect(pagina.locator('#misura'), 'senza posto non c’è una settimana da misurare').toBeHidden();
  await expect(pagina.locator('#redeemForm')).toBeVisible();
  await expect(pagina.locator('#inviteCode')).toBeVisible();
  await expect(pagina.locator('#ownKeyForm')).toBeVisible();
  await expect(pagina.getByText('Filo è al completo', { exact: false }), 'la frase della lista una volta sola').toHaveCount(1);
  await senzaCreditiNeDollari(pagina);
  await pagina.screenshot({ path: 'tests/.shots/3148-uso-attesa.png' });

  await pagina.locator('#barra').click({ button: 'right' });
  const menu = menuDi(pagina);
  await expect(menu.principale).toBeVisible({ timeout: 5_000 });
  await expect(menu.principale.getByRole('menuitem', { name: 'Copia il codice anonimo' })).toHaveCount(0);
  await expect(menu.principale.getByRole('menuitem', { name: 'Rileggi adesso' })).toHaveCount(1);
});
