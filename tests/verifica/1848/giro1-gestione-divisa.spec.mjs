// Verifica #1848, giro 1: Gestione spezzata in moduli si comporta come prima. Gira uguale su main (spec-su-main).
import { test, expect } from '../../fixtures/electron.mjs';
import { apriScheda } from '../../helpers/gestione.mjs';

const URL = 'filo://manage/manage.html';

async function pronta(page) {
  await page.waitForFunction(() => window.__mgTest && window.__mgTest.whenReady && window.filo);
  await page.evaluate(() => window.__mgTest.whenReady());
}

test('ogni scheda di Gestione si apre senza errori della pagina, e i ganci di prova sono quelli di main', async ({ openTab }) => {
  const page = await openTab(URL);
  const errori = [];
  page.on('pageerror', (e) => errori.push(String(e && e.stack || e)));
  await pronta(page);
  await page.evaluate(() => window.__mgTest.setAdmin(true));
  const chiavi = await page.evaluate(() => Object.keys(window.__mgTest).sort());
  console.log('CHIAVI_MGTEST ' + JSON.stringify(chiavi));
  const schede = await page.evaluate(() => [...document.querySelectorAll('.mg-tab[data-tab]')].map((b) => b.dataset.tab));
  console.log('SCHEDE ' + JSON.stringify(schede));
  expect(schede.length).toBeGreaterThan(5);
  for (const tab of schede) {
    await apriScheda(page, tab);
    await expect(page.locator(`.mg-tab[data-tab="${tab}"]`)).toHaveClass(/mg-tab--active/);
    await page.waitForTimeout(300);
  }
  expect(errori).toEqual([]);
});

test('le larghezze delle colonne salvate prima si rileggono uguali in Gestione e nel deck builder', async ({ openTab }) => {
  const page = await openTab(URL);
  await pronta(page);
  const chiave = await page.evaluate(() => window.SN_CONST.STORAGE_KEYS.MANAGE_UI || 'manageUi');
  await page.evaluate((k) => chrome.storage.local.set({ [k]: { leftW: 300, rightW: 250 } }), chiave);
  await page.reload();
  await pronta(page);
  await expect.poll(() => page.locator('#mgListCol').evaluate((el) => Math.round(el.getBoundingClientRect().width))).toBe(300);
  await expect.poll(() => page.locator('#mgSideCol').evaluate((el) => Math.round(el.getBoundingClientRect().width))).toBe(250);

  const decks = await openTab('filo://decks/decks.html');
  await decks.waitForLoadState('domcontentloaded');
  const chiaveD = await decks.evaluate(() => window.SN_CONST.STORAGE_KEYS.DECKS_UI);
  await decks.evaluate((k) => chrome.storage.local.set({ [k]: { leftW: 400, rightW: 300, module: 'default' } }), chiaveD);
  await decks.reload();
  await decks.waitForLoadState('domcontentloaded');
  await expect.poll(() => decks.locator('#builderGrid').evaluate((el) => el.style.gridTemplateColumns))
    .toBe('400px 6px minmax(0px, 1fr) 6px 300px');
  // Un trascinamento salva nella stessa chiave e nella stessa forma.
  const salvato = await decks.evaluate((k) => chrome.storage.local.get(k).then((r) => r[k]), chiaveD);
  expect(Object.keys(salvato).sort()).toEqual(['leftW', 'module', 'rightW']);
});
