import { copyFileSync, readFileSync, writeFileSync, mkdirSync, readdirSync } from 'node:fs';
import { join, basename } from 'node:path';
import { expect, aspettaFinestra } from './fixtures/electron.mjs';
import { cartellaTemporanea } from './helpers/percorsi.mjs';

export const DOCS = '/tmp/claude-0/-home-user-Filo/3e0b2c0f-7c07-52fe-a5df-608f5a003992/scratchpad/docs';
export const SHOTS = '/tmp/claude-0/-home-user-Filo/3e0b2c0f-7c07-52fe-a5df-608f5a003992/scratchpad/shots';
mkdirSync(SHOTS, { recursive: true });
export const copia = (nome) => { const p = join(cartellaTemporanea('filo-aud-'), basename(nome)); copyFileSync(join(DOCS, nome), p); return p; };
export const lancia = (app, percorso) => app.evaluate(({ app: a }, f) => { a.emit('second-instance', {}, ['electron', '.', f], process.cwd()); }, percorso);
export async function pronto(app, escluso = null) {
  const page = await aspettaFinestra(app, (w) => w.url().startsWith('filo://documento/') && !w.isClosed() && w !== escluso, 'non aperto');
  await expect(page.locator('.dc-corpo .dc-p').first()).toBeVisible({ timeout: 20000 });
  return page;
}
export async function apri(app, percorso, escluso = null) { await lancia(app, percorso); return pronto(app, escluso); }
export const aperti = (app) => app.windows().filter((w) => w.url().startsWith('filo://documento/') && !w.isClosed());
export async function chiudi(app) {
  await app.evaluate(({ BrowserWindow }) => {
    const { _filoTabs: s } = BrowserWindow.getAllWindows().find((x) => x._filoTabs);
    for (const t of s.tabs.filter((t) => t.url.startsWith('filo://documento/'))) s.closeTab(t.id);
  });
  await expect.poll(() => aperti(app).length).toBe(0);
}
export const foto = (page, nome) => page.screenshot({ path: join(SHOTS, `${nome}.png`) });
export const tema = (app, t) => app.evaluate(async (_e, x) => { await globalThis.SN_STORAGE.updateSettings({ theme: x }); }, t);
export async function salvaCopia(app, page) {
  const dove = await app.evaluate(() => process.env.FILO_DOWNLOAD_DIR);
  const prima = new Set((() => { try { return readdirSync(dove); } catch { return []; } })());
  await page.locator('button[aria-label="Manda"]').click();
  await page.getByRole('button', { name: 'Salva una copia' }).click();
  let nuovo;
  await expect.poll(() => (nuovo = readdirSync(dove).find((x) => !prima.has(x)))).toBeTruthy();
  return join(dove, nuovo);
}
