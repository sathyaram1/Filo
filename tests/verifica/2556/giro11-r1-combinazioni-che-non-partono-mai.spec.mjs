// Verifica #2556, giro 11: le azioni che stanno solo nei menu della finestra (una scheda, i suoi pulsanti) accettano una
// combinazione chiesta a Filo, che poi non parte in nessun posto.
import { test, expect } from '../../fixtures/electron.mjs';

for (const nome of ['Accesso', 'Osserva', 'Duplica']) {
  test(`r1 «${nome}» chiesta a Filo: o viene rifiutata, o vale col puntatore sulla linguetta`, async ({ app, shell, openTab, testServer }) => {
    await testServer.openReady(openTab, '<!doctype html><title>Prova</title><body style="padding:40px">testo</body>');
    const accettata = await app.evaluate(async (_e, v) => {
      const r = await globalThis.__filoHandlers.executeFiloAction({ type: 'IMPOSTA_PREFERENZA', chiave: 'combinazione_tasto_destro', valore: v }, { confirmed: true });
      return !!r.executed;
    }, `${nome}: Alt+D`);
    if (!accettata) return;
    await shell.locator('.tab').last().hover();
    await app.evaluate(({ BrowserWindow }) => {
      const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
      const wc = w._filoTabs.tabs.find((t) => t.id === w._filoTabs.activeId).view.webContents;
      wc.focus();
      for (const type of ['keyDown', 'keyUp']) wc.sendInputEvent({ type, keyCode: 'D', modifiers: ['alt'] });
    });
    await shell.waitForTimeout(2500);
    expect(await shell.locator('#shell-notifs > .shell-notif').allTextContents(), 'accettata, ma lì non vale').toEqual([]);
  });
}
