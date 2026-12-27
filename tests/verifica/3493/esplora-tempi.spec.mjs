// Misura esplorativa: quanto ci mette un file con molte righe ad aprirsi, sul ramo e su main.
import { test, aspettaFinestra } from '../../fixtures/electron.mjs';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

test('tempi di apertura', async ({ app }) => {
  test.setTimeout(250_000);
  const dir = cartellaTemporanea('audit-');
  const csv = 'id;n;v;l;d\n' + Array.from({ length: 100000 }, (_, i) => `${i};nome ${i};${(i * 1.7).toFixed(2).replace('.', ',')};Trento;2026-01-01`).join('\n');
  const viste = new Set();
  const righe = [];
  for (const [n, t] of [['piccolo.txt', 'riga\n'], ['c.py', csv], ['c.csv', csv], ['c.txt', csv]]) {
    const f = join(dir, n);
    writeFileSync(f, t);
    const t0 = Date.now();
    await app.evaluate(async (_e, p) => {
      const rq = process.mainModule.require;
      const win = rq('electron').BrowserWindow.getAllWindows().find((w) => w._filoTabs);
      await rq(rq('node:path').join(process.cwd(), 'src/main/services/fileCodice.js')).apriInSchede([p], win);
    }, f);
    const page = await aspettaFinestra(app, (w) => /codice\.html\?f=/.test(w.url()) && !viste.has(w), 'no');
    viste.add(page);
    await page.waitForFunction(() => window.__filoCodice && [...document.querySelectorAll('textarea')].some((x) => /riga|Trento/.test(x.value.slice(0, 999))), null, { timeout: 90_000 });
    righe.push(`${n}: ${Date.now() - t0} ms`);
  }
  console.log(`[misura] ${righe.join(' · ')}`);
  throw new Error(`MISURA ${righe.join(' · ')}`);
});
