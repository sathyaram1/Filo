// Giro 3, rilievo 1: righe di saldo contate come movimenti, e fogli di riepilogo dove ogni voce comincia per «Totale».
import { test, expect, aspettaFinestra } from '../../fixtures/electron.mjs';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { cartellaInCasa } from '../../helpers/percorsi.mjs';
import { home } from '../../helpers/chatFinta.mjs';

const MOVIMENTI = Array.from({ length: 20 }, (_, i) => `${String(i + 1).padStart(2, '0')}/01/2026;Spesa ${i};-10,00;${1000 - 10 * (i + 1)},00`).join('\n');
for (const [cosa, testo, righe, somma] of [
  ['il saldo finale nella colonna degli importi non è un movimento', `Data;Descrizione;Importo;Saldo\n${MOVIMENTI}\n31/01/2026;SALDO FINALE;800,00;\n`, '20 righe', '-200,00'],
  ['un riepilogo di tre totali ha le sue voci', 'Voce;Importo\nTotale demolizioni;4.200,00\nTotale impianti;9.300,00\nTotale generale;13.500,00\n', '2 righe', '13.500,00'],
  ['un riepilogo di cinque totali non conta due volte quello generale', 'Voce;Importo\nTotale demolizioni;4.200,00\nTotale murature;12.800,00\nTotale impianti;9.300,00\nTotale serramenti;7.100,00\nTotale generale;33.400,00\n', '4 righe', '33.400,00'],
]) {
  test(`r1 ${cosa}`, async ({ app }) => {
    const file = join(cartellaInCasa('filo-foglio-'), 'conti.csv');
    writeFileSync(file, testo);
    await home(app);
    await app.evaluate(({ app: a }, p) => { a.emit('second-instance', {}, ['electron', '.', p], process.cwd()); }, file);
    const page = await aspettaFinestra(app, (w) => w.url().startsWith('filo://foglio/'), 'il foglio non si è aperto');
    await expect(page.locator('.fg-corpo .fg-riga').first()).toBeVisible();
    await page.locator('.fg-t', { hasText: 'Importo' }).click({ modifiers: ['ControlOrMeta'] });
    await expect.soft(page.locator('#stato')).toContainText(righe);
    await expect(page.locator('#stato')).toContainText(new RegExp(`somma ${somma.replace(/\./g, '\\.').replace(/,00$/, '')}(,00)?media`));
  });
}
