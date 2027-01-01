// #2372.2, #2798 — la griglia delle app su una finestra bassa: tutto in vista senza scorrere, e il tasto destro non la
// fa scorrere.
import { test, expect } from './fixtures/electron.mjs';
import { home } from './helpers/chatFinta.mjs';
import { homeIntera, grigliaDiPrima } from './helpers/tastiHome.mjs';
import { menuDi } from './helpers/menuContestuale.mjs';

// Il punto al centro dell'elemento è lui (non coperto) e sta dentro la parte visibile della colonna.
const scoperto = (loc) => loc.evaluate((b) => {
  const r = b.getBoundingClientRect();
  const c = document.getElementById('right').getBoundingClientRect();
  const n = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
  return !!n && b.contains(n) && r.top >= c.top - 1 && r.bottom <= c.bottom + 1;
});

async function casaBassa(app, alta, larga = 1280) {
  await homeIntera(app);
  const page = await home(app);
  await app.evaluate(({ BrowserWindow }, [w, h]) => BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito).setContentSize(w, h), [larga, alta]);
  await page.reload();
  await page.waitForLoadState('domcontentloaded');
  await expect(page.locator('#altroPiu')).toBeVisible({ timeout: 10_000 });
  return page;
}

// Su un portatile (1366x768, anche ingrandito al 125% come 1093x582) il «+» e le app si vedono coi nomi interi.
for (const [nome, prima] of [['di partenza', null], ['di chi l’aveva già sistemata', grigliaDiPrima]]) {
  test(`#2372.2 — nella finestra di un portatile la griglia ${nome} si vede tutta senza scorrere`, async ({ app }) => {
    if (prima) await prima(app);
    for (const [largo, alto] of [[1366, 728], [1093, 582]]) {
      const page = await casaBassa(app, alto, largo);
      expect(await page.evaluate(() => innerHeight), 'la finestra è bassa davvero').toBeLessThanOrEqual(alto);
      expect(await page.locator('#right').evaluate((c) => c.scrollTop)).toBe(0);
      await page.screenshot({ path: `tests/.shots/2372-2-portatile-${prima ? 'prima' : 'nuova'}-${largo}.png` });
      const celle = page.locator('.dash-altro-griglia.vista > .dash-altro-cella[data-app], .dash-altro-griglia.vista > :has(#altroPiu)');
      await expect(celle.nth(8)).toBeVisible();
      for (let i = 0; i < await celle.count(); i++) expect(await scoperto(celle.nth(i)), await celle.nth(i).getAttribute('data-app') || '«+»').toBe(true);
    }
  });
}

// Il gesto si fa col mouse vero: `locator.click` su un tasto che si sta muovendo riprova scorrendo la colonna da sé.
test('#2798 — su una finestra bassa il tasto destro sulle app della griglia non fa scorrere la colonna', async ({ app }) => {
  await grigliaDiPrima(app);
  const page = await casaBassa(app, 520);
  const col = page.locator('#right');
  const menu = menuDi(page);
  expect(await col.evaluate((c) => c.scrollHeight > c.clientHeight)).toBe(true);
  for (const loc of [page.locator('#altro [data-id="impostazioni"]'), page.locator('#altroPiu')]) {
    await page.keyboard.press('Escape');
    await loc.evaluate((b) => { b.scrollIntoView({ block: 'nearest' }); b.focus({ preventScroll: true }); });
    const prima = await col.evaluate((c) => c.scrollTop);
    const r = await loc.boundingBox();
    await page.mouse.click(r.x + r.width / 2, r.y + r.height / 2, { button: 'right' });
    await expect(menu.pannelli.first()).toBeVisible();
    // Il difetto segnalato arrivava entro 300 ms dall'apertura.
    await page.waitForTimeout(300);
    expect(await col.evaluate((c) => c.scrollTop)).toBe(prima);
  }
});
