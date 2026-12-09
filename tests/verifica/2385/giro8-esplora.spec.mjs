// Verifica #2385 giro 8: esplorazione.
import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, chiedi, ripristina } from '../../helpers/chatFinta.mjs';

const pagina = (id, html, titolo = 'Prova') => ({ id, name: 'home', arguments: JSON.stringify({ azione: 'pagina', html, titolo }) });
const giri = (...calls) => [{ text: '', toolCalls: calls }, { text: 'Ecco.' }];
const aperte = (app) => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito)._filoTabs.pagineBolle.aperte());
const viva = (app) => app.evaluate(({ BrowserWindow }) => {
  const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
  return [...w._filoTabs.pagineBolle.vive.values()].some((v) => v.cornice && v.cornice.getVisible() && v.wc && !v.wc.isDestroyed());
});

const SEMPLICE = '<body style="margin:12px;font:15px system-ui"><p>Contatore</p><button id="b">+1</button><span id="n">0</span>'
  + '<script>let n=0;document.getElementById("b").onclick=()=>{document.getElementById("n").textContent=++n;};</script></body>';

test('main occupato per 6 secondi: la pagina sana resta viva', async ({ app }) => {
  const page = await home(app);
  try {
    await modelloFinto(app, giri(pagina('p1', SEMPLICE, 'Contatore')));
    await chiedi(page, 'fammi un contatore');
    await expect.poll(() => aperte(app), { timeout: 15000 }).toHaveLength(1);
    await expect.poll(() => viva(app), { timeout: 8000 }).toBe(true);
    await page.waitForTimeout(2000);
    await app.evaluate(() => { const t = Date.now(); while (Date.now() - t < 6500) { /* main occupato, come al risveglio */ } });
    await page.waitForTimeout(3000);
    expect(await page.locator('.dash-pagina-ferma').count(), 'una pagina sana chiusa come «non risponde»').toBe(0);
    expect(await viva(app)).toBe(true);
  } finally {
    await ripristina(app);
  }
});

const RUBA = '<body style="margin:12px;font:15px system-ui"><input id="campo" autofocus><button id="b">Vai</button>'
  + '<script>window.focus();document.getElementById("campo").focus();setTimeout(()=>{window.focus();document.getElementById("b").focus();},300);</script></body>';

test('la pagina che arriva non si prende la tastiera mentre si scrive in chat', async ({ app }) => {
  const page = await home(app);
  try {
    await modelloFinto(app, giri(pagina('p1', RUBA, 'Fuoco')));
    await chiedi(page, 'fammi un campo');
    await page.locator('#input').focus();
    await expect.poll(() => aperte(app), { timeout: 15000 }).toHaveLength(1);
    await expect.poll(() => viva(app), { timeout: 8000 }).toBe(true);
    await page.waitForTimeout(1500);
    const chi = await app.evaluate(({ webContents, BrowserWindow }) => {
      const f = webContents.getFocusedWebContents();
      const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
      const pag = [...w._filoTabs.pagineBolle.vive.values()].some((v) => v.wc === f);
      return { pagina: pag, url: f ? f.getURL() : null };
    });
    console.log('[fuoco]', JSON.stringify(chi));
    expect(chi.pagina, 'il fuoco della tastiera è passato alla pagina').toBe(false);
  } finally {
    await ripristina(app);
  }
});
