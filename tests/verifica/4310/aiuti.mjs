// Preparazione comune alle prove del giro: la home con la griglia di partenza, su un portatile finto.
import { expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto } from '../../helpers/chatFinta.mjs';
import { homeIntera } from '../../helpers/tastiHome.mjs';

const PORTATILE = {
  batteria: { livello: 87, inCarica: false, collegata: false },
  rete: { online: true, tipo: 'wifi', nome: 'Casa di Anna' },
  bluetooth: { acceso: true, dispositivi: [] }, volume: { livello: 58, muto: false },
};
export const larga = (app, w, h) => app.evaluate(({ BrowserWindow }, m) => BrowserWindow.getAllWindows().find((x) => x._filoTabs).setContentSize(...m), [w, h]);
export async function portatile(app) {
  await app.evaluate(async (_, l) => { await globalThis.SN_SISTEMA_MAIN._perProve.usaLettore(async () => l); }, PORTATILE);
  await homeIntera(app);
}
export async function apriHome(app) {
  await portatile(app);
  const page = await home(app);
  await page.reload();
  await expect(page.locator('#altroPiu')).toBeVisible({ timeout: 10_000 });
  await larga(app, 1366, 760);
  await expect(cella(page, 'scaricamenti')).toBeVisible();
  await page.waitForTimeout(1000);
  return page;
}
export const cella = (page, id) => page.locator(`#altro .dash-altro-cella[data-app="${id}"]`);
export const posti = (page) => page.evaluate(() => [...document.querySelectorAll('#altro .dash-altro-cella[data-app]')].map((c) => `${c.dataset.app}@${c.dataset.cella}:${c.dataset.misura || '1'}`).join(' '));
export async function trascina(page, da, a) {
  const s = await da.boundingBox();
  const t = await a.boundingBox();
  const [x0, y0, x1, y1] = [s.x + s.width / 2, s.y + s.height / 2, t.x + t.width / 2, t.y + t.height / 2];
  await page.mouse.move(x0, y0);
  await page.mouse.down();
  for (let i = 1; i <= 10; i++) await page.mouse.move(x0 + (x1 - x0) * i / 10, y0 + (y1 - y0) * i / 10);
  await page.mouse.up();
  await page.waitForTimeout(400);
}
export async function apriAParole(app, page, elemento) {
  await modelloFinto(app, [{ toolCalls: [{ id: 't1', name: 'PANNELLO_APP', arguments: JSON.stringify({ app: 'home', operazione: 'apri', elemento }) }] }, { text: 'Fatto.' }]);
  await page.locator('#input').fill(`apri ${elemento}`);
  await page.keyboard.press('Enter');
  await expect(page.locator('.dash-bubble-filo', { hasText: 'Fatto.' }).last()).toBeVisible({ timeout: 15_000 });
  await page.waitForTimeout(600);
}
