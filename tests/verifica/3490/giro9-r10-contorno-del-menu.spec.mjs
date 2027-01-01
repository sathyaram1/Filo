import { test, expect } from '../../fixtures/electron.mjs';
import { home } from '../../helpers/chatFinta.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';
import { apri } from './aiuti.mjs';

test('r10 — il contorno che mostra su cosa agirà il menu sta attorno al testo scelto', async ({ app }) => {
  test.setTimeout(60_000);
  await home(app);
  const p = await apri(app, [{ testi: [[90, 700, 11, 'IBAN IT60X0542811101000000123456']] }]);
  const riga = p.locator('.textLayer span', { hasText: 'IBAN' }).first();
  await riga.click({ clickCount: 3 });
  const testo = await riga.boundingBox();
  await p.mouse.click(testo.x + testo.width / 2, testo.y + testo.height / 2, { button: 'right' });
  const menu = menuDi(p);
  await menu.locator('.sn-menu-griglia [data-sn-verbo="copy"]').hover();
  const contorno = await menu.locator('.sn-menu-bersaglio').first().boundingBox();
  const dice = `testo ${JSON.stringify(testo)}, contorno ${JSON.stringify(contorno)}`;
  expect(Math.abs(contorno.x - testo.x), dice).toBeLessThan(12);
  expect(Math.abs(contorno.width - testo.width), dice).toBeLessThan(24);
});
