// #3727 giro 1, r3 — su un sito che non dice nell'indirizzo con chi si parla, il testo per Anna non compare a un altro anche
// quando intorno all'editor le scritte uguali per tutti sono più del nome.
import { test, expect } from '../../fixtures/electron.mjs';
import { EDITOR, ricarica, scrive, testo } from '../../helpers/editorDelSito.mjs';

test.describe.configure({ mode: 'parallel' });
const doc = (dentro) => `<!doctype html><html><head><meta charset="utf-8"><title>Chat</title></head><body style="padding:24px;font-family:sans-serif">${dentro}</body></html>`;
const BOX = EDITOR('id="box" role="textbox" aria-label="Scrivi un messaggio"');

const altra = async (anna, luca, { app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, doc(`<div id="c"></div><script>document.getElementById('c').innerHTML = (localStorage.getItem('d') ? ${JSON.stringify(luca)} : ${JSON.stringify(anna)});</script>`));
  await scrive(page, app, 'arrivo alle otto, un bacio');
  await page.evaluate(() => localStorage.setItem('d', '1'));
  await ricarica(page);
  await page.waitForTimeout(6000);
  expect(await testo(page)).toBe('');
};
const chat = (nome) => `<nav><p>Anna Bianchi</p><p>Marco Rossi</p><p>Ufficio</p></nav><main><h2>${nome}</h2><p>Attivo ora</p><div><p>Oggi</p><p>ciao</p><p>Visualizzato</p></div><div>${BOX}</div></main>`;

test('r3 nome diverso, ultimo messaggio «ciao» e le stesse scritte del sito', async ({ app, openTab, testServer }) => {
  await altra(chat('Anna Bianchi'), chat('Marco Rossi'), { app, openTab, testServer });
});
test('r3 nome diverso, nessun messaggio ancora', async ({ app, openTab, testServer }) => {
  const c = (n) => `<main><h2>${n}</h2><p>Scrivi il primo messaggio</p><div>${BOX}</div></main>`;
  await altra(c('Anna Bianchi'), c('Luca Rossi'), { app, openTab, testServer });
});
