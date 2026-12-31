// Verifica #2294.1, giro 1, rilievo 2: su Mac l'aeroplanino della pagina sta nella barra laterale, e il suo tasto destro
// deve offrire «Copia l'indirizzo» come fanno link, immagini e filmati.
import { test, expect } from '../../fixtures/electron.mjs';

test('r2 su Mac il tasto destro sull\'aeroplanino della barra laterale offre «Copia l\'indirizzo»', async ({ app, openTab, testServer }) => {
  await testServer.openReady(openTab, '<!doctype html><title>Pagina di Giulia</title><body><p>testo</p>');
  const voci = await app.evaluate(({ BrowserWindow }) => {
    const rq = process.mainModule.require;
    const P = rq(rq('node:path').join(process.cwd(), 'src/main/popup-menu.js'));
    globalThis.SN_TASTI.suMac = () => true;
    const vero = P.showPopupMenu;
    let viste = null;
    P.showPopupMenu = (_w, v) => { viste = v; };
    try {
      const barra = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.barra;
      if (!barra.vista) barra.vista = { getBounds: () => ({ x: 0, y: 0, width: 50, height: 500 }) };
      barra._menu({ id: 'share', x: 5, y: 5 });
    } finally { P.showPopupMenu = vero; }
    return viste && viste.map((v) => v.label).filter(Boolean);
  });
  expect(voci).toContain('Condividi');
  expect(voci).toContain('Copia l\'indirizzo');
});
