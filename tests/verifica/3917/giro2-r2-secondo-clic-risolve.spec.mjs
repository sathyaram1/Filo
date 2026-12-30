// #3917 giro 2, r2: finito «Fidato e in coda», allo stesso posto compare «✓ Risolto»: un secondo clic chiude il lavoro.
import { test, expect } from '../../fixtures/electron.mjs';
import { apri, chiede, gesti } from './_gestione.mjs';

test('r2 un secondo clic nello stesso punto non chiude come risolta la pratica appena messa in coda', async ({ openTab }) => {
  const page = await openTab('filo://manage/manage.html');
  await apri(page, [chiede('a')], { ms: 120 });
  await page.evaluate(() => window.__mgTest.openDetail('a'));
  const b = await page.locator('#mgFidatoInCodaBtn').boundingBox();
  const [x, y] = [b.x + 30, b.y + b.height / 2];
  await page.mouse.click(x, y);
  await expect(page.locator('#mgToast')).toContainText('ed è nella Fila');
  await page.mouse.click(x, y);
  await page.waitForTimeout(500);
  expect(await gesti(page)).toEqual(['fiducia_segna:a']);
});
