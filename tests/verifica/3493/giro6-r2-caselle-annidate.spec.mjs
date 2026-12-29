// Nella pagina Markdown una casella sotto un'altra rientra come una voce sotto un'altra.
import { test, expect, aspettaFinestra } from '../../fixtures/electron.mjs';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

test('r2 — le caselle da spuntare annidate si vedono rientrate', async ({ app }) => {
  const file = join(cartellaTemporanea('filo-g6-'), 'passi.md');
  writeFileSync(file, '# Passi\n\n- [ ] prima\n  - [ ] dentro\n    - [ ] più dentro\n- [ ] dopo\n\nVoci:\n\n- prima\n  - dentro\n    - più dentro\n');
  await app.evaluate(async (_e, p) => {
    const rq = process.mainModule.require;
    const win = rq('electron').BrowserWindow.getAllWindows().find((w) => w._filoTabs);
    await rq(rq('node:path').join(process.cwd(), 'src/main/services/fileCodice.js')).apriInSchede([p], win);
  }, file);
  const page = await aspettaFinestra(app, (w) => /codice\.html\?f=/.test(w.url()), 'il file non si è aperto');
  await expect(page.locator('.lf-md input[type="checkbox"]')).toHaveCount(4);
  await page.screenshot({ path: 'tests/.shots/g6/r2.png' });
  const x = await page.evaluate(() => [...document.querySelectorAll('.lf-md input[type="checkbox"]')].map((c) => c.getBoundingClientRect().x));
  console.log('ASCISSE', x);
  expect(x[1] - x[0]).toBeGreaterThan(12);
  expect(x[2] - x[1]).toBeGreaterThan(12);
});
