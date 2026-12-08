// Verifica #1871 giro 7, rilievo 1: un collegamento a un file cliccato dà l'avviso anche quando Filo non vede quale
// collegamento è (componente chiuso a pagina scorsa, tastiera nel componente, puntatore fermo da più di dieci secondi).
import { test, expect } from '../../fixtures/electron.mjs';

const nelModello = (shell, testo) => shell.evaluate((t) => [...document.querySelectorAll('#shell-notifs > .shell-notif')]
  .filter((c) => c.dataset.closing !== '1' && c.textContent.includes(t)).length, testo);
const avviso = (shell) => expect.poll(() => nelModello(shell, 'File del computer chiesto da 127.0.0.1'), { timeout: 8000 }).toBe(1);

test.beforeEach(async ({ app, shell }) => {
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoPronta);
});

test('r1 collegamento in finestra nuova dentro un componente chiuso, più in basso, pagina scorsa e clic: avviso', async ({ shell, openTab, testServer }) => {
  const page = await openTab(testServer.html(`<title>Intranet</title><div style="height:1600px">testa</div><div id="h"></div>
    <script>
      var r = document.getElementById('h').attachShadow({ mode: 'closed' });
      r.innerHTML = '<a target="_blank" href="file:///C:/Intranet/circolare.pdf" style="display:block;width:300px;height:40px">Circolare</a>';
    </script>`));
  await page.waitForTimeout(500);
  await page.mouse.move(100, 100);
  await page.mouse.wheel(0, 1400);
  await page.waitForTimeout(600);
  const y = await page.evaluate(() => document.getElementById('h').getBoundingClientRect().top + 20);
  await page.mouse.move(40, y);
  await page.waitForTimeout(200);
  await page.mouse.click(40, y);
  await avviso(shell);
});

test('r1 stesso collegamento nel componente chiuso, scelto con Tab e Invio: avviso', async ({ shell, openTab, testServer }) => {
  const page = await openTab(testServer.html(`<title>Intranet</title><div id="h"></div>
    <script>
      var r = document.getElementById('h').attachShadow({ mode: 'closed' });
      r.innerHTML = '<a target="_blank" href="file:///C:/Intranet/circolare.pdf">Circolare</a>';
    </script>`));
  await page.waitForTimeout(500);
  await page.mouse.move(400, 400);
  await page.waitForTimeout(200);
  await page.keyboard.press('Tab');
  await page.waitForTimeout(200);
  await page.keyboard.press('Enter');
  await avviso(shell);
});

for (const [nome, bersaglio] of [['in una finestra nuova', ' target="_blank"'], ['nella stessa finestra', '']]) {
  test(`r1 clic dopo dodici secondi col puntatore fermo sopra un collegamento a un file ${nome}: avviso`, async ({ shell, openTab, testServer }) => {
    test.setTimeout(60_000);
    const page = await openTab(testServer.html(`<title>Intranet</title>
      <a${bersaglio} href="file:///C:/Intranet/circolare.pdf" style="position:fixed;left:0;top:0;width:300px;height:40px;display:block">Circolare</a>`));
    await page.mouse.move(40, 20);
    await page.waitForTimeout(12_000);
    await page.mouse.down();
    await page.mouse.up();
    await avviso(shell);
  });
}
