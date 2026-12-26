// Giro 5 di #3254, rilievo 1: quello che si è scritto in un campo arriva al modello quando la pagina lo ripete nel titolo
// o in un suggerimento.
import { createServer } from 'node:http';
import { test, expect } from '../../fixtures/electron.mjs';

const NEGOZIO = 'negozio-finto.test';
test.use({ hostInPiu: [NEGOZIO] });
const su = (url, host) => url.replace(/\/\/[^/:]+/, `//${host}`);

const modello = (app) => app.evaluate(() => {
  globalThis.__domande = [];
  globalThis.SN_SCHEDE_GIUDIZIO._perProve.usaModelloFinto(async (m) => { globalThis.__domande.push(m[1].content); return 'voluta'; });
});
const domande = (app) => app.evaluate(() => globalThis.__domande);

test('r1 la ricerca appena scritta, ripetuta nel titolo dei risultati', async ({ app, openTab, testServer }) => {
  await modello(app);
  const meta = su(testServer.html('<title>NEGOZIO</title>'), NEGOZIO);
  const s = createServer((req, res) => {
    const q = new URL(req.url, 'http://x').searchParams.get('q');
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(q ? `<title>${q} - Cerca</title><button id="b" style="width:200px;height:60px" onclick="window.open('${meta}')">Vedi offerta</button>`
      : '<title>Cerca</title><form><input id="q" name="q"><button>Vai</button></form>');
  });
  await new Promise((r) => s.listen(0, '127.0.0.1', r));
  try {
    const page = await openTab(`http://sito-pubblico.test:${s.address().port}/`);
    await page.fill('#q', 'mal di testa');
    await page.press('#q', 'Enter');
    await page.click('#b');
    await expect.poll(async () => (await domande(app)).length, { timeout: 8000 }).toBe(1);
    expect((await domande(app))[0]).not.toContain('mal di testa');
  } finally { s.closeAllConnections?.(); s.close(); }
});

test('r1 la ricerca appena scritta, ripetuta nel suggerimento su cui si clicca', async ({ app, openTab, testServer }) => {
  await modello(app);
  const meta = su(testServer.html('<title>NEGOZIO</title>'), NEGOZIO);
  const page = await openTab(testServer.html(`<title>Cerca</title><input id="q"><div id="s" style="cursor:pointer;height:40px"></div><script>
    var q=document.getElementById('q'),s=document.getElementById('s');q.oninput=function(){s.textContent='Cerca «'+q.value+'»'};
    s.onclick=function(){window.open('${meta}')}</script>`, { pubblico: true }));
  await page.fill('#q', 'mal di testa');
  await page.click('#s');
  await expect.poll(async () => (await domande(app)).length, { timeout: 8000 }).toBe(1);
  expect((await domande(app))[0]).not.toContain('mal di testa');
});
