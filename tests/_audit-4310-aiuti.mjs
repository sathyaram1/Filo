import { expect } from './fixtures/electron.mjs';
import { home, modelloFinto } from './helpers/chatFinta.mjs';
import { homeIntera } from './helpers/tastiHome.mjs';
import { mkdirSync } from 'node:fs';
mkdirSync('/tmp/filo-lavori/1/tests/.shots', { recursive: true });

export const PORTATILE = {
  batteria: { livello: 87, inCarica: false, collegata: false },
  rete: { online: true, tipo: 'wifi', nome: 'Casa di Anna' },
  bluetooth: { acceso: true, dispositivi: [] }, volume: { livello: 58, muto: false },
};
export const larga = (app, w, h) => app.evaluate(({ BrowserWindow }, m) => BrowserWindow.getAllWindows().find((x) => x._filoTabs).setContentSize(...m), [w, h]);
export const lettore = (app, l) => app.evaluate(async (_, l) => { globalThis.__sf = l; await globalThis.SN_SISTEMA_MAIN._perProve.usaLettore(async () => globalThis.__sf); }, l);
export async function apriHome(app, l = PORTATILE, [w, h] = [1366, 760]) {
  await lettore(app, l);
  await homeIntera(app);
  const page = await home(app);
  await page.reload();
  await expect(page.locator('#altroPiu')).toBeVisible({ timeout: 10_000 });
  await larga(app, w, h);
  await page.waitForTimeout(1500);
  return page;
}
export const cella = (page, id) => page.locator(`#altro .dash-altro-cella[data-app="${id}"]`);
export const posti = (page) => page.evaluate(() => [...document.querySelectorAll('#altro .dash-altro-cella[data-app]')].map((c) => `${c.dataset.app}@${c.dataset.cella}:${c.dataset.misura || '1'}`).join(' '));
export async function trascina(page, da, a, { meta } = {}) {
  const s = await da.boundingBox();
  const t = a.boundingBox ? await a.boundingBox() : a;
  const [x0, y0, x1, y1] = [s.x + s.width / 2, s.y + s.height / 2, t.x + t.width / 2, t.y + t.height / 2];
  await page.mouse.move(x0, y0);
  await page.mouse.down();
  for (let i = 1; i <= 10; i++) await page.mouse.move(x0 + (x1 - x0) * i / 10, y0 + (y1 - y0) * i / 10);
  if (meta) await meta();
  await page.mouse.up();
  await page.waitForTimeout(500);
}
export async function strumento(app, page, frase, nome, args) {
  await modelloFinto(app, [{ toolCalls: [{ id: 't' + Date.now(), name: nome, arguments: JSON.stringify(args) }] }, { text: 'Fatto.' }]);
  await page.locator('#input').fill(frase);
  await page.keyboard.press('Enter');
  await page.waitForTimeout(3000);
  return app.evaluate(() => { const c = globalThis.__chatFinta_calls; const m = c[c.length - 1]; const t = [...m].reverse().find((x) => x.role === 'tool'); return t ? String(t.content).slice(0, 700) : null; });
}
export const foto = (page, nome) => page.screenshot({ path: `/tmp/filo-lavori/1/tests/.shots/v-${nome}.png` });
export const sciolta = (page) => page.evaluate(() => document.getElementById('dash').classList.contains('sciolta'));
export const inVista = (page) => page.evaluate(() => { const r = document.getElementById('destra').getBoundingClientRect(); return r.left < innerWidth - 100; });
export async function tema(app, page, t) { await app.evaluate(async (_, t) => globalThis.SN_STORAGE.updateSettings({ theme: t }), t); await page.waitForTimeout(600); }
