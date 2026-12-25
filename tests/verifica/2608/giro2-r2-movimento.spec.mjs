// Riallineamento di #2608 sulle icone animate (#3136): il quadrato passa da un disegno all'altro col movimento della coppia.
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
// Ogni disegno messo nel quadrato, col movimento che ha davvero finito.
const osserva = (shell) => shell.evaluate(() => {
  document.documentElement.style.setProperty('--sn-icone-movimento', 'acceso');
  const q = document.getElementById('win-max');
  window.__p = [];
  new MutationObserver(() => {
    const s = q.querySelector('svg');
    if (!s || window.__p.some((x) => x.s === s)) return;
    const r = { s, ic: s.dataset.ic, moti: 0, finiti: 0 };
    window.__p.push(r);
    requestAnimationFrame(() => {
      const a = s.getAnimations({ subtree: true });
      r.moti = a.length;
      // Un disegno già sostituito finisce fuori dalla pagina: quel movimento non l'ha visto nessuno.
      for (const x of a) x.finished.then(() => { if (s.isConnected) r.finiti += 1; }, () => {});
    });
  }).observe(q, { childList: true });
});
const letti = (shell) => shell.evaluate(() => window.__p.map(({ ic, moti, finiti }) => ({ ic, moti, finiti })));
const compiuto = (l, ic) => l.some((x) => x.ic === ic && x.moti > 0 && x.finiti === x.moti);

test('massimizza e ripristina col clic: il movimento arriva in fondo', async ({ app, shell }) => {
  await finta(app);
  await osserva(shell);
  await shell.locator('#win-max').click();
  await expect(shell.locator('#win-max svg')).toHaveAttribute('data-ic', 'restore');
  await expect.poll(async () => compiuto(await letti(shell), 'restore')).toBe(true);
  await shell.locator('#win-max').click();
  await expect(shell.locator('#win-max svg')).toHaveAttribute('data-ic', 'maximize');
  await expect.poll(async () => compiuto(await letti(shell), 'maximize')).toBe(true);
});

test('r2 a schermo intero e ritorno: il movimento arriva in fondo', async ({ app, shell }) => {
  await finta(app);
  await osserva(shell);
  await chiama(app, 'setFullScreen', true);
  await expect(shell.locator('#win-max svg')).toHaveAttribute('data-ic', 'restore');
  await shell.waitForTimeout(800);
  await chiama(app, 'setFullScreen', false);
  await expect(shell.locator('#win-max svg')).toHaveAttribute('data-ic', 'maximize');
  await shell.waitForTimeout(800);
  const l = await letti(shell);
  console.log(JSON.stringify(l));
  expect(compiuto(l, 'maximize')).toBe(true);
});
