// Un documento vuoto senza nemmeno un paragrafo (come lo creano alcuni programmi) si può scrivere.
import { test, expect, docx, apri } from './comune.mjs';

test('r4 documento senza paragrafi: ci si scrive', async ({ app }) => {
  const page = await apri(app, 'vuoto.docx', docx([]));
  await page.locator('.dc-corpo').first().click();
  await page.keyboard.type('Ciao');
  await expect(page.locator('.dc-corpo').first()).toContainText('Ciao');
});
