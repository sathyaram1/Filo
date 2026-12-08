// Dopo un riavvio, cancellare pagine e schede chiuse toglie ancora dalla cache le copie dei loro siti e di ciò che
// hanno preso da altri indirizzi (#1810.1): la pagina rimasta solo fra le visite, la scheda chiusa, il sito fidato.

import { expect, argomentiScala, chiudiApp } from './fixtures/electron.mjs';
import { _electron as electron, test } from '@playwright/test';
import { createServer } from 'node:http';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFileSync, rmSync } from 'node:fs';
import { cartellaTemporanea } from './helpers/percorsi.mjs';
import { primaFinestra } from './helpers/primaFinestra.mjs';

const APP_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

async function lancia(userData) {
  const app = await electron.launch({
    args: [...argomentiScala, '--host-resolver-rules=MAP sito-pubblico.test 127.0.0.1', '.'],
    cwd: APP_ROOT,
    env: { ...process.env, FILO_USER_DATA: userData, FILO_TEST_ACCOLTO: '1', NODE_ENV: 'test' },
  });
  const shell = await primaFinestra(app);
  await shell.waitForLoadState('domcontentloaded');
  await expect.poll(() => app.evaluate(() => !!globalThis.SN_IL_FILO && !!globalThis.SN_CACHE_SITI), { timeout: 30_000 }).toBe(true);
  return { app, shell };
}

// Esci, come dal menu: l'uscita che chiude Filo per bene.
async function esci(app) {
  const uscita = new Promise((r) => app.process().once('exit', r));
  await app.evaluate(({ app: a }) => { setTimeout(() => a.quit(), 0); }).catch(() => {});
  await Promise.race([uscita, new Promise((r) => setTimeout(r, 20_000))]);
  await chiudiApp(app);
}

async function serverContato() {
  const conti = new Map();
  const server = createServer((req, res) => {
    const p = req.url.split('?')[0];
    conti.set(p, (conti.get(p) || 0) + 1);
    if (p.startsWith('/res')) {
      res.writeHead(200, { 'Content-Type': 'image/svg+xml', 'Cache-Control': 'public, max-age=31536000, immutable' });
      res.end('<svg xmlns="http://www.w3.org/2000/svg" width="4" height="4"/>');
      return;
    }
    if (p.startsWith('/sito')) {
      const porta = String(req.headers.host).split(':')[1];
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(`<!doctype html><title>Sito ${p}</title><img src="http://localhost:${porta}/res${p}-cdn.svg"><img src="/res${p}.svg">`);
      return;
    }
    if (p.startsWith('/altro')) {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end('<!doctype html><title>Altro</title>');
      return;
    }
    res.writeHead(404); res.end();
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const porta = server.address().port;
  return {
    origin: `http://127.0.0.1:${porta}`, pubblico: `http://sito-pubblico.test:${porta}`, altrove: `http://localhost:${porta}`, conti,
    chiudi: async () => { server.closeAllConnections?.(); await new Promise((r) => server.close(r)); },
  };
}

const commessa = (app, url) => app.evaluate(({ webContents }, u) => webContents.getAllWebContents().some((w) => { try { return w.getURL() === u; } catch (_) { return false; } }), url);
const conti = (srv, url) => { const p = new URL(url).pathname; return [srv.conti.get(`/res${p}.svg`) || 0, srv.conti.get(`/res${p}-cdn.svg`) || 0]; };

// La scheda del sito usa il suo barattolo persistente, non la sessione comune né uno effimero: è lì che sta la sua cache.
const nelBarattoloFidato = (app, url) => app.evaluate(({ webContents, session }, u) => {
  const s = webContents.getAllWebContents().find((w) => w.getURL() === u).session;
  return s !== session.defaultSession && s.isPersistent();
}, url);

async function visita(app, shell, srv, url, { chiudi = true, fidato = false } = {}) {
  const p = new URL(url).pathname;
  const t = await shell.evaluate((u) => window.filoShell.tabs.open(u), url);
  await expect.poll(() => commessa(app, url), { timeout: 20_000 }).toBe(true);
  await expect.poll(() => (srv.conti.get(`/res${p}.svg`) || 0) > 0 && (srv.conti.get(`/res${p}-cdn.svg`) || 0) > 0, { timeout: 10_000 }).toBe(true);
  if (fidato) expect(await nelBarattoloFidato(app, url), 'la scheda è nel barattolo del sito fidato').toBe(true);
  await new Promise((r) => setTimeout(r, 800));
  if (chiudi) {
    await shell.evaluate((id) => window.filoShell.tabs.close(id), t.id);
    await new Promise((r) => setTimeout(r, 500));
  }
  return t;
}

async function naviga(app, shell, id, url) {
  await shell.evaluate(({ i, u }) => window.filoShell.tabs.navigate(i, u), { i: id, u: url });
  await expect.poll(() => commessa(app, url), { timeout: 20_000 }).toBe(true);
}

const cancellaTutto = (app) => app.evaluate(async () => globalThis.SN_IL_FILO.cancellaPeriodo(globalThis.SN_FILO_EVENTI.periodo('tutto')));
const fileTerzi = (userData) => { try { return readFileSync(join(userData, 'cache-siti-terzi.json'), 'utf8'); } catch (_) { return ''; } };

test('una pagina rimasta solo fra le visite: dopo un riavvio, cancellando tutta la cronologia va via anche la cache presa altrove', async () => {
  test.setTimeout(180_000);
  const srv = await serverContato();
  const userData = cartellaTemporanea('filo-cache-riavvio-');
  const url = `${srv.origin}/sito-visite`;
  try {
    let { app, shell } = await lancia(userData);
    try {
      // Due schede sul sito, poi tutte e due altrove: nessuna scheda chiusa lo ricorda, solo il filo.
      const a = await visita(app, shell, srv, url, { chiudi: false });
      await naviga(app, shell, a.id, `${srv.altrove}/altro`);
      const b = await visita(app, shell, srv, url, { chiudi: false });
      await naviga(app, shell, b.id, `${srv.altrove}/altro?b`);
      expect(conti(srv, url), 'la seconda volta tutto dalla cache').toEqual([1, 1]);
      expect(await app.evaluate(async (_e, u) => (await globalThis.SN_ARCHIVED_TABS.list()).filter((t) => t.url === u).length, url)).toBe(0);
    } finally { await esci(app); }
    ({ app, shell } = await lancia(userData));
    try {
      expect(await app.evaluate(async (_e, u) => (await globalThis.SN_IL_FILO.pagine({ da: null, a: null })).some((p) => p.url === u), url)).toBe(true);
      await cancellaTutto(app);
      await new Promise((r) => setTimeout(r, 1500));
      expect(fileTerzi(userData), 'il sito cancellato non resta nemmeno nel ricordo sul disco').not.toContain(srv.origin);
      await visita(app, shell, srv, url);
      expect(conti(srv, url), '[sito, altro indirizzo]').toEqual([2, 2]);
    } finally { await esci(app); }
  } finally { await srv.chiudi(); try { rmSync(userData, { recursive: true, force: true }); } catch (_) {} }
});

test('una scheda chiusa: dopo un riavvio, togliendola va via anche la cache presa altrove', async () => {
  test.setTimeout(180_000);
  const srv = await serverContato();
  const userData = cartellaTemporanea('filo-cache-riavvio-');
  const url = `${srv.origin}/sito-schede`;
  try {
    let { app, shell } = await lancia(userData);
    try {
      await visita(app, shell, srv, url);
      await visita(app, shell, srv, url);
      expect(conti(srv, url)).toEqual([1, 1]);
    } finally { await esci(app); }
    ({ app, shell } = await lancia(userData));
    try {
      await app.evaluate(async (_e, u) => {
        const ids = (await globalThis.SN_ARCHIVED_TABS.list()).filter((t) => t.url === u).map((t) => t.id);
        if (!ids.length) throw new Error('nessuna scheda chiusa del sito');
        await globalThis.SN_ARCHIVED_TABS.removeMany(ids);
      }, url);
      await new Promise((r) => setTimeout(r, 1500));
      await visita(app, shell, srv, url);
      expect(conti(srv, url), '[sito, altro indirizzo]').toEqual([2, 2]);
    } finally { await esci(app); }
  } finally { await srv.chiudi(); try { rmSync(userData, { recursive: true, force: true }); } catch (_) {} }
});

// Senza la Privacy ripresa al riavvio la visita di controllo andrebbe nella sessione comune, vuota: verde per sbaglio.
const inPrivacy = (app) => expect.poll(() => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()
  .some((w) => w._filoTabs && w._filoTabs.cookieMode === 'privacy')), { timeout: 10_000 }).toBe(true);

// Primo avvio: il sito diventa fidato in Privacy, due visite chiuse; poi Filo esce, e il barattolo resta solo sul disco.
async function sitoFidatoVisitato(srv, userData, url) {
  const { app, shell } = await lancia(userData);
  try {
    const host = await app.evaluate((_e, u) => globalThis.__filoCookies.registrableOf(u), `${srv.pubblico}/`);
    await shell.evaluate((t) => window.filoShell.message({
      type: 'update_settings', settings: { security: { cookies: { mode: 'privacy', trustedSites: t } } },
    }), [host]);
    await inPrivacy(app);
    const t = await visita(app, shell, srv, url, { chiudi: false });
    // La scheda usa il barattolo del sito, non la sessione comune: è lì che sta la sua cache.
    expect(await app.evaluate(({ webContents, session }, u) => webContents.getAllWebContents()
      .find((w) => w.getURL() === u).session !== session.defaultSession, url)).toBe(true);
    await shell.evaluate((id) => window.filoShell.tabs.close(id), t.id);
    await new Promise((r) => setTimeout(r, 500));
    await visita(app, shell, srv, url);
    expect(conti(srv, url), 'la seconda volta tutto dalla cache').toEqual([1, 1]);
  } finally { await esci(app); }
}

test('un sito fidato in Privacy, senza schede aperte dopo un riavvio: cancellando le sue pagine va via la cache del suo barattolo', async () => {
  test.setTimeout(180_000);
  const srv = await serverContato();
  const userData = cartellaTemporanea('filo-cache-riavvio-');
  const url = `${srv.pubblico}/sito-fidato`;
  try {
    await sitoFidatoVisitato(srv, userData, url);
    const { app, shell } = await lancia(userData);
    try {
      await inPrivacy(app);
      await app.evaluate(async (_e, u) => {
        const visite = (await globalThis.SN_IL_FILO.pagine({ da: null, a: null })).filter((p) => p.url === u);
        if (!visite.length) throw new Error('nessuna visita del sito');
        await globalThis.SN_IL_FILO.cancellaVisite(visite.map((p) => ({ ts: p.ts, sito: new URL(p.url).hostname, url: p.url })));
      }, url);
      await new Promise((r) => setTimeout(r, 1500));
      await visita(app, shell, srv, url);
      expect(conti(srv, url), '[sito, altro indirizzo]').toEqual([2, 2]);
    } finally { await esci(app); }
  } finally { await srv.chiudi(); try { rmSync(userData, { recursive: true, force: true }); } catch (_) {} }
});

test('un sito fidato in Privacy, senza schede aperte dopo un riavvio: «Svuota la cache» toglie anche la sua', async () => {
  test.setTimeout(180_000);
  const srv = await serverContato();
  const userData = cartellaTemporanea('filo-cache-riavvio-');
  const url = `${srv.pubblico}/sito-fidato-svuota`;
  try {
    await sitoFidatoVisitato(srv, userData, url);
    const { app, shell } = await lancia(userData);
    try {
      await inPrivacy(app);
      expect(await app.evaluate(() => globalThis.SN_CACHE_SITI.svuota())).toBe(true);
      await visita(app, shell, srv, url);
      expect(conti(srv, url), '[sito, altro indirizzo]').toEqual([2, 2]);
    } finally { await esci(app); }
  } finally { await srv.chiudi(); try { rmSync(userData, { recursive: true, force: true }); } catch (_) {} }
});
