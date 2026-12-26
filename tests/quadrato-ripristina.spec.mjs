// #2608: il quadrato dei controlli dice cosa fa il clic, «Ripristina» a finestra massimizzata. Lo stato del sistema si
// finge dal main: sullo schermo virtuale senza gestore di finestre non si massimizza davvero.
import { test, expect } from './fixtures/electron.mjs';

const conLaFinestra = (app) => app.evaluate(({ BrowserWindow }) => {
  const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
  let massima = false;
  w.isMaximized = () => massima;
  w.maximize = () => { massima = true; w.emit('maximize'); };
  w.unmaximize = () => { massima = false; w.emit('unmaximize'); };
});
const massimizzata = (app) => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito).isMaximized());
const dalSistema = (app, come) => app.evaluate(({ BrowserWindow }, c) => {
  BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito)[c]();
}, come);
const schermoIntero = (app, on) => app.evaluate(({ BrowserWindow }, v) => {
  BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito)._filoTabs.setContentFullscreen(v);
}, on);

async function dice(shell, testo) {
  const q = shell.locator('#win-max');
  await expect(q).toHaveAttribute('aria-label', testo);
  await expect(q).toHaveAttribute('data-tip', testo);
}
// Dal nome che il disegno porta: il movimento gli aggiunge pezzi e stili, il contenuto non si confronta.
const icona = (shell) => shell.locator('#win-max svg').getAttribute('data-ic');

test('il clic massimizza e il quadrato diventa «Ripristina»; un altro clic la riporta com\'era', async ({ app, shell }) => {
  await conLaFinestra(app);
  const controlli = shell.locator('.window-controls');
  await dice(shell, 'Massimizza');
  expect(await icona(shell)).toBe('maximize');
  await controlli.screenshot({ path: 'tests/.shots/2608-normale.png' });

  await shell.locator('#win-max').click();
  await expect.poll(() => massimizzata(app)).toBe(true);
  await dice(shell, 'Ripristina');
  expect(await icona(shell)).toBe('restore');
  await controlli.screenshot({ path: 'tests/.shots/2608-massimizzata.png' });

  await shell.locator('#win-max').click();
  await expect.poll(() => massimizzata(app)).toBe(false);
  await dice(shell, 'Massimizza');
  expect(await icona(shell)).toBe('maximize');
});

test('massimizzata da fuori (doppio clic, tasti del sistema) o prima che la barra si carichi: dice «Ripristina»', async ({ app, shell }) => {
  await conLaFinestra(app);
  await dalSistema(app, 'maximize');
  await dice(shell, 'Ripristina');
  await shell.reload();
  await dice(shell, 'Ripristina');
  await dalSistema(app, 'unmaximize');
  await dice(shell, 'Massimizza');
});

test('da massimizzata a schermo intero dice l\'uscita, e uscendo torna «Ripristina»', async ({ app, shell }) => {
  await conLaFinestra(app);
  await dalSistema(app, 'maximize');
  await dice(shell, 'Ripristina');
  await schermoIntero(app, true);
  await dice(shell, 'Esci da schermo intero');
  await schermoIntero(app, false);
  await dice(shell, 'Ripristina');
  expect(await icona(shell)).toBe('restore');
});

test('entrando e uscendo dallo schermo intero l\'icona cambia una volta sola, col suo movimento fino in fondo', async ({ app, shell }) => {
  // Il sistema conferma con un evento suo: alla barra arrivano due avvisi per lo stesso cambio.
  await app.evaluate(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
    let intero = false;
    w.isFullScreen = () => intero;
    w.setFullScreen = (v) => { intero = v; w.emit(v ? 'enter-full-screen' : 'leave-full-screen'); };
  });
  await shell.evaluate(() => {
    document.documentElement.style.setProperty('--sn-icone-movimento', 'acceso');
    const q = document.getElementById('win-max');
    window.__disegni = [];
    new MutationObserver(() => {
      const svg = q.querySelector('svg');
      const d = { icona: svg.dataset.ic, mosso: false };
      window.__disegni.push(d);
      requestAnimationFrame(() => {
        const moti = svg.getAnimations({ subtree: true });
        Promise.all(moti.map((m) => m.finished)).then(() => { d.mosso = moti.length > 0 && svg.isConnected; }, () => {});
      });
    }).observe(q, { childList: true });
  });
  const disegni = () => shell.evaluate(() => window.__disegni);
  await schermoIntero(app, true);
  await dice(shell, 'Esci da schermo intero');
  await expect.poll(disegni).toEqual([{ icona: 'restore', mosso: true }]);
  await schermoIntero(app, false);
  await dice(shell, 'Massimizza');
  await expect.poll(disegni).toEqual([{ icona: 'restore', mosso: true }, { icona: 'maximize', mosso: true }]);
});
