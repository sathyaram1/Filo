// #3413: la Gestione con 6.000 feedback veri di dimensione. Misura apertura, disegno della lista, blocchi del main e
// scorrimento, e tiene i tetti chiesti. Una prova sola su due avvii: il secondo riparte dalle copie su disco.
// La riga «[misura #3413]» è la tabella prima/dopo.

import { test, expect } from '@playwright/test';
import { electron } from './helpers/electronAlTurno.mjs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { mkdirSync } from 'node:fs';
import { chiudiApp, aspettaFinestraDelleSchede, argomentiScala } from './fixtures/electron.mjs';
import { primaFinestra } from './helpers/primaFinestra.mjs';
import { cartellaTemporanea, togliCartella } from './helpers/percorsi.mjs';
import { gestioneGrande, fingiGrande, azzeraBattito, fermoMax, parolaInFondo } from './helpers/gestioneGrande.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const N = 6000;

async function avvia(userData, dati) {
  const app = await electron.launch({
    args: [...argomentiScala, '.'], cwd: ROOT,
    env: { ...process.env, FILO_USER_DATA: userData, FILO_TEST_ACCOLTO: '1', NODE_ENV: 'test' },
  });
  await aspettaFinestraDelleSchede(app);
  if (process.env.SEI_DEBUG) { app.process().stderr.on('data', (d) => console.log('ERR', String(d).slice(0, 1500))); app.process().stdout.on('data', (d) => console.log('OUT', String(d).slice(0, 1500))); app.process().on('exit', (c, s) => console.log('EXIT', c, s)); }
  await fingiGrande(app, dati);
  return app;
}

// Dal comando di aprire la scheda alla prima riga disegnata: è l'attesa che vede l'owner.
async function apri(app) {
  const shell = await primaFinestra(app);
  await azzeraBattito(app);
  const t0 = Date.now();
  await shell.evaluate(() => window.filoShell.tabs.open('filo://manage/manage.html'));
  let page = null;
  await expect.poll(() => { page = app.windows().find((w) => w.url().startsWith('filo://manage')) || null; return !!page; }, { timeout: 0, intervals: [20] }).toBe(true);
  await page.waitForSelector('#mgList .mg-item', { timeout: 240_000 });
  const lista = Date.now() - t0;
  const main = await fermoMax(app);
  await page.evaluate(() => window.__mgTest.whenReady());
  return { page, lista, main };
}

const settle = (page) => page.evaluate(() => new Promise((r) => setTimeout(r, 400)));

// Il compito più lungo della pagina mentre gira `fa`: è quanto lo schermo resta fermo.
async function compitoMax(page, fa) {
  await page.evaluate(() => {
    window.__lunghi = [];
    window.__oss = new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__lunghi.push(e.duration); });
    window.__oss.observe({ type: 'longtask' });
  });
  await fa();
  return page.evaluate(async () => {
    await new Promise((r) => setTimeout(r, 100));
    window.__oss.disconnect();
    return Math.round(Math.max(0, ...window.__lunghi));
  });
}

// Il disegno di una scheda fino all'impaginazione, chiamato due volte: la seconda è senza cambi.
const disegno = (page, tab) => page.evaluate((t) => {
  const una = () => {
    const t0 = performance.now();
    window.__mgTest.setTab(t);
    void document.getElementById('mgList').offsetHeight;
    return Math.round(performance.now() - t0);
  };
  return { prima: una(), dopo: una() };
}, tab);

// Scorre da cima a fondo a passi, un passo per fotogramma, e dice il buco più lungo fra due fotogrammi.
const scorri = (page) => page.evaluate(async () => {
  let el = document.getElementById('mgList');
  while (el && el.scrollHeight <= el.clientHeight + 4) el = el.parentElement;
  const frame = () => new Promise((r) => { let fatto = false; const f = () => { if (!fatto) { fatto = true; r(); } }; requestAnimationFrame(f); setTimeout(f, 1000); });
  let buco = 0;
  let prima = performance.now();
  const passi = 120;
  for (let i = 1; i <= passi; i += 1) {
    el.scrollTop = (el.scrollHeight - el.clientHeight) * (i / passi);
    // eslint-disable-next-line no-await-in-loop
    await frame();
    const ora = performance.now();
    if (i > 1) buco = Math.max(buco, ora - prima);
    prima = ora;
  }
  return { buco: Math.round(buco), alto: el.scrollHeight };
});

test('6.000 feedback: apertura, disegno, giro dal vivo e scorrimento di Risolti dentro i tetti', async () => {
  test.setTimeout(600_000);
  const userData = cartellaTemporanea('filo-seimila-');
  const dati = gestioneGrande(N, join(userData, 'documenti-finti.json'));
  const m = {};
  let app = await avvia(userData, dati);
  try {
    const prima = await apri(app);
    m['prima apertura (ms)'] = prima.lista;
    m['main fermo, prima apertura'] = prima.main;
    await settle(prima.page);
    // Le copie devono essere sul disco prima di chiudere: il secondo avvio parte da lì.
    await app.evaluate(() => globalThis.__filoChiaroGestione.scritto());
    await prima.page.evaluate(() => new Promise((r) => setTimeout(r, 3000)));
    await chiudiApp(app);

    app = await avvia(userData, dati);
    const seconda = await apri(app);
    const { page } = seconda;
    m['apertura dopo riavvio (ms)'] = seconda.lista;
    m['main fermo, dopo riavvio'] = seconda.main;
    expect(await app.evaluate(() => globalThis.__filoChiaroGestione.aperteInTutto()), 'nessuna busta riaperta').toBe(0);

    // La sincronizzazione della bacheca parte due secondi dopo l'apertura, sulle stesse righe.
    await azzeraBattito(app);
    await page.evaluate(() => new Promise((r) => setTimeout(r, 4000)));
    m['main fermo, sincronizzazione bacheca'] = await fermoMax(app);

    await page.evaluate(() => window.__mgTest.setAdmin(true));
    await settle(page);
    for (const [tab, nome] of [['resolved', 'Risolti'], ['archived', 'Archiviati'], ['queue', 'Fila'], ['inbox', 'Ricevuti']]) {
      // eslint-disable-next-line no-await-in-loop
      const d = await disegno(page, tab);
      m[`disegno ${nome}`] = d.prima;
      m[`disegno ${nome}, senza cambi`] = d.dopo;
      // eslint-disable-next-line no-await-in-loop
      await settle(page);
    }

    await page.evaluate(() => window.__mgTest.setTab('resolved'));
    await settle(page);
    let s = null;
    m['compito più lungo, scorrimento'] = await compitoMax(page, async () => { s = await scorri(page); });
    m['buco più lungo, scorrimento'] = s.buco;

    // Un giro dal vivo con cinque righe cambiate altrove.
    const nuovi = [10, 11, 13, 14, 15].map((i) => ({ i, name: dati.cifra(`Riscritto ${i}`) }));
    await app.evaluate((_e, righe) => {
      const ora = new Date().toISOString();
      for (const r of righe) Object.assign(globalThis.__docs.find((d) => d._id === `f${r.i}`), { name: r.name, _updateTime: ora, updatedAt: ora });
    }, nuovi);
    await azzeraBattito(app);
    m['compito più lungo, giro con 5 righe'] = await compitoMax(page, async () => {
      await page.evaluate(() => window.__mgTest.pollNow());
      await expect(page.locator('.mg-item-title', { hasText: 'Riscritto' })).toHaveCount(5, { timeout: 20_000 });
      await app.evaluate(() => globalThis.__filoChiaroGestione.scritto());
      await settle(page);
    });
    m['main fermo, giro con 5 righe'] = await fermoMax(app);

    mkdirSync('tests/.shots', { recursive: true });
    await page.screenshot({ path: 'tests/.shots/manage-seimila-risolti.png' });
    console.log(`[misura #3413] ${JSON.stringify(m, null, 1)}`);
    test.info().annotations.push({ type: 'misura', description: JSON.stringify(m) });

    // Una parola in fondo a un testo lungo si trova ancora, anche senza il modello.
    await page.evaluate(() => document.getElementById('mgSearchToggle').click());
    await page.evaluate((q) => window.__mgTest.runSearch(q), parolaInFondo(1234));
    await expect(page.locator('#mgList .mg-item')).toHaveCount(1, { timeout: 30_000 });
    await expect(page.locator('#mgList .mg-item')).toHaveAttribute('data-id', 'f1234');

    expect(m['compito più lungo, scorrimento'], 'scorrere Risolti non ferma la pagina').toBeLessThan(100);
    expect(m['main fermo, giro con 5 righe'], 'un giro con cinque righe non ferma il main').toBeLessThan(100);
  } finally {
    await chiudiApp(app).catch(() => {});
    togliCartella(userData);
  }
});
