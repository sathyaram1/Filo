import { test, expect } from '../../fixtures/electron.mjs';
import { apriHome, cella } from './aiuti.mjs';

test('r2: l\'ora rimpicciolita a una casella dice la data una volta sola', async ({ app }) => {
  const page = await apriHome(app);
  for (let i = 0; i < 2; i++) {
    await cella(page, 'ora').click({ button: 'right', position: { x: 20, y: 20 } });
    await page.locator('.dash-sis-box').getByText('Più piccola').click();
    await page.waitForTimeout(500);
  }
  const largo = (await cella(page, 'ora').boundingBox()).width;
  expect(largo).toBeLessThan((await cella(page, 'batteria').boundingBox()).width + 4);
  const giorno = String(new Date().getDate());
  const righe = (await cella(page, 'ora').innerText()).split('\n').filter((r) => !r.includes(':') && new RegExp(`\\b${giorno}\\b`).test(r));
  expect(righe).toHaveLength(1);
});
