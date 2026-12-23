// #1290.6, giro 1, rilievo 1: «Leggi tutto» che allunga il testo nello stesso nodo, come fanno i siti in React.
import { test, expect } from '../../fixtures/electron.mjs';
import { iconaTraduci } from '../../helpers/traduzione.mjs';
import { pagina, tradotta } from './pagine.mjs';

const LUNGO = 'ZZNEW the whole review, written by the site over the short one, at last.';

test('r1 il testo accorciato, solo nel suo paragrafo, si allunga e si traduce', async ({ app, openTab, testServer }) => {
  const page = await tradotta({ app, openTab, testServer }, pagina('<p id="t">ZZSHORT a review that is cut...</p><button id="b">Read more</button>',
    `document.getElementById("b").onclick = () => { document.getElementById("t").firstChild.nodeValue = ${JSON.stringify(LUNGO)}; };`));
  await expect(page.locator('#t')).toHaveText(/^IT ZZSHORT/);
  await page.locator('#b').click();
  await page.waitForTimeout(4000);
  console.log('DOPO', await page.locator('#t').textContent(), '| icona:', await (await iconaTraduci(app)).getAttribute('aria-label'));
  await expect(page.locator('#t')).toHaveText(/^IT ZZNEW/, { timeout: 1000 });
});

test('r1 il testo accorciato, col bottone nello stesso paragrafo, si allunga e si traduce', async ({ app, openTab, testServer }) => {
  const page = await tradotta({ app, openTab, testServer }, pagina('<p id="t">ZZSHORT a review that is cut... <button id="b">Read more</button></p>',
    `const nodo = document.getElementById("t").firstChild; document.getElementById("b").onclick = () => { nodo.nodeValue = ${JSON.stringify(LUNGO)}; };`));
  await expect(page.locator('#t')).toHaveText(/IT ZZSHORT/);
  await page.locator('#b').click();
  await page.waitForTimeout(4000);
  console.log('DOPO', await page.locator('#t').textContent(), '| icona:', await (await iconaTraduci(app)).getAttribute('aria-label'));
  await expect(page.locator('#t')).toHaveText(/IT ZZNEW/, { timeout: 1000 });
});
