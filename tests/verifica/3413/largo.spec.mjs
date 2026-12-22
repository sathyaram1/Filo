// Esplorazione: si cancella prima della critica.
import { test } from '@playwright/test';
import { join } from 'node:path';
import { mkdirSync } from 'node:fs';
import { chiudiApp } from '../../fixtures/electron.mjs';
import { cartellaTemporanea, togliCartella } from '../../helpers/percorsi.mjs';
import { gestioneGrande, avviaGrande, apriGestione } from '../../helpers/gestioneGrande.mjs';

test('largo', async () => {
  test.setTimeout(240_000);
  const userData = cartellaTemporanea('filo-largo-');
  const app = await avviaGrande(userData, gestioneGrande(6000, join(userData, 'documenti-finti.json')));
  mkdirSync('tests/.shots', { recursive: true });
  try {
    for (const [w, h] of [[1536, 864], [1920, 1040]]) {
      await app.evaluate(({ BrowserWindow }, [w, h]) => BrowserWindow.getAllWindows().find((x) => x._filoTabs).setContentSize(w, h), [w, h]);
      const { page, chiudi } = await apriGestione(app);
      await page.evaluate(() => new Promise((r) => setTimeout(r, 4000)));
      for (const t of ['resolved', 'queue']) {
        const v = await page.evaluate(async (t) => {
          window.__mgTest.setTab(t);
          await new Promise((r) => setTimeout(r, 2500));
          const el = [document.getElementById('mgList'), document.getElementById('mgList').parentElement].find((x) => x.scrollHeight > x.clientHeight + 4);
          const alto = el.scrollHeight;
          const costi = [];
          for (let i = 1; i <= 200; i += 1) {
            const t0 = performance.now();
            el.scrollTop = (el.scrollHeight - el.clientHeight) * (i / 200);
            await new Promise((r) => requestAnimationFrame(() => { const c = new MessageChannel(); c.port1.onmessage = () => r(); c.port2.postMessage(0); }));
            costi.push(performance.now() - t0);
          }
          costi.sort((a, b) => a - b);
          return { larga: innerWidth, colonna: el.clientWidth, alto, dopo: el.scrollHeight, mediano: Math.round(costi[100]), peggiore: Math.round(costi[199]) };
        }, t);
        console.log('·', w, t, JSON.stringify(v));
      }
      if (w === 1536) {
        await page.evaluate(() => { document.documentElement.setAttribute('data-theme', 'dark'); window.__mgTest.setTab('inbox'); });
        await page.waitForTimeout(500);
        await page.screenshot({ path: 'tests/.shots/largo-scuro.png' });
      }
      await chiudi();
    }
  } finally {
    await chiudiApp(app).catch(() => {});
    togliCartella(userData);
  }
});
