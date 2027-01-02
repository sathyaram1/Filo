import { test, expect } from '../../fixtures/electron.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';
import { apriHome, cella, posti, trascina } from './aiuti.mjs';

test('r1: Ctrl+Z rimette a posto un\'app appena spostata col trascinamento', async ({ app }) => {
  const page = await apriHome(app);
  const prima = await posti(page);
  await trascina(page, cella(page, 'scaricamenti'), cella(page, 'batteria'));
  await expect.poll(() => posti(page)).not.toBe(prima);
  await page.keyboard.press('Control+z');
  await expect.poll(() => posti(page), { timeout: 4000 }).toBe(prima);
});

test('r1: Ctrl+Z rimette nella griglia un\'app appena lasciata sul «+»', async ({ app }) => {
  const page = await apriHome(app);
  const prima = await posti(page);
  await trascina(page, cella(page, 'scaricamenti'), page.locator('#altroPiu'));
  await expect.poll(() => posti(page)).not.toBe(prima);
  await page.keyboard.press('Control+z');
  await expect.poll(() => posti(page), { timeout: 4000 }).toBe(prima);
});

test('r1: Ctrl+Z dopo il lucchetto rimette la barra, non disfa una mossa di prima', async ({ app }) => {
  const page = await apriHome(app);
  await cella(page, 'scaricamenti').click({ button: 'right' });
  await menuDi(page).scegli('Togli dalla griglia');
  await expect(cella(page, 'scaricamenti')).toHaveCount(0);
  const senza = await posti(page);
  await page.locator('#lucchettoApp').click();
  await expect(page.locator('#dash')).toHaveClass(/sciolta/);
  await page.locator('#input').focus();
  await page.keyboard.press('Control+z');
  await expect(page.locator('#dash')).not.toHaveClass(/sciolta/, { timeout: 4000 });
  expect(await posti(page)).toBe(senza);
});
