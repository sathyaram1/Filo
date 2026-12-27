import { test, expect, aspettaFinestra } from './fixtures/electron.mjs';
import { mkdirSync, copyFileSync, writeFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { cartellaTemporanea } from './helpers/percorsi.mjs';
export const DOC = '/tmp/claude-0/-home-user-Filo/ca944c0e-4c3e-5ff1-8bf9-53621b75ede0/scratchpad/doc';
export const SH = join(process.cwd(), 'tests/.shots/aud');
mkdirSync(SH, { recursive: true });
export const aperti = (app) => app.windows().filter((w) => w.url().startsWith('filo://documento/') && !w.isClosed());
export const lancia = (app, f) => app.evaluate(({ app: a }, f) => { a.emit('second-instance', {}, ['electron', '.', f], process.cwd()); }, f);
export async function pronto(app) {
  const page = await aspettaFinestra(app, (w) => w.url().startsWith('filo://documento/') && !w.isClosed(), 'non aperto');
  await expect(page.locator('.dc-p').first()).toBeAttached({ timeout: 15000 });
  await page.waitForTimeout(700);
  page.on('console', (m) => { if (m.type() === 'error') console.log('CONSOLE', m.text().slice(0, 300)); });
  page.on('pageerror', (e) => console.log('PAGEERROR', e.message));
  return page;
}
export async function apri(app, n) {
  const dir = cartellaTemporanea('aud-');
  const f = join(dir, n); copyFileSync(join(DOC, n), f);
  await lancia(app, f);
  const page = await pronto(app);
  return { page, f, dir };
}
export async function chiudi(app) {
  await app.evaluate(({ BrowserWindow }) => {
    const { _filoTabs: s } = BrowserWindow.getAllWindows().find((x) => x._filoTabs);
    for (const t of s.tabs.filter((t) => t.url.startsWith('filo://documento/'))) s.closeTab(t.id);
  });
  await expect.poll(() => aperti(app).length).toBe(0);
}
export const foto = (page, n) => page.screenshot({ path: join(SH, n + '.png') });
export async function salva(app, page) {
  const dove = await app.evaluate(() => process.env.FILO_DOWNLOAD_DIR);
  const prima = new Set((() => { try { return readdirSync(dove); } catch (_) { return []; } })());
  await page.locator('button[aria-label="Manda"]').click();
  await page.getByRole('button', { name: 'Salva una copia' }).click();
  let nuovo = null;
  await expect.poll(() => (nuovo = readdirSync(dove).find((x) => !prima.has(x))) || null, { timeout: 10000 }).toBeTruthy();
  return join(dove, nuovo);
}
export function testo(f) {
  const out = cartellaTemporanea('lo-');
  const prof = cartellaTemporanea('lop-');
  execFileSync('soffice', [`-env:UserInstallation=file://${prof}`, '--headless', '--convert-to', 'pdf', '--outdir', out, f], { stdio: 'ignore', timeout: 90000 });
  const pdf = join(out, readdirSync(out)[0]);
  return { pdf, testo: execFileSync('pdftotext', ['-layout', pdf, '-']).toString() };
}
export function png(pdf, nome, pagina = 1) {
  execFileSync('pdftoppm', ['-r', '60', '-f', String(pagina), '-l', String(pagina), '-singlefile', '-png', pdf, join(SH, nome)]);
}
export const menu = async (app) => app.evaluate(async ({ webContents }) => {
  for (const w of webContents.getAllWebContents()) if (w.getURL().startsWith('filo://menu/')) {
    const r = await w.executeJavaScript(`[...document.querySelectorAll('.sn-menu *')].filter(x=>x.matches('[data-tip],[title],[aria-label],.sn-menu-item,button')).map(x=>x.getAttribute('aria-label')||x.dataset.tip||x.title||x.innerText)`);
    if (r.length) return r;
  }
  return null;
});
export { test, expect, aspettaFinestra, writeFileSync, join, cartellaTemporanea };
