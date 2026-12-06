// Giro 4 di verifica di #2385, rilievo 1: la stampa chiesta dal codice della pagina apre la finestra di stampa del
// sistema sopra Filo, senza clic, e la pagina resta appesa finché Filo la chiude come «non risponde».
import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, chiedi, ripristina } from '../../helpers/chatFinta.mjs';

const pagina = (id, html, titolo = 'Prova') => ({ id, name: 'home', arguments: JSON.stringify({ azione: 'pagina', html, titolo }) });
const aperte = (app) => app.evaluate(({ BrowserWindow }) => {
  const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
  return w ? w._filoTabs.pagineBolle.aperte() : [];
});
const nellaPagina = (app, id, js) => app.evaluate(({ BrowserWindow }, [i, codice]) => {
  const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
  const v = w && w._filoTabs.pagineBolle.vive.get(i);
  return v && v.wc ? Promise.race([v.wc.executeJavaScript(codice), new Promise((r) => setTimeout(() => r('appesa'), 2000))]) : 'chiusa';
}, [id, js]);

test('r1 una pagina che chiama la stampa al caricamento non apre finestre e non resta appesa', async ({ app }) => {
  const STAMPA = `<!doctype html><body><p>lista della spesa</p><script>
window.__dopo = 0;
setTimeout(() => { window.print(); window.__dopo = 1; }, 300);
</script></body>`;
  const page = await home(app);
  try {
    await modelloFinto(app, [{ text: '', toolCalls: [pagina('p1', STAMPA, 'Spesa')] }, { text: 'Ecco.' }]);
    await chiedi(page, 'una lista della spesa da stampare');
    await expect.poll(() => aperte(app), { timeout: 15000 }).toHaveLength(1);
    const [id] = await aperte(app);
    await new Promise((r) => setTimeout(r, 2500));
    expect(await nellaPagina(app, id, 'window.__dopo'), 'la stampa non ferma la pagina su una finestra del sistema').toBe(1);
    await new Promise((r) => setTimeout(r, 6000));
    await expect(page.locator('.dash-pagina-ferma')).toHaveCount(0);
  } finally {
    await ripristina(app);
  }
});
