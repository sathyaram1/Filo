// #4310 — la home di un profilo nuovo: la griglia arriva in fondo, le app si ingrandiscono, dal «+» si usano e si tengono,
// e la colonna può diventare una barra a scomparsa.
import { test, expect } from './fixtures/electron.mjs';
import { home, modelloFinto } from './helpers/chatFinta.mjs';
import { homeIntera } from './helpers/tastiHome.mjs';
import { menuDi } from './helpers/menuContestuale.mjs';

const PORTATILE = {
  batteria: { livello: 87, inCarica: false, collegata: false },
  rete: { online: true, tipo: 'wifi', nome: 'Casa di Anna' },
  bluetooth: { acceso: true, dispositivi: [] },
  volume: { livello: 58, muto: false },
};
const FISSO = { rete: { online: true, tipo: 'ethernet' }, volume: { livello: 58, muto: false } };

async function casa(app, computer = PORTATILE) {
  await app.evaluate(async (_, l) => {
    globalThis.__sistemaFinto = l;
    await globalThis.SN_SISTEMA_MAIN._perProve.usaLettore(async () => globalThis.__sistemaFinto);
  }, computer);
  await homeIntera(app);
  const page = await home(app);
  await riapri(page);
  return page;
}
async function riapri(page) {
  await page.reload();
  await page.waitForLoadState('domcontentloaded');
  await expect(page.locator('#altroPiu')).toBeVisible({ timeout: 10_000 });
  await expect(page.locator('#altro .dash-altro-cella[data-app="rete"]')).toBeVisible({ timeout: 10_000 });
}
const cella = (page, id) => page.locator(`#altro .dash-altro-cella[data-app="${id}"]`);
const posti = (page) => page.evaluate(() => Object.fromEntries([...document.querySelectorAll('#altro .dash-altro-cella[data-app]')]
  .map((c) => [c.dataset.app, `${c.dataset.cella} ${c.dataset.misura || '1x1'}`])));
const vuoti = (page) => page.locator('#altro .dash-altro-griglia.vista > .dash-altro-cella:not([data-app]):not(:has(#altroPiu))');
const larga = (app, w, h) => app.evaluate(({ BrowserWindow }, m) => BrowserWindow.getAllWindows().find((x) => x._filoTabs).setContentSize(...m), [w, h]);

async function trascina(page, da, a) {
  const s = await da.boundingBox();
  const t = await a.boundingBox();
  const [x0, y0, x1, y1] = [s.x + s.width / 2, s.y + s.height / 2, t.x + t.width / 2, t.y + t.height / 2];
  await page.mouse.move(x0, y0);
  await page.mouse.down();
  for (let i = 1; i <= 8; i++) await page.mouse.move(x0 + (x1 - x0) * i / 8, y0 + (y1 - y0) * i / 8);
  await page.mouse.up();
}

for (const [nome, computer] of [['un portatile', PORTATILE], ['un computer senza batteria né Bluetooth', FISSO]]) {
  test(`su ${nome} la griglia di partenza è piena e arriva in fondo`, async ({ app }) => {
    const page = await casa(app, computer);
    await expect(vuoti(page)).toHaveCount(0);
    for (const [w, h] of [[1500, 980], [1000, 700]]) {
      await larga(app, w, h);
      await expect.poll(() => page.evaluate(() => {
        const r = document.getElementById('right').getBoundingClientRect();
        const giu = Math.max(...[...document.querySelectorAll('#altro .dash-altro-cella')].map((c) => c.getBoundingClientRect().bottom));
        return giu > r.bottom - 12;
      }), { message: `righe vuote in fondo a ${w}x${h}` }).toBe(true);
    }
  });
}

async function chiedi(app, page, frase, nome, argomenti) {
  await modelloFinto(app, [{ toolCalls: [{ id: 't1', name: nome, arguments: JSON.stringify(argomenti) }] }, { text: 'Fatto.' }]);
  await page.locator('#input').fill(frase);
  await page.keyboard.press('Enter');
}

test('l’ora si ingrandisce dall’angolo e dal menu, e Ctrl+Z la riporta com’era', async ({ app }) => {
  const page = await casa(app);
  expect((await posti(page)).ora).toBe('0 2x2');
  await cella(page, 'ora').locator('.dash-sis-voce').click({ button: 'right' });
  await page.locator('.dash-sis-box').getByText('Più piccola').click();
  await expect.poll(async () => (await posti(page)).ora).toBe('0 2x1');
  const prima = await posti(page);

  await cella(page, 'ora').hover();
  const a = await cella(page, 'ora').locator('.dash-altro-angolo').boundingBox();
  const s = await cella(page, 'ora').boundingBox();
  await page.mouse.move(a.x + 9, a.y + 9);
  await page.mouse.down();
  for (let i = 1; i <= 6; i++) await page.mouse.move(a.x + 9, a.y + 9 + (s.height * i) / 6);
  await page.mouse.up();
  await expect.poll(async () => (await posti(page)).ora).toBe('0 2x2');
  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(() => posti(page)).toEqual(prima);
});

test('dal «+» un clic usa un’app senza tenerla, trascinarla nella griglia la tiene, anche dopo il riavvio', async ({ app }) => {
  const page = await casa(app);
  await cella(page, 'scaricamenti').locator('button').click({ button: 'right' });
  await menuDi(page).scegli('Togli dalla griglia');
  await expect(cella(page, 'scaricamenti')).toHaveCount(0);
  await expect(vuoti(page)).toHaveCount(1);

  await page.locator('#altroPiu').click();
  const elenco = page.locator('#altroFuori');
  await expect(elenco.locator('[data-id="volume"]')).toBeVisible();
  await elenco.locator('[data-id="volume"]').click();
  await expect(page.locator('#volumeApp')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('#volumeApp')).toBeHidden();

  if (!(await elenco.isVisible())) await page.locator('#altroPiu').click();
  await trascina(page, elenco.locator('[data-id="cronologia"]'), vuoti(page).first());
  await expect.poll(async () => (await posti(page)).cronologia).toBe('19 1x1');
  const messa = await posti(page);
  await riapri(page);
  await expect.poll(() => posti(page)).toEqual(messa);
});

test('chi aveva già sistemato la griglia la ritrova com’era, posti vuoti compresi', async ({ app }) => {
  const griglia = ['cerca', null, 'ora', 'perDopo', 'rete', null, 'batteria', ...new Array(13).fill(null)];
  await app.evaluate((_, g) => chrome.storage.local.set({
    [globalThis.SN_CONST.STORAGE_KEYS.FILO_CARTE_HOME]: { v: 2, griglia: g, destra: ['mazzi', 'editor'], tolte: ['suggerimenti', 'rapide', 'chatPura', 'scacchissimi'],
      riposti: ['suggerimenti', 'rapide', 'chatPura', 'scacchissimi', 'scaricamenti', 'cronologia', 'bacheca', 'ricorrenti', 'impostazioni', 'profilo', 'volume', 'bluetooth'] },
  }), griglia);
  const page = await casa(app);
  expect(await posti(page)).toEqual({ cerca: '0 1x1', ora: '2 1x1', perDopo: '3 1x1', rete: '4 1x1', batteria: '6 1x1' });
  await expect.poll(() => page.evaluate(() => [...document.querySelectorAll('#tieni .dash-carta[data-chiave]')].map((c) => c.dataset.chiave).slice(0, 2))).toEqual(['mazzi', 'editor']);
});

test('col lucchetto aperto la barra esce di scena senza toccare la frase, torna dal bordo e con «apri il Wi-Fi», e resta così al riavvio', async ({ app }) => {
  const page = await casa(app);
  const inVista = () => page.evaluate(() => { const r = document.getElementById('destra').getBoundingClientRect(); return r.left < innerWidth - 100; });
  const campo = page.locator('#inputForm');
  await page.locator('#input').fill('una frase a metà');
  const prima = await campo.boundingBox();
  await page.locator('#lucchettoApp').click();
  await expect.poll(inVista).toBe(false);
  const dopo = await campo.boundingBox();
  expect(dopo.width).toBeGreaterThan(prima.width);
  await page.keyboard.type(' e avanti');
  await expect(page.locator('#input')).toHaveValue('una frase a metà e avanti');

  await page.locator('.pd-striscia').click();
  await expect.poll(inVista).toBe(true);
  expect(await campo.boundingBox()).toEqual(dopo);
  await page.mouse.move(500, 300);
  await expect.poll(inVista).toBe(false);

  await modelloFinto(app, [
    { toolCalls: [{ id: 't1', name: 'PANNELLO_APP', arguments: '{"app":"home","operazione":"apri","elemento":"rete"}' }] },
    { text: 'Ecco il Wi-Fi.' },
  ]);
  await page.locator('#input').fill('apri il Wi-Fi');
  await page.keyboard.press('Enter');
  await expect(page.locator('#wifiApp')).toBeVisible({ timeout: 15_000 });
  await expect(page.locator('#altro')).toBeHidden();
  await expect.poll(inVista).toBe(true);
  await page.mouse.move(500, 300);
  await page.waitForTimeout(1200);
  expect(await inVista()).toBe(true);

  await page.reload();
  await expect(page.locator('#input')).toBeVisible({ timeout: 10_000 });
  await expect.poll(inVista).toBe(false);
  await page.locator('.pd-striscia').click();
  await expect.poll(inVista).toBe(true);
  await page.locator('#lucchettoApp').click();
  await expect.poll(() => page.evaluate(() => document.getElementById('destra').parentElement.id)).toBe('dash');
});
