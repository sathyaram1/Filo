// Verifica #2385, giro 1: la rotella sopra una pagina nella bolla deve far scorrere la chat, come sopra ogni altra bolla.
import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, chiedi, ripristina } from '../../helpers/chatFinta.mjs';

const pagina = (id, html, titolo = 'Prova') => ({ id, name: 'home', arguments: JSON.stringify({ azione: 'pagina', html, titolo }) });
const giri = (...calls) => [{ text: '', toolCalls: calls }, { text: 'Ecco.' }];
const vive = (app) => app.evaluate(({ BrowserWindow }) => {
  const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
  return w ? w._filoTabs.pagineBolle.aperte() : [];
});
const visibile = (app, id) => app.evaluate(({ BrowserWindow }, i) => {
  const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
  const v = w && w._filoTabs.pagineBolle.vive.get(i);
  return !!(v && v.cornice && v.cornice.getVisible() && v.cornice.getBounds().height > 0);
}, id);
// La rotella come la manda il sistema: arriva alla vista che sta sotto il puntatore.
const rotella = (app, id, dove) => app.evaluate(({ BrowserWindow }, [i, d]) => {
  const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
  const tm = w._filoTabs;
  const wc = i ? tm.pagineBolle.vive.get(i).wc : tm.tabs.find((x) => x.id === tm.activeId).view.webContents;
  for (let k = 0; k < 4; k++) {
    wc.sendInputEvent({ type: 'mouseWheel', x: d.x, y: d.y, deltaX: 0, deltaY: -120, wheelTicksX: 0, wheelTicksY: -1, canScroll: true });
  }
}, [id, dove]);

test('r1 la rotella sopra una pagina nella bolla fa scorrere la chat', async ({ app }) => {
  const BASSA = '<!doctype html><body style="margin:0;font:15px system-ui"><div style="height:220px;background:#f3e3cc">una pagina corta</div></body>';
  const page = await home(app);
  try {
    await modelloFinto(app, giri(pagina('p1', BASSA, 'Corta')));
    await chiedi(page, 'una pagina corta');
    const posto = page.locator('.dash-bubble-filo .dash-pagina');
    await expect(posto).toBeVisible({ timeout: 15000 });
    await expect.poll(() => vive(app), { timeout: 15000 }).toHaveLength(1);
    const [id] = await vive(app);
    // Una chat lunga: spazio sopra e sotto, la pagina a metà della colonna.
    await page.locator('#bubbles').evaluate((el) => { el.style.paddingTop = '2000px'; el.style.paddingBottom = '2000px'; });
    await posto.evaluate((el) => el.scrollIntoView({ block: 'center' }));
    await expect.poll(() => visibile(app, id), { timeout: 10000 }).toBe(true);
    await expect(page.locator('.dash-bubble-filo').filter({ hasText: 'Ecco.' }).last()).toBeVisible({ timeout: 15000 });
    // Quanto è scorsa la chat: il contenitore che scorre davvero, sopra la bolla della pagina.
    const scorrimento = () => posto.evaluate((el) => {
      let s = el.parentElement;
      while (s && !(s.scrollHeight > s.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(s).overflowY))) s = s.parentElement;
      return s ? Math.round(s.scrollTop) : -1;
    });

    // Controllo: sopra la home, fuori dalla pagina, la rotella scorre la chat.
    const colonna = await page.locator('#bubbles').boundingBox();
    const b0 = await posto.boundingBox();
    const fuori = { x: Math.round(colonna.x + colonna.width / 2), y: Math.round(Math.max(colonna.y + 10, b0.y - 40)) };
    const s0 = await scorrimento();
    await rotella(app, null, fuori);
    await expect.poll(scorrimento, { timeout: 5000, message: 'la rotella sulla home scorre la chat' }).not.toBe(s0);

    // Sopra la pagina: la chat deve scorrere lo stesso.
    await posto.evaluate((el) => el.scrollIntoView({ block: 'center' }));
    await expect.poll(() => visibile(app, id), { timeout: 10000 }).toBe(true);
    const b = await posto.boundingBox();
    const s1 = await scorrimento();
    await rotella(app, id, { x: Math.round(b.width / 2), y: Math.round(Math.min(100, b.height / 2)) });
    await expect.poll(scorrimento, { timeout: 5000, message: 'con il puntatore sopra la pagina la chat resta ferma' }).not.toBe(s1);
  } finally {
    await ripristina(app);
  }
});
