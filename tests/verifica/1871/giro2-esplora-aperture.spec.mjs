// #1871 giro 2 — aperture vere di un file da una pagina web: in una finestra nuova, dentro un componente chiuso, col
// clic centrale, o con un riquadro nato nello stesso clic. Tutte devono dire l'avviso, come il clic su un collegamento.

import { test, expect } from '../../fixtures/electron.mjs';

const carta = async (avvisi, testo) => (await avvisi()).locator('.shell-notif.show', { hasText: testo });
const clic = async (page, x, y, opzioni) => {
  await page.mouse.move(x, y);
  await page.waitForTimeout(200);
  await page.mouse.click(x, y, opzioni);
};
const AVVISO = 'File del computer chiesto da 127.0.0.1';

test.beforeEach(async ({ app, shell }) => {
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoPronta);
});

test('collegamento a un file in una finestra nuova dentro un componente chiuso, cliccato: avviso', async ({ openTab, testServer, avvisi }) => {
  const page = await openTab(testServer.html(`<title>Componenti</title><div id="h"></div>
    <script>
      var r = document.getElementById('h').attachShadow({ mode: 'closed' });
      r.innerHTML = '<a target="_blank" href="file:///C:/Intranet/circolare.pdf" style="position:fixed;left:0;top:0;width:300px;height:40px;display:block">Circolare</a>';
    </script>`));
  await page.waitForTimeout(500);
  await clic(page, 40, 20);
  await expect(await carta(avvisi, AVVISO)).toBeVisible({ timeout: 8000 });
});

test('collegamento a un file in una finestra nuova, cliccato: avviso', async ({ openTab, testServer, avvisi }) => {
  const page = await openTab(testServer.html(`<title>Intranet</title>
    <a target="_blank" href="file:///C:/Intranet/circolare.pdf" style="position:fixed;left:0;top:0;width:300px;height:40px;display:block">Circolare</a>`));
  await page.waitForTimeout(500);
  await clic(page, 40, 20);
  await expect(await carta(avvisi, AVVISO)).toBeVisible({ timeout: 8000 });
  await page.waitForTimeout(400);
  await (await avvisi()).screenshot({ path: 'tests/.shots/giro2-avviso.png' });
  await page.screenshot({ path: 'tests/.shots/giro2-pagina.png' });
});

test('collegamento a un file col clic centrale: avviso', async ({ openTab, testServer, avvisi }) => {
  const page = await openTab(testServer.html(`<title>Intranet</title>
    <a href="file:///C:/Intranet/circolare.pdf" style="position:fixed;left:0;top:0;width:300px;height:40px;display:block">Circolare</a>`));
  await page.waitForTimeout(500);
  await clic(page, 40, 20, { button: 'middle' });
  await expect(await carta(avvisi, AVVISO)).toBeVisible({ timeout: 8000 });
});

test('collegamento a un file in un componente chiuso, col clic centrale: avviso', async ({ openTab, testServer, avvisi }) => {
  const page = await openTab(testServer.html(`<title>Componenti</title><div id="h"></div>
    <script>
      var r = document.getElementById('h').attachShadow({ mode: 'closed' });
      r.innerHTML = '<a href="file:///C:/Intranet/circolare.pdf" style="position:fixed;left:0;top:0;width:300px;height:40px;display:block">Circolare</a>';
    </script>`));
  await page.waitForTimeout(500);
  await clic(page, 40, 20, { button: 'middle' });
  await expect(await carta(avvisi, AVVISO)).toBeVisible({ timeout: 8000 });
});

test('pulsante che apre il file in una finestra e nello stesso clic aggiunge un riquadro di statistiche: avviso', async ({ openTab, testServer, avvisi }) => {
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

test('pulsante che cambia indirizzo alla pagina dopo una risposta del server (un secondo dopo): avviso', async ({ openTab, testServer, avvisi }) => {
  const page = await openTab(testServer.html(`<title>Intranet</title>
    <button id="b" style="position:fixed;left:0;top:0;width:300px;height:40px">Scarica</button>
    <script>
      document.getElementById('b').onclick = function () { setTimeout(function () { location.href = 'file:///C:/Intranet/circolare.pdf'; }, 1000); };
    </script>`));
  await page.waitForTimeout(500);
  await clic(page, 40, 20);
  await expect(await carta(avvisi, AVVISO)).toBeVisible({ timeout: 8000 });
});
