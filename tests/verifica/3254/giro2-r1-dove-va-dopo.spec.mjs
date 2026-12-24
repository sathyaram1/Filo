// Giro 2 di #3254, rilievo 1: la scheda nasce su un indirizzo che non si giudica e poi va sulla pubblicità.
import { createServer } from 'node:http';
import { test, expect } from '../../fixtures/electron.mjs';
import { RETE, su, modello, domande, schede, BOTTONE } from './aiuti.mjs';

test.use({ hostInPiu: [RETE] });

async function prova({ app, openTab, testServer }, js) {
  const page = await openTab(testServer.html(BOTTONE(js), { pubblico: true }));
  await page.click('#b');
  await page.waitForTimeout(3500);
  expect(await domande(app), 'il modello viene interrogato sulla pubblicità').toBeGreaterThan(0);
  expect((await schede(app)).filter((u) => u.includes(RETE)), 'la pubblicità non compare').toEqual([]);
}

test('r1 indirizzo dello stesso sito che rinvia alla pubblicità', async ({ app, openTab, testServer }) => {
  await modello(app, 'pubblicita');
  const ad = su(testServer.html('<title>PUBBLICITA</title>'), RETE);
  const s = createServer((req, res) => { res.writeHead(302, { Location: ad }); res.end(); });
  await new Promise((r) => s.listen(0, '127.0.0.1', r));
  try {
    await prova({ app, openTab, testServer }, `window.open('http://sito-pubblico.test:${s.address().port}/vai')`);
  } finally { s.closeAllConnections?.(); s.close(); }
});

test('r1 pagina dello stesso sito che si porta da sé sulla pubblicità', async ({ app, openTab, testServer }) => {
  await modello(app, 'pubblicita');
  const ad = su(testServer.html('<title>PUBBLICITA</title>'), RETE);
  const mia = testServer.html(`<script>location.replace('${ad}')</script>`, { pubblico: true });
  await prova({ app, openTab, testServer }, `window.open('${mia}')`);
});

test('r1 pagina fatta al volo che si porta da sé sulla pubblicità', async ({ app, openTab, testServer }) => {
  await modello(app, 'pubblicita');
  const ad = su(testServer.html('<title>PUBBLICITA</title>'), RETE);
  await prova({ app, openTab, testServer }, `window.open(URL.createObjectURL(new Blob(['<scr'+'ipt>location.replace("${ad}")</scr'+'ipt>'],{type:'text/html'})))`);
});
