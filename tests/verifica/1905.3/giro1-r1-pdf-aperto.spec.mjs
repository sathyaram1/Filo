// Verifica #1905.3, giro 1: un PDF del computer aperto in una scheda si legge come la pagina HTML accanto.
import { test, expect } from '../../fixtures/electron.mjs';
import { mkdirSync, copyFileSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { home } from '../../helpers/chatFinta.mjs';

const execAction = (app, action, opts) => app.evaluate((_e, { action, opts }) => globalThis.SN_EXECUTE_FILO_ACTION(action, opts), { action, opts });
const numeroDi = (app, fine) => app.evaluate(({ BrowserWindow }, fine) => {
  const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
  return tm.tabs.findIndex((x) => String(x.url || '').endsWith(fine)) + 1;
}, fine);

test('r1 aperto un PDF del computer, «riassumimi il PDF che ho aperto» legge il suo testo dalla scheda', async ({ app, testServer }) => {
  test.setTimeout(60_000);
  const dir = join(cartellaTemporanea('ver19053pdf-'), 'Banca');
  mkdirSync(dir, { recursive: true });
  const pdf = join(dir, 'estratto conto.pdf');
  copyFileSync(join(process.cwd(), 'tests', 'fixtures', 'documenti', 'documento-con-testo.pdf'), pdf);
  await home(app);
  expect((await execAction(app, { type: 'NAVIGA', url: pdf }, { parole: `aprimi ${pdf}` })).executed).toBe(true);
  await expect.poll(() => numeroDi(app, 'estratto%20conto.pdf'), { timeout: 10_000 }).toBeGreaterThan(0);
  await new Promise((r) => setTimeout(r, 2000));
  const numero = await numeroDi(app, 'estratto%20conto.pdf');
  const letto = await execAction(app, { type: 'LEGGI_PAGINA', scheda: numero }, { parole: 'riassumimi il PDF che ho aperto' });
  // Lo stesso PDF da un sito, per confronto nel resoconto.
  const sito = testServer.asset(readFileSync(join(process.cwd(), 'tests', 'fixtures', 'documenti', 'documento-con-testo.pdf')), 'application/pdf');
  const dalSito = await execAction(app, { type: 'LEGGI_PAGINA', url: sito }, { parole: 'leggi' });
  console.log('PDF dal sito', JSON.stringify(dalSito.output || dalSito).slice(0, 200));
  expect(letto.output.ok, 'la scheda del PDF si legge').toBe(true);
  expect(letto.output.testo, 'il modello riceve il testo del PDF, non una pagina vuota').toContain('Giacenza media: 1.234,56 euro');
});
