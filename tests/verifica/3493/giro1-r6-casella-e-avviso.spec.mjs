// #3493 giro 1 — con un avviso di Filo sullo schermo la casella sale, e il file le lascia il posto.
import { test, expect } from '../../fixtures/electron.mjs';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { apri } from './aiuti.mjs';

test('r6 con un avviso in basso la casella non copre le righe del file', async ({ app, shell }) => {
  const file = join(cartellaTemporanea('filo-3493-'), 'config.php');
  writeFileSync(file, `<?php\n${Array.from({ length: 120 }, (_, i) => `// riga ${i}`).join('\n')}\n`);
  const page = await apri(app, file);
  const alzata = () => page.evaluate(() => innerHeight - document.querySelector('.sn-sidebar-casella').getBoundingClientRect().bottom);
  const prima = await alzata();
  // Un altro avviso può essere già in vista all'avvio: due in fila alzano comunque la pila.
  await shell.evaluate(() => { for (const n of ['Scaricato: report.pdf', 'Scaricato: foto.png']) window.filoNotify(n, { durationSec: 0, actions: [{ label: 'Apri file', onClick: () => {} }] }); });
  await expect.poll(alzata).toBeGreaterThan(prima + 20);
  await page.waitForTimeout(1000);
  await page.screenshot({ path: 'tests/.shots/giro1-r6.png' }).catch(() => {});
  const coperto = await page.evaluate(() => {
    const c = document.querySelector('.sn-sidebar-casella').getBoundingClientRect();
    const f = document.querySelector('.cd-area').getBoundingClientRect();
    return Math.round(f.bottom - c.top);
  });
  expect(coperto).toBeLessThanOrEqual(2);
});
