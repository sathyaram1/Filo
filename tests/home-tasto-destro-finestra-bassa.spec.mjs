// diagnosi provvisoria
import { test, expect } from './fixtures/electron.mjs';
import { home } from './helpers/chatFinta.mjs';
import { homeIntera, TASTO } from './helpers/tastiHome.mjs';

async function casaBassa(app, alta) {
  await homeIntera(app);
  const page = await home(app);
  await app.evaluate(({ BrowserWindow }, h) => BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito).setContentSize(1280, h), alta);
  await page.reload();
  await page.waitForLoadState('domcontentloaded');
  await expect(page.locator('#altroPiu')).toBeVisible({ timeout: 10_000 });
  return page;
}

test('diagnosi', async ({ app }) => {
  const page = await casaBassa(app, 520);
  await page.waitForTimeout(1500);
  await page.evaluate(() => {
    const log = (window.__scr = []);
    const t0 = performance.now();
    const traccia = (cosa) => log.push(`${Math.round(performance.now() - t0)} ${cosa} ${new Error().stack.split('\n').slice(2, 6).join(' | ')}`);
    for (const m of ['scrollBy', 'scrollTo', 'scrollIntoView', 'focus', 'scrollIntoViewIfNeeded']) {
      const o = HTMLElement.prototype[m] || Element.prototype[m];
      if (!o) continue;
      HTMLElement.prototype[m] = function (...a) { traccia(`${m} ${this.id || this.className}`); return o.apply(this, a); };
    }
    const d = Object.getOwnPropertyDescriptor(Element.prototype, 'scrollTop');
    Object.defineProperty(Element.prototype, 'scrollTop', { get: d.get, set(v) { traccia(`scrollTop=${v} ${this.id || this.className}`); d.set.call(this, v); }, configurable: true });
    const r = document.getElementById('right');
    r.addEventListener('scroll', () => log.push(`${Math.round(performance.now() - t0)} SCROLL ${r.scrollTop} h=${r.scrollHeight}/${r.clientHeight}`));
    new ResizeObserver(() => log.push(`${Math.round(performance.now() - t0)} RESIZE sh=${r.scrollHeight} ch=${r.clientHeight}`)).observe(r);
    window.addEventListener('scroll', (e) => { if (e.target !== r) log.push(`scroll altro ${e.target.id || e.target.className || e.target.nodeName}`); }, true);
  });
  const rects = await page.evaluate(() => {
    const c = document.getElementById('right').getBoundingClientRect();
    return [`col ${c.top} ${c.bottom}`, ...[...document.querySelectorAll('#altro .dash-altro-app')].map((b) => {
      const r = b.getBoundingClientRect(); return `${b.dataset.id || b.id} ${Math.round(r.left)},${Math.round(r.top)}-${Math.round(r.bottom)}`;
    })];
  });
  console.log(rects.join('\n'));
  const bs = await page.evaluate(() => [...document.querySelectorAll('#altro .dash-altro-griglia.vista .dash-altro-app')].map((b) => {
    const r = b.getBoundingClientRect(); return { id: b.dataset.id || b.id, x: r.left + r.width / 2, y: Math.min(r.top + r.height / 2, document.getElementById('right').getBoundingClientRect().bottom - 3) };
  }));
  for (const b of bs) {
    await page.locator('#right').evaluate((c) => { c.scrollTop = 0; });
    await page.keyboard.press('Escape');
    await page.waitForTimeout(200);
    await page.evaluate(() => { window.__scr.length = 0; });
    await page.mouse.click(b.x, b.y, { button: 'right' });
    const serie = [];
    for (let i = 0; i < 8; i++) { serie.push(await page.locator('#right').evaluate((c) => c.scrollTop)); await page.waitForTimeout(50); }
    console.log('TASTO', b.id, Math.round(b.y), serie.join(','));
    const l = await page.evaluate(() => window.__scr.filter((x) => !x.includes(' tip ')));
    if (l.length) console.log(l.join('\n'));
  }
  for (const sel of ['#altroPiu', TASTO('rete')]) {
    await page.keyboard.press('Escape');
    await page.locator('#right').evaluate((c) => { c.scrollTop = 0; });
    await page.waitForTimeout(300);
    await page.evaluate(() => { window.__scr.length = 0; });
    console.log('SB', await page.locator('#right').evaluate((c) => getComputedStyle(c).scrollBehavior + ' ' + getComputedStyle(document.documentElement).scrollBehavior));
    await page.locator(sel).first().click({ button: 'right' });
    const serie = [];
    for (let i = 0; i < 8; i++) { serie.push(await page.locator('#right').evaluate((c) => c.scrollTop)); await page.waitForTimeout(50); }
    console.log('LOCATOR', sel, serie.join(','));
    console.log((await page.evaluate(() => window.__scr.filter((x) => !x.includes(' tip ')))).join('\n'));
  }
});
