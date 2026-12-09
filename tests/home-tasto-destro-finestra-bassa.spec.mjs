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
  const prima = await page.locator('#right').evaluate((c) => [c.scrollTop, c.scrollHeight, c.clientHeight]);
  const id = await page.locator('.dash-altro-griglia.vista .dash-altro-app[data-tasto="1"][data-id]').first().getAttribute('data-id');
  await page.locator(TASTO(id)).first().click({ button: 'right' });
  await page.waitForTimeout(800);
  const dopo = await page.locator('#right').evaluate((c) => [c.scrollTop, c.scrollHeight, c.clientHeight]);
  console.log('PRIMA', prima, 'DOPO', dopo);
  console.log((await page.evaluate(() => window.__scr)).join('\n'));
});
