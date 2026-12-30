// #3848 giro 7 — r5: senza un modello la frase torna doppia dopo un comando del terminale.
import { test, expect } from '../../fixtures/electron.mjs';

const FRASE = /preparando il tuo accesso/i;
const volte = (home) => home.locator('#homeMessage:visible, #bubbles .dash-bubble-filo:visible')
  .evaluateAll((l) => l.filter((e) => /preparando il tuo accesso/i.test(e.textContent)).length);

test('r5 dopo «ciao» e un comando del terminale la frase si legge ancora una volta sola', async ({ app, openTab }) => {
  await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ apiKeys: { openrouter: '' }, openWeightsOnly: false }));
  const home = await openTab('filo://newtab/');
  await expect(home.locator('#homeMessage')).toContainText(FRASE, { timeout: 30_000 });
  await expect.poll(() => home.evaluate(() => window.SN_DASH_TERMINALE?.isEnabled?.() === true), { timeout: 8_000 }).toBe(true);
  await home.fill('#input', 'ciao');
  await home.press('#input', 'Enter');
  await expect(home.locator('#bubbles .dash-bubble-filo').last()).toContainText(FRASE, { timeout: 15_000 });
  await expect.poll(() => volte(home)).toBe(1);
  await home.fill('#input', '/echo prova');
  await home.press('#input', 'Enter');
  await expect(home.locator('#bubbles')).toContainText(/prova/, { timeout: 15_000 });
  await home.waitForTimeout(1500);
  await home.screenshot({ path: 'tests/.shots/3848-g7-frase.png' });
  expect(await volte(home)).toBe(1);
});
