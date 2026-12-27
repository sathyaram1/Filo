// #3495 giro 2, r2 — un importo calcolato che cade a mezzo centesimo si legge come in Excel, non un centesimo sotto.

import { test, expect, aspettaFinestra } from '../../fixtures/electron.mjs';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { cartellaInCasa } from '../../helpers/percorsi.mjs';
import { home } from '../../helpers/chatFinta.mjs';
import { xlsx } from '../../helpers/fogliFinti.mjs';

test('r2 gli importi calcolati hanno gli stessi centesimi che mostra Excel', async ({ app }) => {
  const file = join(cartellaInCasa('filo-foglio-'), 'preventivo.xlsx');
  // I valori sono quelli che Excel scrive nel file per 59,75 × 630,26, 34,25 × 763,06 e 3,59 × 447,50.
  writeFileSync(file, xlsx([{ nome: 'Lavori', righe: [
    ['Voce', 'Quantità', 'Prezzo', 'Importo'],
    ['Murature', 59.75, 630.26, { n: '37658.034999999996', s: 1, f: 'B2*C2' }],
    ['Intonaci', 34.25, 763.06, { n: '26134.804999999997', s: 1, f: 'B3*C3' }],
    ['Tubi', 3.59, 447.5, { n: '1606.5249999999999', s: 1, f: 'B4*C4' }],
  ] }]));
  await home(app);
  await app.evaluate(({ app: a }, p) => { a.emit('second-instance', {}, ['electron', '.', p], process.cwd()); }, file);
  const page = await aspettaFinestra(app, (w) => /^filo:\/\/foglio\//.test(w.url()), 'il foglio non si è aperto nel lettore');
  const righe = page.locator('.fg-corpo .fg-riga');
  await expect(righe.nth(0)).toContainText('37.658,04');
  await expect(righe.nth(1)).toContainText('26.134,81');
  await expect(righe.nth(2)).toContainText('1.606,53');
});
