// Verifica #1805 giro 1 (#758.2): i cookie con scadenza dei riquadri non sopravvivono a uno spegnimento brusco; un
// sito fidato scritto col sottodominio protegge tutto il suo sito.
import { test, expect } from '../../fixtures/electron.mjs';
import { _electron as electron } from '@playwright/test';
import { createServer } from 'node:http';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { lancio, OPZIONI_FIXTURE } from '../../helpers/appCondivisa.mjs';
import { cartellaTemporanea, togliCartella } from '../../helpers/percorsi.mjs';
import { primaFinestra } from '../../helpers/primaFinestra.mjs';
import { chiudiApp, argomentiScala } from '../../fixtures/electron.mjs';

const OPZ = { ...OPZIONI_FIXTURE, hostInPiu: ['sito-a.test'] };
// Come la fixture: scala dell'owner in testa e servizi chiusi.
function avvia(userData) {
  const c = lancio(userData, OPZ);
  return electron.launch({ ...c, args: [...argomentiScala, ...c.args.slice(argomentiScala.length)], env: { ...c.env, NODE_ENV: 'test' } });
}

test('spegnimento brusco: al riavvio il cookie con scadenza messo dallo script di un riquadro non c\'è più', async () => {
  test.setTimeout(180_000);
  const srv = createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    const port = srv.address().port;
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    if (u.pathname === '/r') {
      res.end(`<!doctype html><script>document.cookie = 'rq=1; SameSite=None; Secure; Partitioned; Max-Age=3600';
        parent.postMessage({ c: document.cookie || '-' }, '*');</script>`);
      return;
    }
    res.end(`<!doctype html><title>A</title><script>window.__c = null;
      addEventListener('message', (e) => { window.__c = e.data.c; });</script>
      <iframe src="http://localhost:${port}/r"></iframe><p id="ok">ok</p>`);
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const port = srv.address().port;
  const userData = cartellaTemporanea('filo-verifica-1805-');
  try {
    const cookieRq = (app) => app.evaluate(async ({ session }) => (await session.defaultSession.cookies.get({ name: 'rq' }))
      .map((c) => ({ dominio: c.domain, sessione: !!c.session })));

    let app = await electron.launch(lancio(userData, OPZ));
    const shell = await primaFinestra(app);
    await shell.waitForLoadState('domcontentloaded');
    await shell.evaluate((u) => window.filoShell.tabs.open(u), `http://sito-a.test:${port}/a`);
    // Il cookie è arrivato col suo scadenza, e Filo l'ha segnato da togliere su disco.
    await expect.poll(() => cookieRq(app), { timeout: 15_000 }).toEqual([{ dominio: 'localhost', sessione: false }]);
    const file = join(userData, 'cookie-riquadri-da-togliere.json');
    await expect.poll(() => existsSync(file) && readFileSync(file, 'utf8').includes('localhost'), { timeout: 15_000 }).toBe(true);
    await app.evaluate(async ({ session }) => { await session.defaultSession.cookies.flushStore(); });
    // Chiusura senza uscita normale: il processo muore di colpo.
    app.process().kill('SIGKILL');
    await new Promise((r) => app.process().once('exit', r)).catch(() => {});

    app = await electron.launch(lancio(userData, OPZ));
    try {
      await primaFinestra(app);
      await app.evaluate(async () => { const CI = globalThis.__filoCookieIncorporati; if (CI && CI.ripreso) await CI.ripreso(); });
      await expect.poll(() => cookieRq(app), { timeout: 15_000 }).toEqual([]);
    } finally { await chiudiApp(app); }
  } finally {
    try { srv.closeAllConnections?.(); } catch (_) {}
    await new Promise((r) => srv.close(r));
    try { togliCartella(userData); } catch (_) {}
  }
});

test('un fidato scritto col sottodominio vale per tutto il suo sito, in Automatico come in Privacy massima', async ({ app, shell }) => {
  const r = await app.evaluate(() => {
    const C = globalThis.__filoCookies;
    const voci = ['mail.google.com', 'web.whatsapp.com', 'outlook.live.com', 'https://www.Corriere.it/notizie/oggi?x=1', '  Mail.Yahoo.co.uk  '];
    const siti = C.getTrustedSites({ security: { cookies: { trustedSites: voci } } });
    const part = (u) => C.partitionForTab(u, { mode: 'privacy', incognito: false, trusted: siti }).partition;
    return {
      siti,
      whatsapp: part('https://www.whatsapp.com/'),
      live: part('https://login.live.com/'),
      corriere: part('https://corriere.it/'),
    };
  });
  expect(r.siti).toEqual(expect.arrayContaining(['google.com', 'whatsapp.com', 'live.com', 'corriere.it', 'yahoo.co.uk']));
  expect(r.whatsapp).toMatch(/^persist:/);
  expect(r.live).toMatch(/^persist:/);
  expect(r.corriere).toMatch(/^persist:/);
  // In Automatico i riquadri del sito fidato tengono i loro cookie.
  const prima = await app.evaluate(() => globalThis.__filoCookieIncorporati.declassaQui('whatsapp.com', 'sito-a.test'));
  expect(prima, 'senza fidati i riquadri di whatsapp.com si declassano').toBe(true);
  await shell.evaluate(() => window.filoShell.message({ type: 'update_settings', settings: { security: { cookies: { mode: 'default', trustedSites: ['web.whatsapp.com'] } } } }));
  await expect.poll(() => app.evaluate(() => globalThis.__filoCookieIncorporati.declassaQui('whatsapp.com', 'sito-a.test')), { timeout: 5000 }).toBe(false);
});
