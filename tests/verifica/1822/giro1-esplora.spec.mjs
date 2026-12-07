// #1822.2 giro 1 — il clic dato sulla pagina di prima mentre arriva quella nuova, e il segno ripetuto dopo un clic.
import { createServer } from 'node:http';
import { test, expect } from '../../fixtures/electron.mjs';

const MONDO = 999;

// Un sito lento: `primaDelleIntestazioni` ms senza risposta, poi l'inizio del documento e `poiIlCorpo` ms di attesa.
async function sitoLento(primaDelleIntestazioni, poiIlCorpo) {
  const server = createServer((req, res) => {
    setTimeout(() => {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.write('<!doctype html><meta charset="utf-8"><title>arrivo</title>' + ' '.repeat(4096));
      setTimeout(() => res.end('<body style="margin:0;background:#00f;color:#fff">nuova</body>'), poiIlCorpo);
    }, primaDelleIntestazioni);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return { url: `http://localhost:${server.address().port}/arrivo`, chiudi: () => { server.closeAllConnections?.(); server.close(); } };
}

const viaHost = (app, host, fn, arg) => app.evaluate(async ({ BrowserWindow }, { h, src, a }) => {
  const win = BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito);
  const tab = win._filoTabs.tabs.find((t) => { try { return new URL(t.view.webContents.getURL()).host === h; } catch (_) { return false; } })
    || win._filoTabs.tabs.find((t) => t.id === win._filoTabs.activeId);
  // eslint-disable-next-line no-new-func
  return new Function('wc', 'a', 'rq', src)(tab.view.webContents, a, process.mainModule.require);
}, { h: host, src: fn, a: arg });

const clic = `return (async () => { for (const type of ['mouseDown', 'mouseUp']) { wc.sendInputEvent({ type, x: 60, y: 60, button: 'left', clickCount: 1 }); await new Promise((r) => setTimeout(r, 20)); } })();`;
const pixel = `return wc.capturePage({ x: 40, y: 40, width: 4, height: 4 }).then((img) => { const b = img.toBitmap(); return [b[2], b[1], b[0]]; }, (e) => String(e));`;
const urlDi = `return wc.getURL();`;
const cancellaDizionario = `return wc.executeJavaScriptInIsolatedWorld(${MONDO}, [{ code: "chrome.storage.local.remove('sn_personal_dict').then(() => 'ok', (e) => String(e))" }]);`;
const dizionario = (app) => app.evaluate(async () => (await globalThis.chrome.storage.local.get('sn_personal_dict')).sn_personal_dict ?? null);

async function giro(app, openTab, testServer, { primaDelleIntestazioni, poiIlCorpo, secondoClic }) {
  await app.evaluate(async () => { await globalThis.chrome.storage.local.set({ sn_personal_dict: ['ciuruglio'] }); });
  const lento = await sitoLento(primaDelleIntestazioni, poiIlCorpo);
  try {
    const prima = await testServer.openReady(openTab, `<!doctype html><body style="margin:0;background:#f00">
      <a id="l" href="${lento.url}" style="display:block;width:100vw;height:100vh">vai</a></body>`);
    const hostPrima = new URL(prima.url()).host;
    const hostDopo = new URL(lento.url).host;
    await viaHost(app, hostPrima, clic);
    const t0 = Date.now();
    if (secondoClic === 'prima-dell-arrivo') {
      await new Promise((r) => setTimeout(r, 300));
      expect(await viaHost(app, hostPrima, urlDi)).not.toContain(hostDopo);
      await viaHost(app, hostPrima, clic);
    }
    await expect.poll(() => viaHost(app, hostDopo, urlDi), { timeout: 15_000 }).toContain(hostDopo);
    const arrivo = Date.now() - t0;
    const aSchermo = await viaHost(app, hostDopo, pixel);
    if (secondoClic === 'dopo-l-arrivo') await viaHost(app, hostDopo, clic);
    const aSchermoDopoIlClic = await viaHost(app, hostDopo, pixel);
    const esito = await viaHost(app, hostDopo, cancellaDizionario);
    return { arrivo, aSchermo, aSchermoDopoIlClic, esito, dizionario: await dizionario(app) };
  } finally { lento.chiudi(); }
}

test('r1 un clic solo: il sito d\'arrivo non cancella il dizionario', async ({ app, openTab, testServer }) => {
  const r = await giro(app, openTab, testServer, { primaDelleIntestazioni: 0, poiIlCorpo: 6000, secondoClic: null });
  console.log('un clic', JSON.stringify(r));
  expect(r.dizionario).toEqual(['ciuruglio']);
});

test('r1 il secondo clic prima che la pagina d\'arrivo arrivi non le vale', async ({ app, openTab, testServer }) => {
  const r = await giro(app, openTab, testServer, { primaDelleIntestazioni: 2000, poiIlCorpo: 2000, secondoClic: 'prima-dell-arrivo' });
  console.log('prima', JSON.stringify(r));
  expect(r.dizionario).toEqual(['ciuruglio']);
});

test('r1 il secondo clic sulla pagina di prima ancora a schermo, a documento nuovo già arrivato, non vale per lui', async ({ app, openTab, testServer }) => {
  const r = await giro(app, openTab, testServer, { primaDelleIntestazioni: 0, poiIlCorpo: 6000, secondoClic: 'dopo-l-arrivo' });
  console.log('dopo', JSON.stringify(r));
  // A schermo c'è ancora la pagina rossa di prima: il clic l'utente l'ha dato lì.
  expect(r.aSchermoDopoIlClic[0]).toBeGreaterThan(200);
  expect(r.dizionario).toEqual(['ciuruglio']);
});

test('r2 segni ripetuti dopo un clic solo: Salva per dopo passa una volta', async ({ app, openTab, testServer }) => {
  const web = await testServer.openReady(openTab, '<!doctype html><body style="margin:0"><div style="width:100vw;height:100vh">sito</div></body>');
  const host = new URL(web.url()).host;
  await viaHost(app, host, clic);
  const esiti = [];
  for (let i = 0; i < 4; i++) {
    esiti.push(await viaHost(app, host, `
      const P = rq(rq('node:path').join(process.cwd(), 'src/main/services/permessiPagine.js'));
      P.segnoDiFilo(wc);
      return wc.executeJavaScriptInIsolatedWorld(${MONDO}, [{ code: "chrome.runtime.sendMessage({ type: 'save_page', page: { url: location.href + '?n=${i}', title: 'p${i}' } })" }]);
    `));
    await new Promise((r) => setTimeout(r, 200));
  }
  console.log('segni', JSON.stringify(esiti));
  expect(esiti.filter((e) => !(e && e.code === 'forbidden')).length).toBeLessThanOrEqual(1);
});
