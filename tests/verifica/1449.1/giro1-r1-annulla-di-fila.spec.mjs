// Giro 1 di #1449.1, rilievo 1: più correzioni annullate insieme (Ctrl+Z di fila, prima che l'Aiuto rilegga il campo).

import { test, expect } from '../../fixtures/electron.mjs';
import { paginaDellAiuto } from '../../helpers/riquadri.mjs';
import { FATTA, pagina, parere, prepara, valuta } from './aiuti.mjs';

test('r1 due correzioni annullate con due Ctrl+Z di fila, una toglieva una parola di troppo: si riapplica e non raddoppia', async ({ app, openTab, testServer }) => {
  test.setTimeout(120_000);
  await prepara(app, [['', parere('Refusi.', [['mei amici', 'miei amici'], ['più migliori', 'migliori']])]]);
  const page = await testServer.openReady(openTab, pagina('<textarea id="t" style="width:500px;height:100px"></textarea>'));
  const T0 = 'I mei amici sono più migliori di me.';
  await page.fill('#t', T0);
  await valuta(page, '#t');
  const A = await paginaDellAiuto(app, page);
  const c = A.locator('.sn-sidebar-correzione');
  await expect(c).toHaveCount(2, { timeout: 20_000 });
  for (let i = 0; i < 2; i++) { await c.nth(i).click(); await expect(c.nth(i)).toHaveClass(FATTA); }
  await page.locator('#t').click();
  await page.keyboard.press('ControlOrMeta+z');
  await page.keyboard.press('ControlOrMeta+z');
  await expect(page.locator('#t')).toHaveValue(T0);
  await expect(c.first()).not.toHaveClass(FATTA);
  await c.last().click();
  await expect(page.locator('#t'), 'un clic la riapplica').toHaveValue('I mei amici sono migliori di me.');
  await expect(c.last()).toHaveClass(FATTA);
});
