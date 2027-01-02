import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, chiamateAlModello } from '../../helpers/chatFinta.mjs';
import { apri } from './aiuti.mjs';

test('r18 — con due pagine affiancate, chi va a pagina 4 e fa una domanda la fa su pagina 4', async ({ app }) => {
  await home(app);
  const p = await apri(app, Array.from({ length: 8 }, (_, i) => ({ testi: [[72, 700, 14, `Testo del capitolo ${i + 1}`]] })));
  await p.evaluate(() => SN_PDF.strumento('due_pagine', {}));
  await p.waitForTimeout(600);
  await p.locator('#numero').click();
  await p.locator('#numeroScritto').fill('4');
  await p.keyboard.press('Enter');
  await p.waitForTimeout(600);
  expect.soft(await p.locator('#numero').innerText()).toBe('4 di 8');
  await modelloFinto(app, [{ text: 'Ecco.' }]);
  await p.locator('#domanda').fill('spiegami questa pagina');
  await p.keyboard.press('Enter');
  await expect.poll(async () => (await chiamateAlModello(app)).length, { timeout: 15_000 }).toBeGreaterThan(0);
  expect(JSON.stringify(await chiamateAlModello(app))).toContain('Testo del capitolo 4');
});
