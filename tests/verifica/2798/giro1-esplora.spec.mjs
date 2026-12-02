// #2798 giro 1 — esplorazione del verificatore: il tasto destro sui tasti della griglia, su una finestra bassa, col mouse
// vero, non deve far scorrere la colonna destra.
import { test, expect } from '../../fixtures/electron.mjs';
import { home } from '../../helpers/chatFinta.mjs';
import { homeIntera, TASTO } from '../../helpers/tastiHome.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';

async function casaBassa(app, alta) {
  await homeIntera(app);
  const page = await home(app);
  await app.evaluate(({ BrowserWindow }, h) => BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito).setContentSize(1280, h), alta);
  await page.reload();
  await page.waitForLoadState('domcontentloaded');
  await expect(page.locator('#altroPiu')).toBeVisible({ timeout: 10_000 });
  return page;
}

async function nelPiu(page, ids) {
  for (const id of ids) {
    await page.locator(TASTO(id)).first().focus();
    await page.keyboard.press('Delete');
    await expect(page.locator(`.dash-altro-griglia.vista ${TASTO(id).replace('#altro ', '')}`)).toHaveCount(0);
  }
}

const scroll = (page) => page.locator('#right').evaluate((c) => c.scrollTop);

// Il centro dell'elemento, se è lui sotto il puntatore e dentro la parte visibile della colonna.
const centro = (loc) => loc.evaluate((b) => {
  const r = b.getBoundingClientRect();
  const c = document.getElementById('right').getBoundingClientRect();
  const x = r.left + r.width / 2, y = r.top + r.height / 2;
  const n = document.elementFromPoint(x, y);
  return { x, y, colpito: !!n && b.contains(n), dentro: r.top >= c.top - 1 && r.bottom <= c.bottom + 1 };
});

async function destroVero(page, loc) {
  const p = await centro(loc);
  expect(p.colpito && p.dentro).toBe(true);
  await page.mouse.move(p.x, p.y);
  await page.mouse.click(p.x, p.y, { button: 'right' });
}

test('esplora — sequenza della segnalazione col mouse vero, subito dopo Invio che chiude il «+»', async ({ app }) => {
  const page = await casaBassa(app, 520);
  await nelPiu(page, ['bacheca', 'impostazioni', 'profilo', 'cronologia']);
  const piu = page.locator('#altroPiu');
  const menu = menuDi(page);
  const info = await page.locator('#right').evaluate((c) => ({ sh: c.scrollHeight, ch: c.clientHeight }));
  console.log('colonna', JSON.stringify(info), 'piu', JSON.stringify(await centro(piu)));

  await piu.click();
  await expect(page.locator('#altroFuori')).toBeVisible();
  await piu.click();
  await expect(page.locator('#altroFuori')).toBeHidden();
  await page.locator('#right').evaluate((c) => { c.scrollTop = 0; });
  await piu.evaluate((b) => b.focus({ preventScroll: true }));
  await page.keyboard.press('Enter');
  await expect(page.locator('#altroFuori')).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(page.locator('#altroFuori')).toBeHidden();
  await page.evaluate(() => {
    const c = document.getElementById('right');
    window.__traccia = [];
    const t0 = performance.now();
    const giro = () => { const v = c.scrollTop; const l = window.__traccia; if (!l.length || l[l.length - 1][1] !== v) l.push([Math.round(performance.now() - t0), v]); requestAnimationFrame(giro); };
    giro();
    for (const ev of ['pointerdown', 'mousedown', 'contextmenu', 'focus', 'scroll']) document.addEventListener(ev, (e) => window.__traccia.push([Math.round(performance.now() - t0), ev, e.target && (e.target.id || e.target.className)]), true);
  });
  await page.waitForTimeout(Number(process.env.ATTESA_2798 || 0));
  const prima = await scroll(page);
  console.log('scroll prima', prima, JSON.stringify(await centro(piu)));
  await destroVero(page, piu);
  await page.waitForTimeout(800);
  console.log('traccia', JSON.stringify(await page.evaluate(() => window.__traccia)));
  await page.waitForTimeout(800);
  console.log('dopo destro: scroll', await scroll(page), 'pannelli', await menu.pannelli.count(),
    'voci', JSON.stringify(await menu.locator('.sn-menu-item, .sn-menu-row-btn').allTextContents()),
    'aperto', await page.locator('#altroFuori').isVisible(), 'fuoco', await page.evaluate(() => document.activeElement && (document.activeElement.id || document.activeElement.className)));
  await expect(menu.voce('Mostra i tasti fuori vista').first()).toBeVisible();
  expect(await scroll(page)).toBe(prima);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  expect(await scroll(page)).toBe(prima);

  // Lo stesso gesto con locator.click: solo per vedere se lo scorrimento era di Playwright.
  await page.locator('#right').evaluate((c) => { c.scrollTop = 0; });
  await piu.evaluate((b) => b.focus({ preventScroll: true }));
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  await expect(page.locator('#altroFuori')).toBeHidden();
  await piu.click({ button: 'right' });
  await page.waitForTimeout(400);
  console.log('scroll dopo locator.click destro', await scroll(page));
  await page.keyboard.press('Escape');
});

test('esplora — ogni tasto della griglia e il «+», con la colonna a metà e a zero', async ({ app }) => {
  const page = await casaBassa(app, 520);
  await nelPiu(page, ['bacheca', 'impostazioni', 'profilo', 'cronologia']);
  const menu = menuDi(page);
  const col = page.locator('#right');
  const max = await col.evaluate((c) => c.scrollHeight - c.clientHeight);
  const tasti = page.locator('.dash-altro-griglia.vista .dash-altro-app[data-tasto="1"], #altroPiu');
  const n = await tasti.count();
  let provati = 0;
  for (const pos of [0, Math.floor(max / 2), max]) {
    for (let i = 0; i < n; i++) {
      await page.keyboard.press('Escape');
      await col.evaluate((c, v) => { c.scrollTop = v; }, pos);
      await page.waitForTimeout(50);
      const t = tasti.nth(i);
      const p = await centro(t);
      if (!(p.colpito && p.dentro)) continue;
      const prima = await scroll(page);
      await page.mouse.move(p.x, p.y);
      await page.mouse.click(p.x, p.y, { button: 'right' });
      await expect(menu.pannelli.first()).toBeVisible();
      await page.waitForTimeout(300);
      const id = await t.evaluate((b) => b.dataset.id || b.id);
      expect(await scroll(page), `tasto ${id} a ${pos}`).toBe(prima);
      provati++;
    }
  }
  console.log('tasti provati', provati, 'max', max);
  expect(provati).toBeGreaterThan(3);
});

test('esplora — col «+» aperto, tasto destro sul «+» (la X) e su un tasto del pannello', async ({ app }) => {
  const page = await casaBassa(app, 520);
  await nelPiu(page, ['bacheca', 'impostazioni', 'profilo', 'cronologia']);
  const menu = menuDi(page);
  const piu = page.locator('#altroPiu');
  await piu.click();
  await expect(page.locator('#altroFuori')).toBeVisible();
  await page.waitForTimeout(600);
  for (const loc of [piu, page.locator('#altroFuori .dash-altro-app[data-id="profilo"]'), page.locator('#altroFuori .dash-altro-app').first()]) {
    await page.keyboard.press('Escape');
    await page.waitForTimeout(100);
    if (!(await page.locator('#altroFuori').isVisible())) { await piu.click(); await page.waitForTimeout(600); }
    const prima = await scroll(page);
    await destroVero(page, loc);
    await expect(menu.pannelli.first()).toBeVisible();
    await page.waitForTimeout(300);
    expect(await scroll(page)).toBe(prima);
  }
});
