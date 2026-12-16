// Verifica #1703 giro 1 — la richiesta coi passi dell'utente: righe incollate in Sicurezza che bloccano davvero i siti,
// la chat che riduce il sito alla forma dell'elenco, Sicurezza aperta che non riaccende i popup spenti dalla chat vera,
// e una scelta in Altro da una finestra incognito che resta.

import { test, expect } from '../../fixtures/electron.mjs';

test.use({ hostInPiu: ['www.bloccato.test', 'sub.adblock.test', 'adblock.test'] });

const impostazioni = async (app) => app.evaluate(async () => globalThis.SN_STORAGE.getSettings());
const azione = (app, a, incognito = false) => app.evaluate(async (_e, { a: act, incognito: inc }) => {
  const Module = process.getBuiltinModule('module');
  const path = process.getBuiltinModule('path');
  const req = Module.createRequire(path.join(process.cwd(), 'src', 'main', 'main.js'));
  const fai = () => req('./services/handlers').eseguiAzioneFilo(act, { confirmed: true });
  return inc ? globalThis.__filoStorage.runIncognito(fai) : globalThis.__filoStorage.runNormale(fai);
}, { a, incognito });

test('righe hosts e adblock incollate in Sicurezza bloccano l\'apertura del sito e dei suoi sottodomini', async ({ app, shell, openTab, testServer }) => {
  await shell.evaluate(() => window.filoShell.message({ type: 'update_settings', settings: { security: { siteBlock: { enabled: true, useAdblockLists: false, blacklist: [] } } } }));
  const sec = await openTab('filo://security/security.html');
  const casella = sec.locator('#sec-siteblock-blacklist');
  await expect(casella).toBeVisible({ timeout: 8_000 });
  await casella.click();
  await app.evaluate(({ clipboard }) => clipboard.writeText('# lista\r\n0.0.0.0 www.bloccato.test\r\n||adblock.test^$third-party\r\n'));
  await sec.keyboard.press('Control+V');
  await casella.blur();
  await expect.poll(async () => (await impostazioni(app)).security.siteBlock.blacklist, { timeout: 6_000 }).toEqual(['bloccato.test', 'adblock.test']);
  await sec.waitForTimeout(500);

  for (const host of ['www.bloccato.test', 'sub.adblock.test']) {
    const meta = testServer.html('<!doctype html><meta charset="utf-8"><h1>META</h1>').replace('127.0.0.1', host);
    const da = await openTab(testServer.html(`<!doctype html><meta charset="utf-8"><a id="go" href="${meta}">vai</a>`));
    await da.waitForSelector('#go', { timeout: 8000 });
    await da.evaluate(() => document.getElementById('go').click());
    await expect(shell.locator('.shell-notif', { hasText: 'Sito bloccato' }).first()).toBeVisible({ timeout: 6000 });
    await da.waitForTimeout(500);
    expect(da.url(), host).not.toContain(host);
    await shell.evaluate(() => document.querySelectorAll('.shell-notif').forEach((n) => n.remove()));
  }
});

test('chat: «togli www.YouTube.com» toglie youtube.com e «aggiungi mail.google.com» ai banner vale per google.com', async ({ app }) => {
  await app.evaluate(async () => globalThis.SN_STORAGE.updateSettings({ security: { siteBlock: { blacklist: ['youtube.com', 'reddit.com'] }, cookies: { bannerSites: [] } } }));
  const t = await azione(app, { type: 'IMPOSTA_PREFERENZA', chiave: 'siti_bloccati', valore: 'togli www.YouTube.com' });
  expect(t.executed, JSON.stringify(t)).toBe(true);
  expect((await impostazioni(app)).security.siteBlock.blacklist).toEqual(['reddit.com']);
  const b = await azione(app, { type: 'IMPOSTA_PREFERENZA', chiave: 'siti_con_banner', valore: 'aggiungi mail.google.com' });
  expect(b.executed, JSON.stringify(b)).toBe(true);
  expect((await impostazioni(app)).security.cookies.bannerSites).toEqual(['google.com']);
});

test('Sicurezza aperta: popup spenti e cookie Automatico chiesti alla chat, poi un sito scritto: restano', async ({ app, openTab }) => {
  await app.evaluate(async () => globalThis.SN_STORAGE.updateSettings({ security: { blockPopups: true, cookies: { mode: 'privacy' } } }));
  const sec = await openTab('filo://security/security.html');
  const casella = sec.locator('#sec-siteblock-blacklist');
  await expect(casella).toBeVisible({ timeout: 8_000 });
  await expect(sec.locator('#sec-block-popups')).toBeChecked();
  await casella.click();
  const p = await azione(app, { type: 'IMPOSTA_PREFERENZA', chiave: 'blocco_popup', valore: 'false' });
  expect(p.executed, JSON.stringify(p)).toBe(true);
  const c = await azione(app, { type: 'IMPOSTA_PREFERENZA', chiave: 'gestione_cookie', valore: 'automatico' });
  expect(c.executed, JSON.stringify(c)).toBe(true);
  await expect(sec.locator('#sec-block-popups')).not.toBeChecked({ timeout: 3_000 });
  await casella.click();
  await sec.keyboard.press('Control+End');
  await sec.keyboard.type('\nesempio.it');
  await expect.poll(async () => (await impostazioni(app)).security.siteBlock.blacklist, { timeout: 6_000 }).toContain('esempio.it');
  await casella.blur();
  await sec.waitForTimeout(1000);
  const s = (await impostazioni(app)).security;
  expect([s.blockPopups, s.cookies.mode]).toEqual([false, 'default']);
});

test('Altro da una finestra incognito: un sito dove Filo è spento resta dopo la chiusura', async ({ app, shell }) => {
  test.setTimeout(60_000);
  await shell.evaluate(() => window.filoShell.openIncognito());
  await expect.poll(() => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().some((w) => w._filoIncognito)), { timeout: 10_000 }).toBe(true);
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w._filoIncognito)._filoTabs.openTab('filo://options/altro.html'));
  await expect.poll(() => app.windows().filter((w) => w.url().startsWith('filo://options/altro')).length, { timeout: 15_000 }).toBe(1);
  const altro = app.windows().find((w) => w.url().startsWith('filo://options/altro'));
  const casella = altro.locator('#blocklist');
  await expect(casella).toBeVisible({ timeout: 8_000 });
  await casella.click();
  await altro.keyboard.press('Control+End');
  await altro.keyboard.type('\nspento.it');
  await casella.blur();
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w._filoIncognito).close());
  await expect.poll(() => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().some((w) => w._filoIncognito)), { timeout: 10_000 }).toBe(false);
  await expect.poll(async () => (await app.evaluate(async () => (await globalThis.__filoStorage.get('settings')).settings || {})).blocklist || [], { timeout: 5_000 }).toContain('spento.it');
});
