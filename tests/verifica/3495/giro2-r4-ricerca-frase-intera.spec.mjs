// #3495 giro 2, r4 — la riga che contiene la frase cercata viene prima di quelle che ne hanno solo le parole.

import { test, expect, aspettaFinestra } from '../../fixtures/electron.mjs';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { cartellaInCasa } from '../../helpers/percorsi.mjs';
import { home } from '../../helpers/chatFinta.mjs';

test('r4 il primo risultato è la voce cercata, non una riga con le stesse parole sparse', async ({ app }) => {
  const file = join(cartellaInCasa('filo-foglio-'), 'preventivo.csv');
  const voci = Array.from({ length: 90 }, (_, i) => `Voce impianti numero ${i + 1};${i + 1 === 10 ? '77,13' : `${i + 2},50`}`);
  writeFileSync(file, `Voce;Quantità\n${voci.join('\n')}\n`);
  await home(app);
  await app.evaluate(({ app: a }, p) => { a.emit('second-instance', {}, ['electron', '.', p], process.cwd()); }, file);
  const page = await aspettaFinestra(app, (w) => /^filo:\/\/foglio\//.test(w.url()), 'il foglio non si è aperto nel lettore');
  await expect(page.locator('.fg-corpo .fg-riga').first()).toBeVisible();
  await page.keyboard.press('ControlOrMeta+f');
  await page.keyboard.type('voce impianti numero 77');
  await expect(page.locator('.fg-trovata').first()).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(page.locator('.fg-valore, #valore').or(page.locator('.fg-corpo .fg-c[class*="scelt"]')).first()).toBeVisible();
  await expect(page.locator('.fg-trovata').first()).toContainText('numero 77');
});
