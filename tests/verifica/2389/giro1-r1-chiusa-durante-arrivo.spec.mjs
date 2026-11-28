// Verifica #2389 giro 1, rilievo 1: l'editor chiuso mentre nasce dal campo lascia la home coperta.
import { test, expect } from '../../fixtures/electron.mjs';
import { mkdirSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const SHOTS = join(ROOT, 'tests', '.shots', 'v2389');
mkdirSync(SHOTS, { recursive: true });

async function finestraCon(app, prefisso, tetto = 10_000) {
  const scadenza = Date.now() + tetto;
  while (Date.now() < scadenza) {
    const w = app.windows().find((x) => { try { return x.url().startsWith(prefisso); } catch (_) { return false; } });
    if (w) { await w.waitForLoadState('domcontentloaded'); return w; }
    await new Promise((r) => setTimeout(r, 100));
  }
  return null;
}
async function home(app) {
  const w = await finestraCon(app, 'filo://newtab', 15_000);
  await expect(w.locator('#tieni .dash-carta').first()).toBeVisible({ timeout: 10_000 });
  return w;
}
const schedaEditor = (app) => app.evaluate(({ BrowserWindow }) => {
  const tm = BrowserWindow.getAllWindows().map((w) => w._filoTabs).find(Boolean);
  const t = tm.tabs.find((x) => x.url.startsWith('filo://editor'));
  return t ? t.id : null;
});
const chiudi = (app, id) => app.evaluate(({ BrowserWindow }, i) => {
  const tm = BrowserWindow.getAllWindows().map((w) => w._filoTabs).find(Boolean);
  tm.closeTab(i);
}, id);

// La bozza è già passata all'editor quando l'utente chiude la scheda «Editor» appena comparsa: la home deve tornare
// usabile e il testo deve ritrovarsi (nel campo o in un documento).
test('r1 l\'editor chiuso mentre arriva: la home torna usabile e la bozza si ritrova', async ({ app }) => {
  const page = await home(app);
  await page.locator('#input').fill('Chiudo a metà');
  await page.waitForTimeout(800);
  await page.locator('#tieni .dash-carta[data-tipo="editor"] .dash-carta-az.principale').click();
  // Aspetta che l'editor abbia preso la bozza (il documento c'è), ma prima che venga davanti.
  let id = null;
  for (let i = 0; i < 200 && !id; i++) { id = await schedaEditor(app); if (!id) await new Promise((r) => setTimeout(r, 20)); }
  const ed = await finestraCon(app, 'filo://editor/editor.html');
  await expect.poll(() => ed.locator('#doc').innerText(), { timeout: 5000, intervals: [20] }).toContain('Chiudo a metà');
  await chiudi(app, id);
  await page.waitForTimeout(10_000);
  await page.screenshot({ path: join(SHOTS, 'r1-dopo-10s.png') });
  const ud = await app.evaluate(({ app: a }) => a.getPath('userData'));
  console.log('userData', ud);
  const salvato = await page.evaluate(() => new Promise((ok) => chrome.storage.local.get(null, (v) => ok(JSON.stringify(v || {}).includes('Chiudo a metà'))))).catch((e) => 'err ' + e.message);
  console.log('bozza nel salvato dell\'editor:', salvato);
  // La home non resta sotto un foglio finto: il campo si vede e si può scrivere.
  await expect(page.locator('.dash-velo-editor')).toHaveCount(0);
  await page.locator('#input').click({ timeout: 3000 });
  await page.keyboard.type('ok');
  await expect(page.locator('#input')).toHaveValue(/ok$/);
  // La bozza si ritrova: nell'Editor riaperto c'è un documento con quel testo.
  await page.locator('#input').fill('');
  await page.locator('#tieni .dash-carta[data-tipo="editor"] .dash-carta-az.principale').click();
  const ed2 = await finestraCon(app, 'filo://editor/editor.html');
  await ed2.waitForTimeout(1500);
  const tutti = await ed2.evaluate(() => Object.keys(localStorage).map((k) => localStorage.getItem(k)).join('\n'));
  expect(tutti).toContain('Chiudo a metà');
});
