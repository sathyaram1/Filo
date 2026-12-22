// Esplorazione del giro 1 su #3413: si cancella prima della critica.
import { test } from '@playwright/test';
import { join } from 'node:path';
import { mkdirSync } from 'node:fs';
import { chiudiApp } from '../../fixtures/electron.mjs';
import { cartellaTemporanea, togliCartella } from '../../helpers/percorsi.mjs';
import { gestioneGrande, avviaGrande, apriGestione, azzeraBattito, fermoMax, parolaInFondo } from '../../helpers/gestioneGrande.mjs';

const N = 6000;
const dormi = (page, ms) => page.evaluate((m) => new Promise((r) => setTimeout(r, m)), ms);

test('esplora', async () => {
  test.setTimeout(900_000);
  const userData = cartellaTemporanea('filo-esplora-');
  const dati = gestioneGrande(N, join(userData, 'documenti-finti.json'));
  const app = await avviaGrande(userData, dati);
  mkdirSync('tests/.shots', { recursive: true });
  const m = {};
  const errori = [];
  try {
    const a = await apriGestione(app);
    const { page } = a;
    page.on('pageerror', (e) => errori.push(String(e)));
    page.on('console', (c) => { if (c.type() === 'error' || c.type() === 'warning') errori.push(c.text().slice(0, 200)); });
    m.prima = { lista: a.lista, main: a.main };
    await page.evaluate(() => {
      window.__lunghi = [];
      new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__lunghi.push(Math.round(e.duration)); }).observe({ type: 'longtask' });
    });
    const passo = async (nome, fa) => {
      await page.evaluate(() => { window.__lunghi.length = 0; });
      await azzeraBattito(app);
      const t0 = Date.now();
      const v = await fa();
      const ms = Date.now() - t0;
      await dormi(page, 700);
      m[nome] = { ms, main: await fermoMax(app), pagina: await page.evaluate(() => Math.max(0, ...window.__lunghi)), v };
      console.log(nome, JSON.stringify(m[nome]));
    };
    await passo('riposo 6s', () => dormi(page, 6000));
    await passo('clic Risolti', () => page.locator('[data-tab="resolved"]').first().click());
    await page.screenshot({ path: 'tests/.shots/e-risolti.png' });
    await passo('clic Archiviati', () => page.locator('[data-tab="archived"]').first().click());
    await passo('clic Ricevuti', () => page.locator('[data-tab="inbox"]').first().click());
    await page.screenshot({ path: 'tests/.shots/e-ricevuti.png' });
    await passo('clic Aspettano', () => page.locator('[data-tab="waiting"]').first().click());
    await page.screenshot({ path: 'tests/.shots/e-aspettano.png' });
    await passo('clic Coda', () => page.locator('[data-tab="queue"]').first().click());
    await page.screenshot({ path: 'tests/.shots/e-coda.png' });
    await passo('schede in fretta', async () => {
      for (let i = 0; i < 4; i += 1) for (const t of ['resolved', 'archived', 'inbox', 'queue']) await page.locator(`[data-tab="${t}"]`).first().click();
    });
    await passo('apri dettaglio', async () => {
      await page.evaluate(() => window.__mgTest.setTab('resolved'));
      const t = await page.evaluate(async (parola) => {
        const el = document.querySelector('#mgList .mg-item[data-id="f1234"]') || document.querySelectorAll('#mgList .mg-item')[40];
        const id = el.dataset.id;
        const t0 = performance.now();
        el.click();
        const p = parola.replace('N', id.slice(1));
        while (!document.getElementById('mgDetail').textContent.includes(p) && performance.now() - t0 < 5000) await new Promise((r) => setTimeout(r, 5));
        return { id, ms: Math.round(performance.now() - t0) };
      }, 'zaffiroNfine');
      return t;
    });
    await page.screenshot({ path: 'tests/.shots/e-dettaglio.png' });
    await passo('ricerca', async () => {
      await page.evaluate(() => document.getElementById('mgSearchToggle').click());
      await page.evaluate((q) => window.__mgTest.runSearch(q), parolaInFondo(1234));
      return page.locator('#mgList .mg-item').evaluateAll((e) => e.map((x) => x.dataset.id));
    });
    await passo('ricerca larga', async () => {
      await page.evaluate((q) => window.__mgTest.runSearch(q), 'pagina scheda');
      return page.locator('#mgList .mg-item').count();
    });
    await page.screenshot({ path: 'tests/.shots/e-ricerca.png' });
    await passo('chiudi ricerca', () => page.evaluate(() => document.getElementById('mgSearchToggle').click()));
    for (const quante of [5, 100, 600]) {
      await passo(`giro con ${quante} righe`, async () => {
        await app.evaluate((_e, { quante }) => {
          const ora = new Date().toISOString();
          for (const d of globalThis.__docs.slice(200, 200 + quante)) Object.assign(d, { _updateTime: ora, updatedAt: ora });
        }, { quante });
        await page.evaluate(() => window.__mgTest.pollNow());
        await app.evaluate(() => globalThis.__filoChiaroGestione.scritto());
        await dormi(page, 1500);
      });
    }
    await passo('statistiche', async () => { await page.locator('[data-tab="fbstats"]').first().click({ force: true, timeout: 5000 }).catch((e) => String(e).slice(0, 80)); });
    await passo('ricarica', () => page.evaluate(() => window.__mgTest.ricarica()));
    await passo('seconda Gestione', async () => {
      await page.reload();
      await page.waitForFunction(() => window.__mgTest && window.__mgTest.whenReady);
      await page.evaluate(() => { window.__lunghi = []; window.__mgTest.setAdmin(true); window.__mgTest.setTab('resolved'); });
      await page.waitForSelector('#mgList .mg-item', { timeout: 60_000 });
    });
    await page.emulateMedia({ colorScheme: 'dark' }).catch(() => {});
    console.log('ERRORI', JSON.stringify([...new Set(errori)], null, 1));
    console.log('[esplora]', JSON.stringify(m, null, 1));
  } finally {
    await chiudiApp(app).catch(() => {});
    togliCartella(userData);
  }
});
