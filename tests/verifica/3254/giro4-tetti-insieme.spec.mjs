// #3254 giro 4 — il tetto delle schede giudicate vive accanto a quello delle traduzioni (#3463), ognuno con la sua frase.
import { test, expect } from '../../fixtures/electron.mjs';

const RETE = 'rete-pubblicitaria.test';
test.use({ hostInPiu: [RETE] });

test('oltre il tetto la scheda si apre senza giudizio, e la pagina lo dice con la frase delle schede', async ({ app, openTab, testServer }) => {
  await app.evaluate(() => {
    globalThis.__n = 0;
    globalThis.SN_SCHEDE_GIUDIZIO._perProve.usaModelloFinto(async () => { globalThis.__n += 1; return 'pubblicità'; });
  });
  const ad = testServer.html('<title>PUBBLICITA</title>').replace(/\/\/[^/:]+/, `//${RETE}`);
  const page = await openTab(testServer.html(`<title>Film</title><button id="b" style="width:200px;height:60px" onclick="window.open('${ad}')">Play</button>`, { pubblico: true }));
  const esiti = await app.evaluate(async ({ webContents }, u) => {
    const wc = webContents.getAllWebContents().find((w) => w.getURL() === u);
    const r = [];
    for (let i = 0; i < 30; i += 1) {
      r.push(await globalThis.SN_SCHEDE_GIUDIZIO.giudica({ pagina: u, titolo: 'Film', gesto: null, url: `https://sito-${i}.test/` }, { wc }));
    }
    return r;
  }, page.url());
  expect(esiti).toEqual(Array(30).fill('pubblicita'));
  await page.click('#b');
  await expect.poll(() => app.evaluate(({ BrowserWindow }, u) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs
    .tabs.filter((t) => t.view && t.view.webContents.getURL() === u).length, ad), { timeout: 8000 }).toBe(1);
  expect(await app.evaluate(() => globalThis.__n)).toBe(30);
  const frasi = await app.evaluate(() => [globalThis.SN_I18N.t('toast_tetto_schede', 30), globalThis.SN_I18N.t('toast_tetto_traduzione', 120)]);
  expect(frasi[0]).toMatch(/più di 30 siti diversi/);
  expect(frasi[1]).toMatch(/più di 120 richieste di traduzione/);
});
