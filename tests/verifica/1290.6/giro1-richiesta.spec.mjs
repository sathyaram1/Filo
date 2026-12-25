// #1290.6, giro 1: la richiesta rifatta coi passi dell'utente, e ciò che non deve partire.
import { test, expect } from '../../fixtures/electron.mjs';
import { blocksSent, clickTranslateIcon, toasts } from '../../helpers/traduzione.mjs';
import { pagina, tradotta, TRADOTTO } from './pagine.mjs';

const SHOW_MORE = pagina('<button id="b" onclick="metti(T)">Show more</button>');

test('Show more, di serie', async ({ app, openTab, testServer }) => {
  const page = await tradotta({ app, openTab, testServer }, SHOW_MORE);
  await page.locator('#b').click();
  await expect(page.locator('#t')).toHaveText(TRADOTTO, { timeout: 3000 });
});

test('Show more, solo quando apro', async ({ app, openTab, testServer }) => {
  const page = await tradotta({ app, openTab, testServer }, SHOW_MORE, { solo: true });
  await page.locator('#b').click();
  await expect(page.locator('#t')).toHaveText(TRADOTTO, { timeout: 3000 });
});

test('una sezione che si riempie quando si apre', async ({ app, openTab, testServer }) => {
  const page = await tradotta({ app, openTab, testServer },
    pagina('<details ontoggle="if (this.open) this.querySelector(\'div\').innerHTML = T"><summary id="b">More</summary><div></div></details>'));
  await page.locator('#b').click();
  await expect(page.locator('#t')).toHaveText(TRADOTTO, { timeout: 3000 });
});

test('aperta mentre la traduzione lavora: si traduce, e nessun avviso invita a farlo dal menu', async ({ app, openTab, testServer }) => {
  const page = await tradotta({ app, openTab, testServer }, SHOW_MORE, { delay: 3000, attendi: false });
  await page.waitForTimeout(1200);
  await page.locator('#b').click();
  await expect(page.locator('#t')).toHaveText(TRADOTTO, { timeout: 20000 });
  await page.waitForTimeout(1500);
  expect((await toasts(page)).join(' | ')).not.toContain('aggiunta');
});

test('dopo «Mostra originale» un clic non traduce e non manda niente', async ({ app, openTab, testServer }) => {
  const page = await tradotta({ app, openTab, testServer }, SHOW_MORE);
  await clickTranslateIcon(app);
  await expect(page.locator('#p1')).toHaveText(/^First/);
  const n = await blocksSent(app);
  await page.locator('#b').click();
  await page.waitForTimeout(4000);
  await expect(page.locator('#t')).toHaveText(/^ZZNEW/);
  expect(await blocksSent(app)).toBe(n);
});

test('la bozza dell\'utente in un editor aperto dal clic non si tocca e non parte', async ({ app, openTab, testServer }) => {
  const page = await tradotta({ app, openTab, testServer }, pagina('<button id="b">Reply</button><button id="g">Bold</button>',
    `document.getElementById('b').onclick = () => { metti('<div id="ed" contenteditable="true">ZZBOZZA my private draft, not for anyone</div><textarea id="ta">ZZAREA draft in a text area of mine</textarea>'); };
     document.getElementById('g').onclick = () => { document.getElementById('ed').innerHTML += '<b>ZZBOLD more words of my draft here</b>'; };`));
  const n = await blocksSent(app);
  await page.locator('#b').click();
  await page.waitForTimeout(3000);
  await page.locator('#g').click();
  await page.waitForTimeout(3000);
  await expect(page.locator('#ed')).toHaveText(/^ZZBOZZA/);
  await expect(page.locator('#ta')).toHaveValue(/^ZZAREA/);
  expect(await blocksSent(app)).toBe(n);
});
