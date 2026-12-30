// #2557.1 — un collegamento di posta incollato in un campo per indirizzi web resta un indirizzo che il campo accetta.
import { test, expect } from '../../fixtures/electron.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';

test('r1 un collegamento di posta incollato in un campo per indirizzi web è un valore valido', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, `<!doctype html><body style="padding:24px">
    <a id="mail" href="mailto:anna@esempio.test">scrivimi</a><p><input id="url" type="url" style="width:300px"></p></body>`);
  await page.locator('#mail').click({ button: 'right' });
  await menuDi(page).scegli('Condividi');
  await expect.poll(() => app.evaluate(({ clipboard }) => clipboard.readText())).toContain('anna@esempio.test');
  await page.locator('#url').click({ button: 'right' });
  await menuDi(page).incolla.click();
  await expect(page.locator('#url')).toHaveValue(/anna@esempio\.test$/);
  expect(await page.locator('#url').evaluate((el) => el.checkValidity())).toBe(true);
});
