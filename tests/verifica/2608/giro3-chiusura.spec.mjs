// Chiusura di #2608: cambi in fretta e incroci fra massimizzata e schermo intero, col movimento acceso.
import { test, expect } from '../../fixtures/electron.mjs';

const finta = (app) => app.evaluate(({ BrowserWindow }) => {
  const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
  let massima = false;
  let intero = false;
  w.isMaximized = () => massima;
  w.isFullScreen = () => intero;
  w.maximize = () => { massima = true; w.emit('maximize'); };
  w.unmaximize = () => { massima = false; w.emit('unmaximize'); };
  w.setFullScreen = (v) => { intero = v; w.emit(v ? 'enter-full-screen' : 'leave-full-screen'); };
});
const chiama = (app, come, v) => app.evaluate(({ BrowserWindow }, [c, x]) => {
  BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito)[c](x);
}, [come, v]);
const dice = async (shell, testo, icona) => {
  const q = shell.locator('#win-max');
  await expect(q).toHaveAttribute('aria-label', testo);
  await expect(q).toHaveAttribute('data-tip', testo);
  await expect(q.locator('svg')).toHaveCount(1);
  await expect(q.locator('svg')).toHaveAttribute('data-ic', icona);
};

test('cambi in fretta: resta sempre l\'icona dell\'ultimo stato', async ({ app, shell }) => {
  await finta(app);
  await shell.evaluate(() => document.documentElement.style.setProperty('--sn-icone-movimento', 'acceso'));
  for (let i = 0; i < 9; i++) await shell.locator('#win-max').click();
  await dice(shell, 'Ripristina', 'restore');
  await shell.waitForTimeout(900);
  await dice(shell, 'Ripristina', 'restore');
  await shell.locator('.window-controls').screenshot({ path: 'tests/.shots/2608-g3-ripristina.png' });
  for (let i = 0; i < 6; i++) await chiama(app, 'setFullScreen', i % 2 === 0);
  await dice(shell, 'Ripristina', 'restore');
  await shell.locator('#win-max').click();
  await dice(shell, 'Massimizza', 'maximize');
  await shell.waitForTimeout(900);
  await shell.locator('.window-controls').screenshot({ path: 'tests/.shots/2608-g3-massimizza.png' });
});

test('rimpicciolita mentre è a schermo intero: uscendo dice «Massimizza»; il clic a schermo intero esce', async ({ app, shell }) => {
  await finta(app);
  await chiama(app, 'maximize');
  await chiama(app, 'setFullScreen', true);
  await dice(shell, 'Esci da schermo intero', 'restore');
  await chiama(app, 'unmaximize');
  await dice(shell, 'Esci da schermo intero', 'restore');
  await shell.evaluate(() => document.getElementById('win-max').click());
  await dice(shell, 'Massimizza', 'maximize');
});
