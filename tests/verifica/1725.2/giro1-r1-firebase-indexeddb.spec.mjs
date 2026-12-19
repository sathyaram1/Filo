// Verifica #1725.2 giro 1, rilievo 1: Privacy massima, accesso col pulsante del fornitore che passa l'esito alla pagina
// e si chiude da sé; la pagina tiene l'accesso nel suo database (IndexedDB, come Firebase di serie), senza cookie.
// Atteso: niente ricarica e la proposta «Hai fatto l'accesso», come per l'accesso tenuto nella memoria semplice.

import { test, expect } from '../../fixtures/electron.mjs';
import { createServer } from 'node:http';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function sito() {
  const server = createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    if (u.pathname === '/oauth/gis') {
      res.end(`<!doctype html><title>Scegli un account</title><p>Account</p><script>setTimeout(() => {
        try { window.opener.postMessage({ gis: 'idb' }, ${JSON.stringify(u.searchParams.get('torna'))}); } catch (_) {}
        window.close(); }, 400);</script>`);
      return;
    }
    res.end(`<!doctype html><html><head><title>App</title></head><body style="padding:30px">
      <button id="gis" onclick="window.open('http://localhost:' + location.port + '/oauth/gis?torna=' + encodeURIComponent(location.origin), 'accesso', 'width=420,height=420')">Accedi con un clic</button>
      <script>
        const entra = () => { if (!document.getElementById('dentro')) document.body.insertAdjacentHTML('afterbegin', '<h1 id="dentro">Ciao Sara</h1>'); };
        addEventListener('message', (e) => {
          if (!e.data || e.data.gis !== 'idb') return;
          const r = indexedDB.open('firebaseLocalStorageDb', 1);
          r.onupgradeneeded = () => r.result.createObjectStore('firebaseLocalStorage', { keyPath: 'fbase_key' });
          r.onsuccess = () => {
            const tx = r.result.transaction('firebaseLocalStorage', 'readwrite');
            tx.objectStore('firebaseLocalStorage').put({ fbase_key: 'firebase:authUser:prova:[DEFAULT]', value: { uid: 'sara' } });
            tx.oncomplete = entra;
          };
        });
      </script></body></html>`);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return { a: `http://127.0.0.1:${server.address().port}`, chiudi: () => new Promise((r) => { try { server.closeAllConnections?.(); } catch (_) {} server.close(r); }) };
}

async function pagina(app, prefisso) {
  const scade = Date.now() + 15_000;
  while (Date.now() < scade) {
    const p = app.windows().find((w) => { try { return w.url().startsWith(prefisso); } catch (_) { return false; } });
    if (p) {
      try { await p.waitForFunction(() => document.documentElement.dataset.filoReady === '1', null, { timeout: 4000 }); return p; } catch (_) {}
    }
    await sleep(100);
  }
  throw new Error(`nessuna scheda su ${prefisso}`);
}

const finestrellaSu = (app) => app.windows().some((x) => { try { return x.url().includes('/oauth/'); } catch (_) { return false; } });

test('r1 Privacy massima, accesso tenuto nel database della pagina come Firebase: niente ricarica e arriva la proposta', async ({ app, shell, avvisi }) => {
  test.setTimeout(90_000);
  const s = await sito();
  try {
    await app.evaluate(async () => {
      await globalThis.__filoHandlers.applySettingsUpdate({ security: { cookies: { mode: 'privacy' } } });
    });
    await shell.evaluate((u) => window.filoShell.tabs.open(u), `${s.a}/app`);
    const page = await pagina(app, `${s.a}/app`);
    await page.evaluate(() => { window.__filoSegno = 1; });
    await page.locator('#gis').click();
    await expect.poll(() => finestrellaSu(app), { timeout: 10_000 }).toBe(true);
    await expect.poll(() => finestrellaSu(app), { timeout: 10_000 }).toBe(false);
    await expect(page.locator('#dentro')).toBeVisible({ timeout: 10_000 });
    const vista = await avvisi();
    await expect(vista.locator('.shell-notif.show', { hasText: 'Hai fatto l\'accesso a 127.0.0.1' })).toBeVisible({ timeout: 15_000 });
    expect(await page.evaluate(() => window.__filoSegno === 1)).toBe(true);
  } finally {
    await s.chiudi();
  }
});
