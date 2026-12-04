// Verifica #1810, giro 2: esplorazione (cache dopo un riavvio, partizioni dei siti fidati, visite in attesa e
// cancellazione, arresto subito dopo l'apertura, scheda chiusa tolta e backup).

import { test, expect, chiudiApp, argomentiScala, aspettaFinestra } from '../../fixtures/electron.mjs';
import { _electron as electron } from '@playwright/test';
import { clickConfirm, confirmText } from '../../helpers/confirm.mjs';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { primaFinestra } from '../../helpers/primaFinestra.mjs';
import { existsSync, rmSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'node:http';

const APP_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

async function lancia(userData) {
  const app = await electron.launch({
    args: [...argomentiScala, '.'],
    cwd: APP_ROOT,
    env: { ...process.env, FILO_USER_DATA: userData, FILO_TEST_ACCOLTO: '1', NODE_ENV: 'test' },
  });
  const shell = await primaFinestra(app);
  await shell.waitForLoadState('domcontentloaded');
  await expect.poll(() => app.evaluate(() => !!globalThis.SN_IL_FILO), { timeout: 30_000 }).toBe(true);
  return { app, shell };
}

async function serverContato() {
  const conti = new Map();
  const appese = new Set();
  const server = createServer((req, res) => {
    const p = req.url.split('?')[0];
    conti.set(p, (conti.get(p) || 0) + 1);
    if (p.startsWith('/res')) {
      res.writeHead(200, { 'Content-Type': 'image/svg+xml', 'Cache-Control': 'public, max-age=31536000, immutable' });
      res.end('<svg xmlns="http://www.w3.org/2000/svg" width="4" height="4"/>');
      return;
    }
    if (p.startsWith('/lenta')) {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.write('<!doctype html><html><head><title>Pagina lenta</title></head><body><p>carica ancora</p>');
      appese.add(res);
      return;
    }
    if (p.startsWith('/sito')) {
      const porta = String(req.headers.host).split(':')[1];
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(`<!doctype html><title>Sito ${p}</title><img src="http://localhost:${porta}/res${p}-cdn.svg"><img src="/res${p}.svg">`);
      return;
    }
    res.writeHead(404); res.end();
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const porta = server.address().port;
  return {
    origin: `http://127.0.0.1:${porta}`, porta, conti,
    chiudi: async () => { for (const r of appese) { try { r.destroy(); } catch (_) {} } server.closeAllConnections?.(); await new Promise((r) => server.close(r)); },
  };
}

const commessa = (app, url) => app.evaluate(({ webContents }, u) => webContents.getAllWebContents().some((w) => { try { return w.getURL() === u; } catch (_) { return false; } }), url);
const conti = (srv, url) => { const p = new URL(url).pathname; return [srv.conti.get(`/res${p}.svg`) || 0, srv.conti.get(`/res${p}-cdn.svg`) || 0]; };

async function visita(app, shell, srv, url, { cdn = true } = {}) {
  const p = new URL(url).pathname;
  const t = await shell.evaluate((u) => window.filoShell.tabs.open(u), url);
  await expect.poll(() => commessa(app, url), { timeout: 20_000 }).toBe(true);
  await expect.poll(() => (srv.conti.get(`/res${p}.svg`) || 0) > 0 && (!cdn || (srv.conti.get(`/res${p}-cdn.svg`) || 0) > 0), { timeout: 10_000 }).toBe(true);
  await new Promise((r) => setTimeout(r, 800));
  await shell.evaluate((id) => window.filoShell.tabs.close(id), t.id);
  await new Promise((r) => setTimeout(r, 500));
}

test('A cache presa da un altro indirizzo, cancellata dopo un riavvio', async () => {
  test.setTimeout(180_000);
  const srv = await serverContato();
  const userData = cartellaTemporanea('filo-1810g2-');
  const url = `${srv.origin}/sito-riavvio`;
  try {
    let { app, shell } = await lancia(userData);
    try {
      await visita(app, shell, srv, url);
      await visita(app, shell, srv, url);
      expect(conti(srv, url)).toEqual([1, 1]);
    } finally { await chiudiApp(app); }
    ({ app, shell } = await lancia(userData));
    try {
      await app.evaluate(async (_e, u) => {
        const ids = (await globalThis.SN_ARCHIVED_TABS.list()).filter((t) => t.url === u).map((t) => t.id);
        await globalThis.SN_ARCHIVED_TABS.removeMany(ids);
      }, url);
      await new Promise((r) => setTimeout(r, 1500));
      await visita(app, shell, srv, url);
      expect(conti(srv, url), '[sito, altro indirizzo]').toEqual([2, 2]);
    } finally { await chiudiApp(app); }
  } finally { await srv.chiudi(); try { rmSync(userData, { recursive: true, force: true }); } catch (_) {} }
});

test('B cache di un sito fidato in modo privacy', async ({ app, shell }) => {
  test.setTimeout(120_000);
  const srv = await serverContato();
  try {
    const host = await app.evaluate((_e, u) => globalThis.__filoCookies.registrableOf(u), `http://sito-pubblico.test:${srv.porta}/`);
    await shell.evaluate((t) => window.filoShell.message({
      type: 'update_settings', settings: { security: { cookies: { mode: 'privacy', trustedSites: t } } },
    }), [host]);
    await expect.poll(() => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()
      .some((w) => w._filoTabs && w._filoTabs.cookieMode === 'privacy')), { timeout: 5000 }).toBe(true);
    const url = `http://sito-pubblico.test:${srv.porta}/sito-fidato`;
    await visita(app, shell, srv, url, { cdn: false });
    await visita(app, shell, srv, url, { cdn: false });
    expect(conti(srv, url)[0]).toBe(1);
    await app.evaluate(async (_e, u) => {
      const ids = (await globalThis.SN_ARCHIVED_TABS.list()).filter((t) => t.url === u).map((t) => t.id);
      await globalThis.SN_ARCHIVED_TABS.removeMany(ids);
    }, url);
    await new Promise((r) => setTimeout(r, 1500));
    await visita(app, shell, srv, url, { cdn: false });
    expect(conti(srv, url)[0], 'la copia del sito fidato è andata').toBe(2);
  } finally { await srv.chiudi(); }
});

test('C visita in attesa poi «cancella tutto», poi Esci: la visita non rientra', async () => {
  test.setTimeout(120_000);
  const srv = await serverContato();
  const userData = cartellaTemporanea('filo-1810g2-');
  const url = `${srv.origin}/lenta-c`;
  try {
    let { app, shell } = await lancia(userData);
    await shell.evaluate((u) => window.filoShell.tabs.open(u), url);
    await expect.poll(() => commessa(app, url), { timeout: 20_000 }).toBe(true);
    await new Promise((r) => setTimeout(r, 1500));
    await app.evaluate(async () => globalThis.SN_IL_FILO.cancellaPeriodo(globalThis.SN_FILO_EVENTI.periodo('tutto')));
    const subito = await app.evaluate(async () => (await globalThis.SN_IL_FILO.pagine({ da: null, a: null })).map((p) => p.url));
    const uscita = new Promise((r) => app.process().once('exit', r));
    await app.evaluate(({ app: a }) => { setTimeout(() => a.quit(), 0); }).catch(() => {});
    await Promise.race([uscita, new Promise((r) => setTimeout(r, 20_000))]);
    await chiudiApp(app);
    ({ app } = await lancia(userData));
    try {
      const dopo = await app.evaluate(async () => (await globalThis.SN_IL_FILO.pagine({ da: null, a: null })).map((p) => p.url));
      expect({ subito, dopo }).toEqual({ subito: [], dopo: [] });
    } finally { await chiudiApp(app); }
  } finally { await srv.chiudi(); try { rmSync(userData, { recursive: true, force: true }); } catch (_) {} }
});

test('D arresto di colpo un secondo dopo l’apertura', async () => {
  test.setTimeout(120_000);
  const srv = await serverContato();
  const userData = cartellaTemporanea('filo-1810g2-');
  const url = `${srv.origin}/lenta-d`;
  try {
    let { app, shell } = await lancia(userData);
    await shell.evaluate((u) => window.filoShell.tabs.open(u), url);
    await expect.poll(() => commessa(app, url), { timeout: 20_000, intervals: [100] }).toBe(true);
    await new Promise((r) => setTimeout(r, 1000));
    const pid = app.process().pid;
    const uscita = new Promise((r) => app.process().once('exit', r));
    try { process.kill(-pid, 'SIGKILL'); } catch (_) { process.kill(pid, 'SIGKILL'); }
    await Promise.race([uscita, new Promise((r) => setTimeout(r, 20_000))]);
    await chiudiApp(app);
    ({ app } = await lancia(userData));
    try {
      expect(await app.evaluate(async () => (await globalThis.SN_IL_FILO.pagine({ da: null, a: null })).map((p) => p.url))).toContain(url);
    } finally { await chiudiApp(app); }
  } finally { await srv.chiudi(); try { rmSync(userData, { recursive: true, force: true }); } catch (_) {} }
});

async function sicurezza(app, shell) {
  await shell.evaluate((u) => window.filoShell.tabs.open(u), 'filo://security/security.html');
  const p = await aspettaFinestra(app, (w) => w.url().startsWith('filo://security/'), 'la pagina Sicurezza non si è aperta');
  await p.waitForLoadState('domcontentloaded');
  await p.waitForFunction(() => !!(window.SN_MSG && window.chrome && chrome.runtime), null, { timeout: 15_000 });
  return p;
}

test('E una scheda chiusa tolta da sola non torna da un backup di prima, dopo un riavvio', async () => {
  test.setTimeout(180_000);
  const srv = await serverContato();
  const userData = cartellaTemporanea('filo-1810g2-');
  const zip = join(userData, 'backup.zip');
  const a = `${srv.origin}/sito-ea`;
  const b = `${srv.origin}/sito-eb`;
  try {
    let { app, shell } = await lancia(userData);
    try {
      await visita(app, shell, srv, a);
      await visita(app, shell, srv, b);
      await app.evaluate(({ dialog }, p) => { dialog.showSaveDialog = async () => ({ canceled: false, filePath: p }); }, zip);
      const sec = await sicurezza(app, shell);
      await sec.locator('#sec-export-btn').click();
      await expect.poll(() => existsSync(zip), { timeout: 15_000 }).toBe(true);
      const id = await app.evaluate(async (_e, u) => (await globalThis.SN_ARCHIVED_TABS.list()).find((t) => t.url === u).id, a);
      const r = await sec.evaluate((id) => chrome.runtime.sendMessage({ type: window.SN_MSG.MSG.DELETE_ARCHIVED_TABS, ids: [id] }), id);
      expect(r.ok).toBe(true);
    } finally { await chiudiApp(app); }
    ({ app, shell } = await lancia(userData));
    try {
      await app.evaluate(({ dialog }, p) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [p] }); }, zip);
      const sec = await sicurezza(app, shell);
      await sec.locator('#sec-import-btn').click();
      await expect.poll(() => confirmText(sec), { timeout: 15_000 }).toBeTruthy();
      await clickConfirm(sec, 'ok');
      await expect(sec.locator('#sec-import-hint')).toHaveText('Dati importati', { timeout: 20_000 });
      await app.evaluate(() => globalThis.SN_IL_FILO.quandoFermo());
      const archivio = await app.evaluate(async () => (await globalThis.SN_ARCHIVED_TABS.list()).map((t) => t.url));
      const pagine = await app.evaluate(async () => (await globalThis.SN_IL_FILO.pagine({ da: null, a: null })).map((p) => p.url));
      expect({ archivioA: archivio.includes(a), pagineA: pagine.includes(a), archivioB: archivio.includes(b) })
        .toEqual({ archivioA: false, pagineA: false, archivioB: true });
    } finally { await chiudiApp(app); }
  } finally { await srv.chiudi(); try { rmSync(userData, { recursive: true, force: true }); } catch (_) {} }
});
