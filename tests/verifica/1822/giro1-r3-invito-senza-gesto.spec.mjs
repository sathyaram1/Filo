// #1822 giro 1, rilievo 3 — un sito che parla col main dal mondo del preload (isolamento rotto), senza nessun gesto
// dell'utente, fa riscattare a Filo un invito scelto da lui e gli fa aprire Crediti: la voce del menu che lo manda
// esiste solo dopo un clic, ma il main non lo guarda. Il link d'invito che naviga invece vuole il gesto.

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

const schede = (app) => app.evaluate(({ BrowserWindow }) => {
  const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs);
  return w._filoTabs.tabs.map((t) => String(t.url || ''));
});

test('r3 un sito senza un gesto dell\'utente non fa riscattare un invito né aprire Crediti', async ({ app, openTab, testServer }) => {
  await testServer.openReady(openTab, '<h1>sito</h1>');
  const sito = dalPreload(app, (u) => u.startsWith('http://127.0.0.1'));
  const r = await sito(`chrome.runtime.sendMessage({ type: 'wallet_invite_open', link: 'https://filo.red/i/AAAA2222' })`);
  expect(r.nonTrovata || r.errore).toBeFalsy();
  await new Promise((ok) => setTimeout(ok, 3000));
  const dopo = await schede(app);
  expect({ risposta: r.risposta, crediti: dopo.some((u) => u.startsWith('filo://credits')) },
    'un invito riscattato senza che l\'utente abbia fatto niente').toEqual({ risposta: { ok: false, code: 'forbidden', error: 'forbidden' }, crediti: false });
});
