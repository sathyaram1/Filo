// #1290.7, giro 1: quello che non deve uscire. La bozza dell'utente, nella pagina e nel riquadro di un altro sito, e un
// clic nel riquadro dopo «Mostra originale».
import { test, expect } from '../../fixtures/electron.mjs';
import { blocksSent, clickTranslateIcon, framePage, iconaTraduci, sentText } from '../../helpers/traduzione.mjs';
import { pagina, tradotta } from '../1290.6/pagine.mjs';

test.setTimeout(120000);

test('la bozza scritta in un editor del sito non parte, e l\'icona non la offre da tradurre', async ({ app, openTab, testServer }) => {
  const page = await tradotta({ app, openTab, testServer }, pagina('<div id="ed" contenteditable="true"><p>ZZBOZZA start</p></div><button id="b">Bold</button>'));
  const n = await blocksSent(app);
  await page.locator('#ed').click();
  await page.keyboard.type(' my private draft words', { delay: 60 });
  await page.keyboard.press('Enter');
  await page.keyboard.type('another private line', { delay: 60 });
  await page.locator('#b').click();
  await page.waitForTimeout(3500);
  expect(await blocksSent(app)).toBe(n);
  expect(await sentText(app)).not.toContain('private');
  await expect(await iconaTraduci(app)).toHaveAttribute('aria-label', 'Mostra originale');
});

test('nel riquadro di un altro sito: la bozza non parte, e dopo «Mostra originale» nemmeno un commento aperto', async ({ app, openTab, testServer }) => {
  const src = testServer.html(`<!doctype html><html lang="en"><body style="font:16px sans-serif">
    <p id="f">ZZF a comments box of another site, long enough to count.</p>
    <div id="ed" contenteditable="true" style="min-height:30px;border:1px solid"></div><button id="b">Show more</button><div id="s"></div>
    <script>document.getElementById('b').onclick = () => { document.getElementById('s').innerHTML = '<p id="t">ZZT a comment that was opened with a click.</p>'; };</script>
    </body></html>`).replace('127.0.0.1', 'blocked.test');
  const page = await tradotta({ app, openTab, testServer }, framePage(`<iframe id="emb" src="${src}" style="width:520px;height:320px"></iframe>`));
  const box = page.frameLocator('#emb');
  await expect(box.locator('#f')).toHaveText(/^IT ZZF /);
  const n = await blocksSent(app);
  await box.locator('#ed').click();
  await page.keyboard.type('my private draft words', { delay: 60 });
  await page.waitForTimeout(3500);
  expect(await blocksSent(app)).toBe(n);
  await expect(await iconaTraduci(app)).toHaveAttribute('aria-label', 'Mostra originale');
  await clickTranslateIcon(app);
  await expect(box.locator('#f')).toHaveText(/^ZZF /);
  await box.locator('#b').click();
  await page.waitForTimeout(3500);
  await expect(box.locator('#t')).toHaveText(/^ZZT /);
  expect(await blocksSent(app)).toBe(n);
  await expect(box.locator('#ed')).toHaveText('my private draft words');
});
