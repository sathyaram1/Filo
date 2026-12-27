// Un punto o un trattino basso scritto in un campo fatto degli stessi segni resta: indirizzi email, date, telefoni.
import { test, expect, docx, odt, apri } from './comune.mjs';

const RIGHE = ['Email: ........................................', 'Nome utente: ______________________________'];

for (const [nome, fai] of [['modulo.docx', docx], ['modulo.odt', odt]]) test(`r1 ${nome}: l'indirizzo scritto nel campo coi puntini resta quello scritto`, async ({ app }) => {
  const page = await apri(app, nome, fai(RIGHE));
  await page.locator('.dc-p').nth(0).locator('.dc-campo').click();
  await page.keyboard.type('anna.verdi@posta.it');
  await page.keyboard.press('Tab');
  await page.keyboard.type('anna_verdi');
  await expect(page.locator('.dc-p').nth(1)).toContainText('verdi');
  await expect.soft(page.locator('.dc-p').nth(0)).toContainText('anna.verdi@posta.it');
  await expect.soft(page.locator('.dc-p').nth(1)).toContainText('anna_verdi');
});
