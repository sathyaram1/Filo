// Verifica #2389 giro 1, rilievo 2: al primo uso la bozza porta con sé un documento vuoto in più.
import { test, expect } from '../../fixtures/electron.mjs';

async function finestraCon(app, prefisso, tetto = 10_000) {
  const scadenza = Date.now() + tetto;
  while (Date.now() < scadenza) {
    const w = app.windows().find((x) => { try { return x.url().startsWith(prefisso); } catch (_) { return false; } });
    if (w) { await w.waitForLoadState('domcontentloaded'); return w; }
    await new Promise((r) => setTimeout(r, 100));
  }
  return null;
}

test('r2 primo Editor nato dalla bozza: un documento solo, quello con la bozza', async ({ app }) => {
  const page = await finestraCon(app, 'filo://newtab', 15_000);
  await expect(page.locator('#tieni .dash-carta').first()).toBeVisible({ timeout: 10_000 });
  await page.locator('#input').fill('Caro condominio,');
  await page.locator('#tieni .dash-carta[data-tipo="editor"] .dash-carta-az.principale').click();
  const ed = await finestraCon(app, 'filo://editor/editor.html');
  await expect.poll(() => ed.locator('#doc').innerText(), { timeout: 8000 }).toContain('Caro condominio,');
  await ed.waitForTimeout(1500);
  const file = await ed.evaluate(() => {
    const c = JSON.parse(localStorage.getItem('filo.editor.collection') || '{}');
    return (c.files || c.file || []).map((f) => JSON.stringify(f.content || f).includes('Caro condominio') ? 'bozza' : 'altro');
  });
  console.log('documenti:', JSON.stringify(file));
  expect(file).toEqual(['bozza']);
});
