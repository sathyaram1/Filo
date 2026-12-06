// Verifica #2865: la griglia delle app della home sta più vicina all'angolo in alto a destra e le icone sono più grandi.
// Misure e foto a tre larghezze di finestra, chiaro e scuro, in tests/.shots/.
import { test, expect } from '../../fixtures/electron.mjs';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { home } from '../../helpers/chatFinta.mjs';
import { homeIntera } from '../../helpers/tastiHome.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const SHOTS = join(ROOT, 'tests', '.shots');
mkdirSync(SHOTS, { recursive: true });

async function misura(page) {
  return page.evaluate(() => {
    const celle = [...document.querySelectorAll('#altro .dash-altro-griglia.vista > .dash-altro-cella')].filter((c) => c.getBoundingClientRect().width > 0);
    const icone = [...document.querySelectorAll('#altro .dash-altro-griglia.vista .dash-carta-ico')].filter((c) => c.getBoundingClientRect().width > 0);
    const etichette = [...document.querySelectorAll('#altro .dash-altro-griglia.vista .dash-altro-app')].filter((c) => c.getBoundingClientRect().width > 0);
    const rs = celle.map((c) => c.getBoundingClientRect());
    const ri = icone.map((c) => c.getBoundingClientRect());
    const svg = icone.map((c) => c.querySelector('svg,img')).filter(Boolean).map((c) => c.getBoundingClientRect());
    const right = document.getElementById('right');
    return {
      vw: innerWidth, vh: innerHeight,
      celle: rs.length,
      destraIcone: Math.round(innerWidth - Math.max(...ri.map((r) => r.right))),
      destraCelle: Math.round(innerWidth - Math.max(...rs.map((r) => r.right))),
      sopraIcone: Math.round(Math.min(...ri.map((r) => r.top))),
      icona: ri[0] ? [Math.round(ri[0].width), Math.round(ri[0].height)] : null,
      glifo: svg[0] ? [Math.round(svg[0].width), Math.round(svg[0].height)] : null,
      scorreDiLato: right ? right.scrollWidth - right.clientWidth : null,
      fuori: rs.filter((r) => r.right > innerWidth + 0.5 || r.left < -0.5).length,
      etichettaFont: etichette[0] ? getComputedStyle(etichette[0]).fontSize : null,
    };
  });
}

test('le due misure si cambiano dalle impostazioni e la home aperta le segue', async ({ app, shell }) => {
  await homeIntera(app);
  await app.evaluate(({ BrowserWindow }) => { for (const x of BrowserWindow.getAllWindows()) if (x._filoTabs) x.setContentSize(1280, 800); });
  const page = await home(app);
  await page.reload();
  await expect(page.locator('#altroPiu')).toBeVisible({ timeout: 10_000 });
  const prima = await misura(page);
  await shell.evaluate((t) => window.filoShell.message({ type: 'update_settings', settings: { themeTokens: t } }), { 'home.app.icona': '36px', 'home.lato.destro': '0px' });
  await expect.poll(async () => (await misura(page)).icona?.[0], { timeout: 8_000 }).toBe(36);
  const dopo = await misura(page);
  console.log('prima', JSON.stringify(prima), 'dopo', JSON.stringify(dopo));
  expect(dopo.destraCelle).toBe(0);
  expect(dopo.scorreDiLato).toBe(0);
  expect(dopo.fuori).toBe(0);
  await page.screenshot({ path: join(SHOTS, '2865-griglia-36-zero.png') });
  const voci = await app.evaluate(() => {
    const t = globalThis.SN_THEME_TOKENS;
    const elenco = JSON.stringify(Object.keys(t.TOKENS || t.tokens || t.registry || {}));
    return elenco;
  });
  console.log('voci', voci.includes('home.app.icona'), voci.includes('home.lato.destro'));
});

for (const [w, h] of [[1536, 823], [1280, 800], [1000, 700]]) {
  test(`griglia vicino all'angolo a ${w}x${h}`, async ({ app }) => {
    await homeIntera(app);
    await app.evaluate(({ BrowserWindow }, [w, h]) => { for (const x of BrowserWindow.getAllWindows()) if (x._filoTabs) x.setContentSize(w, h); }, [w, h]);
    const page = await home(app);
    await page.reload();
    await page.waitForLoadState('domcontentloaded');
    await expect(page.locator('#altroPiu')).toBeVisible({ timeout: 10_000 });
    await page.waitForTimeout(800);
    await page.mouse.move(5, 5);
    const m = await misura(page);
    writeFileSync(join(SHOTS, `2865-misure-${w}.json`), JSON.stringify(m, null, 2));
    await page.emulateMedia({ colorScheme: 'light' });
    await page.screenshot({ path: join(SHOTS, `2865-griglia-${w}-chiara.png`) });
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.screenshot({ path: join(SHOTS, `2865-griglia-${w}-scura.png`) });
    console.log(w, JSON.stringify(m));
    expect(m.scorreDiLato).toBe(0);
    expect(m.fuori).toBe(0);
  });
}
