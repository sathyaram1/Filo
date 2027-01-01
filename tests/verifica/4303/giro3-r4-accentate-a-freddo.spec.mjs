// #4303 giro 3, rilievo 4: le lettere accentate battute mentre la casella si sta caricando entrano come le altre.
// sendInputEvent non sa scrivere una «è»: il tasto si dà a Filo come glielo darebbe la tastiera, dopo una prima lettera vera.
import { test, expect } from '../../fixtures/electron.mjs';
import { batti, tastieraAllaPagina } from '../../helpers/barraIndirizzo.mjs';

for (const fredda of [true, false]) {
  test(`r4 «perché» con la casella ${fredda ? 'che si sta caricando' : 'già pronta'}`, async ({ app, openTab, testServer }) => {
    await testServer.openReady(openTab, '<!doctype html><title>Articolo</title><body><p>Testo</p></body>');
    const pronta = () => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((x) => x._filoTabs)._filoTabs.chatAccanto.pronta);
    await app.evaluate(({ BrowserWindow }, f) => { const c = BrowserWindow.getAllWindows().find((x) => x._filoTabs)._filoTabs.chatAccanto; if (f) c._butta(); else c._vista(); }, fredda);
    if (!fredda) await expect.poll(pronta).toBe(true);
    await tastieraAllaPagina(app);
    const aFreddo = await app.evaluate(async ({ BrowserWindow }) => {
      const tm = BrowserWindow.getAllWindows().find((x) => x._filoTabs)._filoTabs;
      const tab = tm.tabs.find((t) => t.id === tm.activeId);
      const S = tm.scriviOvunque;
      for (const type of ['keyDown', 'char', 'keyUp']) tab.view.webContents.sendInputEvent({ type, keyCode: 'p' });
      for (let i = 0; i < 400 && !S._sua(tab); i++) await new Promise((r) => setTimeout(r, 1));
      const era = tm.chatAccanto.pronta;
      for (const key of 'erché') S._tasto({ preventDefault() {}, defaultPrevented: false }, { type: 'keyDown', key }, tab, tab.view.webContents);
      return !era;
    });
    expect(aFreddo, 'la casella è nello stato che la prova vuole').toBe(fredda);
    await expect.poll(pronta).toBe(true);
    await expect.poll(() => app.windows().find((p) => p.url().includes('accanto=1'))?.locator('#input').inputValue()).toBe('perché');
  });
}
