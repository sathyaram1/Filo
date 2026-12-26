// #3063 giro 1, r4: un social che mostra i commenti solo a chi è entrato (X, Facebook, Instagram), aperto in una scheda.
import { test, expect } from '../../fixtures/electron.mjs';
import { doc, tuttiICommenti } from './aiuti.mjs';

test('r4 i commenti già caricati nella scheda aperta arrivano, non l\'invito ad accedere', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  const url = testServer.html(doc(`<div id="r"></div><script>
    document.getElementById('r').innerHTML = document.cookie.includes('dentro=1')
      ? '<div class="x1">Il post</div>' + [0, 1, 2, 3, 4, 5].map((i) => '<div class="x7k"><span>amico' + i + '</span><span> io dico la cosa ' + i + '</span></div>').join('')
      : '<h1>Accedi per continuare</h1><p>Entra con la tua email</p>';</script>`));
  const page = await openTab(url);
  await page.evaluate(() => { document.cookie = 'dentro=1'; location.reload(); });
  await expect(page.locator('body')).toContainText('io dico la cosa 5');
  const r = await tuttiICommenti(app, url);
  expect(r.testo).toContain('io dico la cosa 0');
  expect(r.testo).toContain('io dico la cosa 5');
});
