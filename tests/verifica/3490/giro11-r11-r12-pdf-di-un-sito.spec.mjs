import { createServer } from 'node:http';
import { test, expect } from '../../fixtures/electron.mjs';
import { home } from '../../helpers/chatFinta.mjs';
import { pdf } from '../../helpers/documentiFinti.mjs';
import { lettoreDi } from './aiuti.mjs';

// Due fatture servite dallo stesso programma del sito: l'indirizzo non dà un nome, il documento sì.
async function conSito(fn) {
  const s = createServer((q, r) => {
    r.setHeader('Content-Type', 'application/pdf');
    r.end(pdf([['Totale da pagare 95,40 EUR']], {}, { titolo: q.url.includes('id=1') ? 'Fattura di marzo' : 'Fattura di aprile' }));
  });
  await new Promise((r) => s.listen(0, '127.0.0.1', r));
  try { await fn(`http://127.0.0.1:${s.address().port}/get.php?id=`); } finally { s.close(); s.closeAllConnections(); }
}

test('r11 — un PDF del web senza nome nell\'indirizzo porta sulla linguetta il titolo del documento', async ({ app, shell }) => {
  test.setTimeout(60_000);
  await home(app);
  const titoli = () => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.tabs.map((t) => t.title).slice(1).join(' | '));
  await conSito(async (sito) => {
    for (const n of [1, 2]) await shell.evaluate((u) => window.filoShell.tabs.open(u), `${sito}${n}`);
    await expect.poll(titoli, { timeout: 10_000 }).toMatch(/Fattura di marzo.*Fattura di aprile/);
  });
});

test('r12 — la scheda di un PDF di un sito si può sospendere come le altre', async ({ app, shell }) => {
  test.setTimeout(60_000);
  await home(app);
  await conSito(async (sito) => {
    await shell.evaluate((u) => window.filoShell.tabs.open(u), `${sito}1`);
    await lettoreDi(app, 'get.php');
    await shell.evaluate(() => window.filoShell.tabs.open('filo://history/history.html'));
    const motivo = () => app.evaluate(({ BrowserWindow }) => {
      const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
      return tm.motivoSospensione(tm.tabs.find((t) => t.url.includes('get.php'))) || '';
    });
    await expect.poll(motivo, { timeout: 5000 }).not.toBe('non-sospendibile');
  });
});
