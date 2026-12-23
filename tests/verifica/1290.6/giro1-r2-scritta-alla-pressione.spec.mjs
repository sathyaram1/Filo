// #1290.6, giro 1, rilievo 2: la sezione che il sito scrive quando il tasto scende, prima che il clic sia finito.
import { test, expect } from '../../fixtures/electron.mjs';
import { pagina, tradotta, TRADOTTO } from './pagine.mjs';

test('r2 menu che si apre alla pressione del mouse', async ({ app, openTab, testServer }) => {
  const page = await tradotta({ app, openTab, testServer }, pagina('<button id="b">Menu</button>',
    'document.getElementById("b").onpointerdown = () => metti(T);'));
  await page.locator('#b').click({ delay: 90 });
  await expect(page.locator('#t')).toHaveText(TRADOTTO, { timeout: 5000 });
});

test('r2 intestazione che si apre con Invio', async ({ app, openTab, testServer }) => {
  const page = await tradotta({ app, openTab, testServer }, pagina('<div role="button" tabindex="0" id="b">Section</div>',
    'document.getElementById("b").onkeydown = (e) => { if (e.key === "Enter") metti(T); };'));
  await page.locator('#b').press('Enter', { delay: 90 });
  await expect(page.locator('#t')).toHaveText(TRADOTTO, { timeout: 5000 });
});
