// #3727 giro 1, r2 — vicino all'editor cambia una scritta del sito fra quando si scrive e la ricarica: il testo torna lo stesso.
import { test, expect } from '../../fixtures/electron.mjs';
import { EDITOR, ricarica, scrive, testo } from '../../helpers/editorDelSito.mjs';

test.describe.configure({ mode: 'parallel' });
const doc = (dentro) => `<!doctype html><html><head><meta charset="utf-8"><title>Blog</title></head><body style="padding:24px;font-family:sans-serif">${dentro}</body></html>`;
const BOX = EDITOR('id="box" role="textbox" aria-label="Scrivi un commento"');
const T = 'arrivo alle otto con la torta';

const torna = async (prima, dopo, { app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, doc(`<div id="c"></div><script>document.getElementById('c').innerHTML = (localStorage.getItem('d') ? ${JSON.stringify(dopo)} : ${JSON.stringify(prima)});</script>`));
  await scrive(page, app, T);
  await page.evaluate(() => localStorage.setItem('d', '1'));
  await ricarica(page);
  await expect.poll(() => testo(page), { timeout: 9000 }).toBe(T);
};
const post = '<article><h2>La torta di mele della nonna</h2><p>Si sbucciano le mele, si tagliano a fette sottili e si mescolano con lo zucchero e la cannella.</p></article>';
const msg = '<div><p>Allora stasera vieni a cena da noi oppure rimandiamo a domani</p><p>Fammi sapere entro le sei che faccio la spesa</p></div>';

test('r2 «Nessun commento» è diventato «1 commento», con il commento di un altro sopra l\'editor', async ({ app, openTab, testServer }) => {
  await torna(`${post}<section><h3>Nessun commento</h3><div>${BOX}</div></section>`, `${post}<section><h3>1 commento</h3><p>Luca: buonissima, la rifaccio</p><div>${BOX}</div></section>`, { app, openTab, testServer });
});
test('r2 «Sii il primo a commentare» non c\'è più, perché un altro ha commentato', async ({ app, openTab, testServer }) => {
  await torna(`${post}<section><p>Sii il primo a commentare</p><div>${BOX}</div></section>`, `${post}<section><p>Luca: buonissima, la rifaccio</p><div>${BOX}</div></section>`, { app, openTab, testServer });
});
test('r2 «Anna sta scrivendo» sopra l\'editor della chat, e dopo la ricarica non più', async ({ app, openTab, testServer }) => {
  await torna(`<h2>Anna Bianchi</h2>${msg}<div><span>Anna sta scrivendo</span>${BOX}</div>`, `<h2>Anna Bianchi</h2>${msg}<div>${BOX}</div>`, { app, openTab, testServer });
});
test('r2 un avviso del sito compare sopra l\'editor solo dopo la ricarica', async ({ app, openTab, testServer }) => {
  await torna(`<main><h2>Anna Bianchi</h2>${msg}<div>${BOX}</div></main>`, `<main><h2>Anna Bianchi</h2>${msg}<div><p>Sei di nuovo in linea</p>${BOX}</div></main>`, { app, openTab, testServer });
});
