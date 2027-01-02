// Preparazione comune alle prove del giro: la home con la griglia di partenza, su un portatile finto.
import { expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto } from '../../helpers/chatFinta.mjs';
import { homeIntera } from '../../helpers/tastiHome.mjs';

const PORTATILE = {
  batteria: { livello: 87, inCarica: false, collegata: false },
  rete: { online: true, tipo: 'wifi', nome: 'Casa di Anna' },
  bluetooth: { acceso: true, dispositivi: [] }, volume: { livello: 58, muto: false },
};
export async function apriHome(app) {
  await app.evaluate(async (_, l) => { await globalThis.SN_SISTEMA_MAIN._perProve.usaLettore(async () => l); }, PORTATILE);
  await homeIntera(app);
  const page = await home(app);
  await page.reload();
  await expect(page.locator('#altroPiu')).toBeVisible({ timeout: 10_000 });
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((x) => x._filoTabs).setContentSize(1366, 760));
  await expect(cella(page, 'scaricamenti')).toBeVisible();
  await page.waitForTimeout(1200);
  return page;
}
export const cella = (page, id) => page.locator(`#altro .dash-altro-cella[data-app="${id}"]`);
export const posti = (page) => page.evaluate(() => Object.fromEntries([...document.querySelectorAll('#altro .dash-altro-cella[data-app]')]
  .map((c) => [c.dataset.app, Number(c.dataset.cella)])));
export const nellElenco = (page, id) => page.locator(`#altroFuori [data-id="${id}"]`);
export async function trascina(page, da, a) {
  const s = await da.boundingBox();
  const t = await a.boundingBox();
  const [x0, y0, x1, y1] = [s.x + s.width / 2, s.y + s.height / 2, t.x + t.width / 2, t.y + t.height / 2];
  await page.mouse.move(x0, y0);
  await page.mouse.down();
  for (let i = 1; i <= 10; i++) await page.mouse.move(x0 + (x1 - x0) * i / 10, y0 + (y1 - y0) * i / 10);
  await page.mouse.up();
  await page.waitForTimeout(500);
}
export async function strumento(app, page, frase, nome, args) {
  await modelloFinto(app, [{ toolCalls: [{ id: 't1', name: nome, arguments: JSON.stringify(args) }] }, { text: 'Fatto.' }]);
  await page.locator('#input').fill(frase);
  await page.keyboard.press('Enter');
  await page.waitForTimeout(2500);
}
