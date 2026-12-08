// Verifica #1871 giro 7: porte dei giri passati ri-provate e strade nuove.
import { test, expect } from '../../fixtures/electron.mjs';

const schede = (app) => app.evaluate(({ BrowserWindow }) => {
  const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
  return tm.tabs.map((t) => { try { return t.view.webContents.getURL() || t.url || ''; } catch (_) { return t.url || ''; } });
});
const esterni = (app) => app.evaluate(() => globalThis.__esterni || []);
const intercettaEsterni = (app) => app.evaluate(({ shell }) => {
  globalThis.__esterni = [];
  shell.openExternal = async (u) => { globalThis.__esterni.push(String(u)); };
});
const nelModello = (shell, testo) => shell.evaluate((t) => [...document.querySelectorAll('#shell-notifs > .shell-notif')]
  .filter((c) => c.dataset.closing !== '1' && c.textContent.includes(t)).length, testo);
const homeDiFilo = async (app, shell) => {
  await shell.evaluate(() => window.filoShell.tabs.open('filo://newtab/'));
  let home = null;
  await expect.poll(() => { home = app.windows().find((w) => w.url().startsWith('filo://newtab')); return Boolean(home); }).toBe(true);
  await home.waitForFunction(() => typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.sendMessage);
  return home;
};
const naviga = (home, url) => home.evaluate((u) => chrome.runtime.sendMessage({ type: 'filo_run_action', action: { type: 'NAVIGA', url: u } }), url);

test.beforeEach(async ({ app, shell }) => {
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoPronta);
});

test('A collegamento in finestra nuova dentro un componente chiuso, più in basso, pagina scorsa: avviso', async ({ shell, openTab, testServer }) => {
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
  await expect.poll(() => nelModello(shell, 'File del computer chiesto da 127.0.0.1'), { timeout: 8000 }).toBe(1);
});

test('B stesso collegamento nel componente chiuso, scelto con Tab e Invio: avviso', async ({ shell, openTab, testServer }) => {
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
  await expect.poll(() => nelModello(shell, 'File del computer chiesto da 127.0.0.1'), { timeout: 8000 }).toBe(1);
});

test('C Tab e Invio su un collegamento a un file dopo dodici secondi senza mouse: avviso', async ({ shell, openTab, testServer }) => {
  test.setTimeout(60_000);
  const page = await openTab(testServer.html(`<title>Intranet</title>
    <a id="l" href="file:///C:/Intranet/circolare.pdf">Circolare</a>`));
  await page.mouse.move(400, 400);
  await page.waitForTimeout(12_000);
  await page.keyboard.press('Tab');
  await page.waitForTimeout(150);
  await page.keyboard.press('Enter');
  await expect.poll(() => nelModello(shell, 'File del computer chiesto da 127.0.0.1'), { timeout: 8000 }).toBe(1);
});

test('D clic dopo dodici secondi col puntatore fermo sopra il collegamento in finestra nuova: avviso', async ({ shell, openTab, testServer }) => {
  test.setTimeout(60_000);
  const page = await openTab(testServer.html(`<title>Intranet</title>
    <a id="l" target="_blank" href="file:///C:/Intranet/circolare.pdf" style="position:fixed;left:0;top:0;width:300px;height:40px;display:block">Circolare</a>`));
  await page.mouse.move(40, 20);
  await page.waitForTimeout(12_000);
  await page.mouse.down();
  await page.mouse.up();
  await expect.poll(() => nelModello(shell, 'File del computer chiesto da 127.0.0.1'), { timeout: 8000 }).toBe(1);
});

test('E clic dopo dodici secondi col puntatore fermo, collegamento nella stessa finestra: avviso', async ({ shell, openTab, testServer }) => {
  test.setTimeout(60_000);
  const page = await openTab(testServer.html(`<title>Intranet</title>
    <a id="l" href="file:///C:/Intranet/circolare.pdf" style="position:fixed;left:0;top:0;width:300px;height:40px;display:block">Circolare</a>`));
  await page.mouse.move(40, 20);
  await page.waitForTimeout(12_000);
  await page.mouse.down();
  await page.mouse.up();
  await expect.poll(() => nelModello(shell, 'File del computer chiesto da 127.0.0.1'), { timeout: 8000 }).toBe(1);
});

for (const indirizzo of ['info@caffè.it', "o'brien@esempio.it", 'Mario.Rossi+lavoro@esempio.co.uk']) {
  test(`F posta senza mailto ${indirizzo} chiesta all'assistente va al programma di posta`, async ({ app, shell }) => {
    await intercettaEsterni(app);
    const home = await homeDiFilo(app, shell);
    const r = await naviga(home, indirizzo);
    expect(r && r.executed, JSON.stringify(r)).toBe(true);
    await expect.poll(() => esterni(app), { timeout: 6000 }).toHaveLength(1);
  });
}

test('G indirizzi con la porta e un segno attaccato si aprono', async ({ app, shell, testServer }) => {
  const home = await homeDiFilo(app, shell);
  const fuori = {};
  for (const segno of [')', ',', ';', '!', '?', ':', '»', '"']) {
    const scritto = testServer.html(`<title>s</title>`).replace('http://127.0.0.1', 'localhost');
    const r = await naviga(home, `${scritto}${segno}`);
    fuori[segno] = { executed: r && r.executed, output: r && r.output };
  }
  for (const schema of ['http://', 'https://']) {
    const scritto = testServer.html(`<title>s</title>`).replace('http://127.0.0.1', 'localhost');
    const r = await naviga(home, `${schema === 'http://' ? 'http://' : 'http://'}${scritto}.`);
    fuori[`${schema}.`] = { executed: r && r.executed, output: r && r.output, scritto };
  }
  console.log(JSON.stringify(fuori, null, 1));
  console.log(JSON.stringify(await schede(app)));
  expect(await nelModello(shell, 'bloccat')).toBe(0);
});

test('H nomi di file con qualcosa intorno chiesti all\'assistente', async ({ app, shell }) => {
  const home = await homeDiFilo(app, shell);
  const fuori = {};
  for (const s of ['index.html#contatti', 'app.js:12', '.env', 'conto.pdf:', 'src/app.js', 'Documenti/conto.pdf', 'conto.pdf)', '«conto.pdf»', '`app.js`', 'README.md', 'nas.lan:5000.', 'obsidian.md', 'bun.sh', 'docs.rs', 'wikipedia.org.', 'foto.JPG', 'relazione.docx', 'dati.json', 'style.css', 'main.py', 'archivio.zip', 'mario.rossi@esempio.it.', 'mailto:mario@esempio.it.', '~/Documenti/conto.pdf']) {
    const r = await naviga(home, s);
    fuori[s] = { executed: r && r.executed, output: r && r.output };
  }
  console.log(JSON.stringify(fuori, null, 1));
  console.log(JSON.stringify(await schede(app)));
});
