// Prova temporanea (#1435): come raggruppa l'annulla una textarea nuda e quella della vista codice.
import { test, expect } from './fixtures/electron.mjs';

test('annulla della textarea', async ({ openTab }) => {
  const page = await openTab('filo://editor/codice.html');
  await page.waitForSelector('.cd-vuoto');
  const esiti = await page.evaluate(() => {
    const ta = document.createElement('textarea');
    document.body.appendChild(ta);
    ta.focus();
    return true;
  });
  expect(esiti).toBe(true);
  await page.keyboard.type('abc def');
  await page.keyboard.press('Control+z');
  const nuda = await page.evaluate(() => document.querySelector('body > textarea').value);
  console.log(`[prova] textarea nuda dopo un annulla: «${nuda}»`);
});
