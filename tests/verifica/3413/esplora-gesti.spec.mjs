// Esplorazione: quanto si fermano main e pagina a ogni gesto, con 6.000 feedback.
import { test } from '@playwright/test';
import { join } from 'node:path';
import { chiudiApp } from '../../fixtures/electron.mjs';
import { cartellaTemporanea, togliCartella } from '../../helpers/percorsi.mjs';
import { gestioneGrande, avviaGrande, apriGestione, azzeraBattito, fermoMax } from '../../helpers/gestioneGrande.mjs';

const N = 6000;
test('gesti', async () => {
  test.setTimeout(900_000);
  const userData = cartellaTemporanea('filo-gesti-');
  const dati = gestioneGrande(N, join(userData, 'documenti-finti.json'));
  let app = await avviaGrande(userData, dati);
  const m = {};
  try {
    let g = await apriGestione(app);
    m['prima apertura'] = `${g.lista} ms, main ${g.main}`;
    await app.evaluate(() => globalThis.__filoChiaroGestione.scritto());
    await g.page.waitForTimeout(4000);
    await g.chiudi();
    await azzeraBattito(app);
    g = await apriGestione(app);
    m['riapertura stessa sessione'] = `${g.lista} ms, main ${g.main}`;
    await g.page.waitForTimeout(4000);
    await g.chiudi();
    await chiudiApp(app);
    app = await avviaGrande(userData, dati);
    await app.evaluate(() => new Promise((r) => setTimeout(r, 2000)));
    g = await apriGestione(app);
    m['dopo riavvio'] = `${g.lista} ms, main ${g.main}`;
    const { page } = g;
    await page.waitForTimeout(5000);
    const gesto = async (nome, fa, arg, attesa = 1500) => {
      await azzeraBattito(app);
      const r = await page.evaluate(() => { window.__l = []; window.__o = new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__l.push(Math.round(e.duration)); }); window.__o.observe({ type: 'longtask' }); });
      const t0 = Date.now();
      await page.evaluate(fa, arg);
      const dt = Date.now() - t0;
      await page.waitForTimeout(attesa);
      const l = await page.evaluate(() => { window.__o.disconnect(); return window.__l; });
      m[nome] = `sync ${dt} ms, main ${await fermoMax(app)}, pagina ${l.sort((a, b) => b - a).slice(0, 4).join(' ')}`;
    };
    const tab = (t) => window.__mgTest.setTab(t);
    for (const t of ['resolved', 'archived', 'queue', 'inbox', 'waiting', 'fbstats', 'inbox', 'fbstats', 'resolved', 'automation', 'log', 'domande', 'inbox']) await gesto(`${Object.keys(m).length} scheda ${t}`, tab, t);
    await gesto('ordina per numero (risolti)', () => { window.__mgTest.setTab('resolved'); window.__mgTest.setSortMode('num'); });
    await gesto('ordina per creatore (risolti)', () => window.__mgTest.setSortMode('creator'));
    await gesto('predefinito', () => window.__mgTest.setSortMode('smart'));
    await gesto('non fidate', () => window.__mgTest.fiduciaFiltro(true));
    await gesto('tutte', () => window.__mgTest.fiduciaFiltro(false));
    await gesto('apri dettaglio', () => window.__mgTest.openDetail('f101'));
    await gesto('apri dettaglio 2', () => window.__mgTest.openDetail('f102'));
    await gesto('giro senza novità', () => window.__mgTest.pollNow());
    await gesto('ricerca aperta', () => document.getElementById('mgSearchToggle').click());
    await gesto('ricerca parola comune', () => window.__mgTest.runSearch('pagina menu'), null, 2500);
    await gesto('ricerca chiusa', () => document.getElementById('mgSearchToggle').click());
    await app.evaluate(() => { const ora = new Date().toISOString(); for (let i = 0; i < 400; i += 1) { const d = globalThis.__docs[i * 9]; d._updateTime = ora; d.updatedAt = ora; } });
    await gesto('giro con 400 righe', () => window.__mgTest.pollNow(), null, 4000);
  } finally {
    console.log(`[gesti] ${JSON.stringify(m, null, 1)}`);
    await chiudiApp(app).catch(() => {});
    togliCartella(userData);
  }
});
