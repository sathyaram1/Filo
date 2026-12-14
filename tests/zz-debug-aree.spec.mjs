import { test } from './fixtures/electron.mjs';

test('debug', async ({ app, openTab }) => {
  const page = await openTab('filo://manage/manage.html');
  await page.waitForLoadState('domcontentloaded');
  await page.waitForFunction(() => window.__mgTest && window.__mgTest.whenReady);
  await page.evaluate(() => window.__mgTest.whenReady());
  await page.evaluate(() => window.__mgTest.setAdmin(true));
  await page.evaluate(() => window.__mgTest.setData([]));
  await app.evaluate(async ({ BrowserWindow }) => { const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs); w.setContentSize(720, 500); });
  await app.evaluate(async ({ webContents }) => { for (const wc of webContents.getAllWebContents()) { try { if ((wc.getURL() || '').includes('manage.html')) wc.setZoomLevel(5); } catch (_) {} } });
  await page.waitForTimeout(500);
  const out = await page.evaluate(() => {
    const r = (el) => { const b = el.getBoundingClientRect(); return `${el.tagName}#${el.id}.${String(el.className).slice(0, 40)} top=${Math.round(b.top)} h=${Math.round(b.height)} minH=${getComputedStyle(el).minHeight}`; };
    const page = document.querySelector('.sn-page');
    const lines = [`vh=${document.documentElement.clientHeight} vw=${document.documentElement.clientWidth}`, r(page)];
    for (const c of page.children) if (c.offsetParent !== null || getComputedStyle(c).display !== 'none') lines.push('  ' + r(c));
    const pl = document.getElementById('panel-list');
    for (const c of pl.children) if (getComputedStyle(c).display !== 'none') lines.push('    ' + r(c));
    const g = document.getElementById('mgReviewGrid');
    for (const c of g.children) lines.push('      ' + r(c));
    return lines.join('\n');
  });
  console.log(out);
  await page.screenshot({ path: 'tests/.shots/debug-aree.png' });
});
