import { test } from '../../fixtures/electron.mjs';

const MANAGE = 'filo://manage/manage.html';

test('debug aree', async ({ app, openTab }) => {
  test.setTimeout(120_000);
  const page = await openTab(MANAGE);
  await page.waitForLoadState('domcontentloaded');
  await page.waitForFunction(() => window.__mgTest && window.__mgTest.whenReady && window.filo);
  await page.evaluate(() => window.__mgTest.whenReady());
  await page.evaluate(() => window.__mgTest.setAdmin(true));
  await page.evaluate(() => window.__mgTest.setData([{ clientId: 't', createdAt: '2026-10-11T08:00:00Z', images: [], subSeq: 0, text: 'x', _id: 'i1', seq: 1, name: 'Uno', status: 'unlabeled' }]));
  await page.evaluate(() => { document.getElementById('mgBanner').hidden = true; window.__mgTest.setTab('inbox'); });
  for (const [w, h, l] of [[1024, 700, 0], [1024, 700, 4], [720, 500, 5]]) {
    await app.evaluate(async ({ BrowserWindow }, [w, h]) => {
      const win = BrowserWindow.getAllWindows().find((x) => x._filoTabs);
      if (win) win.setContentSize(w, h);
    }, [w, h]);
    await app.evaluate(async ({ webContents }, l) => {
      for (const wc of webContents.getAllWebContents()) {
        try { if ((wc.getURL() || '').includes('manage.html')) wc.setZoomLevel(l); } catch (_) {}
      }
    }, l);
    await page.waitForTimeout(1500);
    const m = await page.evaluate(() => {
      const r = (id) => { const e = document.getElementById(id); if (!e) return null; const b = e.getBoundingClientRect(); return [Math.round(b.top), Math.round(b.bottom)]; };
      const g = document.getElementById('mgReviewGrid').getBoundingClientRect();
      const mid = document.elementFromPoint(g.left + 30, (g.top + g.bottom) / 2);
      return { inner: [innerWidth, innerHeight], dpr: devicePixelRatio, grid: r('mgReviewGrid'), list: r('mgListCol'), sezioni: document.querySelector('.mg-sezioni')?.getBoundingClientRect().bottom, tabs: document.querySelector('.mg-tabs')?.getBoundingClientRect().bottom,
        mid: mid ? `${mid.tagName}#${mid.id}.${mid.className}` : null, midInGrid: !!(mid && mid.closest('#mgReviewGrid')) };
    });
    console.log('MISURA', w, h, l, JSON.stringify(m));
    await page.screenshot({ path: `tests/.shots/dbg-${w}x${h}-z${l}.png` });
  }
});
