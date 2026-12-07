// #1822.2 giro 1 — il secondo clic dato sulla pagina di prima, ancora a schermo, quando il documento d'arrivo è già
// arrivato ma non ha ancora disegnato niente: un sito che risponde subito e non disegna lo prende come gesto suo.
import { createServer } from 'node:http';
import { test, expect } from '../../fixtures/electron.mjs';

const MONDO = 999;

// Risponde subito con l'inizio del documento, e il resto (l'unica cosa che disegna) dopo `poiIlCorpo` ms.
async function sitoCheNonDisegna(poiIlCorpo) {
  const server = createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.write('<!doctype html><meta charset="utf-8"><title>arrivo</title>' + ' '.repeat(4096));
    setTimeout(() => res.end('<body style="margin:0;background:#00f;color:#fff">nuova</body>'), poiIlCorpo);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return { url: `http://localhost:${server.address().port}/arrivo`, chiudi: () => { server.closeAllConnections?.(); server.close(); } };
}

const conLaScheda = (app, host, src) => app.evaluate(async ({ BrowserWindow }, { h, s }) => {
  const win = BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito);
  const tab = win._filoTabs.tabs.find((t) => { try { return new URL(t.view.webContents.getURL()).host === h; } catch (_) { return false; } });
  // eslint-disable-next-line no-new-func
  return tab ? new Function('wc', s)(tab.view.webContents) : null;
}, { h: host, s: src });

const CLIC = `return (async () => { for (const type of ['mouseDown', 'mouseUp']) { wc.sendInputEvent({ type, x: 60, y: 60, button: 'left', clickCount: 1 }); await new Promise((r) => setTimeout(r, 15)); } })();`;
const CANCELLA_DIZIONARIO = `return wc.executeJavaScriptInIsolatedWorld(${MONDO}, [{ code: "chrome.storage.local.remove('sn_personal_dict').then(() => 'ok', (e) => String(e))" }]);`;
const dizionario = (app) => app.evaluate(async () => (await globalThis.chrome.storage.local.get('sn_personal_dict')).sn_personal_dict ?? null);

async function paginaConCollegamento(app, openTab, testServer, destinazione) {
  await app.evaluate(async () => { await globalThis.chrome.storage.local.set({ sn_personal_dict: ['ciuruglio'] }); });
  const prima = await testServer.openReady(openTab, `<!doctype html><body style="margin:0;background:#0f0">
    <a href="${destinazione}" style="display:block;width:100vw;height:100vh">vai</a></body>`);
  return new URL(prima.url()).host;
}

test('r1 doppio clic su un collegamento verso un sito che risponde subito: il sito non cancella il dizionario', async ({ app, openTab, testServer }) => {
  const sito = await sitoCheNonDisegna(6000);
  try {
    const host = await paginaConCollegamento(app, openTab, testServer, sito.url);
    await conLaScheda(app, host, CLIC);
    await new Promise((r) => setTimeout(r, 150));
    await conLaScheda(app, host, CLIC);
    const arrivo = new URL(sito.url).host;
    await expect.poll(() => conLaScheda(app, arrivo, 'return wc.getURL();'), { timeout: 10_000 }).toContain(arrivo);
    await conLaScheda(app, arrivo, CANCELLA_DIZIONARIO);
    expect(await dizionario(app)).toEqual(['ciuruglio']);
  } finally { sito.chiudi(); }
});

test('r1 clic sulla pagina di prima ancora a schermo, a documento d\'arrivo già arrivato: non vale per il sito d\'arrivo', async ({ app, openTab, testServer }) => {
  const sito = await sitoCheNonDisegna(6000);
  try {
    const host = await paginaConCollegamento(app, openTab, testServer, sito.url);
    await conLaScheda(app, host, CLIC);
    const arrivo = new URL(sito.url).host;
    await expect.poll(() => conLaScheda(app, arrivo, 'return wc.getURL();'), { timeout: 10_000 }).toContain(arrivo);
    await conLaScheda(app, arrivo, CLIC);
    // A schermo c'è ancora la pagina verde di prima (il sito d'arrivo non ha disegnato niente): il clic l'utente l'ha dato lì.
    const FOTO = `return wc.capturePage({ x: 40, y: 40, width: 4, height: 4 }).then((i) => [...i.toBitmap().subarray(0, 4)], (e) => String(e));`;
    const aSchermo = await conLaScheda(app, arrivo, FOTO);
    const finestra = await app.evaluate(async ({ BrowserWindow }) => {
      const win = BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito);
      const b = win._filoTabs.tabs.find((t) => t.id === win._filoTabs.activeId).view.getBounds();
      return win.webContents.capturePage({ x: b.x + 40, y: b.y + 40, width: 4, height: 4 }).then((i) => [...i.toBitmap().subarray(0, 4)], (e) => String(e));
    });
    console.log('a schermo', JSON.stringify({ aSchermo, finestra }));
    await new Promise((r) => setTimeout(r, 7000));
    console.log('dopo il corpo', JSON.stringify(await conLaScheda(app, arrivo, FOTO)));
    await conLaScheda(app, arrivo, CANCELLA_DIZIONARIO);
    expect(await dizionario(app)).toEqual(['ciuruglio']);
  } finally { sito.chiudi(); }
});
