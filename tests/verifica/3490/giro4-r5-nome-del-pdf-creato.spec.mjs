import { createServer } from 'node:http';
import { test, expect } from '../../fixtures/electron.mjs';
import { home } from '../../helpers/chatFinta.mjs';
import { pdf } from '../../helpers/documentiFinti.mjs';
import { paginaDellaScheda } from '../../helpers/schede.mjs';
import { davanti } from './aiuti.mjs';

// Il titolo che chi ha fatto il PDF gli ha dato: il visore del browser lo mette sulla linguetta.
const documento = pdf([['Totale da pagare 95,40 EUR']], {}, { titolo: 'Bolletta luce' });
const sito = async (corpo) => {
  const s = createServer((q, res) => {
    if (q.url === '/b.pdf') { res.setHeader('Content-Type', 'application/pdf'); res.end(documento); } else { res.setHeader('Content-Type', 'text/html'); res.end(`<title>Area clienti</title>${corpo}`); }
  });
  await new Promise((r) => s.listen(0, '127.0.0.1', r));
  return { base: `http://127.0.0.1:${s.address().port}/`, chiudi: () => { s.close(); s.closeAllConnections(); } };
};

test('r5 — un PDF creato dalla pagina porta sulla linguetta il titolo del documento', async ({ app, shell }) => {
  test.setTimeout(60_000);
  await home(app);
  const s = await sito('<button id="a" onclick="fetch(\'/b.pdf\').then(r=>r.blob()).then(b=>{const u=window.URL.createObjectURL(b);window.open(u)})">Fattura</button>');
  try {
    const { id } = await shell.evaluate((u) => window.filoShell.tabs.open(u), s.base);
    let p = null;
    await expect.poll(async () => Boolean(p = await paginaDellaScheda(app, id, (x) => x.url().startsWith(s.base)))).toBe(true);
    await p.locator('#a').click();
    await expect.poll(async () => Boolean(await paginaDellaScheda(app, (await davanti(app)).id, (x) => x.url().startsWith('filo://pdf/'))), { timeout: 8_000 }).toBe(true);
    await new Promise((r) => setTimeout(r, 1_500));
    const nome = await app.evaluate(({ BrowserWindow }) => { const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs; return tm.tabs.find((t) => t.id === tm.activeId).title; });
    expect(nome).toContain('Bolletta luce');
  } finally { s.chiudi(); }
});
