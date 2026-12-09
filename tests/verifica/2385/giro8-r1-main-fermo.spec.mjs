// Verifica #2385 giro 8, rilievo 1: Filo fermo qualche secondo (computer sospeso, main occupato) non chiude come
// «non risponde» una pagina sana: il silenzio che conta è quello della pagina, non quello di Filo.
import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, chiedi, ripristina } from '../../helpers/chatFinta.mjs';

const pagina = (id, html, titolo = 'Prova') => ({ id, name: 'home', arguments: JSON.stringify({ azione: 'pagina', html, titolo }) });
const giri = (...calls) => [{ text: '', toolCalls: calls }, { text: 'Ecco.' }];
const aperte = (app) => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito)._filoTabs.pagineBolle.aperte());
const viva = (app) => app.evaluate(({ BrowserWindow }) => {
  const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
  return [...w._filoTabs.pagineBolle.vive.values()].some((v) => v.cornice && v.cornice.getVisible() && v.wc && !v.wc.isDestroyed());
});

const CONTATORE = '<body style="margin:12px;font:15px system-ui"><p>Contatore</p><button id="b">+1</button><span id="n">0</span>'
  + '<script>let n=0;document.getElementById("b").onclick=()=>{document.getElementById("n").textContent=++n;};</script></body>';

test('r1 Filo fermo sei secondi, come al risveglio del computer: la pagina sana resta viva', async ({ app }) => {
  const page = await home(app);
  try {
    await modelloFinto(app, giri(pagina('p1', CONTATORE, 'Contatore')));
    await chiedi(page, 'fammi un contatore');
    await expect.poll(() => aperte(app), { timeout: 15000 }).toHaveLength(1);
    await expect.poll(() => viva(app), { timeout: 8000 }).toBe(true);
    await page.waitForTimeout(2000);
    await app.evaluate(() => { const t = Date.now(); while (Date.now() - t < 6500) { /* Filo fermo: la pagina intanto batte */ } });
    await page.waitForTimeout(3000);
    expect(await page.locator('.dash-pagina-ferma').count(), 'la pagina sana è stata chiusa come «non risponde»').toBe(0);
    expect(await viva(app)).toBe(true);
  } finally {
    await ripristina(app);
  }
});
