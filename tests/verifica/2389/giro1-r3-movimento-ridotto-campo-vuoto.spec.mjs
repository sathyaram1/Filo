// Verifica #2389 giro 1, rilievo 3: col movimento ridotto il testo sparisce dal campo molto prima che l'editor compaia.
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
const editorDavanti = (app) => app.evaluate(({ BrowserWindow }) => {
  const tm = BrowserWindow.getAllWindows().map((w) => w._filoTabs).find(Boolean);
  const t = tm.tabs.find((x) => x.id === tm.activeId);
  return !!t && t.url.startsWith('filo://editor');
});

test('r3 movimento ridotto: il testo resta nel campo finché l\'editor non è davanti', async ({ app }) => {
  const page = await finestraCon(app, 'filo://newtab', 15_000);
  await expect(page.locator('#tieni .dash-carta').first()).toBeVisible({ timeout: 10_000 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.locator('#input').fill('Movimento ridotto');
  await page.waitForTimeout(800);
  const t0 = Date.now();
  await page.locator('#tieni .dash-carta[data-tipo="editor"] .dash-carta-az.principale').click();
  let vuoto = null; let davanti = null;
  while (Date.now() - t0 < 8000 && davanti === null) {
    if (vuoto === null && (await page.locator('#input').inputValue()) === '') vuoto = Date.now() - t0;
    if (await editorDavanti(app)) davanti = Date.now() - t0;
    await new Promise((r) => setTimeout(r, 25));
  }
  console.log('campo vuoto a', vuoto, 'ms, editor davanti a', davanti, 'ms');
  expect(davanti).not.toBeNull();
  // Fra il campo svuotato e l'editor davanti l'utente non vede il suo testo da nessuna parte: al più un istante.
  expect(davanti - (vuoto ?? davanti)).toBeLessThan(200);
});
