// Sonda del giro 1: numeri, non asserzioni.
import { test } from '../../fixtures/electron.mjs';
import { blocksSent, stubTranslationProvider } from '../../helpers/traduzione.mjs';
import { pagina, tradotta } from '../1290.6/pagine.mjs';

test.setTimeout(120000);

for (const ritardo of [0, 1000]) {
  test(`orologio che batte ogni secondo, modello in ${ritardo} ms`, async ({ app, openTab, testServer }) => {
    const page = await tradotta({ app, openTab, testServer }, pagina('<p id="o">Updated 1 seconds ago by the site.</p><button id="b">Like</button>', `
      let i = 1; setInterval(() => { document.getElementById('o').firstChild.nodeValue = 'Updated ' + (++i) + ' seconds ago by the site.'; }, 1000);`));
    await stubTranslationProvider(app, ritardo);
    const n0 = await blocksSent(app);
    await page.waitForTimeout(5000);
    const n1 = await blocksSent(app);
    const visti = [];
    await page.locator('#b').click();
    for (let k = 0; k < 24; k++) { visti.push(await page.locator('#o').textContent()); await page.waitForTimeout(250); }
    const n2 = await blocksSent(app);
    console.log('SONDA', ritardo, 'senza tocco', n1 - n0, 'un clic', n2 - n1, visti.join(' | '));
  });
}

test('torna all\'elenco già tradotto', async ({ app, openTab, testServer }) => {
  const page = await tradotta({ app, openTab, testServer }, pagina('<main id="v"></main>', `
    const v = document.getElementById('v');
    const righe = (q) => Array.from({ length: 40 }, (_, i) => '<p class="r">ZZ' + q + ' line ' + i + ' of this screen.</p>').join('');
    const vista = () => { v.innerHTML = location.hash.startsWith('#inbox/') ? righe('MSG') + '<a id="su" href="#inbox">Back</a>' : righe('ELENCO') + '<a id="giu" href="#inbox/uno">Open</a>'; };
    vista(); addEventListener('hashchange', vista);`));
  const n0 = await blocksSent(app);
  await page.locator('#giu').click(); await page.waitForTimeout(4000);
  const n1 = await blocksSent(app);
  await page.locator('#su').click(); await page.waitForTimeout(4000);
  const n2 = await blocksSent(app);
  await page.locator('#giu').click(); await page.waitForTimeout(4000);
  console.log('SONDA indietro: aperto', n1 - n0, 'tornato', n2 - n1, 'riaperto', await blocksSent(app) - n2);
});
