// #1871 giro 2 — un file che una pagina apre in una finestra nuova dopo un clic è un'apertura dell'utente e lo dice:
// anche se il collegamento sta in un componente chiuso, e anche se lo stesso clic aggiunge un riquadro alla pagina.

import { test, expect } from '../../fixtures/electron.mjs';

const carta = async (avvisi, testo) => (await avvisi()).locator('.shell-notif.show', { hasText: testo });
const clic = async (page, x, y) => {
  await page.mouse.move(x, y);
  await page.waitForTimeout(200);
  await page.mouse.click(x, y);
};
const AVVISO = 'File del computer chiesto da 127.0.0.1';

test.beforeEach(async ({ app, shell }) => {
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoPronta);
});

test('r1 collegamento a un file in una finestra nuova dentro un componente chiuso, cliccato: avviso', async ({ openTab, testServer, avvisi }) => {
  const page = await openTab(testServer.html(`<title>Componenti</title><div id="h"></div>
    <script>
      var r = document.getElementById('h').attachShadow({ mode: 'closed' });
      r.innerHTML = '<a target="_blank" href="file:///C:/Intranet/circolare.pdf" style="position:fixed;left:0;top:0;width:300px;height:40px;display:block">Circolare</a>';
    </script>`));
  await page.waitForTimeout(500);
  await clic(page, 40, 20);
  await expect(await carta(avvisi, AVVISO)).toBeVisible({ timeout: 8000 });
});

test('r1 pulsante che apre il file in una finestra e nello stesso clic aggiunge un riquadro: avviso', async ({ openTab, testServer, avvisi }) => {
  const page = await openTab(testServer.html(`<title>Intranet</title>
    <button id="b" style="position:fixed;left:0;top:0;width:300px;height:40px">Apri documento</button>
    <script>
      document.getElementById('b').onclick = function () {
        var f = document.createElement('iframe'); f.style.display = 'none'; f.src = 'about:blank'; document.body.appendChild(f);
        window.open('file:///C:/Intranet/circolare.pdf', '_blank');
      };
    </script>`));
  await page.waitForTimeout(500);
  await clic(page, 40, 20);
  await expect(await carta(avvisi, AVVISO)).toBeVisible({ timeout: 8000 });
});
