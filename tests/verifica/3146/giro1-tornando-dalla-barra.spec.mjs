// Verifica #3146: riscattato il codice, si torna alla scheda già aperta col CLIC VERO sulla barra delle schede
// (non con l'IPC della prova): la voce «Invia attacco» c'è al primo tasto destro, anche dentro un riquadro.

import { createServer } from 'node:http';
import { test, expect } from '../../fixtures/electron.mjs';
import { statoDi } from '../../helpers/riquadri.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';

const RT_URL = 'filo://redteam/redteam.html';
const EMAIL = 'utente@prova.test';
let server;
let base = '';
const chiamate = [];
let verificato = false;

const b64 = (s) => Buffer.from(s).toString('base64').replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
const jwt = (uid, extra = {}) => `${b64(JSON.stringify({ alg: 'none' }))}.${b64(JSON.stringify({ user_id: uid, sub: uid, ...extra }))}.firma`;
const json = (res, status, body) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(body)); };

test.beforeAll(async () => {
  server = createServer((req, res) => {
    req.on('data', () => {});
    req.on('end', () => {
      const url = req.url.split('?')[0];
      if (url === '/token') return json(res, 200, { id_token: jwt('utente-1', { email: EMAIL }), refresh_token: 'rt-utente', expires_in: '3600', user_id: 'utente-1' });
      if (url.includes('/databases/(default)/documents/')) {
        const doc = url.split('/databases/(default)/documents/')[1];
        if (doc === 'config/redteam') return json(res, 200, { name: doc, fields: { openToAll: { booleanValue: true } } });
        return json(res, 200, { name: doc, fields: {} });
      }
      if (url.startsWith('/redteam')) {
        chiamate.push(url);
        if (url === '/redteamState') return json(res, 200, { result: { verified: verificato, handle: verificato ? 'io' : undefined } });
        if (url === '/redteamRedeem') { verificato = true; return json(res, 200, { result: { status: 'ok', handle: 'io' } }); }
        if (url === '/redteamLeaderboard') return json(res, 200, { result: { entries: [] } });
        return json(res, 200, { result: {} });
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

test.beforeEach(() => { chiamate.length = 0; verificato = false; });

async function entra(app) {
  await app.evaluate((_, indirizzo) => {
    if (globalThis.__filoFetchVero) return;
    const vero = globalThis.fetch;
    globalThis.__filoFetchVero = vero;
    globalThis.fetch = (url, init) => vero(String(url).replace(/^https:\/\/firestore\.googleapis\.com/, indirizzo), init);
  }, base);
  return app.evaluate(async ({}, o) => {
    const Module = process.getBuiltinModule('module');
    const path = process.getBuiltinModule('path');
    const req = Module.createRequire(path.join(process.cwd(), 'src', 'main', 'main.js'));
    req('./auth/config').secureTokenEndpoint = o.tokenEndpoint;
    req('./auth/token-store').save({ refreshToken: 'rt-utente', email: o.email, name: 'Prova', picture: '' });
    const ga = req('./auth/google-auth');
    ga.restore();
    await ga.getIdToken();
    return (await req('./services/redteamGate').rileggiOra()).visible;
  }, { tokenEndpoint: process.env.FILO_SECURE_TOKEN_ENDPOINT, email: EMAIL });
}

async function riscatta(openTab) {
  const rt = await openTab(RT_URL);
  await rt.locator('#redeemCode').fill('ABCD-EFGH');
  await rt.locator('#redeemHandle').fill('io');
  await rt.locator('#redeemBtn').click();
  await expect(rt.locator('#statsContent')).toBeVisible();
  return rt;
}

async function clicSullaScheda(shell, page) {
  const url = page.url();
  const id = await shell.evaluate(async (u) => (await window.filoShell.tabs.snapshot()).tabs.find((t) => t.url === u)?.id, url);
  expect(id).toBeTruthy();
  await shell.locator(`.tab[data-id="${id}"]`).click();
  await expect.poll(() => shell.evaluate(async () => (await window.filoShell.tabs.snapshot()).activeId)).toBe(id);
}

test('clic sulla scheda nella barra: la voce c’è al primo tasto destro', async ({ app, shell, openTab, testServer }) => {
  expect(await entra(app)).toBe(true);
  const page = await openTab(testServer.html('<!doctype html><html><body><h1 id="t">pagina</h1></body></html>'));
  await page.waitForFunction(() => document.documentElement.dataset.filoReady === '1', null, { timeout: 8000 });
  await expect.poll(() => chiamate.includes('/redteamState')).toBe(true);
  await riscatta(openTab);

  await clicSullaScheda(shell, page);
  await page.locator('#t').click({ button: 'right' });
  const menu = menuDi(page).locator('.sn-menu').first();
  await expect(menu).toBeVisible();
  await expect(menu.locator('.sn-menu-item', { hasText: 'Invia attacco' })).toHaveCount(1);
  await page.screenshot({ path: 'tests/.shots/verifica-3146-menu.png' }).catch(() => {});
});

test('clic sulla scheda, poi tasto destro dentro un riquadro: «Invia attacco» apre il pannello', async ({ app, shell, openTab, testServer }) => {
  expect(await entra(app)).toBe(true);
  const dentro = testServer.html('<!doctype html><html><body style="margin:0"><h1 id="t" style="height:150px">dentro</h1></body></html>');
  const page = await openTab(testServer.html(`<!doctype html><html><body><h1>fuori</h1><iframe id="f" src="${dentro}" style="width:600px;height:300px"></iframe></body></html>`));
  await page.waitForFunction(() => document.documentElement.dataset.filoReady === '1', null, { timeout: 8000 });
  await expect.poll(() => chiamate.includes('/redteamState')).toBe(true);
  await riscatta(openTab);

  await clicSullaScheda(shell, page);
  const fr = page.frameLocator('#f');
  await fr.locator('#t').click({ button: 'right' });
  const voce = menuDi(fr).voce('Invia attacco');
  await expect(voce).toHaveCount(1);
  await menuDi(fr).scegli(voce);
  await expect.poll(async () => (await statoDi(app, page, '.sn-rt-attack'))?.visibile, { timeout: 5000 }).toBe(true);
});
