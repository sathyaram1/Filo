// Esplorazione del giro 1 di #2887: una voce del computer che arriva a griglia piena.
import { test, expect } from '../../fixtures/electron.mjs';
import { home } from '../../helpers/chatFinta.mjs';
import { homeIntera } from '../../helpers/tastiHome.mjs';

const GRIGLIA = '#altro .dash-altro-griglia.vista';
const FISSO = { batteria: null, rete: { online: true, tipo: 'ethernet', nome: '' }, bluetooth: null, volume: { livello: 58, muto: false } };
const pieni = (n) => Array.from({ length: n }, (_, i) => ({ id: `p${i}`, tipo: 'sito', url: `https://pieno${i}.example.org/`, nome: `Pieno ${i}`, icona: '' }));
const layout = (app) => app.evaluate(async () => (await chrome.storage.local.get('filo_carte_home')).filo_carte_home);

test('esplora: su un fisso a griglia piena attacco un adattatore Bluetooth: dove compare?', async ({ app }) => {
  test.setTimeout(90_000);
  await app.evaluate(async (_, l) => {
    globalThis.__sistemaFinto = l;
    await globalThis.SN_SISTEMA_MAIN._perProve.usaLettore(async () => globalThis.__sistemaFinto);
  }, FISSO);
  await homeIntera(app);
  const page = await home(app);
  await page.reload();
  await expect(page.locator(`${GRIGLIA} [data-id="volume"]`)).toHaveCount(1, { timeout: 15_000 });
  const liberi = (await layout(app)).griglia.filter((x) => !x).length;
  await app.evaluate(async (_e, v) => { await chrome.storage.local.set({ filo_barra_siti: v }); }, pieni(liberi));
  await page.reload();
  await expect.poll(async () => (await layout(app)).griglia.filter((x) => !x).length, { timeout: 10_000 }).toBe(0);
  await app.evaluate(async (_, x) => { globalThis.__sistemaFinto = x; await globalThis.SN_SISTEMA_MAIN._perProve.leggiOra(); }, { ...FISSO, bluetooth: { acceso: true, dispositivi: [] } });
  await page.waitForTimeout(2000);
  console.log('LAYOUT', JSON.stringify(await layout(app)));
  const inGriglia = await page.locator(`${GRIGLIA} [data-id="bluetooth"]`).count();
  await page.locator('#altroPiu').click();
  const nelPiu = await page.locator('#altroFuori [data-id="bluetooth"]').count();
  console.log('BT griglia', inGriglia, 'piu', nelPiu);
  expect(inGriglia + nelPiu).toBe(1);
});
