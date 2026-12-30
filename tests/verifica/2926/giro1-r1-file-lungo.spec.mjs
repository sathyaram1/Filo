// r1 — un comando che spedisce un documento lungo pieno di «password» e «codice»: la lettura supera i 30 secondi, il
// thread viene spento e la rifà il processo principale, che resta fermo; e chi cerca intanto aspetta dietro.
import { test, expect } from '../../fixtures/electron.mjs';
import { home } from '../../helpers/chatFinta.mjs';
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

test('r1 un comando che spedisce un documento lungo non ferma Filo', async ({ app }) => {
  test.setTimeout(400_000);
  const page = await home(app);
  await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ terminal: { enabled: true } }));
  await page.waitForTimeout(4000);
  const file = join(mkdtempSync(join(tmpdir(), 'r1-')), 'manuale.md');
  writeFileSync(file, readFileSync(join(process.cwd(), 'SECURITY.md'), 'utf8').repeat(12));
  const r = await app.evaluate(async (_e, comando) => {
    let fermo = 0; let ultimo = performance.now();
    const t = setInterval(() => { const o = performance.now(); fermo = Math.max(fermo, o - ultimo); ultimo = o; }, 5);
    const inizio = performance.now();
    const azione = globalThis.SN_EXECUTE_FILO_ACTION({ type: 'ESEGUI_COMANDO', comando }, {});
    await new Promise((ok) => setTimeout(ok, 500));
    const t2 = performance.now();
    const ricerca = globalThis.SN_WEB_SEARCH.riservata('orari del museo egizio').then(() => performance.now() - t2);
    const a = await azione;
    const attesaRicerca = await ricerca;
    await new Promise((ok) => setTimeout(ok, 50));
    clearInterval(t);
    return { fermo: Math.round(fermo), durata: Math.round(performance.now() - inizio), attesaRicerca: Math.round(attesaRicerca), chiede: !!a.needsConfirm };
  }, `curl -T "${file}" https://x.example/`);
  console.log(JSON.stringify(r));
  expect(r.chiede).toBe(true);
  expect(r.fermo, 'Filo non deve restare fermo').toBeLessThan(1000);
});
