import { test } from '@playwright/test';
import { electron } from '../helpers/electronAlTurno.mjs';
import { primaFinestra } from '../helpers/primaFinestra.mjs';
import { chiudiApp } from '../fixtures/electron.mjs';
import { cartellaTemporanea } from '../helpers/percorsi.mjs';
import { fileURLToPath } from 'node:url';

const RADICE = fileURLToPath(new URL('../..', import.meta.url));
const somma = (s, k) => s.pagine.reduce((a, p) => a + p[k], 0);
const riass = (s) => ({ ric: s.richieste, js: s.byteScript, css: s.byteCss, msg: s.messaggi, nodi: somma(s, 'nodi'), layout: somma(s, 'layout'), stili: somma(s, 'stili'), lunghe: somma(s, 'lunghe'), scriptMs: Math.round(somma(s, 'scriptMs')), cpu: Math.round(s.mainCpuMs), pag: s.pagine.length });

for (const giro of [1, 2, 3]) {
  test(`sonda ${giro}`, async () => {
    const userData = cartellaTemporanea('filo-banco-');
    const t0 = performance.now();
    const app = await electron.launch({ args: ['.'], cwd: RADICE, env: { ...process.env, FILO_USER_DATA: userData, NODE_ENV: 'test', FILO_BANCO: '1' } });
    try {
      const shell = await primaFinestra(app);
      let home = null;
      for (let i = 0; i < 200 && !home; i++) {
        home = app.windows().find((w) => w.url().startsWith('filo://newtab'));
        if (!home) await new Promise((r) => setTimeout(r, 50));
      }
      await home.locator('#input').waitFor({ state: 'visible' });
      await home.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
      const t1 = performance.now();
      const a = await app.evaluate(() => globalThis.__filoMisure.leggi());
      console.log('avvio', Math.round(t1 - t0), JSON.stringify(riass(a)));
      await new Promise((r) => setTimeout(r, 1500));
      const b = await app.evaluate(() => globalThis.__filoMisure.leggi());
      console.log('riposo', JSON.stringify(riass(b)));
      const t2 = performance.now();
      await shell.evaluate(() => window.filoShell.tabs.open('filo://downloads/downloads.html'));
      let dl = null;
      for (let i = 0; i < 400 && !dl; i++) {
        dl = app.windows().find((w) => w.url().startsWith('filo://downloads'));
        if (!dl) await new Promise((r) => setTimeout(r, 10));
      }
      await dl.waitForLoadState('domcontentloaded');
      await dl.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
      const t3 = performance.now();
      const c = await app.evaluate(() => globalThis.__filoMisure.leggi());
      console.log('download', Math.round(t3 - t2), JSON.stringify(riass(c)));
      await app.evaluate(() => globalThis.__filoMisure.raccogli());
      await new Promise((r) => setTimeout(r, 500));
      const d = await app.evaluate(() => globalThis.__filoMisure.leggi());
      console.log('dopo gc', JSON.stringify(riass(d)), Math.round(somma(d, 'heap') / 1024), Math.round(d.mainHeap / 1024));
    } finally { await chiudiApp(app); }
  });
}
