// Esplorazione del giro 1 su #3413: si cancella prima della critica.
import { test } from '@playwright/test';
import { join } from 'node:path';
import { chiudiApp } from '../../fixtures/electron.mjs';
import { cartellaTemporanea, togliCartella } from '../../helpers/percorsi.mjs';
import { gestioneGrande, avviaGrande, apriGestione, azzeraBattito, fermoMax } from '../../helpers/gestioneGrande.mjs';

const dormi = (page, ms) => page.evaluate((m) => new Promise((r) => setTimeout(r, m)), ms);

test('esplora3', async () => {
  test.setTimeout(900_000);
  const userData = cartellaTemporanea('filo-esplora3-');
  const dati = gestioneGrande(6000, join(userData, 'documenti-finti.json'));
  const app = await avviaGrande(userData, dati);
  const dico = (...a) => console.log('·', ...a.map((x) => (typeof x === 'string' ? x : JSON.stringify(x))));
  try {
    const { page } = await apriGestione(app);
    await dormi(page, 5000);
    const giro = (passi, su) => page.evaluate(async ({ passi, su }) => {
      const el = [document.getElementById('mgList'), document.getElementById('mgList').parentElement].find((x) => x.scrollHeight > x.clientHeight + 4);
      const lunghi = [];
      const o = new PerformanceObserver((l) => { for (const e of l.getEntries()) lunghi.push(Math.round(e.duration)); });
      o.observe({ type: 'longtask' });
      const frame = () => new Promise((r) => { requestAnimationFrame(() => r()); setTimeout(r, 1000); });
      const buchi = [];
      let prima = performance.now();
      const alto = el.scrollHeight;
      for (let i = 1; i <= passi; i += 1) {
        const q = su ? 1 - i / passi : i / passi;
        el.scrollTop = (el.scrollHeight - el.clientHeight) * q;
        await frame();
        const ora = performance.now();
        buchi.push([i, Math.round(ora - prima)]);
        prima = ora;
      }
      await new Promise((r) => setTimeout(r, 100));
      o.disconnect();
      buchi.sort((a, b) => b[1] - a[1]);
      const media = buchi.reduce((s, b) => s + b[1], 0) / buchi.length;
      return { peggiori: buchi.slice(0, 6), media: Math.round(media * 10) / 10, lunghi, alto, dopo: el.scrollHeight };
    }, { passi, su });
    await page.evaluate(() => window.__mgTest.setTab('resolved'));
    await dormi(page, 400);
    dico('giù subito', await giro(120, false));
    dico('su', await giro(120, true));
    dico('giù di nuovo', await giro(120, false));
    await page.evaluate(() => window.__mgTest.setTab('inbox'));
    await dormi(page, 400);
    await page.evaluate(() => window.__mgTest.setTab('resolved'));
    await dormi(page, 3000);
    dico('giù dopo 3 s', await giro(120, false));
    dico('su', await giro(120, true));
    dico('salto in fondo', await giro(1, false));
    dico('salto in cima', await giro(1, true));
    dico('lento', await giro(1500, false));
    // La rotella vera, col puntatore sulla lista.
    await page.evaluate(() => window.__mgTest.setTab('inbox'));
    await dormi(page, 400);
    await page.evaluate(() => window.__mgTest.setTab('resolved'));
    await dormi(page, 1500);
    await page.evaluate(() => {
      window.__b = []; let p = performance.now();
      const f = () => { const t = performance.now(); window.__b.push(Math.round(t - p)); p = t; window.__raf = requestAnimationFrame(f); };
      window.__raf = requestAnimationFrame(f);
    });
    const b = await page.locator('#mgList .mg-item').first().boundingBox();
    await page.mouse.move(b.x + 30, b.y + 10);
    for (let i = 0; i < 60; i += 1) await page.mouse.wheel(0, 700);
    await dormi(page, 500);
    dico('rotella', await page.evaluate(() => { cancelAnimationFrame(window.__raf); return window.__b.sort((x, y) => y - x).slice(0, 8); }));
    await app.evaluate(({ webContents }) => { void webContents; });
    // La ricerca nel main, tre volte.
    await page.evaluate(() => document.getElementById('mgSearchToggle').click());
    for (const q of ['zaffiro1234fine', 'scheda menu', 'tasto', 'finché']) {
      await azzeraBattito(app);
      const t0 = Date.now();
      await page.evaluate((x) => window.__mgTest.runSearch(x), q);
      dico('ricerca', q, { ms: Date.now() - t0, main: await fermoMax(app) });
      await dormi(page, 800);
    }
  } finally {
    await chiudiApp(app).catch(() => {});
    togliCartella(userData);
  }
});
