// Verifica #2385 giro 7, rilievo 1: una pagina che si chiude da sé (window.close) non lascia la bolla vuota e muta.
import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, chiedi, ripristina } from '../../helpers/chatFinta.mjs';

const pagina = (id, html, titolo = 'Prova') => ({ id, name: 'home', arguments: JSON.stringify({ azione: 'pagina', html, titolo }) });
const giri = (...calls) => [{ text: '', toolCalls: calls }, { text: 'Ecco.' }];
const STRUMENTO = '<body style="margin:12px;font:15px system-ui"><p>Timer</p><button id="chiudi">Chiudi</button>'
  + '<script>setTimeout(() => window.close(), 800);</script></body>';

const aperte = (app) => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito)._filoTabs.pagineBolle.aperte());
// La pagina c'è davvero (processo vivo) dove la bolla la mostra.
const viva = (app) => app.evaluate(({ BrowserWindow }) => {
  const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
  return [...w._filoTabs.pagineBolle.vive.values()].some((v) => v.cornice && v.cornice.getVisible() && v.wc && !v.wc.isDestroyed());
});

test('r1 la pagina che si chiude da sé: la bolla offre di riprovare invece di restare vuota', async ({ app }) => {
  const page = await home(app);
  try {
    await modelloFinto(app, giri(pagina('p1', STRUMENTO, 'Timer')));
    await chiedi(page, 'fammi un timer');
    await expect.poll(() => aperte(app), { timeout: 15000 }).toHaveLength(1);
    await page.waitForTimeout(3000);
    await expect.poll(async () => (await viva(app)) || (await page.locator('.dash-pagina-ferma').count()) > 0,
      { timeout: 8000, message: 'la pagina si è chiusa: la bolla resta col bordo e niente dentro, senza «la pagina non risponde» né riprova' }).toBe(true);
  } finally {
    await ripristina(app);
  }
});
