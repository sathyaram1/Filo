// #3254 giro 1 — rilievo 4: quello che si scrive in un campo arriva al modello dentro il percorso della scheda;
// rilievo 5: una finestra aperta vuota e riempita dopo un attimo salta il giudizio.
import { test, expect } from '../../fixtures/electron.mjs';

const RETE = 'rete-pubblicitaria.test';
const NEGOZIO = 'negozio-finto.test';
test.use({ hostInPiu: [RETE, NEGOZIO] });
const su = (url, host) => url.replace(/\/\/[^/:]+/, `//${host}`);

const modello = (app, risposta) => app.evaluate((_e, o) => {
  globalThis.__domande = [];
  globalThis.SN_SCHEDE_GIUDIZIO._perProve.usaModelloFinto(async (m) => { globalThis.__domande.push(m[1].content); return o; });
}, risposta);
const domande = (app) => app.evaluate(() => globalThis.__domande);

for (const [nome, meta] of [['nel percorso', "'/cerca/'+encodeURIComponent(v)"], ['come parametro senza nome', "'/cerca?'+encodeURIComponent(v)"]]) {
  test(`r4 la ricerca scritta in un campo non arriva al modello: ${nome}`, async ({ app, openTab, testServer }) => {
    await modello(app, 'voluta');
    const sito = new URL(su(testServer.html('x'), NEGOZIO)).origin;
    const page = await openTab(testServer.html(`<label>Cerca <input id="c"></label><button id="b" style="width:200px;height:60px">Cerca</button><script>
      document.getElementById('b').addEventListener('click',function(){var v=document.getElementById('c').value;window.open('${sito}'+${meta})})</script>`, { pubblico: true }));
    await page.fill('#c', 'mal di testa');
    await page.click('#b');
    await expect.poll(async () => (await domande(app)).length, { timeout: 6000 }).toBe(1);
    expect((await domande(app))[0]).not.toContain('mal di testa');
  });
}

test('r5 una finestra vuota portata su una pubblicità dopo mezzo secondo si giudica', async ({ app, openTab, testServer }) => {
  await modello(app, 'pubblicita');
  const ad = su(testServer.html('<title>PUBBLICITA</title>'), RETE);
  const page = await openTab(testServer.html(`<button id="b" style="width:200px;height:60px" onclick="var w=window.open('about:blank');setTimeout(function(){w.location='${ad}'},500)">Play</button>`, { pubblico: true }));
  await page.click('#b');
  await page.waitForTimeout(3500);
  expect((await domande(app)).length, 'giudizi chiesti').toBe(1);
  expect(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.tabs.map((t) => t.view.webContents.getURL()))).not.toContain(ad);
});
