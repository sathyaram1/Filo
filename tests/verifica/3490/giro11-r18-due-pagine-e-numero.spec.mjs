import { test, expect } from '../../fixtures/electron.mjs';
import { home } from '../../helpers/chatFinta.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';
import { apri } from './aiuti.mjs';

test('r18 — con due pagine affiancate, chi va a pagina 4 legge «4» e stampa la 4', async ({ app }) => {
  await home(app);
  const p = await apri(app, Array.from({ length: 8 }, (_, i) => ({ testi: [[72, 700, 14, `Testo del capitolo ${i + 1}`]] })));
  await p.evaluate(() => SN_PDF.strumento('due_pagine', {}));
  await p.waitForTimeout(600);
  await p.locator('#numero').click();
  await p.locator('#numeroScritto').fill('4');
  await p.keyboard.press('Enter');
  await p.waitForTimeout(600);
  expect.soft(await p.locator('#numero').innerText()).toBe('4 di 8');
  await p.locator('#numero').click({ button: 'right' });
  await expect.poll(() => menuDi(p).nomi(), { timeout: 5000 }).toContain('Stampa solo la pagina 4');
});
