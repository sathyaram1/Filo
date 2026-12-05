// Verifica #1816, giro 1, rilievo 1: una pagina che si chiama come un'azione (reset, verify, cancel, delete) con i soli
// parametri di tracciamento o di vista che ogni link condiviso si porta dietro non è un comando: il menu non avvisa.
import { test, expect } from '../../fixtures/electron.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';

const COMUNI = [
  'https://www.npmjs.com/package/reset?activeTab=readme',
  'https://blog.example.com/how-to/verify?utm_source=newsletter&utm_medium=email',
  'https://learn.microsoft.com/en-us/graph/api/delete?view=graph-rest-1.0',
  'https://www.ikea.com/it/it/customer-service/cancel?ref=footer',
];

test('r1 un nome di pagina d’azione coi parametri di tracciamento non dà l’avviso d’azione', async ({ openTab, testServer }) => {
  const link = COMUNI.map((u, i) => `<p><a id="l${i}" href="${u}">Link ${i}</a></p>`).join('');
  const page = await testServer.openReady(openTab, `<!doctype html><html><body style="padding:24px;font:16px sans-serif">${link}</body></html>`);
  const conAvviso = [];
  for (let i = 0; i < COMUNI.length; i++) {
    await page.locator('#l' + i).click({ button: 'right' });
    await expect(menuDi(page).locator('.sn-menu .sn-menu-inline[data-subject="link"]')).toBeVisible();
    await page.waitForTimeout(400);
    if (await menuDi(page).locator('.sn-menu .sn-menu-link-warn').count()) conAvviso.push(COMUNI[i]);
    await page.keyboard.press('Escape');
    await expect(menuDi(page).locator('.sn-menu')).toHaveCount(0);
  }
  expect(conAvviso).toEqual([]);
});
