// #1822 giro 2 — un sito, dal mondo del preload (isolamento rotto), si fa aprire da Filo il microfono dell'utente
// senza un gesto, anche da una scheda di sfondo: la cornice riceve l'ordine di aprirlo per lui.

import { test, expect } from '../../fixtures/electron.mjs';

function dalPreload(app, quale) {
  return (codice) => app.evaluate(async ({ BrowserWindow }, { src, codice: c }) => {
    // eslint-disable-next-line no-new-func
    const scegli = new Function('u', `return (${src})(u);`);
    const wcs = BrowserWindow.getAllWindows().flatMap((w) => (w._filoTabs?.tabs || []).map((t) => t.view.webContents));
    const wc = wcs.find((x) => { try { return scegli(x.getURL()); } catch (_) { return false; } });
    if (!wc) return { nonTrovata: true };
    try {
      return { risposta: await wc.executeJavaScriptInIsolatedWorld(999, [{ code: c }]) };
    } catch (e) { return { errore: String(e) }; }
  }, { src: quale.toString(), codice });
}

test('r1 un sito di sfondo, senza un gesto, non fa aprire a Filo il microfono dell\'utente', async ({ app, openTab, testServer }) => {
  await testServer.openReady(openTab, '<h1>sfondo</h1>', { pubblico: true });
  await testServer.openReady(openTab, '<h1>in vista</h1>');
  // Ciò che la cornice riceve: l'ordine di aprire il microfono.
  await app.evaluate(({ BrowserWindow }) => {
    globalThis.__aperture5892 = [];
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs);
    const send = w.webContents.send.bind(w.webContents);
    w.webContents.send = (canale, msg, ...resto) => {
      if (canale === 'shell:microfono' && msg && msg.azione === 'apri') globalThis.__aperture5892.push(msg.id);
      return send(canale, msg, ...resto);
    };
  });
  const sfondo = dalPreload(app, (u) => u.startsWith('http://sito-pubblico.test'));
  const r = await sfondo(`(async () => {
    try { await globalThis.SN_MICROFONO_CORNICE.apri({ suDati: () => {} }); return 'aperto'; }
    catch (e) { return 'rifiutato: ' + e.name; }
  })()`);
  expect(r.nonTrovata || r.errore, 'il preload del sito non è stato raggiunto').toBeFalsy();
  const aperture = await app.evaluate(() => globalThis.__aperture5892);
  expect(aperture, 'la cornice ha aperto il microfono per un sito di sfondo, senza un gesto').toEqual([]);
});
