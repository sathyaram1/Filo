// #1905.5, giro 1, rilievo 1: una pagina del computer che non salva niente non lascia megabyte sul disco per sempre.
// Quella che ha salvato qualcosa resta.

import { test, expect, argomentiScala, chiudiApp } from '../../fixtures/electron.mjs';
import { electron } from '../../helpers/electronAlTurno.mjs';
import { existsSync, lstatSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { home } from '../../helpers/chatFinta.mjs';
import { paginaDellaScheda } from '../../helpers/schede.mjs';

const APP_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const tm = (app, fn, arg) => app.evaluate(({ BrowserWindow }, { fn, arg }) => {
  const t = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
  return new Function('tm', 'arg', `return (${fn})(tm, arg);`)(t, arg);
}, { fn: fn.toString(), arg });
async function apri(app, file) {
  const id = await tm(app, (t, u) => t.openTab(u, { fileDelComputer: true }), pathToFileURL(file).href);
  let p = null;
  await expect.poll(async () => Boolean(p = await paginaDellaScheda(app, id, (x) => x.url().startsWith('file:'))), { timeout: 10_000 }).toBe(true);
  await p.waitForLoadState('load');
  return { id, p };
}
function peso(dir) {
  if (!existsSync(dir)) return 0;
  return readdirSync(dir).reduce((s, n) => {
    const p = join(dir, n);
    let st;
    try { st = lstatSync(p); } catch (_) { return s; }
    return s + (st.isDirectory() ? peso(p) : st.size);
  }, 0);
}

test('r1 — quattro pagine di quattro cartelle, che non salvano niente, non lasciano megabyte sul disco dopo il riavvio', async ({ app }) => {
  test.setTimeout(120_000);
  await home(app);
  const userData = await app.evaluate(() => process.env.FILO_USER_DATA);
  const radice = cartellaTemporanea('peso-');
  for (const n of ['uno', 'due', 'tre', 'quattro', 'note']) {
    mkdirSync(join(radice, n));
    writeFileSync(join(radice, n, 'pagina.html'), `<!doctype html><title>${n}</title><p>${n}</p>`);
  }
  for (const n of ['uno', 'due', 'tre', 'quattro']) await tm(app, (t, i) => { t.closeTab(i); }, (await apri(app, join(radice, n, 'pagina.html'))).id);
  const note = await apri(app, join(radice, 'note', 'pagina.html'));
  await note.p.evaluate(() => localStorage.setItem('nota', 'latte'));
  await tm(app, (t, i) => { t.closeTab(i); }, note.id);
  await chiudiApp(app);

  const dopo = await electron.launch({ args: [...argomentiScala, '.'], cwd: APP_ROOT, env: { ...process.env, FILO_USER_DATA: userData, FILO_TEST_ACCOLTO: '1', NODE_ENV: 'test' } });
  try {
    await expect.poll(() => dopo.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().some((w) => w._filoTabs?.tabs.length)), { timeout: 20_000 }).toBe(true);
    // Una cartella sola ha qualcosa da ricordare: quella può pesare, le altre quattro no.
    await expect.poll(() => Math.round(peso(join(userData, 'Partitions')) / 1e6), { timeout: 15_000, message: 'MB lasciati dalle pagine aperte' }).toBeLessThan(5);
    expect(await (await apri(dopo, join(radice, 'note', 'pagina.html'))).p.evaluate(() => localStorage.getItem('nota'))).toBe('latte');
  } finally { await chiudiApp(dopo); }
});
