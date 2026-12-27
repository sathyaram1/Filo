// Misura esplorativa: quanto ci mette un file con molte righe ad aprirsi, sul ramo e su main.
import { test } from '../../fixtures/electron.mjs';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

test.describe.configure({ retries: 0 });
for (const n of ['c.txt', 'c.csv', 'c.py']) {
  test(`tempo di apertura ${n}`, async ({ app }) => {
    test.setTimeout(150_000);
    const f = join(cartellaTemporanea('audit-'), n);
    writeFileSync(f, 'id;n;v;l;d\n' + Array.from({ length: 100000 }, (_, i) => `${i};nome ${i};${(i * 1.7).toFixed(2).replace('.', ',')};Trento;2026-01-01`).join('\n'));
    const t0 = Date.now();
    await app.evaluate(async (_e, p) => {
      const rq = process.mainModule.require;
      const win = rq('electron').BrowserWindow.getAllWindows().find((w) => w._filoTabs);
      await rq(rq('node:path').join(process.cwd(), 'src/main/services/fileCodice.js')).apriInSchede([p], win);
    }, f);
    let fatto = false;
    while (!fatto && Date.now() - t0 < 120_000) {
      for (const w of app.windows()) {
        if (!/codice\.html/.test(w.url())) continue;
        fatto = await w.evaluate(() => [...document.querySelectorAll('textarea')].some((x) => /Trento/.test(x.value.slice(0, 999)))).catch(() => false);
        if (fatto) break;
      }
      await new Promise((r) => setTimeout(r, 200));
    }
    throw new Error(`MISURA ${n}: ${fatto ? Date.now() - t0 : 'mai'} ms`);
  });
}
