// Verifica #1870 giro 1 (#453): un timer che scade con Filo non davanti non arriva al sistema; i test lo leggono dal
// registro, con titolo e testo.

import { test, expect } from '../../fixtures/electron.mjs';

test('timer scaduto con Filo dietro: notifica nel registro col titolo, show del sistema mai chiamata', async ({ app, shell }) => {
  await app.evaluate(() => globalThis.__filoAvvisoSistema.impostaPerProva(false));
  const tipo = await shell.evaluate(() => window.SN_MSG.MSG.FILO_ADD_TIMER);
  await shell.evaluate(([t, l]) => window.filoShell.message({ type: t, label: l, seconds: 1 }), [tipo, 'Pasta scolata']);
  await shell.waitForTimeout(1300);
  await app.evaluate(async () => { await globalThis.__filoAlarmWatcher._tick(); });
  await expect.poll(() => app.evaluate(() => (globalThis.__filoNotificheDiProva || [])
    .map((r) => ({ titolo: r.titolo, testo: r.testo })))).toContainEqual({
    titolo: expect.stringMatching(/\S/),
    testo: expect.stringContaining('Pasta scolata'),
  });
  const nativa = await app.evaluate(({ Notification }) => /\[native code\]/.test(Function.prototype.toString.call(Notification.prototype.show)));
  expect(nativa).toBe(false);
});
