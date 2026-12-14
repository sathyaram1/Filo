import { test } from '@playwright/test';
import { electron } from '../helpers/electronAlTurno.mjs';
import { primaFinestra } from '../helpers/primaFinestra.mjs';
import { chiudiApp } from '../fixtures/electron.mjs';
import { cartellaTemporanea } from '../helpers/percorsi.mjs';
import { fileURLToPath } from 'node:url';

const RADICE = fileURLToPath(new URL('../..', import.meta.url));

async function metriche(app) {
  const out = [];
  for (const p of app.windows()) {
    try {
      const s = await p.context().newCDPSession(p);
      await s.send('Performance.enable');
      const { metrics } = await s.send('Performance.getMetrics');
      const m = Object.fromEntries(metrics.map((x) => [x.name, x.value]));
      out.push({ url: p.url().slice(0, 60), Nodes: m.Nodes, Layout: m.LayoutCount, Recalc: m.RecalcStyleCount, Script: Math.round(m.ScriptDuration * 1000), Heap: Math.round(m.JSHeapUsedSize / 1024), Docs: m.Documents });
      await s.detach();
    } catch (e) { out.push({ url: p.url(), err: String(e.message).slice(0, 80) }); }
  }
  return out;
}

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
      const t1 = performance.now();
      await new Promise((r) => setTimeout(r, 2000));
      console.log('tempo', Math.round(t1 - t0), shell.url());
      console.log(JSON.stringify(await app.evaluate(() => globalThis.__filoMisure?.leggi())).slice(0, 300));
      console.table(await metriche(app));
      const am = await app.evaluate(({ app }) => app.getAppMetrics().map((m) => ({ type: m.type, ws: m.memory.workingSetSize, priv: m.memory.privateBytes })));
      console.log(JSON.stringify(am));
    } finally { await chiudiApp(app); }
  });
}
