// #498.1 (in #1330): le aree di Gestione restano dentro la finestra a ogni zoom fino al 249%, alla finestra minima,
// con la ricerca aperta e col riquadro di sola lettura. Rossa se una combinazione le fa uscire dal fondo.
import { test, expect } from './fixtures/electron.mjs';

const URL = 'filo://manage/manage.html';
// Livelli di zoom di Electron: 1.2^n. Il 5 è il 249%, il più alto di Filo.
const ZOOM = [0, 1, 2, 3, 4, 5];
const FINESTRE = [[1366, 768], [720, 500]];

async function zoom(app, l) {
  await app.evaluate(async ({ webContents }, l) => {
    for (const wc of webContents.getAllWebContents()) {
      try { if ((wc.getURL() || '').includes('manage.html')) wc.setZoomLevel(l); } catch (_) {}
    }
  }, l);
}
async function finestra(app, [w, h]) {
  await app.evaluate(async ({ BrowserWindow }, [w, h]) => {
    const win = BrowserWindow.getAllWindows().find((x) => x._filoTabs);
    if (win) win.setContentSize(w, h);
  }, [w, h]);
}

test('nessuna combinazione di zoom, finestra, ricerca e sola lettura fa uscire le aree dal fondo', async ({ app, openTab }) => {
  test.setTimeout(240_000);
  const page = await openTab(URL);
  await page.waitForLoadState('domcontentloaded');
  await page.waitForFunction(() => window.__mgTest && window.__mgTest.whenReady);
  await page.evaluate(() => window.__mgTest.whenReady());
  await page.evaluate(() => window.__mgTest.setAdmin(true));
  await page.evaluate(() => window.__mgTest.setData([]));

  const misura = () => page.evaluate(() => {
    const doc = document.documentElement;
    const grid = document.getElementById('mgReviewGrid').getBoundingClientRect();
    return { gridBottom: Math.round(grid.bottom), gridH: Math.round(grid.height), viewport: doc.clientHeight, scrollH: doc.scrollHeight };
  });
  const fuori = [];
  for (const f of FINESTRE) {
    await finestra(app, f);
    for (const banner of [false, true]) {
      for (const ricerca of [false, true]) {
        await page.evaluate(({ banner, ricerca }) => {
          document.getElementById('mgBanner').hidden = !banner;
          const bar = document.getElementById('mgSearchBar');
          if (bar && bar.hidden === ricerca) document.getElementById('mgSearchToggle').click();
        }, { banner, ricerca });
        for (const l of ZOOM) {
          await zoom(app, l);
          await page.waitForTimeout(250);
          const g = await misura();
          const caso = `${f.join('x')} zoom ${Math.round(1.2 ** l * 100)}%${banner ? ' sola lettura' : ''}${ricerca ? ' ricerca' : ''}`;
          if (g.gridBottom > g.viewport + 2 || g.scrollH > g.viewport + 2) fuori.push(`${caso}: fondo ${g.gridBottom} su ${g.viewport}, pagina ${g.scrollH}`);
          if (l === 5 && f[1] === 500 && banner && ricerca) await page.screenshot({ path: 'tests/.shots/manage-aree-zoom-249.png' });
        }
      }
    }
  }
  await zoom(app, 0);
  expect(fuori, 'le aree escono dal fondo').toEqual([]);
});
