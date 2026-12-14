import { test } from '@playwright/test';
import { electron } from '../helpers/electronAlTurno.mjs';
import { primaFinestra } from '../helpers/primaFinestra.mjs';
import { chiudiApp } from '../fixtures/electron.mjs';
import { cartellaTemporanea } from '../helpers/percorsi.mjs';
import { fileURLToPath } from 'node:url';

const RADICE = fileURLToPath(new URL('../..', import.meta.url));

test('sonda lunghe', async () => {
  const app = await electron.launch({ args: ['.'], cwd: RADICE, env: { ...process.env, FILO_USER_DATA: cartellaTemporanea('filo-sonda-'), NODE_ENV: 'test', FILO_BANCO: '1' } });
  try {
    const shell = await primaFinestra(app);
    await shell.evaluate(() => window.filoShell.tabs.open('filo://downloads/downloads.html'));
    let dl = null;
    for (let i = 0; i < 300 && !dl; i++) { dl = app.windows().find((w) => w.url().startsWith('filo://downloads')); if (!dl) await new Promise((r) => setTimeout(r, 20)); }
    await dl.waitForLoadState('load');
    console.log('nel mondo della pagina', await dl.evaluate(() => [typeof window.__filoBancoLunghe, PerformanceObserver.supportedEntryTypes.join(',')]));
    await dl.evaluate(() => { const f = performance.now() + 120; while (performance.now() < f) {} });
    await new Promise((r) => setTimeout(r, 500));
    console.log('dopo', await dl.evaluate(() => window.__filoBancoLunghe));
    console.log('bufferizzate', await dl.evaluate(() => new Promise((r) => {
      let n = 0;
      new PerformanceObserver((l) => { n += l.getEntries().length; }).observe({ type: 'longtask', buffered: true });
      setTimeout(() => r([n, performance.getEntriesByType('longtask').length]), 300);
    })));
    const l = await app.evaluate(() => globalThis.__filoMisure.leggi());
    console.log('dal main', JSON.stringify(l.pagine.map((p) => [p.url.slice(0, 30), p.lunghe, p.layout])), JSON.stringify(l.errori));
  } finally { await chiudiApp(app); }
});
