// #4508, giro 2: la correzione di un ricordo costa 2, e con quel costo si conta: a 1 esce da «Dal costo 2 in su» e finisce
// nella riga sbagliata di «Per costo».
import { test, expect } from '../../fixtures/electron.mjs';
import { home, chiedi } from '../../helpers/chatFinta.mjs';
import { prepara, contiDelGuardiano, usa } from './_guardianoFinto.mjs';

test('r5 una correzione della memoria si conta al suo costo, 2', async ({ app }) => {
  test.setTimeout(90_000);
  const page = await home(app);
  await expect.poll(() => app.evaluate(() => Boolean(globalThis.SN_FILO_MEMORY)), { timeout: 15_000 }).toBe(true);
  await app.evaluate(() => globalThis.SN_FILO_MEMORY.scriviLezione('È vegetariano', {}));
  await prepara(app, [{ toolCalls: [usa('c', 'CORREGGI_MEMORIA', { riga: 'È vegetariano', nuovo: 'È vegano' })] }, { text: 'Corretto.' }]);
  await chiedi(page, 'adesso sono vegano, non più vegetariano');
  await expect(page.locator('.dash-imparato')).toContainText('Ho corretto', { timeout: 20_000 });
  await page.waitForTimeout(1500);
  const c = await contiDelGuardiano(app);
  console.log('### correzione', JSON.stringify(c));
  expect(c.giudizi).toEqual({ 'CORREGGI_MEMORIA:default:2:passa': 1 });
});
