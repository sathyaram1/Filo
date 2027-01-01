import { createServer } from 'node:http';
import { test, expect } from '../../fixtures/electron.mjs';
import { home } from '../../helpers/chatFinta.mjs';
import { pdf } from '../../helpers/documentiFinti.mjs';

// Due fatture servite dallo stesso programma del sito: l'indirizzo non dà un nome, il documento sì.
test('r2 — un PDF del web senza nome nell\'indirizzo porta sulla linguetta il titolo del documento', async ({ app, shell }) => {
  test.setTimeout(60_000);
  await home(app);
  const s = createServer((q, r) => {
    r.setHeader('Content-Type', 'application/pdf');
    r.end(pdf([['Totale da pagare 95,40 EUR']], {}, { titolo: q.url.includes('id=1') ? 'Fattura di marzo' : 'Fattura di aprile' }));
  });
  await new Promise((r) => s.listen(0, '127.0.0.1', r));
  const titoli = () => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.tabs.map((t) => t.title).slice(1).join(' | '));
  try {
    for (const n of [1, 2]) await shell.evaluate((u) => window.filoShell.tabs.open(u), `http://127.0.0.1:${s.address().port}/get.php?id=${n}`);
    await expect.poll(titoli, { timeout: 10_000 }).toMatch(/Fattura di marzo.*Fattura di aprile/);
  } finally { s.close(); s.closeAllConnections(); }
});
