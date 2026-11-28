// Verifica #2389 giro 1, rilievo 1: l'editor chiuso mentre nasce dal campo lascia la home coperta da un foglio finto.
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
const schedaEditor = (app) => app.evaluate(({ BrowserWindow }) => {
  const tm = BrowserWindow.getAllWindows().map((w) => w._filoTabs).find(Boolean);
  const t = tm.tabs.find((x) => x.url.startsWith('filo://editor'));
  return t ? t.id : null;
});

// La scheda «Editor» compare subito nella barra; chiusa prima che venga davanti, la home deve tornare com'era.
test('r1 l\'editor chiuso mentre arriva: la home non resta sotto un foglio che non risponde', async ({ app }) => {
  const page = await finestraCon(app, 'filo://newtab', 15_000);
  await expect(page.locator('#tieni .dash-carta').first()).toBeVisible({ timeout: 10_000 });
  await page.locator('#input').fill('Chiudo a metà');
  await page.waitForTimeout(800);
  await page.locator('#tieni .dash-carta[data-tipo="editor"] .dash-carta-az.principale').click();
  let id = null;
  for (let i = 0; i < 200 && !id; i++) { id = await schedaEditor(app); if (!id) await new Promise((r) => setTimeout(r, 20)); }
  const ed = await finestraCon(app, 'filo://editor/editor.html');
  await expect.poll(() => ed.locator('#doc').innerText(), { timeout: 5000, intervals: [20] }).toContain('Chiudo a metà');
  await app.evaluate(({ BrowserWindow }, i) => {
    BrowserWindow.getAllWindows().map((w) => w._filoTabs).find(Boolean).closeTab(i);
  }, id);
  await page.waitForTimeout(10_000);
  await page.screenshot({ path: join(SHOTS, 'r1-dopo-10s.png') });
  await expect(page.locator('.dash-velo-editor')).toHaveCount(0);
  await page.locator('#input').click({ timeout: 3000 });
  await page.keyboard.type('ok');
  await expect(page.locator('#input')).toHaveValue('ok');
});
