// #1290.6, giro 1, rilievo 4: un'altra schermata del sito, scritta nell'indirizzo dopo «?» o «#», parte da sola.
import { test, expect } from '../../fixtures/electron.mjs';
import { blocksSent } from '../../helpers/traduzione.mjs';
import { pagina, tradotta } from './pagine.mjs';

async function nonParte({ app, openTab, testServer }, url) {
  const righe = Array.from({ length: 40 }, (_, i) => `<p class="r">ZZNEW line number ${i} of another screen of the same site.</p>`).join('');
  const page = await tradotta({ app, openTab, testServer }, pagina(`<a id="b" href="${url}">Another</a>`,
    `document.getElementById('b').onclick = (e) => { e.preventDefault(); history.pushState(null, '', ${JSON.stringify(url)}); metti(${JSON.stringify(righe)}); };`));
  const n = await blocksSent(app);
  await page.locator('#b').click();
  await expect(page.locator('.r')).toHaveCount(40);
  await page.waitForTimeout(4000);
  expect(await blocksSent(app)).toBe(n);
}

test('r4 un messaggio aperto in una posta (#inbox/…) non parte da solo', async ({ app, openTab, testServer }) => {
  await nonParte({ app, openTab, testServer }, '#inbox/FMfcg');
});
test('r4 un altro video (?v=…) non parte da solo', async ({ app, openTab, testServer }) => {
  await nonParte({ app, openTab, testServer }, '?v=secondo');
});
