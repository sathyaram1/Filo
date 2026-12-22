// Esplorazione della correzione: si cancella prima della consegna.
import { test } from '@playwright/test';
import { join } from 'node:path';
import { chiudiApp } from '../../fixtures/electron.mjs';
import { cartellaTemporanea, togliCartella } from '../../helpers/percorsi.mjs';
import { gestioneGrande, avviaGrande, apriGestione } from '../../helpers/gestioneGrande.mjs';

const MODI = {
  adesso: '',
  visibile: '.mg-item { content-visibility: visible !important; }',
  contenuta: '.mg-item { content-visibility: visible !important; contain: layout style; }',
  blocco: '.mg-item { content-visibility: visible !important; } .mg-list { display: block !important; } .mg-item + .mg-item { margin-top: 4px; }',
};

test('modi', async () => {
  test.setTimeout(260_000);
  const userData = cartellaTemporanea('filo-modi-');
  const app = await avviaGrande(userData, gestioneGrande(6000, join(userData, 'documenti-finti.json')));
  try {
    const { page } = await apriGestione(app);
    await new Promise((r) => setTimeout(r, 4000));
    for (const [nome, css] of Object.entries(MODI)) {
      const s = await page.addStyleTag({ content: css || '/* */' });
      const r = await page.evaluate(async () => {
        const T = window.__mgTest;
        const dormi = (ms) => new Promise((ok) => setTimeout(ok, ms));
        const lunghi = [];
        const oss = new PerformanceObserver((l) => { for (const e of l.getEntries()) lunghi.push(Math.round(e.duration)); });
        oss.observe({ type: 'longtask' });
        const giro = async (fa, attesa = 2500) => { await dormi(300); lunghi.length = 0; await fa(); await dormi(attesa); return lunghi.slice(); };
        const el = () => [document.getElementById('mgList'), document.getElementById('mgList').parentElement].find((x) => x.scrollHeight > x.clientHeight + 4);
        const out = {};
        for (let k = 0; k < 2; k += 1) {
          T.setTab('inbox'); await dormi(500);
          const alti = [];
          const t0 = performance.now();
          let sinc = 0;
          out[`risolti${k}`] = await giro(async () => {
            const a = performance.now(); T.setTab('resolved'); void document.getElementById('mgList').offsetHeight; sinc = Math.round(performance.now() - a);
            for (let i = 0; i < 40; i += 1) { await new Promise((ok) => requestAnimationFrame(ok)); alti.push(el().scrollHeight); }
          });
          out[`sinc${k}`] = sinc;
          out[`alti${k}`] = [alti[0], alti[5], alti[20], alti[39], el().scrollHeight, new Set(alti).size, Math.round(performance.now() - t0)];
        }
        const e = el();
        const costi = [];
        for (let i = 1; i <= 300; i += 1) {
          const t0 = performance.now();
          e.scrollTop = i * 150;
          await new Promise((ok) => requestAnimationFrame(() => { const c = new MessageChannel(); c.port1.onmessage = () => ok(); c.port2.postMessage(0); }));
          costi.push(performance.now() - t0);
        }
        costi.sort((a, b) => a - b);
        out.fotogramma = [costi[150], costi[285], costi[299]].map((x) => Math.round(x * 10) / 10);
        out.scorsa = await giro(async () => {
          for (let i = 1; i <= 120; i += 1) { e.scrollTop = (e.scrollHeight - e.clientHeight) * (i / 120); await new Promise((ok) => requestAnimationFrame(ok)); }
        }, 200);
        out.alto = e.scrollHeight;
        out.stessa = await giro(async () => { T.setTab('resolved'); });
        out.ridisegno = await giro(async () => { document.body.style.width = '99%'; await dormi(300); document.body.style.width = ''; });
        oss.disconnect();
        return out;
      });
      await s.evaluate((e) => e.remove());
      console.log(`[modo] ${nome} ${JSON.stringify(r)}`);
    }
  } finally {
    await chiudiApp(app).catch(() => {});
    togliCartella(userData);
  }
});
