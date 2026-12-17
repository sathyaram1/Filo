// #453 — Sotto test nessuna notifica del sistema arriva allo schermo di chi lavora: la Notification di Electron, chiunque
// la crei, finisce nel registro dei test (titolo e testo), e la sua show() non è più quella del sistema.

import { test, expect } from './fixtures/electron.mjs';

const registro = (app) => app.evaluate(() => (globalThis.__filoNotificheDiProva || [])
  .map((r) => ({ titolo: r.titolo, testo: r.testo, chiusa: r.chiusa })));

test('una notifica creata dal main fuori dagli avvisi resta nel registro e non arriva al sistema', async ({ app }) => {
  const prima = Date.now();
  const nativa = await app.evaluate(({ Notification }) => {
    const n = new Notification({ title: 'Prova diretta', body: 'fuori da avvisoSistema' });
    n.show();
    return /\[native code\]/.test(Function.prototype.toString.call(Notification.prototype.show));
  });
  expect(nativa, 'la show() del sistema è stata sostituita').toBe(false);
  await expect.poll(() => registro(app)).toEqual([{ titolo: 'Prova diretta', testo: 'fuori da avvisoSistema', chiusa: false }]);
  expect(Date.now() - prima).toBeLessThan(5_000);
  // close() la segna chiusa nel registro, come quella vera la toglierebbe dal sistema.
  await app.evaluate(() => globalThis.__filoNotificheDiProva[0].n.close());
  await expect.poll(() => registro(app)).toEqual([{ titolo: 'Prova diretta', testo: 'fuori da avvisoSistema', chiusa: true }]);
});

test('un timer scaduto con Filo non davanti: la notifica del timer sta nel registro dei test, col suo titolo', async ({ app, shell }) => {
  await app.evaluate(() => globalThis.__filoAvvisoSistema.impostaPerProva(false));
  await shell.waitForTimeout(200);
  const tipo = await shell.evaluate(() => window.SN_MSG.MSG.FILO_ADD_TIMER);
  await shell.evaluate(([t, l]) => window.filoShell.message({ type: t, label: l, seconds: 1 }), [tipo, 'Tè pronto']);
  await shell.waitForTimeout(1300);
  const prima = Date.now();
  await app.evaluate(async () => { await globalThis.__filoAlarmWatcher._tick(); });
  await expect.poll(() => registro(app)).toContainEqual(expect.objectContaining({ testo: expect.stringContaining('Tè pronto'), chiusa: false }));
  expect(Date.now() - prima, 'la notifica arriva al registro in fretta').toBeLessThan(5_000);
  // È lo stesso registro che legge chi prova gli avvisi: una notifica sola, non due.
  const stessi = await app.evaluate(() => globalThis.__filoAvvisoSistema.registroProva === globalThis.__filoNotificheDiProva);
  expect(stessi).toBe(true);
  expect((await registro(app)).length).toBe(1);
});
