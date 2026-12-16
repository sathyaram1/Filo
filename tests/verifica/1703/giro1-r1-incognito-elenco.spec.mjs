// Verifica #1703 giro 1, rilievo 1 — una scelta fatta in incognito arriva al disco, ma non deve cancellare quello che
// la finestra normale ha aggiunto nel frattempo alla stessa lista.

import { test, expect } from '../../fixtures/electron.mjs';

async function trovaPagina(app, prova, tetto = 15000) {
  const fine = Date.now() + tetto;
  while (Date.now() < fine) {
    const p = app.windows().find((w) => { try { return prova(w.url()); } catch (_) { return false; } });
    if (p) return p;
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error('pagina non trovata');
}

const suDisco = (app) => app.evaluate(async () => (await globalThis.__filoStorage.get('settings')).settings || {});
const azione = (app, a, incognito) => app.evaluate(async (_e, { a: act, incognito: inc }) => {
  const Module = process.getBuiltinModule('module');
  const path = process.getBuiltinModule('path');
  const req = Module.createRequire(path.join(process.cwd(), 'src', 'main', 'main.js'));
  const fai = () => req('./services/handlers').eseguiAzioneFilo(act, { confirmed: true });
  return inc ? globalThis.__filoStorage.runIncognito(fai) : globalThis.__filoStorage.runNormale(fai);
}, { a, incognito });

test('r1 incognito aperto, sito bloccato dalla finestra normale, poi un altro dalla Sicurezza in incognito: restano tutti e due', async ({ app, shell, openTab }) => {
  test.setTimeout(90_000);
  await app.evaluate(async () => globalThis.SN_STORAGE.updateSettings({ security: { siteBlock: { blacklist: ['primo.it'] } } }));
  await shell.evaluate(() => window.filoShell.openIncognito());
  await trovaPagina(app, (u) => u.includes('incognito=1'));
  // Navigando in incognito Filo annota un accesso visto: è una scrittura delle impostazioni nella memoria dell'incognito.
  await app.evaluate(() => globalThis.__filoStorage.runIncognito(() => globalThis.SN_STORAGE.updateSettings({ security: { cookies: { loggedSites: ['visto.it'] } } })));

  // Dalla finestra normale l'utente blocca un sito.
  const normale = await openTab('filo://security/security.html');
  const casellaN = normale.locator('#sec-siteblock-blacklist');
  await expect(casellaN).toBeVisible({ timeout: 10_000 });
  await casellaN.click();
  await normale.keyboard.press('Control+End');
  await normale.keyboard.type('\nnormale.it');
  await expect.poll(async () => (await suDisco(app)).security?.siteBlock?.blacklist || [], { timeout: 6_000 }).toContain('normale.it');

  // Poi dalla Sicurezza della finestra incognito ne blocca un altro.
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w._filoIncognito)._filoTabs.openTab('filo://security/security.html'));
  await expect.poll(() => app.windows().filter((w) => w !== normale && w.url().startsWith('filo://security/')).length, { timeout: 15_000 }).toBe(1);
  const sec = app.windows().find((w) => w !== normale && w.url().startsWith('filo://security/'));
  expect(await sec.evaluate(() => document.documentElement.dataset.incognito || '')).toBe('1');
  const casella = sec.locator('#sec-siteblock-blacklist');
  await expect(casella).toBeVisible({ timeout: 10_000 });
  await casella.click();
  await casella.press('Control+End');
  await casella.pressSequentially('\nincognito.it');
  await expect.poll(async () => (await suDisco(app)).security?.siteBlock?.blacklist || [], { timeout: 6_000 }).toContain('incognito.it');
  expect((await suDisco(app)).security.siteBlock.blacklist).toEqual(expect.arrayContaining(['primo.it', 'normale.it', 'incognito.it']));
});

test('r1 stessa cosa dalla chat: «aggiungi» in incognito non toglie il sito bloccato prima dalla finestra normale', async ({ app, shell }) => {
  test.setTimeout(60_000);
  await app.evaluate(async () => globalThis.SN_STORAGE.updateSettings({ security: { siteBlock: { blacklist: ['primo.it'] } } }));
  await shell.evaluate(() => window.filoShell.openIncognito());
  await trovaPagina(app, (u) => u.includes('incognito=1'));
  await app.evaluate(() => globalThis.__filoStorage.runIncognito(() => globalThis.SN_STORAGE.updateSettings({ security: { cookies: { loggedSites: ['visto.it'] } } })));
  const n = await azione(app, { type: 'IMPOSTA_PREFERENZA', chiave: 'siti_bloccati', valore: 'aggiungi normale.it' }, false);
  expect(n.executed, JSON.stringify(n)).toBe(true);
  const i = await azione(app, { type: 'IMPOSTA_PREFERENZA', chiave: 'siti_bloccati', valore: 'aggiungi incognito.it' }, true);
  expect(i.executed, JSON.stringify(i)).toBe(true);
  expect((await suDisco(app)).security.siteBlock.blacklist).toEqual(expect.arrayContaining(['primo.it', 'normale.it', 'incognito.it']));
});
