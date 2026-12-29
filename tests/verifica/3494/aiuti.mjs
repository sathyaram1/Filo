// Aiuti delle prove del giro 3 di #3494.
import { copyFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, aspettaFinestra } from '../../fixtures/electron.mjs';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';

const aperti = (app) => app.windows().filter((w) => w.url().startsWith('filo://documento/') && !w.isClosed());
export const nuovo = (nome, dati) => { const p = join(cartellaTemporanea('filo-3494-'), nome); writeFileSync(p, dati); return p; };
export const righe = (page) => page.locator('.dc-corpo .dc-p').evaluateAll((l) => l.map((p) => p.textContent.replace(/[\u200b\u2060\ufeff]/g, '')));

export async function apri(app, percorso) {
  await app.evaluate(({ app: a }, f) => { a.emit('second-instance', {}, ['electron', '.', f], process.cwd()); }, percorso);
  const page = await aspettaFinestra(app, (w) => w.url().startsWith('filo://documento/') && !w.isClosed(), 'il documento non si è aperto');
  await expect(page.locator('.dc-corpo .dc-p').first()).toBeVisible();
  await page.evaluate(() => window.SN_AIUTO_APP.pronta());
  return page;
}
export async function chiudi(app) {
  await app.evaluate(({ BrowserWindow }) => {
    const { _filoTabs: s } = BrowserWindow.getAllWindows().find((x) => x._filoTabs);
    for (const t of s.tabs.filter((x) => x.url.startsWith('filo://documento/'))) s.closeTab(t.id);
  });
  await expect.poll(() => aperti(app).length).toBe(0);
}
export async function salvaCopia(app, page, formato = null) {
  await page.locator('button[aria-label="Manda"]').click();
  if (formato) await page.getByRole('button', { name: formato }).click();
  await page.getByRole('button', { name: 'Salva una copia' }).click();
  const dove = await app.evaluate(() => process.env.FILO_DOWNLOAD_DIR);
  await expect.poll(() => readdirSync(dove).length, { timeout: 15_000 }).toBe(1);
  await expect(page.locator('.dc-manda')).toHaveCount(0, { timeout: 15_000 });
  const nome = readdirSync(dove)[0];
  const qui = join(cartellaTemporanea('filo-3494-'), nome);
  copyFileSync(join(dove, nome), qui);
  return qui;
}
export const posto = (page, parola) => page.evaluate((x) => {
  const w = document.createTreeWalker(document.querySelector('.dc-corpo'), 4);
  for (let n = w.nextNode(); n; n = w.nextNode()) {
    const i = n.data.indexOf(x);
    if (i < 0) continue;
    const r = document.createRange(); r.setStart(n, i); r.setEnd(n, i + x.length);
    const b = r.getBoundingClientRect();
    return { x: b.x + b.width / 2, y: b.y + b.height / 2, sinistra: b.x };
  }
  return null;
}, parola);
/** Doppio clic sulla parola, tasto destro, e la voce del menu di Filo. */
export async function dalMenu(app, page, parola, voce) {
  const b = await posto(page, parola);
  await page.mouse.dblclick(b.x, b.y);
  await page.mouse.click(b.x, b.y, { button: 'right' });
  const menu = await aspettaFinestra(app, (w) => w.url().startsWith('filo://menu'), 'il menu non si è aperto');
  const v = menu.locator(`[aria-label="${voce}"]`).last();
  await expect(v).toBeVisible();
  await v.click();
  await expect(v).toBeHidden();
}
