// #3413: la Gestione con 6.000 feedback veri di dimensione. Misura apertura, disegno della lista, blocchi del main e
// scorrimento, e tiene i tetti chiesti. Una prova sola su due avvii: il secondo riparte dalle copie su disco.
// La riga «[misura #3413]» è la tabella prima/dopo.

import { test, expect } from '@playwright/test';
import { join } from 'node:path';
import { mkdirSync } from 'node:fs';
import { chiudiApp } from './fixtures/electron.mjs';
import { cartellaTemporanea, togliCartella } from './helpers/percorsi.mjs';
import { gestioneGrande, avviaGrande, apriGestione, azzeraBattito, fermoMax, parolaInFondo } from './helpers/gestioneGrande.mjs';

const N = 6000;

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

// Scorre da cima a fondo a passi, un passo per fotogramma, e dice il buco più lungo fra due fotogrammi. Prima, a passi
// da una rotella, il costo mediano di un fotogramma: è ciò che separa uno scorrimento fluido da uno a scatti.
const scorri = (page) => page.evaluate(async () => {
  let el = document.getElementById('mgList');
  while (el && el.scrollHeight <= el.clientHeight + 4) el = el.parentElement;
  const frame = () => new Promise((r) => { let fatto = false; const f = () => { if (!fatto) { fatto = true; r(); } }; requestAnimationFrame(f); setTimeout(f, 1000); });
  const altoPrima = el.scrollHeight;
  const costi = [];
  for (let i = 1; i <= 300; i += 1) {
    const t0 = performance.now();
    el.scrollTop = i * 150;
    // eslint-disable-next-line no-await-in-loop
    await new Promise((r) => requestAnimationFrame(() => { const c = new MessageChannel(); c.port1.onmessage = () => r(); c.port2.postMessage(0); }));
    costi.push(performance.now() - t0);
  }
  costi.sort((a, b) => a - b);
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
  return { buco: Math.round(buco), fotogramma: Math.round(costi[150] * 10) / 10, altoPrima, alto: el.scrollHeight };
});

// Quanto è alta la lista appena la scheda è disegnata, e quando le righe sono tutte piene.
const altezze = (page, tab) => page.evaluate(async (t) => {
  window.__mgTest.setTab(t);
  const lista = document.getElementById('mgList');
  const subito = lista.offsetHeight;
  const vuote = lista.querySelectorAll('.mg-item:empty').length;
  const fine = performance.now() + 20_000;
  // eslint-disable-next-line no-await-in-loop
  while (lista.querySelector('.mg-item:empty') && performance.now() < fine) await new Promise((r) => setTimeout(r, 50));
  return { subito, vuote, piena: lista.offsetHeight };
}, tab);

test('6.000 feedback: apertura, disegno, giro dal vivo e scorrimento di Risolti dentro i tetti', async () => {
  test.setTimeout(600_000);
  const userData = cartellaTemporanea('filo-seimila-');
  const dati = gestioneGrande(N, join(userData, 'documenti-finti.json'));
  const m = {};
  let app = await avviaGrande(userData, dati);
  try {
    const prima = await apriGestione(app);
    m['prima apertura (ms)'] = prima.lista;
    m['main fermo, prima apertura'] = prima.main;
    await settle(prima.page);
    // Le copie devono essere sul disco prima di chiudere: il secondo avvio parte da lì.
    await app.evaluate(() => globalThis.__filoChiaroGestione.scritto());
    await prima.page.evaluate(() => new Promise((r) => setTimeout(r, 3000)));
    await prima.chiudi();
    await chiudiApp(app);

    app = await avviaGrande(userData, dati);
    // L'avvio di Filo finisce prima: qui si misura l'apertura della Gestione, non la sua.
    await app.evaluate(() => new Promise((r) => setTimeout(r, 2000)));
    const seconda = await apriGestione(app);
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

    const alta = await altezze(page, 'resolved');
    m['lista alta, subito e piena (px)'] = `${alta.subito} ${alta.piena}`;
    await settle(page);
    let s = null;
    m['compito più lungo, scorrimento'] = await compitoMax(page, async () => { s = await scorri(page); });
    m['buco più lungo, scorrimento'] = s.buco;
    m['fotogramma di scorrimento, mediana'] = s.fotogramma;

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

    await page.evaluate(() => document.getElementById('mgSearchToggle').click());
    const fermi = [];
    for (const q of ['scheda menu', 'finché casella', parolaInFondo(1234)]) {
      // eslint-disable-next-line no-await-in-loop
      await azzeraBattito(app);
      // eslint-disable-next-line no-await-in-loop
      await page.evaluate((x) => window.__mgTest.runSearch(x), q);
      // eslint-disable-next-line no-await-in-loop
      fermi.push(await fermoMax(app));
    }
    // La mediana: una macchina carica allunga un colpo, non tutti.
    m['main fermo, una ricerca'] = fermi.sort((a, b) => a - b)[1];
    // L'ultima cerca una parola in fondo a un testo lungo: si trova ancora, anche senza il modello.
    await expect(page.locator('#mgList .mg-item')).toHaveCount(1, { timeout: 30_000 });
    await expect(page.locator('#mgList .mg-item')).toHaveAttribute('data-id', 'f1234');
    console.log(`[misura #3413] ${JSON.stringify(m, null, 1)}`);
    test.info().annotations.push({ type: 'misura', description: JSON.stringify(m) });

    expect(alta.vuote, 'la prova vale solo se qualche riga era ancora vuota').toBeGreaterThan(1000);
    expect(Math.abs(alta.subito - alta.piena), `le righe vuote tengono il posto: lista alta ${alta.subito} poi ${alta.piena}`).toBeLessThan(alta.piena * 0.15);
    expect(Math.abs(s.alto - s.altoPrima), `scorrere non allunga la lista: ${s.altoPrima} poi ${s.alto}`).toBeLessThan(s.alto * 0.02);
    // Con le righe fuori vista lasciate al browser erano 24 ms a macchina scarica.
    expect(m['fotogramma di scorrimento, mediana'], 'scorrere resta fluido').toBeLessThan(20);
    expect(m['main fermo, una ricerca'], 'cercare non ferma il main').toBeLessThan(100);
    expect(m['compito più lungo, scorrimento'], 'scorrere Risolti non ferma la pagina').toBeLessThan(100);
    expect(m['main fermo, giro con 5 righe'], 'un giro con cinque righe non ferma il main').toBeLessThan(100);
    // Prima di #3413 erano 1,3 secondi: la sezione di ogni riga ricontava tutte le altre.
    expect(m['compito più lungo, giro con 5 righe'], 'né la pagina').toBeLessThan(400);
  } finally {
    await chiudiApp(app).catch(() => {});
    togliCartella(userData);
  }
});
