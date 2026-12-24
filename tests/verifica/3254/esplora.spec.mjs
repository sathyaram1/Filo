import { createServer } from 'node:http';
import { test, expect } from '../../fixtures/electron.mjs';

const RETE = 'rete-pubblicitaria.test';
test.use({ hostInPiu: [RETE] });
const su = (url, host) => url.replace(/\/\/[^/:]+/, `//${host}`);
const lento = (app, r) => app.evaluate((_e, o) => { globalThis.__n = 0; globalThis.SN_SCHEDE_GIUDIZIO._perProve.usaModelloFinto(async () => { globalThis.__n++; await new Promise((ok) => setTimeout(ok, 1200)); return o; }); }, r);
const st = (app) => app.evaluate(({ BrowserWindow }) => {
  const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
  return { schede: tm.tabs.map((t) => t.view.webContents.getURL()), nascoste: tm.inGiudizio.length, n: globalThis.__n, finestre: BrowserWindow.getAllWindows().length };
});

test('rimbalzo su un sito della lista bloccata, da nascosta', async ({ app, openTab, testServer, avvisi }) => {
  await app.evaluate(() => globalThis.__filoHandlers.applySettingsUpdate({ security: { siteBlocklist: ['rete-pubblicitaria.test'] } }));
  const s = createServer((q, r) => { r.writeHead(302, { Location: `http://${RETE}:${s.address().port}/x` }); r.end(); });
  await new Promise((r) => s.listen(0, '127.0.0.1', r));
  const page = await openTab(testServer.html(`<button id="b" style="width:200px;height:60px" onclick="window.open('http://blocked.test:${s.address().port}/a')">Play</button>`, { pubblico: true }));
  await lento(app, 'pubblicita');
  await page.click('#b');
  await page.waitForTimeout(3000);
  console.log('LISTA', await st(app), await (await avvisi()).locator('.shell-notif.show').allTextContents());
  s.closeAllConnections?.(); s.close();
});

test('due clic veloci e scheda madre chiusa', async ({ app, openTab, testServer, avvisi }) => {
  const ad = su(testServer.html('<title>AD</title>'), RETE);
  const page = await openTab(testServer.html(`<button id="b" style="width:200px;height:60px">Play</button><script>document.getElementById('b').onclick=function(){window.open('${ad}')}</script>`, { pubblico: true }));
  await lento(app, 'pubblicita');
  await page.click('#b'); await page.waitForTimeout(150); await page.click('#b');
  await page.waitForTimeout(400);
  console.log('DUE durante', await st(app));
  await page.waitForTimeout(2600);
  console.log('DUE dopo', await st(app), await (await avvisi()).locator('.shell-notif.show').allTextContents());
  await app.evaluate(() => globalThis.SN_SCHEDE_GIUDIZIO.dimentica());
  await lento(app, 'voluta');
  await page.click('#b'); await page.waitForTimeout(300);
  await app.evaluate(({ BrowserWindow }) => { const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs; tm.closeTab(tm.activeId); });
  await new Promise((r) => setTimeout(r, 2500));
  console.log('MADRE CHIUSA', await st(app));
});

test('window.print da nascosta', async ({ app, openTab, testServer }) => {
  const ad = su(testServer.html('<title>AD</title><script>setTimeout(function(){window.print()},100)</script>'), RETE);
  const page = await openTab(testServer.html(`<button id="b" style="width:200px;height:60px" onclick="window.open('${ad}')">Play</button>`, { pubblico: true }));
  await lento(app, 'pubblicita');
  await page.click('#b');
  await page.waitForTimeout(700);
  const { execSync } = await import('node:child_process');
  try { console.log('FINESTRE X', execSync('xwininfo -root -tree | grep -v "has no name" | head -20').toString()); } catch (e) { console.log(e.message.slice(0, 100)); }
  await page.waitForTimeout(2500);
  console.log('STAMPA', await st(app));
});
