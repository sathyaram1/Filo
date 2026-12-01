import { test, expect } from '../../fixtures/electron.mjs';
import { mkdirSync, writeFileSync } from 'node:fs';
import { home, modelloFinto, chiedi } from '../../helpers/chatFinta.mjs';
import { homeIntera } from '../../helpers/tastiHome.mjs';

const SHOTS = 'tests/.shots';
mkdirSync(SHOTS, { recursive: true });

const mappa = (page) => page.evaluate(() => [...document.querySelectorAll('#altro .dash-altro-cella')].map((c) => {
  const a = [...c.querySelectorAll('.dash-altro-app')].filter((x) => !x.hidden).map((x) => x.dataset.id || x.id).join('&');
  return `${c.closest('#altroFuori') ? 'F' : ''}${c.dataset.cella ?? '+'}:${a || '-'}`;
}).filter((x) => !x.endsWith(':-')).join(' '));
const carte = (page) => page.locator('#tieni > .dash-carta').evaluateAll((ns) => ns.map((n) => n.dataset.chiave || n.dataset.tipo).join(','));

test('primo incontro', async ({ app }) => {
  const page = await home(app);
  await page.waitForTimeout(2500);
  await page.screenshot({ path: `${SHOTS}/v2781-primo.png` });
  writeFileSync(`${SHOTS}/v2781-log5a.txt`, await mappa(page) + '\n' + await page.evaluate(() => (document.querySelector('#altro')?.innerText || 'nessun #altro').replace(/\s+/g, ' ')));
});

test('carta tolta', async ({ app }) => {
  const log = [];
  await homeIntera(app);
  await app.evaluate(({ BrowserWindow }) => { const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs); w.setSize(1600, 950); });
  const page = await home(app);
  await page.reload();
  await page.waitForLoadState('domcontentloaded');
  await expect(page.locator('#altroPiu')).toBeVisible({ timeout: 10_000 });
  await page.waitForTimeout(1500);
  log.push('inizio ' + await mappa(page) + ' carte=' + await carte(page));
  // metto un buco in 9 e 10 spostando la rete in 15
  await page.locator('#altro [data-id="rete"]').dragTo(page.locator('#altro .dash-altro-cella[data-cella="15"]'));
  await page.waitForTimeout(300);
  await modelloFinto(app, [
    { toolCalls: [{ id: 'c1', name: 'CARTA_HOME', arguments: '{"operazione":"togli","carta":"editor"}' }] },
    { text: 'Fatto.' },
  ]);
  await chiedi(page, "togli l'editor");
  await page.waitForTimeout(3000);
  log.push('editor tolto ' + await mappa(page) + ' carte=' + await carte(page));
  await page.screenshot({ path: `${SHOTS}/v2781-editor-tolto.png` });
  // trascino l'icona dell'editor sopra le carte
  const ico = page.locator('#altro .dash-altro-app[data-id="editor"]');
  if (await ico.count()) {
    await ico.dragTo(page.locator('#tieni > .dash-carta').first()).catch((e) => log.push('drag errore ' + e.message.split('\n')[0]));
    await page.waitForTimeout(600);
    log.push('icona editor sulle carte ' + await mappa(page) + ' carte=' + await carte(page));
  }
  // trascino una carta di destra sulla griglia
  const mazzi = page.locator('#tieni > .dash-carta[data-chiave="mazzi"], #tieni > .dash-carta[data-tipo="mazzi"]').first();
  if (await mazzi.count()) {
    await mazzi.dragTo(page.locator('#altro .dash-altro-cella[data-cella="18"]')).catch((e) => log.push('drag carta errore ' + e.message.split('\n')[0]));
    await page.waitForTimeout(600);
    log.push('carta mazzi sulla cella 18 ' + await mappa(page) + ' carte=' + await carte(page));
  }
  await page.screenshot({ path: `${SHOTS}/v2781-carte-griglia.png` });
  writeFileSync(`${SHOTS}/v2781-log5.txt`, log.join('\n'));
});
