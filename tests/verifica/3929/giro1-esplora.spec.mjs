// #3929, giro 1: esplorazione seconda.
import { test, expect } from '../../fixtures/electron.mjs';
import { blocksSent, clickTranslateIcon, framePage, iconaTraduci, toasts } from '../../helpers/traduzione.mjs';
import { altroSito, doc, richieste, sezione, tradotta } from './pagine.mjs';

test.setTimeout(150000);

const icona = async (app) => (await iconaTraduci(app)).getAttribute('aria-label');

test('E1 dopo Mostra originale un clic nel riquadro non traduce', async ({ app, openTab, testServer }) => {
  const page = await tradotta({ app, openTab, testServer }, framePage(altroSito(testServer, doc(`<p id="fb">ZZPOST an embedded post, long enough.</p>${sezione('ZZSEZ')}`))), { solo: true });
  await clickTranslateIcon(app);
  await expect(page.frameLocator('#emb').locator('#fb')).toHaveText(/^ZZPOST/);
  const n = await blocksSent(app);
  await page.frameLocator('#emb').locator('#apri-sez').click();
  await page.waitForTimeout(4000);
  expect(await blocksSent(app)).toBe(n);
});

test('E2 scrivere in un campo del riquadro non paga i suggerimenti', async ({ app, openTab, testServer }) => {
  const page = await tradotta({ app, openTab, testServer }, framePage(altroSito(testServer, doc(`<p id="fb">ZZPOST an embedded post, long enough.</p><input id="c"><div id="s"></div>
    <script>document.getElementById('c').oninput = () => { document.getElementById('s').innerHTML = '<p>ZZSUGG a suggestion while typing ' + Date.now() + '</p>'; };</script>`))));
  const n = await blocksSent(app);
  await page.frameLocator('#emb').locator('#c').click();
  await page.keyboard.type('hello world', { delay: 150 });
  await page.waitForTimeout(3500);
  console.log('E2', n, await blocksSent(app));
  expect(await blocksSent(app)).toBe(n);
});

test('E3 animazione lenta nella pagina mentre si apre anche nel riquadro', async ({ app, openTab, testServer }) => {
  const page = await tradotta({ app, openTab, testServer }, framePage(`<button id="lento" onclick="setTimeout(() => { document.getElementById('l').hidden = false; }, 700)">Slow</button>
    <div id="l" hidden><p id="pl">ZZLENTO a slow section of the page, long enough.</p></div>` + altroSito(testServer, doc(`<p id="fb">ZZPOST an embedded post, long enough.</p>${sezione('ZZSEZ')}`))), { solo: true });
  await page.locator('#lento').click();
  await page.frameLocator('#emb').locator('#apri-sez').click();
  await expect(page.frameLocator('#emb').locator('#p-sez')).toHaveText(/^IT ZZSEZ/, { timeout: 8000 });
  await page.waitForTimeout(3000);
  console.log('E3', await page.locator('#pl').textContent(), await icona(app));
  await expect(page.locator('#pl')).toHaveText(/^IT ZZLENTO/);
});

test('E4 pagina senza testo suo, solo il riquadro', async ({ app, openTab, testServer }) => {
  const page = await tradotta({ app, openTab, testServer }, `<!doctype html><html><head><title>1</title></head><body>${altroSito(testServer, doc(`<p id="fb">ZZPOST an embedded post, long enough.</p>${sezione('ZZSEZ')}`))}</body></html>`, { solo: true });
  await page.frameLocator('#emb').locator('#apri-sez').click();
  await page.waitForTimeout(5000);
  console.log('E4', await page.frameLocator('#emb').locator('#p-sez').textContent(), JSON.stringify(await toasts(page)), await icona(app));
  await expect(page.frameLocator('#emb').locator('#p-sez')).toHaveText(/^IT ZZSEZ/);
});

test('E5 clic vero ripetuto da un gioco: testo che cambia a ogni clic in un riquadro', async ({ app, openTab, testServer }) => {
  const page = await tradotta({ app, openTab, testServer }, framePage(altroSito(testServer, doc(`<p id="fb">ZZPOST an embedded post, long enough.</p><button id="b">Next</button><div id="s"></div>
    <script>let i=0;document.getElementById('b').onclick = () => { document.getElementById('s').innerHTML = '<p id=q>ZZQ' + (++i) + ' another card of the deck to read.</p>'; };</script>`))));
  const n = await richieste(app);
  for (let k = 0; k < 8; k++) { await page.frameLocator('#emb').locator('#b').click(); await page.waitForTimeout(700); }
  await expect(page.frameLocator('#emb').locator('#q')).toHaveText(/^IT ZZQ8/, { timeout: 6000 });
  console.log('E5', n, await richieste(app), JSON.stringify(await toasts(page)));
});

test('E6 details nel riquadro, e tastiera', async ({ app, openTab, testServer }) => {
  const page = await tradotta({ app, openTab, testServer }, framePage(altroSito(testServer, doc(`<p id="fb">ZZPOST an embedded post, long enough.</p><details><summary id="su">Replies</summary><p id="r">ZZR the reply is here, long enough.</p></details>`))), { solo: true });
  await page.frameLocator('#emb').locator('#su').press('Enter');
  await expect(page.frameLocator('#emb').locator('#r')).toHaveText(/^IT ZZR/, { timeout: 6000 });
});

test('E7 riquadro nello stesso sito, dentro un componente aperto', async ({ app, openTab, testServer }) => {
  const f = altroSito(testServer, doc(`<p id="fb">ZZPOST an embedded post, long enough.</p>${sezione('ZZSEZ')}`), 'emb', '127.0.0.1');
  const page = await tradotta({ app, openTab, testServer }, framePage(`<x-box></x-box><script>customElements.define('x-box', class extends HTMLElement { connectedCallback() { this.attachShadow({ mode: 'open' }).innerHTML = ${JSON.stringify(f)}; } });</script>`), { solo: true });
  await page.waitForTimeout(500);
  await page.frameLocator('#emb').locator('#apri-sez').click();
  await expect(page.frameLocator('#emb').locator('#p-sez')).toHaveText(/^IT ZZSEZ/, { timeout: 6000 });
  expect(await icona(app)).toBe('Mostra originale');
});
