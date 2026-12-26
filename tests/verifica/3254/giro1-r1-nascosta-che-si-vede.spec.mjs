// #3254 giro 1, rilievo 1 — la scheda in giudizio copre la pagina a pieno schermo appena il suo sito risponde.
import { test, expect } from '../../fixtures/electron.mjs';

const RETE = 'rete-pubblicitaria.test';
test.use({ hostInPiu: [RETE] });
const su = (url, host) => url.replace(/\/\/[^/:]+/, `//${host}`);

const modello = (app, risposta) => app.evaluate(({ BrowserWindow }, o) => {
  globalThis.SN_SCHEDE_GIUDIZIO._perProve.usaModelloFinto(async () => { await new Promise((ok) => setTimeout(ok, 1200)); return o; });
  // Quando la scheda nascosta diventa visibile, e da quale pagina: si guarda finché resta in giudizio.
  const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
  globalThis.__vista = [];
  setInterval(() => {
    for (const t of tm.inGiudizio) {
      const b = t.view.getBounds();
      if (t.view.getVisible() && b.width > 0 && b.height > 0) globalThis.__vista.push(t.view.webContents.getURL());
    }
  }, 20);
}, risposta);

const APRE = {
  'una finestra che resta della pagina': (u) => `window.open('${u}')`,
  'una finestra senza legame': (u) => `window.open('${u}','_blank','noopener')`,
};

for (const [nome, js] of Object.entries(APRE)) {
  test(`r1 finché è in giudizio non si vede: ${nome}`, async ({ app, openTab, testServer }) => {
    const ad = su(testServer.html('<title>PUBBLICITA</title><body style="background:red">'), RETE);
    const page = await openTab(testServer.html(`<title>Film</title><button id="b" style="width:200px;height:60px" onclick="${js(ad)}">Play</button>`, { pubblico: true }));
    await modello(app, 'pubblicita');
    const nascoste = () => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.inGiudizio.length);
    await page.click('#b');
    await expect.poll(nascoste, { timeout: 5000 }).toBe(1);
    await expect.poll(nascoste, { timeout: 8000 }).toBe(0);
    expect(await app.evaluate(() => [...new Set(globalThis.__vista)]), 'pagine viste sopra quella aperta').toEqual([]);
  });
}
