// #3493 giro 1 — Ctrl+Z toglie l'ultimo cambio anche quando il cursore non sta nel testo.
import { test, expect } from '../../fixtures/electron.mjs';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { apri } from './aiuti.mjs';

const CASI = [
  ['una cella della tabella', 'misure.csv', 'nome;peso\nA;12\nB;9\n', async (page) => {
    await page.locator('.lf-t-riga').first().locator('.lf-t-cella').nth(1).dblclick();
    await page.keyboard.press('Control+a'); await page.keyboard.type('77'); await page.keyboard.press('Enter');
  }],
  ['un valore delle voci', 'dati.json', '{\n  "porta": 8080,\n  "nome": "Filo"\n}\n', async (page) => {
    await page.locator('.lf-v-riga', { hasText: 'porta' }).locator('.lf-v-valore').dblclick();
    await page.keyboard.press('Control+a'); await page.keyboard.type('9090'); await page.keyboard.press('Enter');
  }],
  ['una casella spuntata', 'LEGGIMI.md', '# Da fare\n\n- [ ] scarica i dati\n', (page) => page.locator('.lf-md input[type=checkbox]').first().click()],
  ['una proposta cliccata', 'rotto.json', '{\n  "a": 1\n  "b": 2\n}\n', (page) => page.locator('.cd-proposta').first().click()],
];

for (const [cosa, nome, testo, cambia] of CASI) {
  test(`r2 Ctrl+Z annulla ${cosa}`, async ({ app }) => {
    const file = join(cartellaTemporanea('filo-3493-'), nome);
    writeFileSync(file, testo);
    const page = await apri(app, file);
    await cambia(page);
    await expect.poll(() => readFileSync(file, 'utf8')).not.toBe(testo);
    await page.keyboard.press('Control+z');
    await expect.poll(() => readFileSync(file, 'utf8')).toBe(testo);
  });
}
