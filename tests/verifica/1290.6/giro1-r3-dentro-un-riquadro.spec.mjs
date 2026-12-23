// #1290.6, giro 1, rilievo 3: «Load comments» premuto dentro un riquadro incorporato già tradotto.
import { test, expect } from '../../fixtures/electron.mjs';
import { iconaTraduci } from '../../helpers/traduzione.mjs';
import { pagina, tradotta, TRADOTTO } from './pagine.mjs';

test('r3 il testo scritto al clic dentro un riquadro si traduce da solo', async ({ app, openTab, testServer }) => {
  const src = testServer.html(pagina('<button id="b" onclick="metti(T)">Load comments</button>')).replace('127.0.0.1', 'blocked.test');
  const page = await tradotta({ app, openTab, testServer }, pagina(`<iframe id="emb" src="${src}" style="width:620px;height:320px"></iframe>`));
  const r = page.frameLocator('#emb');
  await expect(r.locator('#p1')).toHaveText(/^IT /, { timeout: 15000 });
  await r.locator('#b').click();
  await page.waitForTimeout(4000);
  console.log('ICONA', await (await iconaTraduci(app)).getAttribute('aria-label'));
  await expect(r.locator('#t')).toHaveText(TRADOTTO, { timeout: 1000 });
});
