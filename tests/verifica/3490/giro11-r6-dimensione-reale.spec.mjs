import { test, expect } from '../../fixtures/electron.mjs';
import { home } from '../../helpers/chatFinta.mjs';
import { finestraASchermo } from '../../helpers/gestiVeri.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';
import { apri } from './aiuti.mjs';

test('r6 — «Dimensione reale» porta il foglio alla sua misura vera', async ({ app }) => {
  await home(app);
  await finestraASchermo(app);
  const p = await apri(app, [{ testi: [[72, 700, 14, 'Una pagina qualunque']] }]);
  const foglio = p.locator('.page').first();
  const largo = () => foglio.evaluate((e) => Math.round(e.getBoundingClientRect().width));
  await expect.poll(largo).toBeGreaterThan(900);
  await foglio.click({ button: 'right', position: { x: 10, y: 10 } });
  const m = menuDi(p);
  await m.scegli('Dimensione reale');
  await m.locator('.sn-menu-sub .sn-menu-item', { hasText: 'Dimensione reale' }).first().click();
  // Un A4 è largo 595 punti tipografici: a misura vera 793 pixel.
  await expect.poll(largo, { timeout: 4000 }).toBeLessThan(810);
});
