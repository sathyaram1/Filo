// #1725.1 giro 1: la finestrella che si chiude da sola passando l'esito alla pagina (come «Accedi con Google» dei
// siti fatti con Firebase o col pulsante di Google): la pagina scambia il token col suo server e si aggiorna da sé.
import { test, expect } from '../../fixtures/electron.mjs';
import { createServer } from 'node:http';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function sito({ scambioMs }) {
  const sessioni = new Set();
  const visite = new Map();
  const server = createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    visite.set(u.pathname, (visite.get(u.pathname) || 0) + 1);
    const sid = ((req.headers.cookie || '').match(/(?:^|;\s*)sid=([^;]+)/) || [])[1];
    const dentro = !!sid && sessioni.has(sid);
    const html = (corpo) => { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); res.end(corpo); };
    if (u.pathname === '/app') {
      const porta = server.address().port;
      html(`<!doctype html><title>App</title><body style="padding:30px">
        <div id="stato">${dentro ? '<h1 id="dentro">Ciao Sara</h1>' : ''}</div>
        <button id="google" onclick="window.open('http://localhost:${porta}/oauth/authorize?client_id=x&response_mode=web_message', 'accesso', 'width=420,height=420')">Accedi con Google</button>
        <script>
          addEventListener('message', async (e) => {
            if (!e.data || e.data.tipo !== 'credenziale') return;
            const r = await fetch('/scambia?t=' + encodeURIComponent(e.data.token), { method: 'POST' });
            if (r.ok) document.getElementById('stato').innerHTML = '<h1 id="dentro">Ciao Sara</h1>';
          });
        </script></body>`);
      return;
    }
    // La pagina del fornitore: scelto l'account, passa la credenziale alla pagina e si chiude da sola.
    if (u.pathname === '/oauth/authorize') {
      html(`<!doctype html><title>Scegli un account</title><p>Account</p><script>
        setTimeout(() => { window.opener.postMessage({ tipo: 'credenziale', token: 'tok-' + Date.now() }, '*'); window.close(); }, 400);
      </script>`);
      return;
    }
    // Il server del sito verifica la credenziale e apre la sessione: su una rete lenta ci mette un po'.
    if (u.pathname === '/scambia') {
      setTimeout(() => {
        const nuovo = Math.random().toString(36).slice(2);
        sessioni.add(nuovo);
        res.writeHead(200, { 'Content-Type': 'text/plain', 'Set-Cookie': `sid=${nuovo}; Max-Age=86400; Path=/; HttpOnly` });
        res.end('ok');
      }, scambioMs);
      return;
    }
    html('<!doctype html><title>Altro</title>');
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  return {
    a: `http://127.0.0.1:${port}`,
    visite: (p) => visite.get(p) || 0,
    chiudi: () => new Promise((r) => { try { server.closeAllConnections?.(); } catch (_) {} server.close(r); }),
  };
}

async function pagina(app, prefisso, timeout = 15_000) {
  const scade = Date.now() + timeout;
  while (Date.now() < scade) {
    const p = app.windows().find((w) => { try { return w.url().startsWith(prefisso); } catch (_) { return false; } });
    if (p) {
      try { await p.waitForFunction(() => document.documentElement.dataset.filoReady === '1', null, { timeout: 4000 }); return p; } catch (_) {}
    }
    await sleep(100);
  }
  throw new Error(`nessuna scheda su ${prefisso}`);
}

const finestrellaSu = (app, parte) => app.windows().some((x) => { try { return x.url().includes(parte); } catch (_) { return false; } });

test('r1 la pagina che scambia da sé la credenziale col suo server non viene ricaricata a metà, e alla fine sei dentro', async ({ app, shell }) => {
  test.setTimeout(90_000);
  const s = await sito({ scambioMs: 3000 });
  try {
    await shell.evaluate((u) => window.filoShell.tabs.open(u), `${s.a}/app`);
    const page = await pagina(app, `${s.a}/app`);
    await expect(page.locator('#dentro')).toHaveCount(0);
    await page.evaluate(() => { window.__filoSegno = 1; });
    const visite = s.visite('/app');
    await page.locator('#google').click();
    await expect.poll(() => finestrellaSu(app, '/oauth/authorize'), { timeout: 10_000 }).toBe(true);
    await expect.poll(() => finestrellaSu(app, '/oauth/authorize'), { timeout: 10_000 }).toBe(false);
    await sleep(6000);
    const dopo = await pagina(app, `${s.a}/app`);
    await expect(dopo.locator('#dentro')).toBeVisible();
    expect(s.visite('/app')).toBe(visite);
    expect(await dopo.evaluate(() => window.__filoSegno === 1)).toBe(true);
  } finally {
    await s.chiudi();
  }
});
