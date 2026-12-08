// Esplorazione: un clic su una pagina di Filo appena caricata vale come gesto?
import { test, expect } from '../../fixtures/electron.mjs';

test('esplora: clic sulla home appena caricata', async ({ app, openTab }) => {
  await openTab('filo://home/home.html');
  const esito = await app.evaluate(async ({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs);
    const wc = w._filoTabs.tabs.find((t) => t.id === w._filoTabs.activeId).view.webContents;
    const rq = process.mainModule.require;
    const P = rq(rq('node:path').join(process.cwd(), 'src/main/services/permessiPagine.js'));
    const pausa = (ms) => new Promise((r) => setTimeout(r, ms));
    const arrivo = new Promise((r) => wc.once('did-navigate', r));
    wc.reload();
    await arrivo;
    await new Promise((r) => (wc.isLoading() ? wc.once('did-stop-loading', r) : r()));
    await pausa(500);
    for (const type of ['mouseDown', 'mouseUp']) { wc.sendInputEvent({ type, x: 3, y: 300, button: 'left', clickCount: 1 }); await pausa(15); }
    for (const type of ['keyDown', 'keyUp']) { wc.sendInputEvent({ type, keyCode: 'x' }); await pausa(15); }
    await pausa(200);
    const subito = { url: wc.getURL(), utente: P.gestoDellUtente(wc), recente: P.gestoRecente(wc) };
    await pausa(4200);
    const dopo = { utente: P.gestoDellUtente(wc, P.GESTO_FILO_MS), recente: P.gestoRecente(wc) };
    return { subito, dopo };
  });
  console.log('ESPLORA', JSON.stringify(esito));
  expect(esito.subito.utente, 'il clic sulla home appena caricata non vale come gesto').toBe(true);
});
