// Esplorazione del giro 1 di #3181.

import { test, expect } from '../../fixtures/electron.mjs';

const tempi = (app) => app.evaluate(async () => {
  const s = await globalThis.SN_CONTATORI_MAIN.letto();
  const out = { gesti: {}, attese: {} };
  for (const ora of Object.values(s.ore || {})) {
    if (!ora || !ora.tempi) continue;
    for (const c of ['gesti', 'attese']) for (const [k, n] of Object.entries(ora.tempi[c] || {})) out[c][k] = (out[c][k] || 0) + n;
  }
  return out;
});
const quante = (mappa, prefisso) => Object.entries(mappa).filter(([k]) => k.startsWith(prefisso)).reduce((a, [, n]) => a + n, 0);
async function trovaPagina(app, prova, timeout = 10_000) {
  const fine = Date.now() + timeout;
  while (Date.now() < fine) {
    const p = app.windows().find((w) => { try { return prova(w.url()); } catch (_) { return false; } });
    if (p) { await p.waitForLoadState('domcontentloaded'); return p; }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('pagina non trovata');
}

test('battute nella home', async ({ app, openTab }) => {
  test.setTimeout(60_000);
  const home = await openTab('filo://newtab/');
  await home.locator('#input').click();
  await new Promise((r) => setTimeout(r, 2500));
  const prima = await tempi(app);
  await home.keyboard.type('una frase lunga quarantadue caratteri esatti');
  await new Promise((r) => setTimeout(r, 3500));
  const dopo = await tempi(app);
  console.log('TASTI home', quante(dopo.gesti, 'newtab.') - quante(prima.gesti, 'newtab.'), JSON.stringify(dopo.gesti));
});

test('incognito pagina interna clic', async ({ app, shell }) => {
  test.setTimeout(60_000);
  await shell.evaluate(() => window.filoShell.openIncognito());
  const incog = await trovaPagina(app, (u) => u.includes('incognito=1'), 15_000);
  await incog.waitForFunction(() => document.documentElement.dataset.incognito === '1', null, { timeout: 10_000 });
  await incog.evaluate(() => window.filoShell.tabs.open('filo://history/'));
  const storie = () => app.windows().filter((w) => { try { return w.url().startsWith('filo://history'); } catch (_) { return false; } });
  await expect.poll(() => storie().length, { timeout: 10_000 }).toBeGreaterThan(0);
  const p = storie()[storie().length - 1];
  await p.waitForLoadState('load');
  await p.locator('body').click({ position: { x: 4, y: 4 } });
  await p.keyboard.press('a');
  await new Promise((r) => setTimeout(r, 3500));
  console.log('INCOGNITO', JSON.stringify(await tempi(app)));
});

test('aperture da shell e da link', async ({ app, shell, openTab }) => {
  test.setTimeout(60_000);
  await shell.evaluate(() => window.filoShell.tabs.open('filo://options/'));
  await new Promise((r) => setTimeout(r, 4000));
  console.log('DOPO IMPOSTAZIONI', JSON.stringify((await tempi(app)).attese));
  const pref = await openTab('filo://preferences/preferences.html');
  await new Promise((r) => setTimeout(r, 3000));
  const a = await tempi(app);
  console.log('DOPO PREF', JSON.stringify(a.attese));
  await pref.evaluate(() => { const l = document.getElementById('contatoriPrivacy'); l.scrollIntoView(); });
  await pref.locator('#contatoriPrivacy').click({ force: true });
  await new Promise((r) => setTimeout(r, 4000));
  console.log('DOPO LINK', JSON.stringify((await tempi(app)).attese));
  console.log('URLS', JSON.stringify(app.windows().map((w) => w.url())));
});
