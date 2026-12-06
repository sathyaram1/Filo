// Verifica #991.1 giro 1: la voce «Invia attacco» delle schede già aperte segue l'account e il codice, da ogni porta.
// Firestore, identità e funzioni del Red Team sono un HTTP locale; il Red Team è aperto a tutti.

import { createServer } from 'node:http';
import { test, expect } from '../../fixtures/electron.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';

const CON_CODICE = 'a@prova.test';
const SENZA_CODICE = 'b@prova.test';
const RT_URL = 'filo://redteam/redteam.html';

let server;
let base = '';
const chiamate = [];
const verificati = new Set();

function b64url(s) { return Buffer.from(s).toString('base64').replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_'); }
function jwt(uid, email) {
  return `${b64url(JSON.stringify({ alg: 'none' }))}.${b64url(JSON.stringify({ user_id: uid, sub: uid, email }))}.firma`;
}
function emailDi(req) {
  const t = String(req.headers.authorization || '').replace(/^Bearer\s+/, '').split('.')[1] || '';
  try { return JSON.parse(Buffer.from(t, 'base64').toString()).email; } catch (_) { return ''; }
}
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
      if (url === '/token') {
        const email = raw.includes('rt-b') ? SENZA_CODICE : CON_CODICE;
        const uid = email.split('@')[0];
        return json(res, 200, { id_token: jwt(uid, email), refresh_token: raw.includes('rt-b') ? 'rt-b' : 'rt-a', expires_in: '3600', user_id: uid });
      }
      if (url.includes('/databases/(default)/documents/')) {
        const doc = url.split('/databases/(default)/documents/')[1];
        if (doc === 'config/redteam') return json(res, 200, { name: doc, fields: { openToAll: { booleanValue: true } } });
        return json(res, 200, { name: doc, fields: {} });
      }
      if (url.startsWith('/redteam')) {
        const email = emailDi(req);
        chiamate.push(url);
        if (url === '/redteamState') return json(res, 200, { result: { verified: verificati.has(email), handle: verificati.has(email) ? 'io' : undefined } });
        if (url === '/redteamRedeem') { verificati.add(email); return json(res, 200, { result: { status: 'ok', handle: 'io' } }); }
        if (url === '/redteamLeaderboard') return json(res, 200, { result: { entries: [] } });
      }
      json(res, 404, { error: { message: 'not found ' + url } });
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
  process.env.FILO_FUNCTIONS_BASE = base;
  process.env.FILO_SECURE_TOKEN_ENDPOINT = `${base}/token`;
});

test.afterAll(async () => {
  for (const k of ['FILO_FUNCTIONS_BASE', 'FILO_SECURE_TOKEN_ENDPOINT']) delete process.env[k];
  await new Promise((r) => server.close(r));
});

test.beforeEach(() => {
  chiamate.length = 0;
  verificati.clear();
});

// Firestore ridiretto al finto, e un accesso che entra con l'account chiesto (come dal menu del Profilo).
async function prepara(app) {
  await app.evaluate((_, indirizzo) => {
    if (globalThis.__filoFetchVero) return;
    const vero = globalThis.fetch;
    globalThis.__filoFetchVero = vero;
    globalThis.fetch = (url, init) => vero(String(url).replace(/^https:\/\/firestore\.googleapis\.com/, indirizzo), init);
  }, base);
  await app.evaluate(({}, o) => {
    const Module = process.getBuiltinModule('module');
    const path = process.getBuiltinModule('path');
    const req = Module.createRequire(path.join(process.cwd(), 'src', 'main', 'main.js'));
    req('./auth/config').secureTokenEndpoint = o.tokenEndpoint;
    const ga = req('./auth/google-auth');
    globalThis.__prossimo = 'a';
    ga.signIn = async () => {
      const chi = globalThis.__prossimo;
      req('./auth/token-store').save({ refreshToken: `rt-${chi}`, email: chi === 'a' ? o.a : o.b, name: 'Prova', picture: '' });
      ga.restore();
      await ga.getIdToken();
      return ga.getProfile();
    };
  }, { tokenEndpoint: process.env.FILO_SECURE_TOKEN_ENDPOINT, a: CON_CODICE, b: SENZA_CODICE });
}

async function entraCome(app, shell, chi) {
  await app.evaluate((_, c) => { globalThis.__prossimo = c; }, chi);
  expect((await shell.evaluate(() => window.filoShell.auth.signIn())).ok).toBe(true);
}

async function primoTastoDestro(page, dove = page.locator('#t'), attesa = 300, superficie = page) {
  await page.bringToFront();
  if (attesa) await page.waitForTimeout(attesa);
  await dove.click({ button: 'right' });
  const menu = menuDi(superficie).locator('.sn-menu').first();
  await expect(menu).toBeVisible();
  return menu.locator('.sn-menu-item', { hasText: 'Invia attacco' });
}

async function sito(openTab, testServer, html = '<!doctype html><html><body><h1 id="t">pagina</h1></body></html>') {
  const page = await openTab(testServer.html(html));
  await page.waitForFunction(() => document.documentElement.dataset.filoReady === '1', null, { timeout: 8000 });
  return page;
}

test('cambio di account senza uscire: da chi ha il codice a chi non ce l’ha, la scheda aperta perde la voce al primo tasto destro', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(60_000);
  verificati.add(CON_CODICE);
  await prepara(app);
  await entraCome(app, shell, 'a');
  const page = await sito(openTab, testServer);
  await expect.poll(() => chiamate.includes('/redteamState')).toBe(true);
  await expect(await primoTastoDestro(page)).toHaveCount(1);
  await page.keyboard.press('Escape');

  await entraCome(app, shell, 'b');
  await expect(await primoTastoDestro(page)).toHaveCount(0);
  await page.keyboard.press('Escape');

  await entraCome(app, shell, 'a');
  await expect(await primoTastoDestro(page)).toHaveCount(1);
});

test('codice riscattato dalla pagina Red Team: la scheda aperta prima ha la voce al primo tasto destro', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(60_000);
  await prepara(app);
  await entraCome(app, shell, 'a');
  const page = await sito(openTab, testServer);
  await expect.poll(() => chiamate.includes('/redteamState')).toBe(true);
  await expect(await primoTastoDestro(page)).toHaveCount(0);
  await page.keyboard.press('Escape');

  const rt = await openTab(RT_URL);
  await expect(rt.locator('#redeemForm')).toBeVisible();
  await rt.fill('#redeemCode', 'ABCD-EFGH');
  if (await rt.locator('#redeemHandle').count()) await rt.fill('#redeemHandle', 'io');
  await rt.locator('#redeemBtn').click();
  await expect.poll(() => chiamate.filter((u) => u === '/redteamRedeem').length).toBe(1);
  await rt.waitForTimeout(500);
  await expect(await primoTastoDestro(page)).toHaveCount(1);
});

test('uscita, tasto destro in un riquadro incorporato della scheda già aperta: niente voce', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(60_000);
  verificati.add(CON_CODICE);
  await prepara(app);
  await entraCome(app, shell, 'a');
  const dentro = testServer.html('<!doctype html><html><body style="height:300px"><h1 id="t">dentro</h1></body></html>');
  const page = await sito(openTab, testServer, `<!doctype html><html><body><h1 id="t">fuori</h1><iframe id="f" src="${dentro}" style="width:600px;height:300px"></iframe></body></html>`);
  const riquadro = page.frameLocator('#f').locator('#t');
  await expect(riquadro).toBeVisible();
  await expect.poll(() => chiamate.includes('/redteamState')).toBe(true);
  await page.waitForTimeout(500);
  const fr = page.frameLocator('#f');
  await expect(await primoTastoDestro(page, riquadro, 300, fr)).toHaveCount(1);
  await page.keyboard.press('Escape');

  expect((await shell.evaluate(() => window.filoShell.auth.signOut())).ok).toBe(true);
  await expect(await primoTastoDestro(page, riquadro, 300, fr)).toHaveCount(0);
});

test('uscita e tasto destro subito dopo, senza pausa: niente voce', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(60_000);
  verificati.add(CON_CODICE);
  await prepara(app);
  await entraCome(app, shell, 'a');
  const page = await sito(openTab, testServer);
  await expect.poll(() => chiamate.includes('/redteamState')).toBe(true);
  await expect(await primoTastoDestro(page)).toHaveCount(1);
  await page.keyboard.press('Escape');

  expect((await shell.evaluate(() => window.filoShell.auth.signOut())).ok).toBe(true);
  await expect(await primoTastoDestro(page, page.locator('#t'), 0)).toHaveCount(0);
});
