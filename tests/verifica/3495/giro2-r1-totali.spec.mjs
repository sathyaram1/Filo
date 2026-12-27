// #3495 giro 2, r1 — la somma della colonna quando nel file c'è già una riga di totale, o un movimento che le somiglia.

import { test, expect, aspettaFinestra } from '../../fixtures/electron.mjs';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { cartellaInCasa } from '../../helpers/percorsi.mjs';
import { home } from '../../helpers/chatFinta.mjs';

async function sommaDi(app, colonna, testo) {
  const file = join(cartellaInCasa('filo-foglio-'), 'conti.csv');
  writeFileSync(file, testo);
  await home(app);
  await app.evaluate(({ app: a }, p) => { a.emit('second-instance', {}, ['electron', '.', p], process.cwd()); }, file);
  const page = await aspettaFinestra(app, (w) => /^filo:\/\/foglio\//.test(w.url()), 'il foglio non si è aperto nel lettore');
  await expect(page.locator('.fg-corpo .fg-riga').first()).toBeVisible();
  await page.locator('.fg-t', { hasText: colonna }).click({ modifiers: ['ControlOrMeta'] });
  return page.locator('#stato');
}

for (const nome of ['TOT', 'Tot.', 'TOT. GENERALE']) {
  test(`r1 la riga «${nome}» in fondo non si somma alle sue voci`, async ({ app }) => {
    const stato = await sommaDi(app, 'Euro', `Voce;Euro\nPane;10\nLatte;20\nUova;5\n${nome};35\n`);
    await expect(stato).toContainText(/somma\s*35(?!\d)/);
  });
}

test('r1 col totale scritto in cima le voci sotto restano righe del foglio', async ({ app }) => {
  const stato = await sommaDi(app, 'Euro', 'Voce;Euro\nTotale;35\nPane;10\nLatte;20\nUova;5\n');
  await expect(stato).toContainText(/somma\s*35(?!\d)/);
});

test('r1 le voci aggiunte sotto il totale entrano nella somma', async ({ app }) => {
  const stato = await sommaDi(app, 'Euro', 'Voce;Euro\nPane;10\nLatte;20\nTotale;30\nUova;5\nBurro;7\n');
  await expect(stato).toContainText(/somma\s*42(?!\d)/);
});

test('r1 un pagamento descritto solo «TOTAL» resta un movimento', async ({ app }) => {
  const stato = await sommaDi(app, 'Importo', 'Data;Descrizione;Importo\n13/01/2025;CONAD;-10,00\n14/02/2025;TOTAL;-50,00\n15/02/2025;Bar;-2,00\n16/02/2025;Farmacia;-12,00\n');
  await expect(stato).toContainText(/somma\s*-74/);
});
