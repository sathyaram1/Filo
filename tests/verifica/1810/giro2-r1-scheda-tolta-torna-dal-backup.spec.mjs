// Verifica #1810, giro 2, rilievo 1: una scheda chiusa tolta da sola (o la sua pagina tolta dal filo) torna, con la
// sua pagina visitata, importando un backup fatto prima di toglierla.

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

async function sito() {
  const server = createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(`<!doctype html><title>Pagina ${req.url}</title><p>ciao`);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return { origin: `http://127.0.0.1:${server.address().port}`, chiudi: async () => { server.closeAllConnections?.(); await new Promise((r) => server.close(r)); } };
}

const commessa = (app, url) => app.evaluate(({ webContents }, u) => webContents.getAllWebContents().some((w) => { try { return w.getURL() === u; } catch (_) { return false; } }), url);
const archivio = (app) => app.evaluate(async () => (await globalThis.SN_ARCHIVED_TABS.list()).map((t) => t.url));
const pagine = (app) => app.evaluate(async () => (await globalThis.SN_IL_FILO.pagine({ da: null, a: null })).map((p) => p.url));

async function visita(app, shell, url) {
  const t = await shell.evaluate((u) => window.filoShell.tabs.open(u), url);
  await expect.poll(() => commessa(app, url), { timeout: 20_000 }).toBe(true);
  await expect.poll(() => pagine(app), { timeout: 20_000 }).toContain(url);
  await shell.evaluate((id) => window.filoShell.tabs.close(id), t.id);
  await expect.poll(() => archivio(app), { timeout: 15_000 }).toContain(url);
}

async function sicurezza(app, shell) {
  await shell.evaluate((u) => window.filoShell.tabs.open(u), 'filo://security/security.html');
  const p = await aspettaFinestra(app, (w) => w.url().startsWith('filo://security/'), 'la pagina Sicurezza non si è aperta');
  await p.waitForLoadState('domcontentloaded');
  await p.waitForFunction(() => !!(window.SN_MSG && window.chrome && chrome.runtime), null, { timeout: 15_000 });
  return p;
}

const TOGLI = {
  'scheda chiusa': async (app, sec, url) => {
    const id = await app.evaluate(async (_e, u) => (await globalThis.SN_ARCHIVED_TABS.list()).find((t) => t.url === u).id, url);
    const r = await sec.evaluate((id) => chrome.runtime.sendMessage({ type: window.SN_MSG.MSG.DELETE_ARCHIVED_TABS, ids: [id] }), id);
    expect(r.ok).toBe(true);
  },
  'pagina tolta dalla home': async (app, sec, url) => {
    const ids = await app.evaluate(async (_e, u) => (await globalThis.SN_IL_FILO.pagine()).filter((p) => p.url === u).map((p) => p.id), url);
    const r = await sec.evaluate((ids) => chrome.runtime.sendMessage({ type: 'filo_coda_togli_pagine', ids }), ids);
    expect(r && r.ok).toBe(true);
  },
};

for (const [come, togli] of Object.entries(TOGLI)) {
  for (const riavvio of [true, false]) {
    test(`r1 ${come} non torna da un backup di prima${riavvio ? ', dopo un riavvio' : ''}`, async () => {
      test.setTimeout(180_000);
      const srv = await sito();
      const userData = cartellaTemporanea('filo-1810g2-');
      const zip = join(userData, 'backup.zip');
      const a = `${srv.origin}/tolta`;
      const b = `${srv.origin}/resta`;
      let app;
      let shell;
      try {
        ({ app, shell } = await lancia(userData));
        await visita(app, shell, a);
        await visita(app, shell, b);
        await app.evaluate(({ dialog }, p) => { dialog.showSaveDialog = async () => ({ canceled: false, filePath: p }); }, zip);
        let sec = await sicurezza(app, shell);
        await sec.locator('#sec-export-btn').click();
        await expect.poll(() => existsSync(zip), { timeout: 15_000 }).toBe(true);
        await togli(app, sec, a);
        await expect.poll(() => archivio(app), { timeout: 10_000 }).not.toContain(a);
        expect(await pagine(app)).not.toContain(a);
        if (riavvio) {
          await chiudiApp(app);
          ({ app, shell } = await lancia(userData));
          sec = await sicurezza(app, shell);
        }
        await app.evaluate(({ dialog }, p) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [p] }); }, zip);
        await sec.locator('#sec-import-btn').click();
        await expect.poll(() => confirmText(sec), { timeout: 15_000 }).toBeTruthy();
        await clickConfirm(sec, 'ok');
        await expect(sec.locator('#sec-import-hint')).toHaveText('Dati importati', { timeout: 20_000 });
        await app.evaluate(() => globalThis.SN_IL_FILO.quandoFermo());
        const arc = await archivio(app);
        const pag = await pagine(app);
        expect({ schedaTolta: arc.includes(a), paginaTolta: pag.includes(a), schedaRimasta: arc.includes(b) })
          .toEqual({ schedaTolta: false, paginaTolta: false, schedaRimasta: true });
      } finally {
        if (app) await chiudiApp(app);
        await srv.chiudi();
        try { rmSync(userData, { recursive: true, force: true }); } catch (_) {}
      }
    });
  }
}
