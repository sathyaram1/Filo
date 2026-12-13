// Esplorazione della verifica #1982: si cancella prima del verdetto.

import { test, expect, argomentiScala, chiudiApp } from '../../fixtures/electron.mjs';
import { electron } from '../../helpers/electronAlTurno.mjs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { mkdirSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { primaFinestra } from '../../helpers/primaFinestra.mjs';
import { premiNellaBarra, puntatoreCheSegue } from '../../helpers/barra.mjs';
import { disponibili, finestraASchermo, sulloSchermo, clic } from '../../helpers/gestiVeri.mjs';

const APP_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const SHOTS = resolve(APP_ROOT, 'tests', '.shots');

const SITO = `<!doctype html><html><body style="font:16px sans-serif;padding:40px">
  <input id="a" style="width:320px;font-size:18px"> <input id="b" style="width:320px;font-size:18px">
  </body></html>`;

async function modulo(app) {
  await app.evaluate(({ app: a }) => {
    const rq = process.mainModule.require;
    const p = rq('node:path');
    globalThis.__tastiera = rq(p.join(a.getAppPath(), 'src', 'main', 'tastieraSchermo.js'));
  });
}

const statoTastiera = (app) => app.evaluate(({ BrowserWindow }) => {
  const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
  const s = globalThis.__tastiera._perProve.stato(w);
  const k = globalThis.__tastiera._perProve.finestra(w);
  return { ...(s || { aperta: false }), visibile: !!(k && k.isVisible()), bounds: k ? k.getBounds() : null, area: w.getContentBounds() };
});

async function paginaTastiera(app) {
  let p = null;
  await expect.poll(() => { p = app.windows().find((w) => { try { return w.url().startsWith('filo://tastiera/'); } catch (_) { return false; } }) || null; return !!p; },
    { timeout: 15_000 }).toBe(true);
  await p.waitForFunction(() => document.querySelectorAll('.tasto').length > 30, null, { timeout: 10_000 });
  return p;
}

async function tastoSulloSchermo(app, tastiera, k) {
  const r = await tastiera.locator(`.tasto[data-k="${k}"]`).first().boundingBox();
  const b = (await statoTastiera(app)).bounds;
  return { x: Math.round(b.x + r.x + r.width / 2), y: Math.round(b.y + r.y + r.height / 2) };
}

async function premiTasto(app, tastiera, k, ms = 50) {
  if (disponibili()) clic(await tastoSulloSchermo(app, tastiera, k), ms);
  else {
    const t = tastiera.locator(`.tasto[data-k="${k}"]`).first();
    await t.dispatchEvent('pointerdown', { button: 0, pointerId: 1 });
    await new Promise((r) => setTimeout(r, ms));
    await t.dispatchEvent('pointerup', { button: 0, pointerId: 1 });
  }
}

async function fuocoNelCampo(app, scheda, doc, sel) {
  if (disponibili()) { clic(await sulloSchermo(app, scheda, doc, sel)); return; }
  await doc.locator(sel).first().focus();
}

async function schermata(app, nome) {
  if (!disponibili()) return;
  await new Promise((r) => setTimeout(r, 500));
  mkdirSync(SHOTS, { recursive: true });
  try { execFileSync('import', ['-window', 'root', resolve(SHOTS, nome)], { stdio: 'ignore' }); } catch (_) {}
}

test.beforeEach(async ({ app }) => { await modulo(app); });

test('finestrella di accesso: i tasti scrivono nel campo della finestrella', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  const { serviSiti } = await import('../../helpers/reteChiusa.mjs');
  const GOOGLE = 'https://accounts.google.com/o/oauth2/v2/auth?client_id=1&redirect_uri=x';
  await serviSiti(app, { 'accounts.google.com/o/oauth2/v2/auth': '<title>Accedi</title><input id="email" autofocus>' }, { schemi: ['https'] });
  await app.evaluate(() => { globalThis.SN_SAFEBROWSE.setProviders({ gsb: null, rdap: null, ct: null, sandbox: null, llm: null }); });
  const page = await testServer.openReady(openTab, `<button id="b" style="width:220px;height:60px" onclick="window.open('${GOOGLE}','login','width=420,height=520')">Accedi</button><input id="q">`);
  await page.click('#b');
  let pop = null;
  await expect.poll(() => { pop = app.windows().find((w) => { try { return w.url().startsWith('https://accounts.google.com'); } catch (_) { return false; } }) || null; return !!pop; }, { timeout: 10_000 }).toBe(true);
  await pop.waitForSelector('#email');
  await pop.locator('#email').focus();
  const info = await app.evaluate(({ BrowserWindow, webContents }) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
    const p = BrowserWindow.getAllWindows().find((x) => /accounts\.google/.test(x.webContents.getURL()));
    const f = webContents.getFocusedWebContents();
    return { figlia: p.getParentWindow() === w, fuoco: f ? f.getURL() : null };
  });
  console.log('POPUP', JSON.stringify(info));
  await app.evaluate(async ({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
    await globalThis.__tastiera.comanda(w, { aperta: true });
  });
  const tastiera = await paginaTastiera(app);
  for (const k of ['c', 'i', 'a', 'o']) {
    const t = tastiera.locator(`.tasto[data-k="${k}"]`).first();
    await t.dispatchEvent('pointerdown', { button: 0, pointerId: 1 });
    await t.dispatchEvent('pointerup', { button: 0, pointerId: 1 });
  }
  await new Promise((r) => setTimeout(r, 800));
  console.log('VALORI', await pop.locator('#email').inputValue(), '|', await page.locator('#q').inputValue());
  await expect.poll(() => pop.locator('#email').inputValue()).toBe('ciao');
});

test('editor: la barra apre la tastiera e i tasti scrivono nel foglio', async ({ app, openTab }) => {
  test.setTimeout(120_000);
  const ed = await openTab('filo://editor/editor.html');
  await ed.waitForSelector('#doc', { timeout: 15_000 });
  await puntatoreCheSegue(app);
  if (disponibili()) await finestraASchermo(app);
  await fuocoNelCampo(app, ed, ed, '#doc');
  await app.evaluate(({ BrowserWindow }) => {
    const cb = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito).getContentBounds();
    globalThis.__puntoFinto = { x: cb.x + 30, y: cb.y + 200 };
  });
  await premiNellaBarra(app, 'tastiera');
  const tastiera = await paginaTastiera(app);
  await expect.poll(async () => (await statoTastiera(app)).visibile).toBe(true);
  for (const k of ['Shift', 'e', 'è', 'Spazio', 'x', 'Backspace', 'o']) await premiTasto(app, tastiera, k);
  await expect.poll(() => ed.evaluate(() => document.querySelector('#doc').innerText.trim())).toBe('Eè o');
  await schermata(app, 'v1982-editor.png');
});

test('home: la barra apre la tastiera e i tasti scrivono nella chat', async ({ app, openTab }) => {
  test.setTimeout(120_000);
  const home = await openTab('filo://newtab/');
  await home.waitForSelector('#input', { timeout: 15_000 });
  await puntatoreCheSegue(app);
  if (disponibili()) await finestraASchermo(app);
  await fuocoNelCampo(app, home, home, '#input');
  await app.evaluate(({ BrowserWindow }) => {
    const cb = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito).getContentBounds();
    globalThis.__puntoFinto = { x: cb.x + 30, y: cb.y + 200 };
  });
  await premiNellaBarra(app, 'tastiera');
  const tastiera = await paginaTastiera(app);
  await expect.poll(async () => (await statoTastiera(app)).visibile).toBe(true);
  for (const k of ['c', 'i', 'a', 'o']) await premiTasto(app, tastiera, k);
  await expect.poll(() => home.locator('#input').inputValue()).toBe('ciao');
  await schermata(app, 'v1982-home.png');
});

test('sito: Tab passa al campo dopo, frecce, scrittura veloce', async ({ app, openTab, testServer }) => {
  test.setTimeout(120_000);
  const page = await testServer.openReady(openTab, SITO);
  if (disponibili()) await finestraASchermo(app);
  await fuocoNelCampo(app, page, page, '#a');
  await app.evaluate(async ({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
    await globalThis.__tastiera.comanda(w, { aperta: true });
  });
  const tastiera = await paginaTastiera(app);
  await expect.poll(async () => (await statoTastiera(app)).visibile).toBe(true);
  for (const k of ['a', 'b', 'Left', 'x']) await premiTasto(app, tastiera, k);
  await expect.poll(() => page.locator('#a').inputValue()).toBe('axb');
  await premiTasto(app, tastiera, 'Tab');
  for (const k of 'qwertyuiopasdfghjkl') await premiTasto(app, tastiera, k, 5);
  await expect.poll(() => page.locator('#b').inputValue()).toBe('qwertyuiopasdfghjkl');
  await schermata(app, 'v1982-sito.png');
  // A schermo intero resta a schermo e dentro la finestra.
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito).setFullScreen(true));
  await new Promise((r) => setTimeout(r, 1500));
  const st = await statoTastiera(app);
  expect(st.visibile).toBe(true);
  expect(st.bounds.y + st.bounds.height).toBeLessThanOrEqual(st.area.y + st.area.height);
  await schermata(app, 'v1982-pieno.png');
});

test('sistema in inglese: la tastiera di serie è inglese', async () => {
  test.setTimeout(90_000);
  const userData = cartellaTemporanea('filo-tastiera-en-');
  const app = await electron.launch({ args: [...argomentiScala, '--lang=en-US', '.'], cwd: APP_ROOT, env: { ...process.env, FILO_USER_DATA: userData, NODE_ENV: 'test', LANG: 'en_US.UTF-8', LANGUAGE: 'en_US' } });
  try {
    const shell = await primaFinestra(app);
    await shell.waitForLoadState('domcontentloaded');
    await expect.poll(() => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().some((w) => w._filoTabs))).toBe(true);
    await modulo(app);
    const loc = await app.evaluate(({ app: a }) => [a.getLocale(), a.getPreferredSystemLanguages(), globalThis.SN_I18N && globalThis.SN_I18N.LINGUA]);
    console.log('locale', JSON.stringify(loc));
    await app.evaluate(async ({ BrowserWindow }) => {
      const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
      await globalThis.__tastiera.comanda(w, { aperta: true });
    });
    const tastiera = await paginaTastiera(app);
    await expect(tastiera.locator('.tasto[data-k="à"]')).toHaveCount(0);
  } finally {
    await chiudiApp(app);
    try { rmSync(userData, { recursive: true, force: true }); } catch (_) {}
  }
});
