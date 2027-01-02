// #4310 — la home di un profilo nuovo: la griglia arriva in fondo, le app si ingrandiscono, dal «+» si usano e si tengono,
// e la colonna può diventare una barra a scomparsa.
import { test, expect } from './fixtures/electron.mjs';
import { home, modelloFinto } from './helpers/chatFinta.mjs';
import { homeIntera } from './helpers/tastiHome.mjs';
import { apriDallaLinguetta } from './helpers/linguetta.mjs';
import { menuDi } from './helpers/menuContestuale.mjs';
import { homeConSuggerimenti } from './helpers/suggerimentiHome.mjs';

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
  // A una casella la data è una sola.
  await cella(page, 'ora').locator('.dash-sis-voce').click({ button: 'right' });
  await page.locator('.dash-sis-box').getByText('Più piccola').click();
  await expect.poll(async () => (await posti(page)).ora).toBe('0 1x1');
  await expect.poll(() => cella(page, 'ora').evaluate((c) => c.innerText.trim().split('\n').filter(Boolean).length)).toBe(2);
});

test('Ctrl+Z, l’«Annulla» dell’avviso e «annulla» a parole disfano una mossa alla volta, da qualunque strada sia venuta', async ({ app }) => {
  const page = await casa(app);
  const sciolta = () => page.evaluate(() => document.getElementById('dash').classList.contains('sciolta'));
  const partenza = await posti(page);
  await trascina(page, cella(page, 'scaricamenti').locator('button'), cella(page, 'batteria'));
  await expect.poll(async () => (await posti(page)).scaricamenti).toBe(partenza.batteria);
  const scambiate = await posti(page);
  await trascina(page, cella(page, 'batteria').locator('.dash-sis-voce'), page.locator('#altroPiu'));
  await expect(cella(page, 'batteria')).toHaveCount(0);
  await page.locator('#lucchettoApp').click();
  await expect.poll(sciolta).toBe(true);

  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(sciolta).toBe(false);
  await expect(cella(page, 'batteria')).toHaveCount(0);
  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(() => posti(page)).toEqual(scambiate);

  await cella(page, 'batteria').locator('.dash-sis-voce').click({ button: 'right' });
  await page.locator('.dash-sis-box').getByText('Nascondi').click();
  await expect(cella(page, 'batteria')).toHaveCount(0);
  await page.locator('#dashFlash').getByText('Annulla').click();
  await expect.poll(() => posti(page)).toEqual(scambiate);
  await chiedi(app, page, 'annulla', 'CARTA_HOME', { operazione: 'annulla' });
  await expect.poll(() => posti(page), { timeout: 15_000 }).toEqual(partenza);

  // Chiesta a parole, e una voce nascosta ripresa dall'elenco: ognuna è un gesto solo.
  await chiedi(app, page, 'togli la batteria', 'CARTA_HOME', { operazione: 'togli', carta: 'batteria' });
  await expect(cella(page, 'batteria')).toHaveCount(0, { timeout: 15_000 });
  await expect(page.locator('#sendBtn')).toBeVisible();
  const senza = await posti(page);
  await page.locator('#altroPiu').click();
  await trascina(page, page.locator('#altroFuori [data-id="batteria"]'), cella(page, 'scaricamenti'));
  await expect(cella(page, 'batteria')).toBeVisible();
  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(() => posti(page)).toEqual(senza);
  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(() => posti(page)).toEqual(partenza);
});

test('le app che elencano qualcosa mostrano solo voci intere, e dicono quante ne restano', async ({ app }) => {
  await app.evaluate(async () => {
    const g = ['ora', null, null, 'rapide', null, null, 'suggerimenti', ...new Array(16).fill(null)];
    await chrome.storage.local.set({ [globalThis.SN_CONST.STORAGE_KEYS.FILO_CARTE_HOME]: { versione: 3, unica: true, tolte: [], destra: [], riposti: [], griglia: g, misure: { rapide: [3, 1], suggerimenti: [3, 1] } } });
  });
  await larga(app, 1366, 760);
  const { page } = await homeConSuggerimenti(app, ['Uno', 'Due', 'Tre', 'Quattro'].map((text) => ({ text, action: { type: 'chat', prompt: text } })));
  for (const [id, voce] of [['suggerimenti', '.dash-carta-voce'], ['rapide', '.dash-pastiglia']]) {
    await expect.poll(() => cella(page, id).evaluate((c, sel) => {
      const voci = [...c.querySelectorAll(sel)];
      const r = voci[0].closest('.dash-carta-voci, .dash-carta-pastiglie').getBoundingClientRect();
      const q = voci.map((v) => v.getBoundingClientRect());
      const fuori = q.filter((x) => x.top > r.bottom - 1).length;
      return { tagliate: q.filter((x) => x.right > r.right + 8 || (x.top < r.bottom - 1 && x.bottom > r.bottom + 1)).length, viste: voci.length - fuori >= 2,
        detto: (c.querySelector('.dash-carta-altre') || {}).textContent === (fuori ? `+${fuori}` : '') };
    }, voce), { message: id }).toEqual({ tagliate: 0, viste: true, detto: true });
  }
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

test('chi aveva già sistemato la griglia la ritrova com’era, e File prende il primo posto vuoto', async ({ app }) => {
  const griglia = ['cerca', null, 'ora', 'perDopo', 'rete', null, 'batteria', ...new Array(13).fill(null)];
  await app.evaluate((_, g) => chrome.storage.local.set({
    [globalThis.SN_CONST.STORAGE_KEYS.FILO_CARTE_HOME]: { v: 2, griglia: g, destra: ['mazzi', 'editor'], tolte: ['suggerimenti', 'rapide', 'chatPura', 'scacchissimi'],
      riposti: ['suggerimenti', 'rapide', 'chatPura', 'scacchissimi', 'scaricamenti', 'cronologia', 'bacheca', 'ricorrenti', 'impostazioni', 'profilo', 'volume', 'bluetooth'] },
  }), griglia);
  const page = await casa(app);
  expect(await posti(page)).toEqual({ cerca: '0 1x1', file: '1 1x1', ora: '2 1x1', perDopo: '3 1x1', rete: '4 1x1', batteria: '6 1x1' });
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

  await apriDallaLinguetta(page);
  await expect.poll(inVista).toBe(true);
  expect(await campo.boundingBox()).toEqual(dopo);
  await page.mouse.move(500, 300);
  await expect.poll(inVista).toBe(false);

  await chiedi(app, page, 'apri il Wi-Fi', 'PANNELLO_APP', { app: 'home', operazione: 'apri', elemento: 'rete' });
  await expect(page.locator('#wifiApp')).toBeVisible({ timeout: 15_000 });
  await expect(page.locator('#altro')).toBeHidden();
  await expect.poll(inVista).toBe(true);
  await page.mouse.move(500, 300);
  await page.waitForTimeout(1200);
  expect(await inVista()).toBe(true);
  // Il cursore è nella chat: Esc chiude l'app lo stesso, e la barra se ne va con lei. La ricerca invece lo prende.
  await expect(page.locator('#input')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.locator('#wifiApp')).toBeHidden();
  await expect.poll(inVista).toBe(false);
  await chiedi(app, page, 'apri la ricerca', 'PANNELLO_APP', { app: 'home', operazione: 'apri', elemento: 'cerca' });
  await expect(page.locator('#cercaInput')).toBeVisible({ timeout: 15_000 });
  // A turno finito la chat non se lo riprende.
  await expect(page.locator('#stopBtn')).toBeHidden({ timeout: 15_000 });
  await page.waitForTimeout(500);
  await page.keyboard.type('bolletta');
  await expect(page.locator('#cercaInput')).toHaveValue('bolletta');

  await page.reload();
  await expect(page.locator('#input')).toBeVisible({ timeout: 10_000 });
  await expect.poll(inVista).toBe(false);
  await apriDallaLinguetta(page);
  await expect.poll(inVista).toBe(true);
  await page.locator('#lucchettoApp').click();
  await expect.poll(() => page.evaluate(() => document.getElementById('destra').parentElement.id)).toBe('dash');
});
