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
const B = (js) => `<title>Pagina</title><button id="b" style="width:200px;height:60px" onclick="${js}">vai</button>`;

async function server(rispondi) {
  const s = createServer(rispondi);
  await new Promise((r) => s.listen(0, '127.0.0.1', r));
  return { porta: s.address().port, chiudi: () => { s.closeAllConnections?.(); return new Promise((r) => s.close(r)); } };
}
const scaricati = async (shell) => ((await shell.evaluate(() => window.filoShell.downloads.list())).items || []);

test('file da un modulo POST inviato dallo script', async ({ app, shell, openTab, testServer }) => {
  await modello(app, 'voluta', 600);
  const viste = [];
  const s = await server((req, res) => {
    let corpo = ''; req.on('data', (c) => { corpo += c; });
    req.on('end', () => {
      viste.push(`${req.method} ${corpo}`);
      if (req.method !== 'POST') { res.writeHead(405, { 'Content-Type': 'text/html' }); res.end('metodo sbagliato'); return; }
      res.writeHead(200, { 'Content-Type': 'application/x-prova', 'Content-Disposition': 'attachment; filename="fattura.dat"' }); res.end('FATTURA');
    });
  });
  const page = await openTab(testServer.html(`<form id="f" method="post" target="_blank" action="http://${NEGOZIO}:${s.porta}/fattura"><input type="hidden" name="n" value="42"></form>${B("document.getElementById('f').submit()")}`, { pubblico: true }));
  await page.click('#b');
  await page.waitForTimeout(4000);
  console.log('POST viste', viste, 'scaricati', JSON.stringify((await scaricati(shell)).map((i) => [i.filename || i.name, i.state, i.nota, i.receivedBytes])), 'domande', (await domande(app)).length, await stato(app));
  await s.chiudi();
});

test('file da un indirizzo che vale una volta sola', async ({ app, shell, openTab, testServer }) => {
  await modello(app, 'voluta', 600);
  const viste = [];
  const s = await server((req, res) => {
    viste.push(req.method);
    if (viste.length > 1) { res.writeHead(410, { 'Content-Type': 'text/html' }); res.end('indirizzo scaduto'); return; }
    res.writeHead(200, { 'Content-Type': 'application/x-prova', 'Content-Disposition': 'attachment; filename="referto.dat"' }); res.end('REFERTO');
  });
  const page = await openTab(testServer.html(B(`window.open('http://${NEGOZIO}:${s.porta}/referto')`), { pubblico: true }));
  await page.click('#b');
  await page.waitForTimeout(4000);
  console.log('UNA VOLTA viste', viste, 'scaricati', JSON.stringify((await scaricati(shell)).map((i) => [i.filename || i.name, i.state, i.nota, i.receivedBytes])), await stato(app));
  await s.chiudi();
});

for (const ms of [100, 400, 1000]) test(`finestra vuota riempita dopo ${ms}`, async ({ app, openTab, testServer }) => {
  await modello(app, 'pubblicita');
  const ad = su(testServer.html('<title>PUBBLICITA</title>'), RETE);
  const page = await openTab(testServer.html(B(`var w=window.open('about:blank');setTimeout(function(){w.location='${ad}'},${ms})`), { pubblico: true }));
  await page.click('#b');
  await page.waitForTimeout(3000);
  console.log('VUOTA', ms, (await stato(app)).schede.includes(ad), (await domande(app)).length);
});

test('tastiera e vita della pagina mentre la scheda è nascosta', async ({ app, openTab, testServer }) => {
  await modello(app, 'pubblicita', 1200);
  const ad = su(testServer.html('<title>PUBBLICITA</title><input id="x" autofocus><script>window.focus();document.getElementById("x").focus()</script>'), RETE);
  const page = await openTab(testServer.html(`<input id="c"><script>window.__t=[];setInterval(function(){window.__t.push(Date.now())},50)</script>${B(`window.open('${ad}');document.getElementById('c').focus()`)}`, { pubblico: true }));
  await page.click('#b');
  await expect.poll(async () => (await stato(app)).nascoste, { timeout: 4000, intervals: [20] }).toBe(1);
  const t0 = Date.now();
  const batti = (k) => app.evaluate(({ webContents, BrowserWindow }, x) => {
    const f = webContents.getFocusedWebContents();
    const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
    const a = tm.tabs.find((t) => t.id === tm.activeId).view.webContents;
    const g = tm.inGiudizio[0];
    return { x, fuoco: f && f.getURL(), attiva: a.getURL(), nascostaFuoco: g && g.view.webContents.isFocused(), attivaFuoco: a.isFocused() };
  }, k);
  console.log('FUOCO', await batti('nascosta'));
  await page.waitForTimeout(700);
  console.log('FUOCO2', await batti('nascosta'));
  await expect.poll(async () => (await stato(app)).nascoste, { timeout: 4000 }).toBe(0);
  await page.waitForTimeout(300);
  console.log('FUOCO3', await batti('dopo'), 'buchi', await page.evaluate((t) => { const a = window.__t.filter((x) => x > t - 300); return Math.max(...a.slice(1).map((x, i) => x - a[i])); }, t0));
});

test('scritto in un campo e finito nel percorso', async ({ app, openTab, testServer }) => {
  await modello(app, 'voluta');
  const base = su(testServer.html('x'), NEGOZIO);
  const page = await openTab(testServer.html(`<label>Cerca <input id="c"></label>${B(`window.open('${base.replace(/\/[^/]*$/, '')}/cerca/'+encodeURIComponent(document.getElementById('c').value))`)}`, { pubblico: true }));
  await page.fill('#c', 'mal di testa');
  await page.click('#b');
  await page.waitForTimeout(1500);
  console.log('PERCORSO', await domande(app));
});

test('finestra richiamata per nome mentre è nascosta', async ({ app, openTab, testServer }) => {
  await modello(app, 'voluta', 1000);
  const uno = su(testServer.html('<title>UNO</title>'), NEGOZIO);
  const due = su(testServer.html('<title>DUE</title>'), NEGOZIO);
  const page = await openTab(testServer.html(B(`window.__n=(window.__n||0)+1;window.open(window.__n==1?'${uno}':'${due}','conto')`), { pubblico: true }));
  await page.click('#b');
  await page.waitForTimeout(300);
  await page.click('#b');
  await page.waitForTimeout(3000);
  console.log('NOME', await stato(app), (await domande(app)).length);
});

test('un sito a rimbalzi e privacy massima', async ({ app, openTab, testServer }) => {
  await modello(app, 'voluta', 800);
  await app.evaluate(() => globalThis.__filoHandlers.applySettingsUpdate({ security: { cookies: { mode: 'privacy' }, cookieMode: 'privacy' } }));
  const fine = su(testServer.html('<title>FINE</title>'), RETE);
  const primo = su(testServer.html(`<title>PRIMO</title><script>setTimeout(function(){location='${fine}'},100)</script>`), NEGOZIO);
  const page = await openTab(testServer.html(B(`window.open('${primo}')`), { pubblico: true }));
  await page.click('#b');
  await page.waitForTimeout(400);
  console.log('RIMBALZO nascosta', await stato(app), await app.evaluate(({ BrowserWindow }) => { const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs; return tm.inGiudizio.map((t) => [t.partition, t.view.getVisible?.(), t.view.webContents.isAudioMuted()]); }));
  await page.waitForTimeout(3000);
  console.log('RIMBALZO fine', await stato(app), await app.evaluate(({ BrowserWindow }) => { const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs; return tm.tabs.map((t) => [t.title, t.partition, t.view.getVisible?.(), t.view.getBounds(), t.view.webContents.isAudioMuted()]); }));
});
