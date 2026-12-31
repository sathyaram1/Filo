// Verifica #2385 giro 12, rilievo 1: dopo un clic dentro una pagina nella bolla le scorciatoie di Filo valgono ancora, come
// dopo un clic in ogni altra parte della home.
import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, chiedi, ripristina } from '../../helpers/chatFinta.mjs';
import { pagina, giri, aperte, visibile, clic } from '../../helpers/pagineBolle.mjs';

const quante = (app) => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito)._filoTabs.tabs.length);
const zoom = (app) => app.evaluate(({ BrowserWindow }) => {
  const tm = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito)._filoTabs;
  return tm.tabs.find((t) => t.id === tm.activeId).view.webContents.getZoomFactor();
});
const premi = (app, id, keyCode) => app.evaluate(({ BrowserWindow }, [i, k]) => {
  const { wc } = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito)._filoTabs.pagineBolle.vive.get(i);
  wc.focus();
  for (const type of ['keyDown', 'keyUp']) wc.sendInputEvent({ type, keyCode: k, modifiers: ['control'] });
}, [id, keyCode]);

for (const [nome, tasto, letto] of [['Ctrl+T apre una scheda', 'T', quante], ['Ctrl++ ingrandisce', '=', zoom]]) {
  test(`r1 col fuoco nella pagina ${nome}`, async ({ app }) => {
    test.setTimeout(60_000);
    const page = await home(app);
    try {
      await modelloFinto(app, giri(pagina('p1', '<!doctype html><body><button id="b">Nucleo</button><p id="t">x</p></body>')));
      await chiedi(page, 'uno schema');
      await expect.poll(() => aperte(app), { timeout: 15_000 }).toHaveLength(1);
      const [id] = await aperte(app);
      await expect.poll(() => visibile(app, id), { timeout: 10_000 }).toBe(true);
      await clic(app, id, '#b');
      const prima = await letto(app);
      await premi(app, id, tasto);
      await expect.poll(() => letto(app), { timeout: 5000, message: 'la scorciatoia non fa niente finché il fuoco è nella pagina' }).toBeGreaterThan(prima);
    } finally {
      await ripristina(app);
    }
  });
}
