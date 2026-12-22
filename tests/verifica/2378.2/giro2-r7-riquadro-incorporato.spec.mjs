// #2378.2 giro 2 — un editor dentro un riquadro incorporato (i commenti di molti siti) si riempie da solo dopo la
// ricarica, senza un clic dentro, come fa la casella semplice nello stesso posto.
import { test, expect } from '../../fixtures/electron.mjs';
import { quanti, ricarica } from './aiuti.mjs';

const html = (dentro) => `<!doctype html><html><body style="padding:24px">${dentro}</body></html>`;

test('r7 il commento in un riquadro incorporato ricompare senza cliccarci dentro', async ({ app, openTab, testServer }) => {
  const dentro = testServer.html(html('<div id="box" contenteditable="true" role="textbox" aria-label="Scrivi un commento" style="width:420px;min-height:60px;border:1px solid #999"></div>'));
  const page = await testServer.openReady(openTab, html(`<p>Articolo</p><iframe id="f" src="${dentro.replace('127.0.0.1', 'localhost')}" style="width:600px;height:200px"></iframe>`));
  const box = page.frameLocator('#f').locator('#box');
  await box.click();
  await page.keyboard.type('commento nel riquadro');
  await expect.poll(() => quanti(app), { timeout: 8000 }).toBe(1);
  await ricarica(page);
  await expect.poll(() => box.innerText(), { timeout: 9000 }).toBe('commento nel riquadro');
});
