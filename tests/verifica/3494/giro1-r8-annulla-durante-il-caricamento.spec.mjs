// #3494: in un documento lungo si scrive già mentre le pagine arrivano, e allora si annulla anche.
import { test, expect, docx, riga, lancia, join, writeFileSync, cartellaTemporanea } from './comune.mjs';
import { aspettaFinestra } from '../../fixtures/electron.mjs';

test('r8 Ctrl+Z toglie ciò che si è scritto mentre il documento finisce di caricarsi', async ({ app }) => {
  const percorso = join(cartellaTemporanea('filo-documento-'), 'lungo.docx');
  writeFileSync(percorso, docx(Array.from({ length: 4000 }, (_, i) => riga(`Paragrafo numero ${i} con un po’ di testo per riempire la riga`)).join('')));
  await lancia(app, percorso);
  const page = await aspettaFinestra(app, (w) => w.url().startsWith('filo://documento/'), 'il documento non si è aperto');
  const prima = page.locator('.dc-p').first();
  await prima.click();
  await page.keyboard.press('Home');
  await page.keyboard.type('Scritto');
  await expect(prima).toHaveText(/^ScrittoParagrafo/);
  await page.keyboard.press('ControlOrMeta+z');
  // Le pagine continuano ad arrivare per una decina di secondi: l'annulla vale subito o appena finito.
  await expect(prima).toHaveText(/^Paragrafo/, { timeout: 25_000 });
});
