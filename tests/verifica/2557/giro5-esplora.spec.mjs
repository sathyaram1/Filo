import { test, expect } from '../../fixtures/electron.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';

const PAGINA = `<!doctype html><html><head><title>Prova</title></head><body style="padding:24px;font:16px sans-serif">
<video id="v" src="https://media.test/film.mp4" controls width="200" height="100"></video>
<p><input id="max" maxlength="10"></p></body></html>`;

test('campo con un massimo di caratteri: Incolla come Ctrl+V', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, PAGINA);
  await app.evaluate(({ clipboard }) => clipboard.writeText('0123456789ABCDEF'));
  await page.locator('#max').click({ button: 'right' });
  await menuDi(page).incolla.click();
  await expect(page.locator('#max')).toHaveValue(/^0123456789/);
  expect(await page.locator('#max').inputValue()).toBe('0123456789');
});

test('video condiviso', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, PAGINA);
  await page.locator('#v').click({ button: 'right', position: { x: 30, y: 30 } });
  await menuDi(page).scegli('Condividi');
  await page.waitForTimeout(600);
  const t = await app.evaluate(async ({ clipboard }) => { const v = await clipboard.read(); return [await clipboard.readText(), v.flatMap((x) => x.types)]; });
  console.log('>> video', JSON.stringify(t));
  expect(t[0]).toBe('https://media.test/film.mp4');
  expect(t[1]).toContain('text/html');
});
