// r6 — «Torna al driver di prima» dice che ci sta lavorando, e un secondo clic non apre un secondo giro.
import { test, expect } from '../../fixtures/electron.mjs';
import { home } from '../../helpers/chatFinta.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';
import { windowsFinto, sis, mettiSis, proponi, bolla } from './finto.mjs';

test('r6 mentre torna il driver di prima il messaggio lo dice, e il permesso si chiede una volta', async ({ app }) => {
  await windowsFinto(app, { installati: [], offerte: { windows: [] } });
  const casa = await home(app);
  await proponi(app, {});
  await bolla(casa, 'proposta').getByRole('button', { name: 'Sistema tutto' }).click();
  const r = bolla(casa, 'resoconto');
  await expect(r).toContainText('Ho installato', { timeout: 15_000 });
  await mettiSis(app, { lento: 5000 });
  await r.locator('.filo-spiega').click();
  const righe = casa.locator('.filo-spiega-riquadro').last();
  const riga = righe.locator('.dash-salute-riga').first();
  const prima = `${await r.innerText()}${await righe.innerText()}`;
  await riga.click({ button: 'right' });
  await menuDi(casa).scegli('Torna al driver di prima');
  await casa.waitForTimeout(1500);
  const durante = `${await r.innerText()}${await righe.innerText()}`;
  await riga.click({ button: 'right' });
  if ((await menuDi(casa).scritte()).includes('Torna al driver di prima')) await menuDi(casa).scegli('Torna al driver di prima');
  await casa.waitForTimeout(1000);
  expect.soft(await sis(app, 'permessi')).toBe(2); // il giro e il ritorno
  expect(durante).not.toBe(prima);
});
