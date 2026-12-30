// #3218.1, giro 1, rilievo 1: nella pagina da browser la frase «rispondi a D-4» sparisce alla prima rilettura.

import { test, expect } from '@playwright/test';
import { electron } from '../../helpers/electronAlTurno.mjs';
import { createServer } from 'node:http';
import { readFileSync, existsSync, rmSync } from 'node:fs';
import { join, resolve, dirname, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { argomentiScala } from '../../helpers/scala.mjs';
import { chiudiApp } from '../../fixtures/electron.mjs';
import { primaFinestra } from '../../helpers/primaFinestra.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const CARTELLA = join(ROOT, 'site', 'approvazioni');
const TIPI = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8' };
const SDK_APP = 'window.firebase = { initializeApp: function () { return {}; } };';
const SDK_AUTH = `(function () {
  var ascolta = [], corrente = null;
  var a = {
    setPersistence: function () { return Promise.resolve(); },
    onAuthStateChanged: function (cb) { ascolta.push(cb); setTimeout(function () { cb(corrente); }, 0); return function () {}; },
    signInWithPopup: function () {
      corrente = { email: 'owner@example.com', getIdToken: function () { return Promise.resolve('t'); } };
      ascolta.forEach(function (cb) { cb(corrente); });
      return Promise.resolve({ user: corrente });
    },
    signOut: function () { return Promise.resolve(); },
  };
  function P() {}
  P.prototype.setCustomParameters = function () {};
  window.firebase.auth = function () { return a; };
  window.firebase.auth.GoogleAuthProvider = P;
  window.firebase.auth.Auth = { Persistence: { NONE: 'none' } };
})();`;

async function siDaBrowser(rispostaSi) {
  const sito = createServer((req, res) => {
    const p = new URL(req.url, 'http://x').pathname;
    if (p.endsWith('firebase-app-compat.js')) { res.writeHead(200, { 'Content-Type': TIPI['.js'] }); res.end(SDK_APP); return; }
    if (p.endsWith('firebase-auth-compat.js')) { res.writeHead(200, { 'Content-Type': TIPI['.js'] }); res.end(SDK_AUTH); return; }
    const file = join(CARTELLA, p.replace(/\/$/, '/index.html'));
    if (!existsSync(file)) { res.writeHead(404); res.end('no'); return; }
    res.writeHead(200, { 'Content-Type': TIPI[extname(file)] || 'application/octet-stream' });
    res.end(readFileSync(file));
  });
  await new Promise((r) => sito.listen(0, '127.0.0.1', r));
  const dati = cartellaTemporanea('filo-browser-nudo-');
  const app = await electron.launch({
    args: [...argomentiScala, join(ROOT, 'tests', 'helpers', 'browserNudo.cjs')],
    env: { ...process.env, NODE_ENV: 'test', BROWSER_NUDO_URL: `http://127.0.0.1:${sito.address().port}/`, BROWSER_NUDO_DATI: dati },
  });
  try {
    const page = await primaFinestra(app);
    const ora = Date.now();
    let pending = [{
      id: 'r1', branch: 'worker/lavoro-server', sha: 'abcdef12'.repeat(5), who: 'secaudit', origin: 'routine', num: '#42', feedbackId: 'fb42',
      blocks: [{ gate: 'guard_the_guards', label: 'Tocca le guardie', items: ['firestore.rules'] }],
      createdAtMs: ora - 60000, expiresAtMs: ora + 86400000, expired: false, used: false, discarded: false, outcome: '',
    }];
    const json = (route, result) => route.fulfill({ status: 200, headers: { 'Access-Control-Allow-Origin': '*' }, contentType: 'application/json', body: JSON.stringify({ result }) });
    await page.route('**/ownerMergeApprovals', (route) => {
      const { op } = JSON.parse(route.request().postData() || '{}').data || {};
      // Come il server vero: una richiesta usata non è più fra quelle in attesa.
      if (op === 'approve') { pending = []; return json(route, rispostaSi); }
      return json(route, { ok: true, ttlMs: 7 * 86400000, pending, failed: [], recent: [], preapproved: [], preapprovedTotal: 0 });
    });
    await page.route('**/ownerSkipSecaudit', (route) => json(route, { ok: true, bocciature: [], oltre: false, illeggibili: 0 }));
    await page.waitForLoadState('domcontentloaded');
    await page.locator('.ap-accedi').click();
    const approva = page.locator('.sn-mac-card[data-request-id="r1"] .sn-mac-btn-go');
    await approva.click();
    await approva.click();
    await expect(page.locator('body')).toContainText('rispondi a D-4', { timeout: 8000 });
    // Chi va a rispondere e torna sulla pagina la fa rileggere.
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await page.waitForTimeout(1500);
    await page.screenshot({ path: 'tests/.shots/3218.1-r1-dopo-il-ritorno.png' }).catch(() => {});
    await expect(page.locator('body'), 'il passo che tocca all’owner resta scritto').toContainText('rispondi a D-4');
  } finally {
    await chiudiApp(app);
    rmSync(dati, { recursive: true, force: true });
    await new Promise((r) => sito.close(r));
  }
}

test('r1: da browser, dopo il sì a un lavoro fermo su una domanda, la frase con la domanda resta anche tornando sulla pagina', async () => {
  await siDaBrowser({ ok: true, result: 'server', esito: 'attesa_domanda', aspetta: ['D-4'] });
});
