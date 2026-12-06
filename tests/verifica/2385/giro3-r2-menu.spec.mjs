// Verifica #2385 giro 3, rilievo 2: un menu di Filo che copre una pagina solo in parte finisce sotto la pagina.
import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, chiedi, ripristina } from '../../helpers/chatFinta.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';

const pagina = (id, html, titolo = 'Prova') => ({ id, name: 'home', arguments: JSON.stringify({ azione: 'pagina', html, titolo }) });
const aperte = (app) => app.evaluate(({ BrowserWindow }) => {
  const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
  return w ? w._filoTabs.pagineBolle.aperte() : [];
});
const cornice = (app, id) => app.evaluate(({ BrowserWindow }, i) => {
  const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
  const v = w._filoTabs.pagineBolle.vive.get(i);
  const t = w._filoTabs.tabs.find((x) => x.id === w._filoTabs.activeId);
  if (!v || !v.cornice) return null;
  const c = v.cornice.getBounds();
  const h = t.view.getBounds();
  return { x: c.x - h.x, y: c.y - h.y, width: c.width, height: c.height, visibile: v.cornice.getVisible() && c.height > 0 };
}, id);

test('r2 il menu del tasto destro sul testo di una bolla, sopra una pagina alta, non resta sotto la pagina', async ({ app }) => {
  const page = await home(app);
  try {
    await modelloFinto(app, [
      { text: '', toolCalls: [pagina('p1', '<!doctype html><body style="margin:0"><div style="height:900px;background:#c33">pagina</div></body>')] },
      { text: 'Ecco lo schema che hai chiesto.' },
    ]);
    await chiedi(page, 'una pagina alta');
    await expect.poll(() => aperte(app), { timeout: 15000 }).toHaveLength(1);
    const [id] = await aperte(app);
    const bolla = page.locator('.dash-bubble-filo').filter({ hasText: 'Ecco lo schema' }).last();
    await expect(bolla).toBeVisible({ timeout: 15000 });
    await bolla.evaluate((el) => el.scrollIntoView({ block: 'start' }));
    await expect.poll(async () => (await cornice(app, id))?.visibile, { timeout: 10000 }).toBe(true);
    const tb = await bolla.getByText('Ecco lo schema che hai chiesto.').boundingBox();
    await page.mouse.click(tb.x + 10, tb.y + tb.height / 2, { button: 'right' });
    const menu = menuDi(page);
    await expect(menu.principale).toBeVisible({ timeout: 8000 });
    const m = await menu.principale.boundingBox();
    // Il controllo della home gira a ogni fotogramma o ogni 400 ms: dopo un secondo la pagina deve essersi tolta.
    await expect.poll(async () => {
      const c = await cornice(app, id);
      if (!c || !c.visibile) return 0;
      return Math.round(Math.max(0, Math.min(m.x + m.width, c.x + c.width) - Math.max(m.x, c.x))
        * Math.max(0, Math.min(m.y + m.height, c.y + c.height) - Math.max(m.y, c.y)));
    }, { timeout: 3000, message: 'la parte del menu sopra la pagina si vede: la pagina non le sta sopra' }).toBe(0);
  } finally {
    await ripristina(app);
  }
});
