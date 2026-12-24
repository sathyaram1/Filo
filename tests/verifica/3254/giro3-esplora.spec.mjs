// Giro 3 di #3254: esplorazione (esce prima della critica).
import { createServer } from 'node:http';
import { test, expect } from '../../fixtures/electron.mjs';
import { RETE, NEGOZIO, su, modello, domande, schede, BOTTONE } from './aiuti.mjs';

test.use({ hostInPiu: [RETE, NEGOZIO] });

const tm = (app, corpo, arg) => app.evaluate(({ BrowserWindow }, o) => {
  const t = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
  return new Function('tm', 'arg', o.corpo)(t, o.arg);
}, { corpo, arg });
const nascoste = (app) => tm(app, 'return tm.inGiudizio.length');
const davanti = (app) => tm(app, 'const t=tm.tabs.find((x)=>x.id===tm.activeId);return t.view.webContents.getURL()');
const errori = (app) => app.evaluate(() => {
  globalThis.__errori = [];
  process.on('uncaughtException', (e) => globalThis.__errori.push(String(e && e.stack)));
  process.on('unhandledRejection', (e) => globalThis.__errori.push(String(e && e.stack)));
});

const CAMPO = (dest) => `<title>Carrello</title><input id="i" style="width:300px"><button id="b" style="width:200px;height:60px">Paga</button><script>
  window.__batti=[];setInterval(function(){window.__batti.push(performance.now())},20);
  document.getElementById('b').onclick=function(){window.__clic=performance.now();window.__w=window.open('${dest}');document.getElementById('i').focus()}</script>`;
const RUBA = '<title>RUBA</title><input id="x" autofocus><script>setInterval(function(){window.focus();document.getElementById("x").focus()},30)</script>';

for (const esito of ['pubblicita', 'voluta']) {
  test(`fuoco: ${esito}`, async ({ app, openTab, testServer }) => {
    await modello(app, esito, 1300);
    const ad = su(testServer.html(RUBA), RETE);
    const page = await openTab(testServer.html(CAMPO(ad), { pubblico: true }));
    await page.click('#b');
    await expect.poll(() => nascoste(app)).toBe(1);
    const fuoco = await app.evaluate(async ({ webContents, BrowserWindow }) => {
      const win = BrowserWindow.getAllWindows().find((w) => w._filoTabs);
      const t = win._filoTabs.tabs.find((x) => x.id === win._filoTabs.activeId);
      win.focus(); t.view.webContents.focus();
      const visti = {};
      const n = win._filoTabs.inGiudizio[0];
      let presi = 0;
      n.view.webContents.on('focus', () => { presi++; });
      for (let i = 0; i < 40; i++) {
        const w = webContents.getFocusedWebContents();
        const k = w ? w.getURL().slice(0, 60) : 'nessuno';
        visti[k] = (visti[k] || 0) + 1;
        const verso = w || t.view.webContents;
        if (i % 10 === 5) { const c = 'ciao'[(i - 5) / 10]; verso.sendInputEvent({ type: 'keyDown', keyCode: c }); verso.sendInputEvent({ type: 'char', keyCode: c }); verso.sendInputEvent({ type: 'keyUp', keyCode: c }); }
        await new Promise((ok) => setTimeout(ok, 15));
      }
      return { visti, presi };
    });
    await page.waitForTimeout(200);
    const scritto = await page.inputValue('#i');
    const buco = await page.evaluate(() => { const b = window.__batti.filter((x) => x > window.__clic - 30); let m = 0; for (let i = 1; i < b.length; i++) m = Math.max(m, b[i] - b[i - 1]); return Math.round(m); });
    console.log('ESITO', esito, JSON.stringify({ fuoco, scritto, buco }));
    await expect.poll(() => nascoste(app), { timeout: 5000 }).toBe(0);
    expect(scritto).toBe('ciao');
    expect(buco).toBeLessThan(400);
  });
}

for (const esito of ['pubblicita', 'voluta']) {
  test(`chi l'ha aperta si chiude intanto: ${esito}`, async ({ app, openTab, testServer, avvisi }) => {
    await errori(app);
    await modello(app, esito, 1000);
    const ad = su(testServer.html('<title>META</title>'), RETE);
    const page = await openTab(testServer.html(CAMPO(ad), { pubblico: true }));
    await page.click('#b');
    await expect.poll(() => nascoste(app)).toBe(1);
    await tm(app, 'tm.closeTab(tm.activeId)');
    await expect.poll(() => nascoste(app), { timeout: 6000 }).toBe(0);
    await new Promise((r) => setTimeout(r, 800));
    console.log('ESITO', esito, JSON.stringify({ s: await schede(app), d: await davanti(app), e: await app.evaluate(() => globalThis.__errori) }));
    if (esito === 'pubblicita') await expect((await avvisi()).locator('.shell-notif.show', { hasText: RETE })).toBeVisible();
    else expect(await schede(app)).toContain(ad);
    expect(await app.evaluate(() => globalThis.__errori)).toEqual([]);
  });
}

test('la finestra di Filo si chiude durante il giudizio', async ({ app, openTab, testServer }) => {
  await errori(app);
  await modello(app, 'voluta', 1000);
  const ad = su(testServer.html('<title>META</title>'), RETE);
  const page = await openTab(testServer.html(CAMPO(ad), { pubblico: true }));
  await app.evaluate(({ BrowserWindow, app: a }) => { a.on('window-all-closed', () => {}); globalThis.__altra = new BrowserWindow({ show: false }); globalThis.__altra.loadURL('about:blank'); });
  await page.click('#b');
  await expect.poll(() => nascoste(app)).toBe(1);
  await app.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows().find((w) => w._filoTabs).destroy(); });
  await new Promise((r) => setTimeout(r, 2500));
  const e = await app.evaluate(({ webContents }) => ({ err: globalThis.__errori, vivi: webContents.getAllWebContents().map((w) => w.getURL()) }));
  console.log('ESITO', JSON.stringify(e));
  expect(e.err).toEqual([]);
  expect(e.vivi).not.toContain(ad);
});

test('una scheda voluta che si richiude da sé', async ({ app, openTab, testServer }) => {
  await errori(app);
  await modello(app, 'voluta', 900);
  const ad = su(testServer.html('<title>META</title><script>setTimeout(function(){window.close()},200)</script>'), RETE);
  const page = await openTab(testServer.html(CAMPO(ad), { pubblico: true }));
  await page.click('#b');
  await page.waitForTimeout(3000);
  console.log('ESITO', JSON.stringify({ s: await schede(app), n: await nascoste(app), e: await app.evaluate(() => globalThis.__errori), chiusa: await page.evaluate(() => window.__w && window.__w.closed) }));
  expect(await schede(app)).not.toContain(ad);
  expect(await nascoste(app)).toBe(0);
  expect(await app.evaluate(() => globalThis.__errori)).toEqual([]);
});

test('Ctrl col clic la fa comparire dietro, e poi si vede bene', async ({ app, openTab, testServer }) => {
  await modello(app, 'voluta', 500);
  const ad = su(testServer.html('<title>META</title><p>ciao</p>'), RETE);
  const page = await openTab(testServer.html(CAMPO(ad), { pubblico: true }));
  const url = page.url();
  await page.click('#b', { modifiers: ['ControlOrMeta'] });
  await expect.poll(() => schede(app), { timeout: 6000 }).toContain(ad);
  const d = await davanti(app);
  await tm(app, 'tm.activate(tm.tabs.find((t)=>t.view.webContents.getURL()===arg).id)', ad);
  await page.waitForTimeout(500);
  const m = await tm(app, 'return tm.tabs.find((t)=>t.view.webContents.getURL()===arg).view.webContents.executeJavaScript("[document.visibilityState,innerWidth>300,innerHeight>200]")', ad);
  console.log('ESITO', JSON.stringify({ dietro: d === url, m }));
  expect(m).toEqual(['visible', true, true]);
});

test('comparsa davanti: visibile, a misura, si scrive subito', async ({ app, openTab, testServer }) => {
  await modello(app, 'voluta', 700);
  const ad = su(testServer.html('<title>META</title><input id="x" autofocus>'), RETE);
  const page = await openTab(testServer.html(CAMPO(ad), { pubblico: true }));
  const largo = await page.evaluate(() => [innerWidth, innerHeight]);
  await page.click('#b');
  await expect.poll(() => davanti(app), { timeout: 6000 }).toBe(ad);
  await page.waitForTimeout(400);
  const m = await tm(app, 'return tm.tabs.find((t)=>t.id===tm.activeId).view.webContents.executeJavaScript("[document.visibilityState,innerWidth,innerHeight,document.hasFocus(),document.activeElement.id]")');
  console.log('ESITO', JSON.stringify({ m, largo }));
  expect(m).toEqual(['visible', ...largo, true, 'x']);
});

test('un modulo inviato dall\'utente verso una scheda nuova non si giudica', async ({ app, openTab, testServer }) => {
  await modello(app, 'pubblicita', 300);
  const meta = su(testServer.html('<title>RISULTATI</title>'), NEGOZIO);
  const page = await openTab(testServer.html(`<title>Cerca</title><form action="${meta}" target="_blank"><input id="i" name="q"><button id="b">Vai</button></form>`, { pubblico: true }));
  await page.fill('#i', 'mal di testa');
  await page.press('#i', 'Enter');
  await expect.poll(async () => (await schede(app)).some((u) => u.startsWith(meta)), { timeout: 5000 }).toBe(true);
  expect(await domande(app)).toBe(0);
});

test('un PDF voluto si vede', async ({ app, openTab, testServer }) => {
  await modello(app, 'voluta', 600);
  const pdf = '%PDF-1.1\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 300]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF';
  const s = createServer((req, res) => { res.writeHead(200, { 'Content-Type': 'application/pdf' }); res.end(pdf); });
  await new Promise((r) => s.listen(0, '127.0.0.1', r));
  const u = `http://${NEGOZIO}:${s.address().port}/doc.pdf`;
  const page = await openTab(testServer.html(CAMPO(u), { pubblico: true }));
  await page.click('#b');
  await page.waitForTimeout(3500);
  console.log('ESITO', JSON.stringify({ s: await schede(app), d: await davanti(app) }));
  expect((await schede(app)).some((x) => x.includes('doc.pdf'))).toBe(true);
  s.closeAllConnections?.(); s.close();
});

test('password chiesta dal server a una scheda nascosta: niente finestre', async ({ app, openTab, testServer }) => {
  await modello(app, 'pubblicita', 1000);
  const s = createServer((req, res) => { res.writeHead(401, { 'WWW-Authenticate': 'Basic realm="x"' }); res.end('no'); });
  await new Promise((r) => s.listen(0, '127.0.0.1', r));
  const page = await openTab(testServer.html(CAMPO(`http://${RETE}:${s.address().port}/`), { pubblico: true }));
  const prima = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length);
  await page.click('#b');
  await page.waitForTimeout(600);
  expect(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length)).toBe(prima);
  await page.waitForTimeout(1500);
  expect(await nascoste(app)).toBe(0);
  s.closeAllConnections?.(); s.close();
});

test('avviso e riga delle preferenze, chiaro e scuro', async ({ app, openTab, testServer, avvisi }) => {
  await modello(app, 'pubblicita', 100);
  const ad = su(testServer.html('<title>META</title>'), RETE);
  const page = await openTab(testServer.html(CAMPO(ad), { pubblico: true }));
  await page.click('#b');
  const a = await avvisi();
  await expect(a.locator('.shell-notif.show', { hasText: RETE })).toBeVisible();
  await a.screenshot({ path: 'tests/.shots/g3-avviso.png' });
  const p = await openTab('filo://preferences/preferences.html');
  await expect(p.locator('#schedePagineGiudizio')).toBeChecked({ timeout: 8000 });
  await p.locator('#schedePagineGiudizio').evaluate((el) => el.scrollIntoView({ block: 'center' }));
  await p.screenshot({ path: 'tests/.shots/g3-pref-chiaro.png' });
  await p.emulateMedia({ colorScheme: 'dark' });
  await p.waitForTimeout(400);
  await p.screenshot({ path: 'tests/.shots/g3-pref-scuro.png' });
});
