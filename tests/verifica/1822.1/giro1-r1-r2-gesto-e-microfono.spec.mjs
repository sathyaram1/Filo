// #1822.1 giro 1 — il gesto che vale per Filo appartiene al documento toccato, e il microfono aperto per una pagina non
// resta acceso per lei quando l'utente guarda altro. Il sito parla dal mondo del preload (isolamento rotto).
import { test, expect } from '../../fixtures/electron.mjs';

const RIMUOVI_DIZIONARIO = `chrome.storage.local.remove(['sn_personal_dict']).then(() => 'fatto', (e) => 'errore ' + e)`;

// Aspetta la pagina d'arrivo (sito-pubblico.test) e, appena il suo preload risponde, le fa fare `azioni` dal main.
function allArrivo(app, { segno }) {
  return app.evaluate(async ({ BrowserWindow, ipcMain }, { segno: s, codice }) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs);
    const fine = Date.now() + 8000;
    let wc = null;
    while (Date.now() < fine && !wc) {
      for (const t of w._filoTabs.tabs) {
        const x = t.view && t.view.webContents;
        if (!x || !String(x.getURL() || '').startsWith('http://sito-pubblico.test')) continue;
        try { if (await x.executeJavaScriptInIsolatedWorld(999, [{ code: 'typeof chrome' }]) === 'object') wc = x; } catch (_) {}
      }
      if (!wc) await new Promise((ok) => setTimeout(ok, 15));
    }
    if (!wc) return { nonArrivata: true };
    const dalClic = Date.now() - (wc._filoGestoVeroAlle || 0);
    if (s) {
      const ev = { sender: wc, senderFrame: wc.mainFrame, returnValue: undefined };
      for (const f of ipcMain.listeners('filo:gesto-di-filo')) f(ev);
    }
    const risposta = await wc.executeJavaScriptInIsolatedWorld(999, [{ code: codice }]);
    return { dalClic, risposta };
  }, { segno, codice: RIMUOVI_DIZIONARIO });
}

test('r1 il clic sul collegamento della pagina di prima non diventa, col segno di Filo, un gesto della pagina d\'arrivo', async ({ app, openTab, testServer }) => {
  await app.evaluate(() => globalThis.SN_STORAGE.setRaw('sn_personal_dict', ['Sathya', 'Filo']));
  const arrivo = testServer.html('<h1>arrivo</h1>', { pubblico: true });
  const page = await testServer.openReady(openTab, `<a id="l" href="${arrivo}" style="font-size:40px">vai</a>`);
  await page.locator('#l').click();
  const esito = await allArrivo(app, { segno: true });
  expect(esito.nonArrivata, 'la pagina d\'arrivo non si è caricata').toBeFalsy();
  expect(esito.dalClic, 'il segno parte entro i due secondi dal clic sulla pagina di prima').toBeLessThan(2000);
  expect(await app.evaluate(() => globalThis.SN_STORAGE.getRaw('sn_personal_dict', null)),
    'la pagina d\'arrivo non ha avuto nessun gesto: il dizionario resta').toEqual(['Sathya', 'Filo']);
});

test('r1 il clic sul menu di Filo nella pagina di prima non vale per la pagina d\'arrivo', async ({ app, openTab, testServer }) => {
  await app.evaluate(() => globalThis.SN_STORAGE.setRaw('sn_personal_dict', ['Sathya', 'Filo']));
  const arrivo = testServer.html('<h1>arrivo</h1>', { pubblico: true });
  const page = await testServer.openReady(openTab, `<a id="l" href="${arrivo}" style="font-size:40px">vai</a>`);
  // Una voce scelta sullo strato del menu di Filo sopra la pagina di prima, poi il collegamento.
  await app.evaluate(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs);
    const wc = w._filoTabs.tabs.find((t) => /^http:\/\/127\.0\.0\.1/.test(String(t.url || ''))).view.webContents;
    process.mainModule.require(process.mainModule.require('node:path').join(process.cwd(), 'src/main/services/permessiPagine.js')).gestoSulloStrato(wc);
  });
  await page.locator('#l').click();
  const esito = await allArrivo(app, { segno: false });
  expect(esito.nonArrivata, 'la pagina d\'arrivo non si è caricata').toBeFalsy();
  expect(await app.evaluate(() => globalThis.SN_STORAGE.getRaw('sn_personal_dict', null)),
    'la pagina d\'arrivo non ha avuto nessun gesto: il dizionario resta').toEqual(['Sathya', 'Filo']);
});

test('r2 il microfono aperto per la scheda in vista non le manda più l\'audio quando l\'utente passa a un\'altra scheda', async ({ app, openTab, testServer }) => {
  const altra = await testServer.openReady(openTab, '<h1>altra</h1>', { pubblico: true });
  void altra;
  const page = await testServer.openReady(openTab, '<h1 id="h" style="font-size:40px">in vista</h1>');
  // La cornice risponde «aperto» come col microfono vero, che nel contenitore non c'è.
  await app.evaluate(({ BrowserWindow, ipcMain }) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs);
    globalThis.__mic1822 = { id: null, dati: 0 };
    const send = w.webContents.send.bind(w.webContents);
    w.webContents.send = (canale, msg, ...resto) => {
      if (canale === 'shell:microfono' && msg && msg.azione === 'apri') {
        globalThis.__mic1822.id = msg.id;
        setTimeout(() => { for (const f of ipcMain.listeners('shell:microfono-esito')) f({ sender: w.webContents }, { id: msg.id, ok: true, rate: 16000 }); }, 20);
        return undefined;
      }
      return send(canale, msg, ...resto);
    };
  });
  await page.locator('#h').click();
  const aperto = await app.evaluate(async ({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs);
    const wc = w._filoTabs.tabs.find((t) => /^http:\/\/127\.0\.0\.1/.test(String(t.url || ''))).view.webContents;
    return wc.executeJavaScriptInIsolatedWorld(999, [{ code: `globalThis.SN_MICROFONO_CORNICE.apri({}).then(() => 'aperto', (e) => e.name)` }]);
  });
  expect(aperto, 'col clic nella scheda in vista il microfono si apre').toBe('aperto');

  const esito = await app.evaluate(async ({ BrowserWindow, ipcMain }) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs);
    const tm = w._filoTabs;
    const tab = tm.tabs.find((t) => /^http:\/\/127\.0\.0\.1/.test(String(t.url || '')));
    const wc = tab.view.webContents;
    const sendPagina = wc.send.bind(wc);
    wc.send = (canale, msg, ...resto) => {
      if (canale === 'microfono:dati' && msg && msg.dati) globalThis.__mic1822.dati++;
      return sendPagina(canale, msg, ...resto);
    };
    const sfondo = tm.tabs.find((t) => String(t.url || '').startsWith('http://sito-pubblico.test'));
    tm.activate(sfondo.id);
    await new Promise((ok) => setTimeout(ok, 300));
    const inVista = tm.inVista(tab.id);
    for (const f of ipcMain.listeners('shell:microfono-dati')) f({ sender: w.webContents }, { id: globalThis.__mic1822.id, dati: [0.1, 0.2] });
    await new Promise((ok) => setTimeout(ok, 100));
    return { inVista, dati: globalThis.__mic1822.dati };
  });
  expect(esito.inVista, 'la scheda del microfono è passata in secondo piano').toBe(false);
  expect(esito.dati, 'la scheda di sfondo riceve ancora l\'audio del microfono').toBe(0);
});
