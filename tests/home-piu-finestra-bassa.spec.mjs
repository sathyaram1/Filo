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
  // Il «+» aperto è la X: ruotato di 45 gradi, e il suo nome lo dice (letto col puntatore fuori: sopra lo tiene
  // l'etichetta di Filo).
  await page.mouse.move(5, 5);
  await expect(piu).toHaveAttribute('title', 'Chiudi');
  await expect(piu).toHaveAttribute('aria-expanded', 'true');
  await expect.poll(() => piu.locator('.dash-carta-ico').evaluate((n) => getComputedStyle(n).transform)).toMatch(/^matrix\(0\.70\d+, 0\.70\d+, -0\.70\d+, 0\.70\d+/);
  await page.screenshot({ path: join(SHOTS, '2786-1-piu-aperto-bassa.png') });

  await fuori(page, 'profilo').hover();
  await page.screenshot({ path: join(SHOTS, '2786-1-piu-aperto-bassa-hover.png') });

  // La X (il «+») chiude, e il fuoco resta lì; da tastiera si riapre e il pannello torna in vista lo stesso.
  await piu.click();
  await expect(page.locator('#altroFuori')).toBeHidden();
  await expect(piu).toHaveAttribute('aria-expanded', 'false');
  await page.locator('#right').evaluate((c) => { c.scrollTop = 0; });
  await piu.evaluate((b) => b.focus({ preventScroll: true }));
  await page.keyboard.press('Enter');
  await expect(page.locator('#altroFuori')).toBeVisible();
  await expect.poll(() => scoperto(fuori(page, 'profilo'))).toBe(true);
  expect(await scoperto(piu)).toBe(true);
  await expect.poll(() => page.evaluate(() => document.activeElement && document.activeElement.id)).toBe('altroPiu');
  await page.keyboard.press('Enter');
  await expect(page.locator('#altroFuori')).toBeHidden();

  // Il tasto destro del «+» fa lo stesso.
  await piu.click({ button: 'right' });
  const menu = menuDi(page);
  await expect(menu.voce('Mostra i tasti fuori vista').first()).toBeVisible();
  await menu.scegli('Mostra i tasti fuori vista');
  await expect(page.locator('#altroFuori')).toBeVisible();
  await expect.poll(() => scoperto(fuori(page, 'profilo'))).toBe(true);
  expect(await scoperto(piu)).toBe(true);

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

test('#2798 — DIAG tasto destro sul «+»', async ({ app }) => {
  const page = await casaBassa(app, 520);
  await nelPiu(page, ['bacheca', 'impostazioni', 'profilo', 'cronologia']);
  const piu = page.locator('#altroPiu');
  if (process.env.VAR === 'a') await piu.evaluate((b) => b.focus({ preventScroll: true }));
  if (process.env.VAR === 'b') {
    await piu.click(); await expect(page.locator('#altroFuori')).toBeVisible(); await piu.click(); await expect(page.locator('#altroFuori')).toBeHidden();
    await page.locator('#right').evaluate((c) => { c.scrollTop = 0; });
    await piu.evaluate((b) => b.focus({ preventScroll: true }));
    await page.keyboard.press('Enter'); await expect(page.locator('#altroFuori')).toBeVisible();
    await page.keyboard.press('Enter'); await expect(page.locator('#altroFuori')).toBeHidden();
  }
  await page.evaluate(() => {
    window.__st = [];
    for (const [o, k] of [[Element.prototype, 'scrollIntoView'], [Element.prototype, 'scrollBy'], [Element.prototype, 'scrollTo'], [HTMLElement.prototype, 'focus'], [window, 'scrollTo'], [window, 'scrollBy']]) {
      const f = o[k]; o[k] = function (...a) { window.__st.push(k + ' ' + (this.id || this.className) + ' ' + JSON.stringify(a) + ' ' + new Error().stack.split('\n').slice(2, 5).join(' | ')); return f.apply(this, a); };
    }
    const d = Object.getOwnPropertyDescriptor(Element.prototype, 'scrollTop');
    Object.defineProperty(document.getElementById('right'), 'scrollTop', { get() { return d.get.call(this); }, set(v) { window.__st.push('set ' + v + new Error().stack.split('\n').slice(2, 4).join(' | ')); d.set.call(this, v); } });
    new MutationObserver((m) => window.__st.push('mut ' + m.length + ' t=' + performance.now())).observe(document.getElementById('right'), { childList: true, subtree: true });
    document.addEventListener('contextmenu', () => window.__st.push('ctx t=' + performance.now()), true);
    document.addEventListener('focusin', (e) => window.__st.push('focusin ' + (e.target.id || e.target.className) + ' t=' + performance.now()), true);
  });
  await page.locator('#right').evaluate((c) => { c.scrollTop = 0; window.__log = []; c.addEventListener('scroll', () => window.__log.push([c.scrollTop, document.activeElement && (document.activeElement.id || document.activeElement.className), performance.now()])); });
  const prima = await page.locator('#right').evaluate((c) => ({ st: c.scrollTop, sh: c.scrollHeight, ch: c.clientHeight, piu: document.getElementById('altroPiu').getBoundingClientRect().toJSON() }));
  console.log('PRIMA', JSON.stringify(prima));
  await page.evaluate(() => { for (const t of ['pointerdown', 'mousedown', 'mouseup', 'pointermove', 'mousemove']) document.addEventListener(t, (e) => window.__st.push(t + ' ' + e.clientX + ',' + e.clientY + ' st=' + document.getElementById('right').scrollTop + ' t=' + performance.now()), true); });
  console.log('COL', JSON.stringify(await page.locator('#right').evaluate((c) => c.getBoundingClientRect().toJSON())));
  console.log('HIT', await page.evaluate(() => { const r = document.getElementById('altroPiu').getBoundingClientRect(); const n = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return n && (n.outerHTML.slice(0, 300) + ' par=' + (n.parentElement && n.parentElement.className) + ' ' + JSON.stringify(n.getBoundingClientRect())); }));
  if (process.env.SIV) { await page.locator('#altroPiu').scrollIntoViewIfNeeded(); console.log('SIV st', await page.locator('#right').evaluate((c) => c.scrollTop)); return; }
  if (process.env.KEY) { await page.keyboard.press(process.env.KEY); await page.waitForTimeout(300); console.log('KEY st', await page.locator('#right').evaluate((c) => c.scrollTop), await page.evaluate(() => !!document.querySelector('.sn-menu'))); return; }
  if (process.env.MOUSE) { const r = prima.piu; await page.mouse.move(r.x + r.width / 2, r.y + r.height / 2); await page.mouse.down({ button: 'right' }); await page.mouse.up({ button: 'right' }); }
  else await page.locator('#altroPiu').click({ button: 'right' });
  await page.waitForTimeout(300);
  const dopo = await page.evaluate(() => ({ st: document.getElementById('right').scrollTop, act: document.activeElement && (document.activeElement.id || document.activeElement.className), log: window.__log, menu: !!document.querySelector('.sn-menu'), menuPar: document.querySelector('.sn-menu') && document.querySelector('.sn-menu').parentElement.tagName, menuRect: document.querySelector('.sn-menu') && document.querySelector('.sn-menu').getBoundingClientRect().toJSON() }));
  console.log('DOPO', JSON.stringify(dopo));
  console.log('ST', (await page.evaluate(() => window.__st)).join('\n'));
});
