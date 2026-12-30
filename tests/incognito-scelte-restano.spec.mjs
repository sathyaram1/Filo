// #1275 C (#590.13) — l'incognito non ricorda le visite, non le scelte: un sito bloccato scritto nella pagina Sicurezza
// di una finestra incognito resta dopo la chiusura ed è visibile dalla finestra normale. I dati che Filo raccoglie
// navigando (gli accessi visti) dall'incognito non arrivano al disco.

import { test, expect } from './fixtures/electron.mjs';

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

test('un sito bloccato scritto da Sicurezza in incognito resta dopo la chiusura e si vede dalla finestra normale', async ({ app, shell, openTab }) => {
  test.setTimeout(90_000);
  await shell.evaluate(() => window.filoShell.openIncognito());
  const home = await trovaPagina(app, (u) => u.includes('incognito=1'));
  await home.waitForFunction(() => document.documentElement.dataset.incognito === '1', null, { timeout: 10000 });
  // Un accesso visto navigando in incognito: vive nella sua memoria.
  await app.evaluate(() => globalThis.__filoStorage.runIncognito(() => globalThis.SN_STORAGE.updateSettings({ security: { cookies: { loggedSites: ['segreto.it'] } } })));
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w._filoIncognito)._filoTabs.openTab('filo://security/security.html'));
  const sec = await trovaPagina(app, (u) => u.startsWith('filo://security/'));
  const casella = sec.locator('#sec-siteblock-blacklist');
  await expect(casella).toBeVisible({ timeout: 10_000 });
  await casella.click();
  await sec.keyboard.type('distrazione.it');
  const fidato = sec.locator('#cookie-wl-input');
  await fidato.scrollIntoViewIfNeeded();
  await fidato.click();
  await sec.keyboard.type('fidato.it');
  await sec.keyboard.press('Enter');
  await expect.poll(async () => ((await suDisco(app)).security?.siteBlock?.blacklist) || [], { timeout: 5_000 }).toContain('distrazione.it');
  await expect.poll(async () => ((await suDisco(app)).security?.cookies?.trustedSites) || [], { timeout: 5_000 }).toContain('fidato.it');
  expect((await suDisco(app)).security?.cookies?.loggedSites || []).not.toContain('segreto.it');

  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w._filoIncognito).close());
  await expect.poll(() => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().some((w) => w._filoIncognito)), { timeout: 10000 }).toBe(false);

  const normale = await openTab('filo://security/security.html');
  await expect(normale.locator('#sec-siteblock-blacklist')).toHaveValue(/distrazione\.it/, { timeout: 8_000 });
  await expect(normale.locator('#cookie-wl-list')).toContainText('fidato.it');
  expect((await suDisco(app)).security?.cookies?.loggedSites || []).not.toContain('segreto.it');
});

// La chat è l'altra strada per la stessa scelta: chiesto a Filo da una finestra incognito, il blocco resta.
test('«blocca distrazione.it e facebook» chiesto alla chat in incognito resta dopo la chiusura', async ({ app, shell }) => {
  test.setTimeout(60_000);
  await shell.evaluate(() => window.filoShell.openIncognito());
  await trovaPagina(app, (u) => u.includes('incognito=1'));
  const inIncognito = (action) => app.evaluate(async (_e, a) => {
    const Module = process.getBuiltinModule('module');
    const path = process.getBuiltinModule('path');
    const req = Module.createRequire(path.join(process.cwd(), 'src', 'main', 'main.js'));
    return globalThis.__filoStorage.runIncognito(() => req('./services/handlers').eseguiAzioneFilo(a, { confirmed: true }));
  }, action);
  const r = await inIncognito({ type: 'IMPOSTA_PREFERENZA', chiave: 'siti_bloccati', valore: 'aggiungi distrazione.it, facebook' });
  expect(r.executed, JSON.stringify(r)).toBe(true);
  expect((await suDisco(app)).security?.siteBlock?.blacklist || []).toEqual(expect.arrayContaining(['distrazione.it', 'facebook.com']));
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w._filoIncognito).close());
  await expect.poll(() => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().some((w) => w._filoIncognito)), { timeout: 10000 }).toBe(false);
  expect((await suDisco(app)).security?.siteBlock?.blacklist || []).toEqual(expect.arrayContaining(['distrazione.it', 'facebook.com']));
});

// #1703 r1 — l'incognito che ha già scritto le impostazioni tiene una sua copia: i siti bloccati intanto dalla finestra
// normale devono arrivarci, o la sua scelta seguente riscrive sul disco l'elenco di prima e li cancella.
test('siti bloccati a turno dalla finestra normale e da quella incognito, pagine aperte o chat: restano tutti', async ({ app, shell, openTab }) => {
  test.setTimeout(90_000);
  await app.evaluate(async () => globalThis.SN_STORAGE.updateSettings({ security: { siteBlock: { blacklist: ['primo.it'] } } }));
  await shell.evaluate(() => window.filoShell.openIncognito());
  await trovaPagina(app, (u) => u.includes('incognito=1'));
  const chat = (valore, incognito) => app.evaluate(async (_e, { v, inc }) => {
    const Module = process.getBuiltinModule('module');
    const path = process.getBuiltinModule('path');
    const req = Module.createRequire(path.join(process.cwd(), 'src', 'main', 'main.js'));
    const fai = () => req('./services/handlers').eseguiAzioneFilo({ type: 'IMPOSTA_PREFERENZA', chiave: 'siti_bloccati', valore: v }, { confirmed: true });
    return inc ? globalThis.__filoStorage.runIncognito(fai) : globalThis.__filoStorage.runNormale(fai);
  }, { v: valore, inc: incognito });
  // La prima scelta in incognito gli fa tenere la sua copia delle impostazioni.
  expect((await chat('aggiungi uno.it', true)).executed).toBe(true);
  expect((await chat('aggiungi due.it', false)).executed).toBe(true);
  expect((await chat('aggiungi tre.it', true)).executed).toBe(true);
  expect((await suDisco(app)).security.siteBlock.blacklist).toEqual(['primo.it', 'uno.it', 'due.it', 'tre.it']);

  const normale = await openTab('filo://security/security.html');
  await expect(normale.locator('#sec-siteblock-blacklist')).toHaveValue(/tre\.it/, { timeout: 10_000 });
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w._filoIncognito)._filoTabs.openTab('filo://security/security.html'));
  await expect.poll(() => app.windows().filter((w) => w !== normale && w.url().startsWith('filo://security/')).length, { timeout: 15_000 }).toBe(1);
  const nascosta = app.windows().find((w) => w !== normale && w.url().startsWith('filo://security/'));
  const scrivi = async (pagina, sito) => {
    const casella = pagina.locator('#sec-siteblock-blacklist');
    await expect(casella).toBeVisible({ timeout: 10_000 });
    await casella.click();
    await casella.press('Control+End');
    await casella.pressSequentially(`\n${sito}`);
    await casella.blur();
    await expect.poll(async () => (await suDisco(app)).security?.siteBlock?.blacklist || [], { timeout: 6_000 }).toContain(sito);
  };
  await scrivi(nascosta, 'quattro.it');
  await scrivi(normale, 'cinque.it');
  await scrivi(nascosta, 'sei.it');
  expect((await suDisco(app)).security.siteBlock.blacklist).toEqual(['primo.it', 'uno.it', 'due.it', 'tre.it', 'quattro.it', 'cinque.it', 'sei.it']);
});
