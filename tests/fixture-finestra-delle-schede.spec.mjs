// Una prova col solo `app` legge subito la finestra delle schede (#3021): la fixture la consegna già nata, anche col
// profilo nuovo. L'attesa sta in `aspettaFinestraDelleSchede` della fixture; sentinella in tests/unit/primaFinestra.test.mjs.
import { test, expect } from './fixtures/electron.mjs';

const schedeSubito = (app) => app.evaluate(({ BrowserWindow }) => {
  const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
  return { lista: Array.isArray(tm.tabs), finestraNata: Boolean(globalThis.__filoAvvio && globalThis.__filoAvvio.finestra) };
});

test('col solo `app` la finestra delle schede c’è già alla prima lettura', async ({ app }) => {
  expect(await schedeSubito(app)).toEqual({ lista: true, finestraNata: true });
});

test.describe('profilo nuovo', () => {
  test.use({ accoglienzaFatta: false });
  test('col solo `app` la finestra delle schede c’è già anche prima dell’accoglienza', async ({ app }) => {
    expect(await schedeSubito(app)).toEqual({ lista: true, finestraNata: true });
  });
});
