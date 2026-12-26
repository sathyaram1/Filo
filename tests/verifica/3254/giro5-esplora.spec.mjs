// Giro 5 di #3254: esplorazione (esce prima della critica).
import { test, expect } from '../../fixtures/electron.mjs';
import { RETE, NEGOZIO, su, modello, domande, schede, BOTTONE } from './aiuti.mjs';

test.use({ hostInPiu: [RETE, NEGOZIO] });
const nascoste = (app) => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.inGiudizio.length);
const domandeTesto = (app) => app.evaluate(() => globalThis.__domande);

test('a schermo intero la pubblicità non fa uscire dal video', async ({ app, openTab, testServer, avvisi }) => {
  await modello(app, 'pubblicita', 600);
  const ad = su(testServer.html('<title>AD</title>'), RETE);
  const page = await openTab(testServer.html(`<title>Film</title><div id="v" style="width:400px;height:300px;background:#222"><button id="f" style="width:100px;height:40px" onclick="document.getElementById('v').requestFullscreen()">Pieno</button><button id="b" style="width:200px;height:60px" onclick="window.open('${ad}')">Play</button></div>`, { pubblico: true }));
  await page.click('#f');
  await expect.poll(() => page.evaluate(() => !!document.fullscreenElement), { timeout: 5000 }).toBe(true);
  await page.waitForTimeout(1200);
  await page.click('#b');
  const pieno = [];
  for (let i = 0; i < 12; i++) { pieno.push(await page.evaluate(() => !!document.fullscreenElement)); await page.waitForTimeout(150); }
  console.log('ESITO', JSON.stringify({ pieno, d: await domande(app), s: await schede(app) }));
  expect(pieno.every(Boolean)).toBe(true);
  await expect((await avvisi()).locator('.shell-notif.show', { hasText: RETE })).toBeVisible({ timeout: 4000 });
});

test('a schermo intero una scheda voluta compare', async ({ app, openTab, testServer }) => {
  await modello(app, 'voluta', 400);
  const ad = su(testServer.html('<title>OK</title>'), NEGOZIO);
  const page = await openTab(testServer.html(`<title>Film</title><div id="v" style="width:400px;height:300px;background:#222"><button id="f" style="width:100px;height:40px" onclick="document.getElementById('v').requestFullscreen()">Pieno</button><button id="b" style="width:200px;height:60px" onclick="window.open('${ad}')">Condividi</button></div>`, { pubblico: true }));
  await page.click('#f');
  await expect.poll(() => page.evaluate(() => !!document.fullscreenElement), { timeout: 5000 }).toBe(true);
  await page.waitForTimeout(1200);
  await page.click('#b');
  await expect.poll(() => schede(app), { timeout: 5000 }).toContain(ad);
  await page.waitForTimeout(800);
  const r = await app.evaluate(({ BrowserWindow }) => { const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs); const t = w._filoTabs.tabs.find((x) => x.id === w._filoTabs.activeId); return { u: t.view.webContents.getURL(), b: t.view.getBounds(), v: t.view.getVisible(), pieno: w.isFullScreen(), c: w.getContentBounds() }; });
  console.log('ESITO', JSON.stringify(r));
  expect(r.u).toBe(ad);
});

test('la pagina apre se stessa in una scheda e si porta sulla pubblicità', async ({ app, openTab, testServer }) => {
  await modello(app, 'pubblicita', 100);
  const ad = su(testServer.html('<title>AD</title>'), RETE);
  const page = await openTab(testServer.html(BOTTONE(`window.open(location.href+'?2');location.href='${ad}'`), { pubblico: true }));
  await page.click('#b');
  await page.waitForTimeout(3000);
  console.log('ESITO', JSON.stringify({ s: await schede(app), d: await domande(app) }));
});

test('pubblicità alla pressione e collegamento vero al clic', async ({ app, openTab, testServer, avvisi }) => {
  await modello(app, 'pubblicita', 500);
  const ad = su(testServer.html('<title>AD</title>'), RETE);
  const ok = su(testServer.html('<title>OK</title>'), NEGOZIO);
  const page = await openTab(testServer.html(`<title>Film</title><a id="l" href="${ok}" target="_blank" style="display:inline-block;width:200px;height:60px">Scheda del film</a><script>document.addEventListener('mousedown',function(e){if(e.isTrusted)window.open('${ad}')})</script>`, { pubblico: true }));
  await page.click('#l');
  await page.waitForTimeout(3000);
  console.log('ESITO', JSON.stringify({ s: await schede(app), d: await domandeTesto(app), n: await nascoste(app) }));
  expect(await schede(app)).toContain(ok);
  expect(await schede(app)).not.toContain(ad);
});

test('un indirizzo scritto nella pagina, aperto dallo script: cosa legge il modello', async ({ app, openTab, testServer }) => {
  await modello(app, 'voluta', 50);
  const ok = su(testServer.html('<title>OK</title>'), NEGOZIO);
  const page = await openTab(testServer.html(`<title>Chat</title><p>ciao, il listino è su <span id="l" style="color:blue">${ok}</span></p><script>document.getElementById('l').onclick=function(){window.open(this.textContent)}</script>`, { pubblico: true }));
  await page.click('#l');
  await expect.poll(() => schede(app), { timeout: 5000 }).toContain(ok);
  console.log('ESITO', JSON.stringify(await domandeTesto(app)));
});

test('spento a parole in chat vale subito, e si riaccende', async ({ app }) => {
  const r = await app.evaluate(async () => {
    const P = globalThis.SN_PREFERENCES || globalThis.SN_PREFS;
    return { c: Object.keys(globalThis).filter((k) => /^SN_PREF/.test(k)), k: P && Object.keys(P).slice(0, 30) };
  });
  console.log('ESITO', JSON.stringify(r));
});

test('il giudizio resta dopo il ricarico della memoria, e la cronologia lo cancella', async ({ app, openTab, testServer, avvisi }) => {
  await modello(app, 'pubblicita', 50);
  const ad = su(testServer.html('<title>AD</title>'), RETE);
  const page = await openTab(testServer.html(BOTTONE(`window.open('${ad}')`), { pubblico: true }));
  await page.click('#b');
  await expect((await avvisi()).locator('.shell-notif.show', { hasText: RETE })).toBeVisible({ timeout: 8000 });
  await page.waitForTimeout(1200);
  const letto = await app.evaluate(async () => globalThis.SN_STORAGE.getRaw('sn_schede_giudizi', null));
  console.log('ESITO', JSON.stringify(letto));
  const p = await openTab('filo://history/history.html');
  await p.waitForTimeout(1500);
  const tasti = await p.evaluate(() => [...document.querySelectorAll('button')].map((b) => b.textContent.trim() || b.title).filter(Boolean).slice(0, 20));
  console.log('ESITO tasti', JSON.stringify(tasti));
});
