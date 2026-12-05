// #1871 giro 3 — esplorazione: aperture rifiutate da strade diverse e indirizzi scritti dal modello in forme insolite.

import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, chiamateAlModello, ripristina, chiedi } from '../../helpers/chatFinta.mjs';

const carta = async (avvisi, testo) => (await avvisi()).locator('.shell-notif.show', { hasText: testo });
const nelModello = (shell, testo) => shell.evaluate((t) => [...document.querySelectorAll('#shell-notifs > .shell-notif')]
  .filter((c) => c.dataset.closing !== '1' && c.textContent.includes(t)).length, testo);
const tutti = (shell) => shell.evaluate(() => [...document.querySelectorAll('#shell-notifs > .shell-notif')]
  .filter((c) => c.dataset.closing !== '1').map((c) => c.textContent));
const clic = async (page, x, y, o) => {
  await page.mouse.move(x, y);
  await page.waitForTimeout(200);
  await page.mouse.click(x, y, o);
};
const AVVISO = 'File del computer chiesto da 127.0.0.1';
const schede = (app) => app.evaluate(({ BrowserWindow }) => {
  const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
  return tm.tabs.map((t) => { try { return t.view.webContents.getURL() || t.url || ''; } catch (_) { return t.url || ''; } });
});
const naviga = (id, url, nome = 'NAVIGA') => ({ id, name: nome, arguments: JSON.stringify({ url }) });
const esito = async (app, id) => {
  for (const giro of await chiamateAlModello(app)) {
    const m = giro.find((x) => x.role === 'tool' && x.tool_call_id === id);
    if (m) return String(m.content || '');
  }
  return '';
};

test.beforeEach(async ({ app, shell }) => {
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoPronta);
});

test('A collegamento target=_blank a un file in un riquadro dello stesso sito, cliccato', async ({ shell, openTab, testServer, avvisi }) => {
  const dentro = testServer.html('<a target="_blank" href="file:///C:/Intranet/circolare.pdf" style="position:fixed;left:0;top:0;width:300px;height:40px;display:block">Circolare</a>');
  const page = await openTab(testServer.html(`<title>Intranet</title><iframe src="${dentro}" style="position:fixed;left:0;top:0;width:400px;height:100px;border:0"></iframe>`));
  await page.waitForTimeout(800);
  await clic(page, 40, 20);
  await page.waitForTimeout(2500);
  console.log('A', JSON.stringify(await tutti(shell)));
  expect(await nelModello(shell, 'File del computer')).toBe(1);
});

test('B collegamento target=_blank a un file in un riquadro di un altro sito, cliccato', async ({ shell, openTab, testServer, avvisi }) => {
  const dentro = testServer.html('<a target="_blank" href="file:///C:/Intranet/circolare.pdf" style="position:fixed;left:0;top:0;width:300px;height:40px;display:block">Circolare</a>').replace('127.0.0.1', 'localhost');
  const page = await openTab(testServer.html(`<title>Intranet</title><iframe src="${dentro}" style="position:fixed;left:0;top:0;width:400px;height:100px;border:0"></iframe>`));
  await page.waitForTimeout(800);
  await clic(page, 40, 20);
  await page.waitForTimeout(2500);
  console.log('B', JSON.stringify(await tutti(shell)));
  expect(await nelModello(shell, 'File del computer')).toBe(1);
});

test('C Invio su un collegamento target=_blank in un componente chiuso', async ({ shell, openTab, testServer }) => {
  const page = await openTab(testServer.html(`<title>Componenti</title><input id="q"><div id="h"></div>
    <script>
      var r = document.getElementById('h').attachShadow({ mode: 'closed' });
      r.innerHTML = '<a id="l" target="_blank" href="file:///C:/Intranet/circolare.pdf">Circolare</a>';
      window.__fuoco = function () { r.getElementById('l').focus(); };
    </script>`));
  await page.waitForTimeout(500);
  await clic(page, 20, 10);
  await page.keyboard.type('ab');
  await page.evaluate(() => window.__fuoco());
  await page.keyboard.press('Enter');
  await page.waitForTimeout(2500);
  console.log('C', JSON.stringify(await tutti(shell)));
  expect(await nelModello(shell, 'File del computer')).toBe(1);
});

test('D Ctrl+clic su un collegamento a un file', async ({ shell, openTab, testServer }) => {
  const page = await openTab(testServer.html('<title>X</title><a href="file:///C:/Intranet/circolare.pdf" style="position:fixed;left:0;top:0;width:300px;height:40px;display:block">Circolare</a>'));
  await page.waitForTimeout(500);
  await clic(page, 40, 20, { modifiers: ['Control'] });
  await page.waitForTimeout(2500);
  console.log('D', JSON.stringify(await tutti(shell)));
  expect(await nelModello(shell, 'File del computer')).toBe(1);
});

test('E pulsante che apre il file un secondo e mezzo dopo il clic', async ({ shell, openTab, testServer }) => {
  const page = await openTab(testServer.html(`<title>X</title><button id="b" style="position:fixed;left:0;top:0;width:300px;height:40px">Apri</button>
    <script>document.getElementById('b').onclick = function () { setTimeout(function () { location.href = 'file:///C:/Intranet/circolare.pdf'; }, 1500); };</script>`));
  await page.waitForTimeout(500);
  await clic(page, 40, 20);
  await page.waitForTimeout(4000);
  console.log('E', JSON.stringify(await tutti(shell)));
  expect(await nelModello(shell, 'File del computer')).toBe(1);
});

test('F pagina ingrandita: collegamento target=_blank in un componente chiuso', async ({ app, shell, openTab, testServer }) => {
  const page = await openTab(testServer.html(`<title>Z</title><div id="h"></div><script>
    var r = document.getElementById('h').attachShadow({ mode: 'closed' });
    r.innerHTML = '<a target="_blank" href="file:///C:/Intranet/circolare.pdf" style="position:fixed;left:200px;top:200px;width:150px;height:30px;display:block">Circolare</a>';
  </script>`));
  await app.evaluate(({ BrowserWindow }) => {
    const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
    tm.tabs.find((t) => /127\.0\.0\.1/.test(t.view.webContents.getURL())).view.webContents.setZoomFactor(1.5);
  });
  await page.waitForTimeout(800);
  const box = await page.evaluate(() => ({ w: innerWidth }));
  console.log('F innerWidth', box.w);
  await clic(page, 220, 210);
  await page.waitForTimeout(2500);
  console.log('F', JSON.stringify(await tutti(shell)));
  expect(await nelModello(shell, 'File del computer')).toBe(1);
});

test('G pagina scorsa: collegamento target=_blank in un componente chiuso più in basso', async ({ shell, openTab, testServer }) => {
  const page = await openTab(testServer.html(`<title>S</title><div style="height:1500px"></div><div id="h"></div><div style="height:1500px"></div><script>
    var r = document.getElementById('h').attachShadow({ mode: 'closed' });
    r.innerHTML = '<a target="_blank" href="file:///C:/Intranet/circolare.pdf" style="display:block;width:300px;height:40px">Circolare</a>';
  </script>`));
  await page.waitForTimeout(500);
  await page.mouse.move(100, 100);
  await page.mouse.wheel(0, 1400);
  await page.waitForTimeout(600);
  const y = await page.evaluate(() => document.getElementById('h').getBoundingClientRect().top + 20);
  await clic(page, 40, y);
  await page.waitForTimeout(2500);
  console.log('G y', y, JSON.stringify(await tutti(shell)));
  expect(await nelModello(shell, 'File del computer')).toBe(1);
});

for (const [nome, dentro] of [
  ['G2 senza componente', null],
  ['G3 componente, stessa scheda', '<a href="file:///C:/Intranet/circolare.pdf" style="display:block;width:300px;height:40px">Circolare</a>'],
]) {
  test(`${nome}: pagina scorsa`, async ({ shell, openTab, testServer }) => {
    const link = '<a target="_blank" href="file:///C:/Intranet/circolare.pdf" style="display:block;width:300px;height:40px">Circolare</a>';
    const page = await openTab(testServer.html(`<title>S</title><div style="height:1500px"></div><div id="h">${dentro ? '' : link}</div><div style="height:1500px"></div><script>
      ${dentro ? `document.getElementById('h').attachShadow({ mode: 'closed' }).innerHTML = ${JSON.stringify(dentro)};` : ''}
    </script>`));
    await page.waitForTimeout(500);
    await page.mouse.move(100, 100);
    await page.mouse.wheel(0, 1400);
    await page.waitForTimeout(600);
    const y = await page.evaluate(() => document.getElementById('h').getBoundingClientRect().top + 20);
    await clic(page, 40, y);
    await page.waitForTimeout(2500);
    console.log(nome, JSON.stringify(await tutti(shell)));
    expect(await nelModello(shell, 'File del computer')).toBe(1);
  });
}

test.describe('chat', () => {
  test.afterEach(async ({ app }) => { await ripristina(app); });

  test('H forme insolite chieste all\'assistente', async ({ app, shell, testServer }) => {
    test.setTimeout(120_000);
    const scritto = testServer.html('<title>Server</title><p>pronto</p>').replace('http://127.0.0.1', 'localhost');
    const porta = scritto.split('/')[0];
    const casi = {
      h1: `${porta})`, h2: `http://${porta}.`, h3: 'conto.pdf:', h4: 'src/app.js', h5: `(${porta})`, h6: 'conto.pdf)',
      h7: 'Mario Rossi <mario.rossi@esempio.it>', h8: 'README.md', h9: 'app.py',
    };
    await modelloFinto(app, [
      { toolCalls: Object.entries(casi).map(([id, u]) => naviga(id, u)) },
      { text: 'Fatto.' },
    ]);
    const page = await home(app);
    await chiedi(page, 'apri un po\' di cose');
    await expect.poll(() => esito(app, 'h9'), { timeout: 20_000 }).not.toBe('');
    await page.waitForTimeout(2000);
    for (const id of Object.keys(casi)) console.log('H', id, JSON.stringify(casi[id]), '=>', (await esito(app, id)).slice(0, 220));
    console.log('H schede', JSON.stringify(await schede(app)));
    console.log('H avvisi', JSON.stringify(await tutti(shell)));
  });

  test('I lettura di una pagina chiesta all\'assistente nelle stesse forme', async ({ app, shell, testServer }) => {
    test.setTimeout(120_000);
    const scritto = testServer.html('<title>Server</title><p>pronto parola-segreta</p>').replace('http://127.0.0.1', 'localhost');
    const casi = { i1: `${scritto}.`, i2: scritto, i3: 'conto.pdf.', i4: 'src/app.js', i5: 'mario.rossi@esempio.it', i6: 'index.html' };
    await modelloFinto(app, [
      { toolCalls: Object.entries(casi).map(([id, u]) => naviga(id, u, 'LEGGI_PAGINA')) },
      { text: 'Letto.' },
    ]);
    const page = await home(app);
    await chiedi(page, 'leggi un po\' di cose');
    await expect.poll(() => esito(app, 'i6'), { timeout: 30_000 }).not.toBe('');
    for (const id of Object.keys(casi)) console.log('I', id, JSON.stringify(casi[id]), '=>', (await esito(app, id)).slice(0, 220));
    console.log('I schede', JSON.stringify(await schede(app)));
    console.log('I avvisi', JSON.stringify(await tutti(shell)));
  });
});
