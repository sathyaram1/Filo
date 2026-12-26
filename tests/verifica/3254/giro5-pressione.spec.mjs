// Giro 5 di #3254: la pubblicità chiesta alla pressione del mouse e il collegamento cliccato con lo stesso clic.
import { test, expect } from '../../fixtures/electron.mjs';

const RETE = 'rete-pubblicitaria.test';
const NEGOZIO = 'negozio-finto.test';
test.use({ hostInPiu: [RETE, NEGOZIO] });
const su = (url, host) => url.replace(/\/\/[^/:]+/, `//${host}`);

const schede = (app) => app.evaluate(({ BrowserWindow }) => {
  const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
  return tm.tabs.map((t) => { try { return t.view.webContents.getURL(); } catch (_) { return ''; } });
});

for (const evento of ['mousedown', 'pointerdown', 'mouseup', 'click']) {
  for (const tenuto of [0, 90]) {
    test(`r1 il collegamento cliccato si apre anche se la pagina apre pubblicità al ${evento}, tasto tenuto ${tenuto} ms`, async ({ app, openTab, testServer }) => {
      await app.evaluate(() => globalThis.SN_SCHEDE_GIUDIZIO?._perProve.usaModelloFinto(async () => { await new Promise((ok) => setTimeout(ok, 500)); return 'pubblicita'; }));
      const ad = su(testServer.html('<title>AD</title>'), RETE);
      const ok = su(testServer.html('<title>OK</title>'), NEGOZIO);
      const page = await openTab(testServer.html(`<title>Film</title><a id="l" href="${ok}" target="_blank" style="display:inline-block;width:200px;height:60px">Scheda del film</a>
        <script>window.__ev=[];for(const t of ['pointerdown','mousedown','mouseup','click'])addEventListener(t,function(){window.__ev.push(t)},true);
        document.addEventListener('${evento}',function(e){if(e.isTrusted){var w=window.open('${ad}');window.__ev.push(w?'aperta':'negata')}})</script>`, { pubblico: true }));
      await page.click('#l', { delay: tenuto });
      await page.waitForTimeout(3000);
      const s = await schede(app);
      const ev = await Promise.race([page.evaluate(() => window.__ev), new Promise((r) => setTimeout(() => r('muta'), 1500))]).catch((e) => e.message);
      console.log('ESITO', evento, tenuto, JSON.stringify({ s, ev }));
      expect(s).toContain(ok);
    });
  }
}
