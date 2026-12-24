// Esplorazione del giro 2 di #3254.
import { createServer } from 'node:http';
import { test, expect } from '../../fixtures/electron.mjs';

const RETE = 'rete-pubblicitaria.test';
const NEGOZIO = 'negozio-finto.test';
test.use({ hostInPiu: [RETE, NEGOZIO] });
const su = (url, host) => url.replace(/\/\/[^/:]+/, `//${host}`);
const modello = (app, risposta, ritardo = 0) => app.evaluate((_e, o) => {
  globalThis.__domande = [];
  globalThis.SN_SCHEDE_GIUDIZIO._perProve.usaModelloFinto(async (m) => {
    globalThis.__domande.push(m[1].content);
    if (o.ritardo) await new Promise((ok) => setTimeout(ok, o.ritardo));
    return o.risposta;
  });
}, { risposta, ritardo });
const domande = (app) => app.evaluate(() => globalThis.__domande);
const stato = (app) => app.evaluate(({ BrowserWindow }) => {
  const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
  const di = (t) => { try { return t.view.webContents.getURL(); } catch (_) { return ''; } };
  return { schede: tm.tabs.map(di), davanti: di(tm.tabs.find((t) => t.id === tm.activeId)), nascoste: tm.inGiudizio.length };
});
const BOTTONE = (js, titolo = 'Film') => `<title>${titolo}</title><button id="b" style="width:200px;height:60px">Play</button><script>document.getElementById('b').onclick=function(){${js}}</script>`;
const attesa = (page, ms) => page.waitForTimeout(ms);

async function rinvia(dest) {
  const s = createServer((req, res) => { res.writeHead(302, { Location: dest }); res.end(); });
  await new Promise((r) => s.listen(0, '127.0.0.1', r));
  return { url: `http://sito-pubblico.test:${s.address().port}/vai`, chiudi: () => { s.closeAllConnections?.(); s.close(); } };
}

test('porta: rinvio dal sito stesso', async ({ app, openTab, testServer }) => {
  await modello(app, 'pubblicita');
  const ad = su(testServer.html('<title>PUBBLICITA</title>'), RETE);
  const r = await rinvia(ad);
  const page = await openTab(testServer.html(BOTTONE(`window.open('${r.url}')`), { pubblico: true }));
  await page.click('#b'); await attesa(page, 3500);
  console.log('RINVIO', JSON.stringify([await stato(app), await domande(app)]), ad);
  r.chiudi();
});
test('porta: pagina propria che poi va altrove', async ({ app, openTab, testServer }) => {
  await modello(app, 'pubblicita');
  const ad = su(testServer.html('<title>PUBBLICITA</title>'), RETE);
  const mia = testServer.html(`<script>location.replace('${ad}')</script>`, { pubblico: true });
  const page = await openTab(testServer.html(BOTTONE(`window.open('${mia}')`), { pubblico: true }));
  await page.click('#b'); await attesa(page, 3500);
  console.log('PROPRIA', JSON.stringify([await stato(app), await domande(app)]), ad);
});
test('porta: blob', async ({ app, openTab, testServer }) => {
  await modello(app, 'pubblicita');
  const ad = su(testServer.html('<title>PUBBLICITA</title>'), RETE);
  const page = await openTab(testServer.html(BOTTONE(`window.open(URL.createObjectURL(new Blob(['<scr'+'ipt>location.replace("${ad}")</scr'+'ipt>'],{type:'text/html'})))`), { pubblico: true }));
  await page.click('#b'); await attesa(page, 3500);
  console.log('BLOB', JSON.stringify([await stato(app), await domande(app)]), ad);
});
test('due clic impazienti', async ({ app, openTab, testServer }) => {
  await modello(app, 'voluta', 900);
  const meta = su(testServer.html('<title>PAGAMENTO</title>'), NEGOZIO);
  const page = await openTab(testServer.html(BOTTONE(`window.open('${meta}')`, 'Carrello'), { pubblico: true }));
  await page.click('#b'); await attesa(page, 500); await page.click('#b'); await attesa(page, 3000);
  console.log('DUECLIC', JSON.stringify([await stato(app), (await domande(app)).length]), meta);
});
for (const come of ["window.open('U')", "window.open('U','_blank','noopener')"]) {
  test(`scrivendo in un campo non si perde niente ${come}`, async ({ app, openTab, testServer }) => {
    await modello(app, 'pubblicita', 700);
    const ad = su(testServer.html('<title>PUBBLICITA</title><input autofocus>'), RETE);
    const page = await openTab(testServer.html(`<input id="c"><script>var fatto=0;document.addEventListener('keydown',function(){if(!fatto){fatto=1;${come.replace('U', ad)}}})</script>`, { pubblico: true }));
    await page.click('#c'); await attesa(page, 400);
    for (const k of 'ciao mondo bello') { await app.evaluate(({ BrowserWindow }, x) => {
      const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
      const wc = tm.tabs.find((t) => t.id === tm.activeId).view.webContents;
      wc.sendInputEvent({ type: 'keyDown', keyCode: x }); wc.sendInputEvent({ type: 'char', keyCode: x }); wc.sendInputEvent({ type: 'keyUp', keyCode: x });
    }, k); await attesa(page, 90); }
    await attesa(page, 1500);
    console.log('CAMPO', come, JSON.stringify([await page.inputValue('#c'), await page.evaluate(() => document.hasFocus()), await stato(app), (await domande(app)).length]));
  });
}
for (const esito of ['voluta', 'pubblicita']) for (const js of ["window.open('U')", "window.open('U','_blank','noopener')"]) {
  test(`chiusa la pagina che apre, mentre si giudica: ${esito} ${js}`, async ({ app, openTab, testServer }) => {
    await modello(app, esito, 1000);
    const meta = su(testServer.html('<title>META</title>'), NEGOZIO);
    const page = await openTab(testServer.html(BOTTONE(js.replace('U', meta)), { pubblico: true }));
    await page.click('#b'); await attesa(page, 300);
    await app.evaluate(({ BrowserWindow }) => { const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs; tm.closeTab(tm.activeId); });
    await new Promise((r) => setTimeout(r, 4000));
    console.log('CHIUSA', esito, js, JSON.stringify(await stato(app)));
  });
}
test('nascosta che stampa', async ({ app, openTab, testServer }) => {
  await modello(app, 'pubblicita', 1300);
  const ad = su(testServer.html('<title>PUBBLICITA</title><h1>x</h1><script>onload=function(){print()}</script>'), RETE);
  const page = await openTab(testServer.html(BOTTONE(`window.open('${ad}','_blank','noopener')`), { pubblico: true }));
  await page.click('#b'); await attesa(page, 1000);
  const { execFileSync } = await import('node:child_process');
  try { execFileSync('import', ['-window', 'root', 'tests/.shots/3254-stampa.png']); } catch (e) { console.log('no import', e.message); }
  await attesa(page, 2500);
  console.log('STAMPA', JSON.stringify(await stato(app)), process.env.DISPLAY);
});
test('rinvio della nascosta a un sito bloccato', async ({ app, openTab, testServer, avvisi }) => {
  await modello(app, 'pubblicita', 1200);
  await app.evaluate(() => globalThis.__filoHandlers.applySettingsUpdate({ security: { blockedSites: ['blocked.test'] } }));
  const s = createServer((req, res) => { res.writeHead(302, { Location: 'http://blocked.test/x' }); res.end(); });
  await new Promise((r) => s.listen(0, '127.0.0.1', r));
  const page = await openTab(testServer.html(BOTTONE(`window.open('http://${RETE}:${s.address().port}/a')`), { pubblico: true }));
  await page.click('#b'); await attesa(page, 4000);
  const testi = await (await avvisi()).locator('.shell-notif').allInnerTexts();
  console.log('BLOCCATO', JSON.stringify([await stato(app), testi]));
  s.closeAllConnections?.(); s.close();
});
test('la finestra si chiude mentre si giudica, e i tasti vanno alla scheda comparsa', async ({ app, openTab, testServer }) => {
  await modello(app, 'voluta', 500);
  const meta = su(testServer.html('<title>META</title><input id="x" autofocus>'), NEGOZIO);
  const page = await openTab(testServer.html(BOTTONE(`window.open('${meta}')`), { pubblico: true }));
  await page.click('#b'); await attesa(page, 2500);
  const p2 = app.windows().find((w) => w.url() === meta);
  console.log('FUOCO', await p2.evaluate(() => [document.hasFocus(), document.activeElement.id, innerWidth, innerHeight, document.visibilityState]), await page.evaluate(() => document.visibilityState));
});
