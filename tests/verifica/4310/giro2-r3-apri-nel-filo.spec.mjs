import { test, expect } from '../../fixtures/electron.mjs';
import { apriHome, cella, strumento } from './aiuti.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';

test('r3 il tasto destro su un documento della griglia offre «Apri nel filo»', async ({ app }) => {
  const page = await apriHome(app);
  await strumento(app, page, 'scrivi un appunto', 'SALVA_APPUNTO', { testo: 'La rivoluzione francese in breve', contesto: 'Storia', nuovo: true });
  await page.reload();
  const doc = cella(page, 'editor').locator('.dash-carta-voce').first();
  await expect(doc).toBeVisible({ timeout: 10_000 });
  await doc.click({ button: 'right' });
  await page.waitForTimeout(600);
  const voci = await menuDi(page).valuta(() => [...document.querySelectorAll('.sn-menu-item')].map((x) => x.innerText || x.dataset.tip || x.title || x.getAttribute('aria-label')));
  expect(voci.join('|')).toContain('Apri nel filo');
});
