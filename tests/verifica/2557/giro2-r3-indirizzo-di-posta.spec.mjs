// #2557 giro 2 — un indirizzo di posta copiato puntando il collegamento, incollato nel campo dell'email.

import { test, expect } from '../../fixtures/electron.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';

const PAGINA = '<!doctype html><html><body style="padding:24px;font:16px sans-serif"><p><a id="posta" href="mailto:mario@esempio.test">scrivimi</a></p><input id="email" type="email" style="width:300px"></body></html>';

test('r3 nel campo dell\'email arriva un indirizzo che il campo accetta', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, PAGINA);
  await page.locator('#posta').click({ button: 'right' });
  await menuDi(page).scegli('Condividi');
  await expect.poll(() => app.evaluate(({ clipboard }) => clipboard.readText())).toContain('mario@esempio.test');
  await page.locator('#email').click({ button: 'right' });
  await menuDi(page).incolla.click();
  await expect(page.locator('#email')).toHaveValue(/mario@esempio\.test/);
  expect(await page.locator('#email').evaluate((e) => [e.value, e.checkValidity()])).toEqual(['mario@esempio.test', true]);
});
