// Compilando un campo i trattini si accorciano di quanto occupa il testo: la riga resta una.
import { test, expect, docx, apri } from './comune.mjs';

test('r3 riga di un modulo: compilata, occupa lo spazio che occupava vuota', async ({ app }) => {
  const page = await apri(app, 'modulo.docx', docx([
    'Codice fiscale ____________________________ residente a ______________ in via ______________ n. ____']));
  const campo = page.locator('.dc-campo').first();
  const prima = (await campo.boundingBox()).width;
  await campo.click();
  await page.keyboard.type('BNCNNA80C52G702X');
  await expect(page.locator('.dc-p')).toContainText('BNCNNA80C52G702X');
  expect(Math.abs((await campo.boundingBox()).width - prima)).toBeLessThan(prima * 0.08);
});
