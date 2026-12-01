// #2786.1 — il «+» aperto su una finestra bassa: la X è il «+» stesso, senza una riga sua, e i tasti fuori vista
// salgono in vista nella colonna invece di restare sotto il bordo.
import { test, expect } from './fixtures/electron.mjs';
import { join, resolve, dirname } from 'node:path';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { home } from './helpers/chatFinta.mjs';
import { homeIntera, TASTO } from './helpers/tastiHome.mjs';
import { menuDi } from './helpers/menuContestuale.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SHOTS = join(ROOT, 'tests', '.shots');
mkdirSync(SHOTS, { recursive: true });

const fuori = (page, id) => page.locator(`#altroFuori .dash-altro-app[data-id="${id}"]`);

// Il punto al centro dell'elemento è lui (non coperto) e sta dentro la parte visibile della colonna.
const scoperto = (loc) => loc.evaluate((b) => {
  const r = b.getBoundingClientRect();
  const c = document.getElementById('right').getBoundingClientRect();
  const n = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
  return !!n && b.contains(n) && r.top >= c.top - 1 && r.bottom <= c.bottom + 1;
});

async function casaBassa(app, alta) {
  await homeIntera(app);
  const page = await home(app);
  await app.evaluate(({ BrowserWindow }, h) => BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito).setContentSize(1280, h), alta);
  await page.reload();
  await page.waitForLoadState('domcontentloaded');
  await expect(page.locator('#altroPiu')).toBeVisible({ timeout: 10_000 });
  return page;
}

// Canc su un tasto lo mette nel «+», come farebbe l'utente da tastiera.
async function nelPiu(page, ids) {
  for (const id of ids) {
    await page.locator(TASTO(id)).first().focus();
    await page.keyboard.press('Delete');
    await expect(page.locator(`.dash-altro-griglia.vista ${TASTO(id).replace('#altro ', '')}`)).toHaveCount(0);
  }
}

test('#2786.1 — su una finestra bassa il «+» aperto mostra i suoi tasti, e la sua X è il «+» stesso', async ({ app }) => {
  const page = await casaBassa(app, 520);
  await nelPiu(page, ['bacheca', 'impostazioni', 'profilo', 'cronologia']);
  await expect(page.locator('#altroPiu')).toHaveText(/4/);
  const piu = page.locator('#altroPiu');
  await expect(piu).toHaveAttribute('title', /^Fuori vista: /);

  await piu.click();
  await expect(page.locator('#altroFuori')).toBeVisible();
  // Il Profilo si vede e si clicca senza scorrere a mano, e il «+» che lo richiude resta in vista anche lui.
  await expect.poll(() => scoperto(fuori(page, 'profilo'))).toBe(true);
  expect(await scoperto(piu)).toBe(true);
  // Nessuna riga solo per la X: sotto la linea comincia subito la prima riga di tasti.
  await expect(page.locator('#altroFuori .dash-pannello-x, #altroFuoriChiudi')).toHaveCount(0);
  const salto = await page.locator('#altroFuori').evaluate((p) => p.querySelector('.dash-altro-app').getBoundingClientRect().top - p.getBoundingClientRect().top);
  expect(salto).toBeLessThan(12);
  // Il «+» aperto è la X: ruotato di 45 gradi, e il suo nome lo dice.
  await expect(piu).toHaveAttribute('title', 'Chiudi');
  await expect(piu).toHaveAttribute('aria-expanded', 'true');
  await expect.poll(() => piu.locator('.dash-carta-ico').evaluate((n) => getComputedStyle(n).transform)).toMatch(/^matrix\(0\.70\d+, 0\.70\d+, -0\.70\d+, 0\.70\d+/);
  await page.screenshot({ path: join(SHOTS, '2786-1-piu-aperto-bassa.png') });

  await fuori(page, 'profilo').hover();
  await page.screenshot({ path: join(SHOTS, '2786-1-piu-aperto-bassa-hover.png') });

  // La X (il «+») chiude; riaperto col tasto destro, il pannello torna in vista lo stesso.
  await piu.click();
  await expect(page.locator('#altroFuori')).toBeHidden();
  await expect(piu).toHaveAttribute('aria-expanded', 'false');
  await page.locator('#right').evaluate((c) => { c.scrollTop = 0; });
  await page.evaluate(() => {
    window.__log = [];
    const c = document.getElementById('right');
    const sb = c.scrollBy.bind(c);
    c.scrollBy = (o) => { window.__log.push(['scrollBy', JSON.stringify(o), c.scrollTop, performance.now() | 0]); sb(o); };
    const si = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = function (o) { window.__log.push(['siv', this.id || this.className, JSON.stringify(o), new Error().stack.split('\n').slice(2, 5).join('|')]); return si.call(this, o); };
    c.addEventListener('scroll', () => window.__log.push(['scroll', c.scrollTop, performance.now() | 0]));
    for (const t of ['mousedown', 'mouseup', 'click', 'focusin']) document.addEventListener(t, (e) => window.__log.push([t, e.target.id || e.target.className, e.isTrusted, performance.now() | 0]), true);
  });
  await piu.click({ button: 'right' });
  const menu = menuDi(page);
  await expect(menu.voce('Mostra i tasti fuori vista').first()).toBeVisible();
  console.log('MENU', await menu.voce('Mostra i tasti fuori vista').first().evaluate((n) => { const out = []; let x = n; while (x) { const cs = x.nodeType === 1 ? getComputedStyle(x) : null; out.push((x.id || x.className || x.nodeName) + (cs ? ':' + cs.position + ':' + cs.overflowY : '')); x = x.parentNode || x.host; } return out.join(' < '); }), JSON.stringify(document === undefined));
  await menu.scegli('Mostra i tasti fuori vista');
  await expect(page.locator('#altroFuori')).toBeVisible();
  await expect.poll(() => scoperto(fuori(page, 'profilo'))).toBe(true);
  // Sale quanto basta: il «+» non va oltre il bordo di sopra.
  expect(await scoperto(piu)).toBe(true);
  const camp = [];
  for (let i = 0; i < 20; i++) { camp.push(await page.locator('#right').evaluate((c) => c.scrollTop)); await page.waitForTimeout(100); }
  console.log('CAMP', camp.join(','));
  console.log('LOG', JSON.stringify((await page.evaluate(() => window.__log)).slice(0, 30)));

  // Tema scuro: la X ruotata e la linea si leggono anche lì.
  await page.evaluate(() => { document.documentElement.dataset.snTheme = 'dark'; });
  await page.mouse.move(10, 10);
  await page.waitForTimeout(300);
  await page.screenshot({ path: join(SHOTS, '2786-1-piu-aperto-scura.png') });
});

test('#2786.1 — con la finestra alta il «+» aperto non fa scorrere la colonna', async ({ app }) => {
  const page = await casaBassa(app, 800);
  await nelPiu(page, ['profilo']);
  await page.locator('#altroPiu').click();
  await expect(fuori(page, 'profilo')).toBeVisible();
  expect(await scoperto(fuori(page, 'profilo'))).toBe(true);
  expect(await page.locator('#right').evaluate((c) => c.scrollTop)).toBe(0);
});
