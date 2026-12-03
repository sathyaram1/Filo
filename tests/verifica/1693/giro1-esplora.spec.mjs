// Verifica #1693 giro 1: Ctrl+Shift+T dopo un riavvio e dopo una chiusura in blocco, nei passi meno comodi.

import { _electron as electron } from '@playwright/test';
import { rmSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test, expect, argomentiScala, chiudiApp } from '../../fixtures/electron.mjs';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { primaFinestra } from '../../helpers/primaFinestra.mjs';

const RADICE = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

const lancia = (userData) => electron.launch({
  args: [...argomentiScala, '.'],
  cwd: RADICE,
  env: { ...process.env, FILO_USER_DATA: userData, NODE_ENV: 'test', FILO_TEST_ACCOLTO: '1' },
});

const info = (app) => app.evaluate(({ BrowserWindow }) => {
  const t = BrowserWindow.getAllWindows().find((x) => x._filoTabs)._filoTabs;
  const attiva = t.tabs.find((x) => x.id === t.activeId) || null;
  return { urls: t.tabs.map((x) => x.url), activeUrl: attiva ? attiva.url : null };
});

function premi(app, keyCode, modifiers) {
  return app.evaluate(({ BrowserWindow }, { keyCode, modifiers }) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs);
    const t = w._filoTabs.tabs.find((x) => x.id === w._filoTabs.activeId) || w._filoTabs.tabs[0];
    t.view.webContents.sendInputEvent({ type: 'keyDown', keyCode, modifiers });
  }, { keyCode, modifiers });
}
const chiudi = (app) => premi(app, 'W', ['control']);
const riapri = (app) => premi(app, 'T', ['control', 'shift']);

function apriEAspetta(app, url) {
  return app.evaluate(async ({ BrowserWindow }, url) => {
    const tm = BrowserWindow.getAllWindows().find((x) => x._filoTabs)._filoTabs;
    const id = tm.openTab(url);
    const t0 = Date.now();
    while (Date.now() - t0 < 10_000) {
      const tab = tm.tabs.find((t) => t.id === id);
      if (tab && tab.url === url && !tab.loading) break;
      await new Promise((r) => setTimeout(r, 100));
    }
    return id;
  }, url);
}

const quante = async (app, url) => (await info(app)).urls.filter((u) => u === url).length;

async function riavvia(app, userData) {
  await new Promise((r) => setTimeout(r, 1500));
  await chiudiApp(app);
  const nuova = await lancia(userData);
  await primaFinestra(nuova);
  return nuova;
}

test('Ctrl+Shift+T premuto subito dopo la chiusura, poi riavvio: torna A, una sola B', async ({ testServer }) => {
  test.setTimeout(120_000);
  const a = testServer.html('<title>A</title><h1>a</h1>');
  const b = testServer.html('<title>B</title><h1>b</h1>');
  const userData = cartellaTemporanea('filo-v1693-');
  let app;
  try {
    app = await lancia(userData);
    await primaFinestra(app);
    await apriEAspetta(app, a);
    await apriEAspetta(app, b);
    await app.evaluate(({ BrowserWindow }, u) => {
      const tm = BrowserWindow.getAllWindows().find((x) => x._filoTabs)._filoTabs;
      tm.activate(tm.tabs.find((t) => t.url === u).id);
    }, a);
    await chiudi(app);
    await expect.poll(() => quante(app, a), { timeout: 10_000 }).toBe(0);
    await expect.poll(() => (info(app)).then((i) => i.activeUrl), { timeout: 10_000 }).toBe(b);
    // B chiusa e riaperta nello stesso giro, senza aspettare che l'archivio la registri.
    await chiudi(app);
    await riapri(app);
    await expect.poll(() => quante(app, b), { timeout: 10_000 }).toBe(1);
    app = await riavvia(app, userData);
    await expect.poll(() => quante(app, b), { timeout: 30_000 }).toBe(1);
    await riapri(app);
    await expect.poll(() => quante(app, a), { timeout: 10_000 }).toBe(1);
    expect(await quante(app, b)).toBe(1);
  } finally {
    if (app) await chiudiApp(app);
    rmSync(userData, { recursive: true, force: true });
  }
});

test('riaperta dal filo della home e poi riavvio: Ctrl+Shift+T dà quella prima', async ({ testServer }) => {
  test.setTimeout(120_000);
  const a = testServer.html('<title>A</title><h1>a</h1>');
  const b = testServer.html('<title>B</title><h1>b</h1>');
  const userData = cartellaTemporanea('filo-v1693-');
  let app;
  try {
    app = await lancia(userData);
    await primaFinestra(app);
    await apriEAspetta(app, a);
    await chiudi(app);
    await apriEAspetta(app, b);
    await chiudi(app);
    await expect.poll(() => app.evaluate(async (_e, u) =>
      (await globalThis.SN_ARCHIVED_TABS.list()).some((t) => t.url === u), b), { timeout: 8_000 }).toBe(true);
    // Il filo della home riapre B per id, come il clic sulla sua voce.
    await app.evaluate(async ({ BrowserWindow }, u) => {
      const e = (await globalThis.SN_ARCHIVED_TABS.list()).find((t) => t.url === u);
      await BrowserWindow.getAllWindows().find((x) => x._filoTabs)._filoTabs.riapriDallArchivio(e);
    }, b);
    await expect.poll(() => quante(app, b), { timeout: 10_000 }).toBe(1);
    app = await riavvia(app, userData);
    await expect.poll(() => quante(app, b), { timeout: 30_000 }).toBe(1);
    await riapri(app);
    await expect.poll(() => quante(app, a), { timeout: 10_000 }).toBe(1);
    expect(await quante(app, b)).toBe(1);
  } finally {
    if (app) await chiudiApp(app);
    rmSync(userData, { recursive: true, force: true });
  }
});

for (const modo of ['closeAllTabs', 'chiudiSchede con una bloccata in mezzo', 'chiudiSchede con la home in mezzo']) {
  test(`chiusura in blocco (${modo}): tre Ctrl+Shift+T rimettono la fila com'era`, async ({ app, shell, testServer }) => {
    test.setTimeout(90_000);
    await shell.waitForLoadState('domcontentloaded');
    const x = testServer.html('<title>X</title><h1>x</h1>');
    const y = testServer.html('<title>Y</title><h1>y</h1>');
    const z = testServer.html('<title>Z</title><h1>z</h1>');
    await apriEAspetta(app, x);
    if (modo.includes('bloccata')) {
      const l = testServer.html('<title>L</title><h1>l</h1>');
      const id = await apriEAspetta(app, l);
      await app.evaluate(({ BrowserWindow }, id) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.bloccaScheda(id, true), id);
    }
    if (modo.includes('home')) await apriEAspetta(app, 'filo://newtab/?h=1');
    await apriEAspetta(app, y);
    await apriEAspetta(app, z);
    const web = (urls) => urls.filter((u) => [x, y, z].includes(u));
    expect(web((await info(app)).urls)).toEqual([x, y, z]);
    const prima = (await info(app)).urls.filter((u) => !/^filo:\/\/newtab\/$/.test(u));
    await app.evaluate(({ BrowserWindow }, { modo, xyz }) => {
      const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
      if (modo === 'closeAllTabs') tm.closeAllTabs();
      else tm.chiudiSchede(tm.tabs.filter((t) => xyz.includes(t.url)).map((t) => t.id), { via: 'chat' });
    }, { modo, xyz: [x, y, z] });
    await expect.poll(async () => web((await info(app)).urls).length, { timeout: 10_000 }).toBe(0);
    for (let i = 1; i <= 3; i++) {
      await riapri(app);
      await expect.poll(async () => web((await info(app)).urls).length, { timeout: 10_000 }).toBe(i);
    }
    expect(web((await info(app)).urls)).toEqual([x, y, z]);
    if (modo !== 'closeAllTabs') expect((await info(app)).urls.filter((u) => !/^filo:\/\/newtab\/$/.test(u))).toEqual(prima);
  });
}

test('chiusura in blocco, riavvio, tre Ctrl+Shift+T: la fila torna X, Y, Z', async ({ testServer }) => {
  test.setTimeout(120_000);
  const x = testServer.html('<title>X</title><h1>x</h1>');
  const y = testServer.html('<title>Y</title><h1>y</h1>');
  const z = testServer.html('<title>Z</title><h1>z</h1>');
  const userData = cartellaTemporanea('filo-v1693-');
  let app;
  try {
    app = await lancia(userData);
    await primaFinestra(app);
    for (const u of [x, y, z]) await apriEAspetta(app, u);
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.closeAllTabs());
    await expect.poll(() => app.evaluate(async () => (await globalThis.SN_ARCHIVED_TABS.list()).length), { timeout: 8_000 }).toBeGreaterThanOrEqual(3);
    app = await riavvia(app, userData);
    await expect.poll(async () => (await info(app)).activeUrl, { timeout: 30_000 }).toContain('filo://newtab/');
    await new Promise((r) => setTimeout(r, 1500));
    const web = (urls) => urls.filter((u) => [x, y, z].includes(u));
    for (let i = 1; i <= 3; i++) {
      await riapri(app);
      await expect.poll(async () => web((await info(app)).urls).length, { timeout: 10_000 }).toBe(i);
    }
    expect(web((await info(app)).urls)).toEqual([x, y, z]);
  } finally {
    if (app) await chiudiApp(app);
    rmSync(userData, { recursive: true, force: true });
  }
});
