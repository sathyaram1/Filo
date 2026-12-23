// Esplorazione del giro 2 di #2604: si cancella prima della critica.
import { test, expect } from '../../fixtures/electron.mjs';

for (const [a, b] of [['1. ', '- '], ['- ', '1. ']]) {
  test(`ripensamento ${a}${b}`, async ({ openTab }) => {
    const page = await openTab('filo://editor/editor.html');
    await page.waitForSelector('#doc');
    await page.locator('#doc').click();
    await page.keyboard.type(`${a}uno`);
    await page.keyboard.press('Enter');
    await page.keyboard.press('Enter');
    await page.keyboard.type(`${b}${a}due`);
    expect(await page.locator('#doc li').allTextContents()).toEqual(['uno', 'due']);
  });
}
