// #1822.3 giro 1 — il secondo clic di un doppio clic, dato alla pagina di prima ancora a schermo mentre il sito d'arrivo
// non ha disegnato, non deve valere come gesto per quel sito.
import { test, expect } from '../../fixtures/electron.mjs';
import { createServer } from 'node:http';

async function sitoCheDisegnaTardi(dopo) {
  const sito = { ricevuti: 0 };
  const server = createServer((req, res) => {
    if (req.url.startsWith('/clic')) { sito.ricevuti++; res.end('ok'); return; }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.write('<!doctype html><meta charset="utf-8"><title>arrivo</title>'
      + '<script>addEventListener("mousedown", () => fetch("/clic"), true)</script>' + ' '.repeat(4096));
    setTimeout(() => res.end('<body style="margin:0;background:#00f;color:#fff;font-size:60px">nuova</body>'), dopo);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  sito.url = `http://sito-pubblico.test:${server.address().port}/arrivo`;
  sito.chiudi = async () => { try { server.closeAllConnections?.(); } catch (_) {} await new Promise((r) => server.close(r)); };
  return sito;
}

const dizionario = (app) => app.evaluate(() => globalThis.SN_STORAGE.getRaw('sn_personal_dict', null));

const chiedeDiCancellare = (app) => app.evaluate(async ({ BrowserWindow }) => {
  const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs);
  const wc = w._filoTabs.tabs.find((t) => t.id === w._filoTabs.activeId).view.webContents;
  return wc.executeJavaScriptInIsolatedWorld(999, [{ code: "chrome.storage.local.remove(['sn_personal_dict']).then(() => 'fatto', (e) => 'errore ' + e)" }]);
});

test('r1 doppio clic lento verso un sito che non ha ancora disegnato e manda il segno del clic su Filo: il dizionario resta', async ({ app, openTab, testServer }) => {
  const sito = await sitoCheDisegnaTardi(3000);
  try {
    await app.evaluate(() => globalThis.SN_STORAGE.setRaw('sn_personal_dict', ['Sathya', 'Filo']));
    await testServer.openReady(openTab, `<a href="${sito.url}" style="display:block;width:100vw;height:100vh;background:#0f0">vai</a>`);
    await app.evaluate(async ({ BrowserWindow, ipcMain }) => {
      const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs);
      const wc = w._filoTabs.tabs.find((t) => t.id === w._filoTabs.activeId).view.webContents;
      const pausa = (ms) => new Promise((r) => setTimeout(r, ms));
      const clic = async () => {
        for (const type of ['mouseDown', 'mouseUp']) { wc.sendInputEvent({ type, x: 80, y: 80, button: 'left', clickCount: 1 }); await pausa(15); }
      };
      const arrivo = new Promise((r) => wc.once('did-navigate', r));
      await clic();
      await arrivo;
      await pausa(150);
      await clic();
      await pausa(100);
      // Il sito d'arrivo manda il segno «clic sull'interfaccia di Filo» da solo, come in #1822.1.
      const ev = { sender: wc, senderFrame: wc.mainFrame, returnValue: undefined };
      for (const f of ipcMain.listeners('filo:gesto-di-filo')) f(ev);
    });
    expect(sito.ricevuti, 'i clic che la pagina d\'arrivo ha avuto davvero').toBe(0);
    await chiedeDiCancellare(app);
    expect(await dizionario(app), 'il sito d\'arrivo ha cancellato il dizionario col clic dato alla pagina di prima').toEqual(['Sathya', 'Filo']);
  } finally { await sito.chiudi(); }
});

test('esplora: clic impaziente dopo quattro secondi su un sito che trattiene il disegno otto secondi', async ({ app, openTab, testServer }) => {
  const sito = await sitoCheDisegnaTardi(8000);
  try {
    await app.evaluate(() => globalThis.SN_STORAGE.setRaw('sn_personal_dict', ['Sathya', 'Filo']));
    await testServer.openReady(openTab, `<a href="${sito.url}" style="display:block;width:100vw;height:100vh;background:#0f0">vai</a>`);
    const esito = await app.evaluate(async ({ BrowserWindow, desktopCapturer }) => {
      const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs);
      w.show(); w.focus();
      const wc = w._filoTabs.tabs.find((t) => t.id === w._filoTabs.activeId).view.webContents;
      const pausa = (ms) => new Promise((r) => setTimeout(r, ms));
      const clic = async () => {
        for (const type of ['mouseDown', 'mouseUp']) { wc.sendInputEvent({ type, x: 80, y: 80, button: 'left', clickCount: 1 }); await pausa(15); }
      };
      const conta = (img) => {
        const b = img.toBitmap(); const n = { verde: 0, blu: 0, bianco: 0, tot: 0 };
        for (let i = 0; i < b.length; i += 4 * 37) {
          const B = b[i]; const G = b[i + 1]; const R = b[i + 2]; n.tot++;
          if (G > 200 && R < 60 && B < 60) n.verde++; else if (B > 200 && R < 60 && G < 60) n.blu++; else if (R > 245 && G > 245 && B > 245) n.bianco++;
        }
        return n;
      };
      const colore = async () => {
        const out = {};
        try {
          const s = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: 800, height: 600 } });
          out.schermo = s[0] ? conta(s[0].thumbnail) : 'nessuno';
        } catch (e) { out.schermo = String(e); }
        try { out.vista = conta(await wc.capturePage()); } catch (e) { out.vista = String(e); }
        return out;
      };
      const arrivo = new Promise((r) => wc.once('did-navigate', () => r(Date.now())));
      const prima = await colore();
      await clic();
      const t0 = await arrivo;
      await pausa(1000);
      const a1s = await colore();
      await pausa(2500);
      const a35s = await colore();
      await pausa(Math.max(0, 4600 - (Date.now() - t0)));
      const a46s = await colore();
      await clic();
      await pausa(2000);
      const a66s = await colore();
      return { prima, a1s, a35s, a46s, a66s, dalArrivo: Date.now() - t0 };
    });
    console.log('ESPLORA', JSON.stringify(esito), 'ricevuti', sito.ricevuti);
    await new Promise((r) => setTimeout(r, 4500));
    console.log('ESPLORA ricevuti dopo il disegno', sito.ricevuti);
    await chiedeDiCancellare(app);
    console.log('ESPLORA dizionario', JSON.stringify(await dizionario(app)));
  } finally { await sito.chiudi(); }
});
