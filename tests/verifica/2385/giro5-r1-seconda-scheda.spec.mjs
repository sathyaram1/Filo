// Verifica #2385 giro 5: una seconda scheda della home che riprende la stessa chat mostra la pagina nella sua bolla.
import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, chiedi, ripristina } from '../../helpers/chatFinta.mjs';

const pagina = (id, html, titolo = 'Prova') => ({ id, name: 'home', arguments: JSON.stringify({ azione: 'pagina', html, titolo }) });
const giri = (...calls) => [{ text: '', toolCalls: calls }, { text: 'Ecco.' }];
const SCHEMA = '<body style="margin:12px;font:15px system-ui"><p id="t">Schema della cellula</p><button id="b">Nucleo</button></body>';

const tm = 'BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito)._filoTabs';
const stato = (app) => app.evaluate(({ BrowserWindow }) => {
  const t = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito)._filoTabs;
  const attiva = t.tabs.find((x) => x.id === t.activeId);
  return [...t.pagineBolle.vive.values()].map((v) => ({
    id: v.id,
    nellaSchedaDavanti: !!(attiva && v.host === attiva.view.webContents),
    vista: !!(v.cornice && v.cornice.getVisible() && v.cornice.getBounds().height > 0),
  }));
});

test('r1 la stessa chat ripresa in una nuova scheda della home mostra la sua pagina', async ({ app }) => {
  void tm;
  const prima = await home(app);
  try {
    await modelloFinto(app, giri(pagina('p1', SCHEMA, 'La cellula')));
    await chiedi(prima, 'fammi uno schema della cellula');
    await expect.poll(async () => (await stato(app)).filter((x) => x.vista).length, { timeout: 15000 }).toBe(1);

    // Una scheda nuova riprende la chat corrente: la bolla con la pagina c'è anche lì.
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito)._filoTabs.openTab('filo://newtab'));
    const seconda = await home(app);
    expect(seconda).not.toBe(prima);
    await expect(seconda.locator('.dash-bubble-filo .dash-pagina')).toBeVisible({ timeout: 15000 });
    // Quello che l'utente vede in quella bolla: la pagina, non un riquadro vuoto.
    await expect.poll(async () => (await stato(app)).some((x) => x.nellaSchedaDavanti && x.vista), {
      timeout: 10000, message: 'la bolla della seconda scheda resta un riquadro vuoto',
    }).toBe(true);
  } finally {
    await ripristina(app);
  }
});
