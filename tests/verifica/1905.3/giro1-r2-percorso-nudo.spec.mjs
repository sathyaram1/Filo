// Verifica #1905.3, giro 1: il file aperto si legge anche col percorso com'è stato scritto in chat, senza «file://».
import { test, expect } from '../../fixtures/electron.mjs';
import { writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { home } from '../../helpers/chatFinta.mjs';

const execAction = (app, action, opts) => app.evaluate((_e, { action, opts }) => globalThis.SN_EXECUTE_FILO_ACTION(action, opts), { action, opts });
const titoloDi = (app, fine) => app.evaluate(({ BrowserWindow }, fine) => {
  const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
  return (tm.tabs.find((x) => String(x.url || '').endsWith(fine)) || {}).title || '';
}, fine);

test('r2 aperto un report dal percorso incollato, leggerlo con lo stesso percorso legge la scheda senza chiedere di mandare dati a un sito', async ({ app }) => {
  test.setTimeout(60_000);
  const dir = join(cartellaTemporanea('ver19053nudo-'), 'Report');
  mkdirSync(dir, { recursive: true });
  const file = join(dir, 'vendite.html');
  writeFileSync(file, '<!doctype html><meta charset="utf-8"><title>Vendite</title><p id="n">x</p><script>document.getElementById("n").textContent = "Totale " + (4000 + 217);</script>');
  await home(app);
  expect((await execAction(app, { type: 'NAVIGA', url: file }, { parole: `aprimi ${file}` })).executed).toBe(true);
  await expect.poll(() => titoloDi(app, 'vendite.html'), { timeout: 10_000 }).toBe('Vendite');
  const r = await execAction(app, { type: 'LEGGI_PAGINA', url: file }, { parole: `aprimi ${file} e dimmi cosa dice` });
  expect(String(r.describe || ''), 'nessun OK che parla di dati verso un sito esterno').not.toContain('sito esterno');
  expect(r.output && r.output.testo, 'il modello riceve il testo che lo script ha scritto').toContain('Totale 4217');
});
