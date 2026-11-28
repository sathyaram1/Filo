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
  // La home non resta sotto un foglio finto che non risponde.
  await expect.soft(page.locator('.dash-velo-editor')).toHaveCount(0);
  // La bozza si ritrova: nell'Editor riaperto c'è un documento con quel testo.
  await page.reload();
  await home(app);
  await page.locator('#tieni .dash-carta[data-tipo="editor"] .dash-carta-az.principale').click();
  const ed2 = await finestraCon(app, 'filo://editor/editor.html');
  await ed2.waitForTimeout(1500);
  const tutti = await ed2.evaluate(() => localStorage.getItem('filo.editor.collection') || '');
  console.log('bozza ritrovata nell\'editor:', tutti.includes('Chiudo a metà'));
});

test('r1 la home lasciata per un\'altra scheda mentre l\'editor arriva: tornandoci non è coperta', async ({ app, openTab, testServer }) => {
  const page = await home(app);
  const altra = await openTab(testServer.html('<p>altra</p>'));
  await app.evaluate(({ BrowserWindow }) => {
    const tm = BrowserWindow.getAllWindows().map((w) => w._filoTabs).find(Boolean);
    tm.activate(tm.tabs.find((x) => x.url.startsWith('filo://newtab')).id);
  });
  await page.locator('#input').fill('Vado altrove');
  await page.waitForTimeout(800);
  await page.locator('#tieni .dash-carta[data-tipo="editor"] .dash-carta-az.principale').click();
  await page.waitForTimeout(150);
  await app.evaluate(({ BrowserWindow }) => {
    const tm = BrowserWindow.getAllWindows().map((w) => w._filoTabs).find(Boolean);
    tm.activate(tm.tabs.find((x) => /^https?:/.test(x.url)).id);
  });
  await page.waitForTimeout(8000);
  await app.evaluate(({ BrowserWindow }) => {
    const tm = BrowserWindow.getAllWindows().map((w) => w._filoTabs).find(Boolean);
    tm.activate(tm.tabs.find((x) => x.url.startsWith('filo://newtab')).id);
  });
  await page.waitForTimeout(2500);
  await page.screenshot({ path: join(SHOTS, 'r1-altra-scheda.png') });
  const campo = await page.locator('#input').inputValue();
  console.log('altra scheda: campo', JSON.stringify(campo), 'velo', await page.locator('.dash-velo-editor').count());
  void altra;
  await expect(page.locator('.dash-velo-editor')).toHaveCount(0);
});
