import { test } from '../../fixtures/electron.mjs';

const lento = (app, r) => app.evaluate((_e, o) => { globalThis.__n = 0; globalThis.SN_SCHEDE_GIUDIZIO._perProve.usaModelloFinto(async () => { globalThis.__n++; await new Promise((ok) => setTimeout(ok, 1300)); return o; }); }, r);
const st = (app) => app.evaluate(({ BrowserWindow }) => {
  const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
  return { schede: tm.tabs.map((t) => t.view.webContents.getURL()), nascoste: tm.inGiudizio.length, n: globalThis.__n, coda: tm.inGiudizio.map((t) => t._giudizio.coda.length), sicuro: tm.inGiudizio.map((t) => t.view.webContents.getURL()) };
});
const testi = async (avvisi, app) => {
  const a = '';
  const altre = await app.evaluate(async ({ webContents }) => (await Promise.all(webContents.getAllWebContents().map((w) => Promise.race([w.executeJavaScript('location.href.slice(0,50)+" || "+document.title+" || "+(document.body?document.body.innerText:"").replace(/\\s+/g," ").slice(0,200)').catch(() => ''), new Promise((k) => setTimeout(() => k('?'), 1000))])))).filter((t) => /127\.0\.0\.1/.test(t)));
  for (const w of app.windows()) { try { const t = await w.locator('body').innerText({ timeout: 300 }); if (/posizione|notifich|microfono/i.test(t)) altre.push(w.url().slice(0, 60) + ' :: ' + (t.match(/.{0,60}(posizione|notifich|microfono).{0,60}/i) || [''])[0]); } catch (_) {} }
  return { avviso: a.replace(/\s+/g, ' ').slice(0, 300), altre };
};

for (const [nome, js] of [
  ['posizione', 'navigator.geolocation.getCurrentPosition(function(){},function(e){document.title="negata "+e.code})'],
  ['notifiche', 'Notification.requestPermission().then(function(r){document.title="notifiche "+r})'],
  ['microfono', 'navigator.mediaDevices.getUserMedia({audio:true}).then(function(){document.title="mic ok"},function(e){document.title="mic "+e.name})'],
]) for (const esito of ['pubblicità', 'voluta']) test(`${nome} ${esito}`, async ({ app, openTab, testServer, avvisi }) => {
  const ad = testServer.html(`<title>AD</title><p>x</p><script>${js}</script>`);
  const page = await openTab(testServer.html(`<button id="b" style="width:200px;height:60px" onclick="window.open('${ad}')">Play</button>`, { pubblico: true }));
  await lento(app, esito);
  await page.click('#b');
  await page.waitForTimeout(800);
  console.log(nome, esito, 'DURANTE', JSON.stringify(await st(app)), JSON.stringify(await testi(avvisi, app)));
  await page.waitForTimeout(2500);
  console.log(nome, esito, 'DOPO', JSON.stringify(await st(app)), JSON.stringify(await testi(avvisi, app)));
});
