// Verifica #3212 giro 2, r1 sulla pagina delle approvazioni da browser: dopo un sì che il server rimanda,
// la frase su dove è andato il lavoro si ritrova anche dopo la rilettura dell'elenco.
import { test, expect } from '@playwright/test';
import { electron } from '../../helpers/electronAlTurno.mjs';
import { createServer } from 'node:http';
import { readFileSync, existsSync, rmSync } from 'node:fs';
import { join, resolve, dirname, normalize, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { argomentiScala } from '../../helpers/scala.mjs';
import { chiudiApp } from '../../fixtures/electron.mjs';
import { primaFinestra } from '../../helpers/primaFinestra.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const FIREBASE = JSON.parse(readFileSync(join(ROOT, 'firebase.json'), 'utf8'));
const CARTELLA = join(ROOT, FIREBASE.hosting.public);
const FUNZIONE = 'https://europe-west1-filo-8b9cb.cloudfunctions.net/ownerMergeApprovals';
const FUNZIONE_SALTA = 'https://europe-west1-filo-8b9cb.cloudfunctions.net/ownerSkipSecaudit';
const TIPI = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8' };

const SDK_APP = `window.__finto = { account: 'owner@example.com' };
window.firebase = { initializeApp: function () { return {}; } };`;
const SDK_AUTH = `(function () {
  var ascolta = [], corrente = null;
  var a = {
    setPersistence: function () { return Promise.resolve(); },
    onAuthStateChanged: function (cb) { ascolta.push(cb); setTimeout(function () { cb(corrente); }, 0); return function () {}; },
    signInWithPopup: function () {
      corrente = { email: 'owner@example.com', getIdToken: function () { return Promise.resolve('token-owner@example.com'); } };
      ascolta.forEach(function (cb) { cb(corrente); });
      return Promise.resolve({ user: corrente });
    },
    signOut: function () { corrente = null; return Promise.resolve(); },
  };
  function GoogleAuthProvider() {}
  GoogleAuthProvider.prototype.setCustomParameters = function () {};
  var auth = function () { return a; };
  auth.GoogleAuthProvider = GoogleAuthProvider;
  auth.Auth = { Persistence: { NONE: 'none' } };
  window.firebase.auth = auth;
})();`;

let sito;
test.beforeAll(async () => {
  const server = createServer((req, res) => {
    const url = new URL(req.url, 'http://x');
    if (url.pathname === '/__/firebase/10.12.2/firebase-app-compat.js') { res.writeHead(200, { 'Content-Type': TIPI['.js'] }); res.end(SDK_APP); return; }
    if (url.pathname === '/__/firebase/10.12.2/firebase-auth-compat.js') { res.writeHead(200, { 'Content-Type': TIPI['.js'] }); res.end(SDK_AUTH); return; }
    const file = normalize(join(CARTELLA, url.pathname.replace(/\/$/, '/index.html')));
    if (!file.startsWith(CARTELLA) || !existsSync(file)) { res.writeHead(404); res.end('no'); return; }
    res.writeHead(200, { 'Content-Type': TIPI[extname(file)] || 'application/octet-stream' });
    res.end(readFileSync(file));
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  sito = { server, origin: `http://127.0.0.1:${server.address().port}` };
});
test.afterAll(async () => { await new Promise((r) => sito.server.close(r)); });

test('r1 pagina da browser: dopo un sì rimandato alle routine la frase resta anche dopo «Aggiorna»', async () => {
  const ora = Date.now();
  const req = {
    id: 'r1', branch: 'claude/lavoro-server', sha: 'abcdef1234567890abcdef1234567890abcdef12', who: 'owner@example.com', origin: 'routine', num: '#42', feedbackId: 'fb42',
    blocks: [{ gate: 'guard_the_guards', label: 'Tocca le guardie di sicurezza', items: ['firestore.rules'] }],
    createdAtMs: ora - 180000, expiresAtMs: ora + 6 * 86400000, expired: false, used: false, discarded: false, outcome: '',
  };
  let usata = false;
  const dati = cartellaTemporanea('filo-browser-nudo-');
  const app = await electron.launch({
    args: [...argomentiScala, join(ROOT, 'tests', 'helpers', 'browserNudo.cjs')],
    env: { ...process.env, NODE_ENV: 'test', BROWSER_NUDO_URL: `${sito.origin}/`, BROWSER_NUDO_DATI: dati },
  });
  try {
    const page = await primaFinestra(app);
    await page.route(FUNZIONE, async (route) => {
      const corpo = JSON.parse(route.request().postData() || '{}').data || {};
      // Come il server vero: la richiesta usata non è più fra quelle in attesa.
      const result = corpo.op === 'list'
        ? { ok: true, ttlMs: 7 * 86400000, pending: usata ? [] : [req], failed: [], recent: usata ? [{ ...req, used: true, decidedAtMs: Date.now() }] : [], preapproved: [], preapprovedTotal: 0 }
        : { ok: true, result: 'server', esito: 'rimandato' };
      if (corpo.op === 'approve') usata = true;
      await route.fulfill({ status: 200, headers: { 'Access-Control-Allow-Origin': '*' }, contentType: 'application/json', body: JSON.stringify({ result }) });
    });
    await page.route(FUNZIONE_SALTA, (route) => route.fulfill({ status: 200, headers: { 'Access-Control-Allow-Origin': '*' }, contentType: 'application/json',
      body: JSON.stringify({ result: { ok: true, bocciature: [], oltre: false, illeggibili: 0 } }) }));
    await page.waitForLoadState('domcontentloaded');
    await page.locator('.ap-accedi').click();
    const approva = page.locator('.sn-mac-card[data-request-id="r1"] .sn-mac-btn-go');
    await approva.click();
    await approva.click();
    await expect(page.locator('.sn-mac-card[data-request-id="r1"] .sn-mac-status')).toContainText('il lavoro torna alle routine');
    // La rilettura che la pagina fa da sé ogni minuto, qui chiesta col tasto.
    await page.locator('.ap-aggiorna').click();
    await expect(page.locator('.sn-mac-card[data-request-id="r1"]')).toHaveCount(0);
    await page.screenshot({ path: 'tests/.shots/3212-g2-r1-browser.png' }).catch(() => {});
    await expect(page.locator('body'), 'la frase su dove è andato il lavoro si legge ancora').toContainText('il lavoro torna alle routine');
  } finally {
    await chiudiApp(app);
    rmSync(dati, { recursive: true, force: true });
  }
});
