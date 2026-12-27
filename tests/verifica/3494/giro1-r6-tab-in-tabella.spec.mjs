// #3494: Tab in una cella scritta passa alla cella dopo, come in Word e come già fa da una cella vuota.
import { test, expect, apri, docx, riga } from './comune.mjs';

const cella = (t) => `<w:tc><w:tcPr><w:tcW w:w="4000" w:type="dxa"/></w:tcPr>${riga(t)}</w:tc>`;
const TABELLA = `<w:tbl><w:tblPr><w:tblW w:w="8000" w:type="dxa"/></w:tblPr><w:tblGrid><w:gridCol w:w="4000"/><w:gridCol w:w="4000"/></w:tblGrid><w:tr>${cella('Canone')}${cella('750')}</w:tr><w:tr>${cella('Spese')}${cella('90')}</w:tr></w:tbl>`;

test('r6 Tab in una cella scritta va alla cella dopo', async ({ app }) => {
  const page = await apri(app, 'tabella.docx', docx(riga('Importi') + TABELLA + riga('Fine')));
  await page.locator('td', { hasText: 'Canone' }).click();
  await page.keyboard.press('End');
  await page.keyboard.press('Tab');
  await page.keyboard.press('End');
  await page.keyboard.type(',50');
  await expect(page.locator('td').nth(1)).toHaveText('750,50');
  await expect(page.locator('td').nth(0)).toHaveText('Canone');
});
