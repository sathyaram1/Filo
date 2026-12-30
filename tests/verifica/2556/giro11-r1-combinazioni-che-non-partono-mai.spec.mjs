// Verifica #2556, giro 11: le azioni che stanno solo nei menu della finestra (una scheda, i pulsanti della finestra)
// accettano una combinazione chiesta a Filo, che poi non parte in nessun posto.
import { test, expect } from '../../fixtures/electron.mjs';

const chiedi = (app, valore) => app.evaluate(async (_e, v) => {
  const r = await globalThis.__filoHandlers.executeFiloAction({ type: 'IMPOSTA_PREFERENZA', chiave: 'combinazione_tasto_destro', valore: v }, { confirmed: true });
  return !!r.executed;
}, valore);

test('r1 «Duplica» chiesta a Filo: o viene rifiutata, o col puntatore sulla linguetta duplica la scheda', async ({ app, shell, openTab, testServer }) => {
  await testServer.openReady(openTab, '<!doctype html><title>Prova</title><body style="padding:40px">testo</body>');
  const accettata = await chiedi(app, 'Duplica: Alt+D');
  if (!accettata) return;
  const prima = await shell.locator('.tab').count();
  await shell.locator('.tab').last().hover();
  await app.evaluate(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
    const wc = w._filoTabs.tabs.find((t) => t.id === w._filoTabs.activeId).view.webContents;
    wc.focus();
    for (const type of ['keyDown', 'keyUp']) wc.sendInputEvent({ type, keyCode: 'D', modifiers: ['alt'] });
  });
  await shell.waitForTimeout(2500);
  console.log('>> avvisi', await shell.locator('#shell-notifs > .shell-notif').allTextContents());
  await expect(shell.locator('.tab')).toHaveCount(prima + 1);
});
