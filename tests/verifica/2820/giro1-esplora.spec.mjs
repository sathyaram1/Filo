// Verifica #2820 giro 1: la carta Editor della home segue i documenti anche quando non è lei a cambiare scheda.

import { test, expect } from '../../fixtures/electron.mjs';
import { mkdirSync } from 'node:fs';

const SHOTS = 'tests/.shots/verifica-2820';

async function finestraCon(app, prova) {
  const scadenza = Date.now() + 15_000;
  while (Date.now() < scadenza) {
    const w = app.windows().find((x) => { try { return prova(x.url()); } catch (_) { return false; } });
    if (w) { await w.waitForLoadState('domcontentloaded'); return w; }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('pagina non trovata');
}
async function home(app) {
  const h = await finestraCon(app, (u) => u.startsWith('filo://newtab') && !u.includes('incognito'));
  await expect(h.locator('#tieni .dash-carta[data-tipo="editor"]')).toBeVisible({ timeout: 15_000 });
  return h;
}
const davanti = (app) => app.evaluate(({ BrowserWindow }) => {
  const win = BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito);
  const t = win._filoTabs.tabs.find((x) => x.id === win._filoTabs.activeId);
  return t ? t.url : '';
});
const attivaHome = (app) => app.evaluate(({ BrowserWindow }) => {
  const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito)._filoTabs;
  tm.activate(tm.tabs.find((x) => x.url.startsWith('filo://newtab')).id);
});
const contaNelloStore = (app) => app.evaluate(async () => {
  const r = await globalThis.chrome.storage.local.get('filo.editor.collection');
  const c = r && r['filo.editor.collection'];
  return c && Array.isArray(c.files) ? c.files.length : 0;
});
const statoAtteso = (n) => (n === 0 ? 'nessun documento' : n === 1 ? '1 documento' : `${n} documenti`);

test('un documento creato o tolto nell\'editor dietro la home cambia il conto della carta senza cambiare scheda', async ({ app }) => {
  test.setTimeout(90_000);
  const h = await home(app);
  await h.locator('#tieni .dash-carta[data-tipo="editor"] .dash-carta-az.principale').click();
  await expect.poll(() => davanti(app), { timeout: 10_000 }).toMatch(/^filo:\/\/editor\//);
  const ed = await finestraCon(app, (u) => u.startsWith('filo://editor/'));
  await ed.waitForSelector('#doc');
  await attivaHome(app);
  await expect.poll(() => davanti(app)).toMatch(/^filo:\/\/newtab/);
  const carta = h.locator('#tieni .dash-carta[data-tipo="editor"]');
  await expect.poll(() => contaNelloStore(app), { timeout: 5000 }).toBeGreaterThan(0);
  const prima = await contaNelloStore(app);
  await expect(carta.locator('.dash-carta-stato')).toHaveText(statoAtteso(prima), { timeout: 3000 });

  await ed.evaluate(() => { document.getElementById('docSwitch').click(); document.getElementById('docNew').click(); });
  await expect.poll(() => contaNelloStore(app), { timeout: 5000 }).toBe(prima + 1);
  await expect(carta.locator('.dash-carta-stato')).toHaveText(statoAtteso(prima + 1), { timeout: 3000 });
  expect(await davanti(app)).toMatch(/^filo:\/\/newtab/);

  await ed.evaluate(() => {
    document.getElementById('docSwitch').click();
    const voci = document.querySelectorAll('#docPop .ed-doc-item .ed-doc-del');
    voci[voci.length - 1].click();
  });
  await expect.poll(() => contaNelloStore(app), { timeout: 5000 }).toBe(prima);
  await expect(carta.locator('.dash-carta-stato')).toHaveText(statoAtteso(prima), { timeout: 3000 });
});

test('l\'editor chiuso subito dopo il clic: il testo torna nel campo e la carta resta coerente con i documenti', async ({ app }) => {
  test.setTimeout(90_000);
  const h = await home(app);
  await h.fill('#input', 'Chiudo subito');
  await h.locator('#tieni .dash-carta[data-tipo="editor"] .dash-carta-az.principale').click();
  await app.evaluate(({ BrowserWindow }) => {
    const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito)._filoTabs;
    const t = tm.tabs.find((x) => x.url.startsWith('filo://editor/'));
    if (t) tm.closeTab(t.id);
  });
  await expect(h.locator('.dash-velo-editor')).toHaveCount(0, { timeout: 5000 });
  const carta = h.locator('#tieni .dash-carta[data-tipo="editor"]');
  // O il testo è tornato nel campo, o è un documento che la carta conta: mai perso, mai un conto sbagliato.
  await expect.poll(async () => {
    const campo = await h.locator('#input').inputValue();
    const n = await contaNelloStore(app);
    const stato = (await carta.locator('.dash-carta-stato').textContent()).trim();
    return { testoSalvo: campo === 'Chiudo subito' || n > 0, coerente: stato === statoAtteso(n) };
  }, { timeout: 5000 }).toEqual({ testoSalvo: true, coerente: true });
  mkdirSync(SHOTS, { recursive: true });
  await h.screenshot({ path: `${SHOTS}/chiuso-subito.png` });
});
