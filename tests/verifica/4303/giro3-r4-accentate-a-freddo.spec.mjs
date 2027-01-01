// #4303 giro 3, rilievo 4: una lettera accentata che apre la barra mentre la casella non è ancora caricata entra come le altre.
// sendInputEvent non sa scrivere una «è»: il tasto e la risposta della pagina si danno a Filo come arrivano da una tastiera.
import { test, expect } from '../../fixtures/electron.mjs';
import { tastieraAllaPagina } from '../../helpers/barraIndirizzo.mjs';

for (const fredda of [true, false]) {
  for (const parola of ['è vero', 'e vero']) {
    test(`r4 «${parola}» con la casella ${fredda ? 'non ancora caricata' : 'già pronta'}`, async ({ app, openTab, testServer }) => {
      await testServer.openReady(openTab, '<!doctype html><title>Articolo</title><body><p>Testo</p></body>');
      const pronta = () => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((x) => x._filoTabs)._filoTabs.chatAccanto.pronta);
      if (!fredda) {
        await app.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows().find((x) => x._filoTabs)._filoTabs.chatAccanto._vista(); });
        await expect.poll(pronta).toBe(true);
      }
      await tastieraAllaPagina(app);
      const aFreddo = await app.evaluate(async ({ BrowserWindow }, parola) => {
        const tm = BrowserWindow.getAllWindows().find((x) => x._filoTabs)._filoTabs;
        const tab = tm.tabs.find((t) => t.id === tm.activeId);
        const S = tm.scriviOvunque;
        const era = tm.chatAccanto.pronta;
        for (const key of parola) S._tasto({ preventDefault() {}, defaultPrevented: false }, { type: 'keyDown', key }, tab, tab.view.webContents);
        S._verdetto({ esito: 'libera' }, tab.view.webContents.mainFrame);
        return !era;
      }, parola);
      expect(aFreddo, 'la casella è nello stato che la prova vuole').toBe(fredda);
      await expect.poll(pronta).toBe(true);
      await expect.poll(() => app.windows().find((p) => p.url().includes('accanto=1'))?.locator('#input').inputValue()).toBe(parola);
    });
  }
}
