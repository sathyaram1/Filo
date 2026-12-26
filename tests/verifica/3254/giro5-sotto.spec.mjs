// Giro 5 di #3254: la pagina apre se stessa in una scheda nuova e intanto si porta sulla pubblicità (esplorazione).
import { test, expect } from '../../fixtures/electron.mjs';

const RETE = 'rete-pubblicitaria.test';
test.use({ hostInPiu: [RETE] });

test('la pagina apre se stessa in una scheda e si porta sulla pubblicità', async ({ app, openTab, testServer }) => {
  await app.evaluate(() => globalThis.SN_SCHEDE_GIUDIZIO?._perProve.usaModelloFinto(async () => 'pubblicita'));
  const ad = testServer.html('<title>AD</title>').replace(/\/\/[^/:]+/, `//${RETE}`);
  const page = await openTab(testServer.html(`<title>Film</title><button id="b" style="width:200px;height:60px" onclick="window.open(location.href+'?2');location.href='${ad}'">Play</button>`, { pubblico: true }));
  await page.click('#b');
  await page.waitForTimeout(3000);
  const s = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.tabs.map((t) => t.view.webContents.getURL()));
  console.log('ESITO', JSON.stringify(s));
  expect(s).not.toContain(ad);
});
