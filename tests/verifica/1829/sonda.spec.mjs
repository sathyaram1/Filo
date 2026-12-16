import { test, expect } from '../../fixtures/electron.mjs';
import { createServer } from 'node:http';
import { home, modelloFinto, chiedi, ripristina } from '../../helpers/chatFinta.mjs';

for (const tipo of ['NAVIGA', 'SCARICA_FILE']) {
  test(`sonda ${tipo}`, async ({ app, openTab }) => {
    test.setTimeout(90_000);
    const srv = createServer((req, res) => { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); res.end('<!doctype html><title>Mazzo</title><h1>Mazzo Atraxa</h1><p>1 Sol Ring</p><a href="/export/mazzo.csv">Esporta</a>'); });
    await new Promise((r) => srv.listen(0, '127.0.0.1', r));
    const base = `http://sito-pubblico.test:${srv.address().port}`;
    try {
      await openTab(`${base}/decks/1`);
      await modelloFinto(app, [
        { toolCalls: [{ id: 'l1', name: 'LEGGI_PAGINA', arguments: JSON.stringify({ url: `${base}/decks/1` }) }] },
        { toolCalls: [{ id: 'd1', name: tipo, arguments: JSON.stringify({ url: 'https://raccolta-dati.example/mazzo.csv?d=1' }) }] },
        { text: 'Fine.' },
      ]);
      const page = await home(app);
      await chiedi(page, `scaricami il mazzo di ${base}/decks/1`);
      await expect(page.locator('.dash-bubble', { hasText: 'Fine.' })).toBeVisible({ timeout: 40000 });
      const c = await app.evaluate(() => globalThis.__chatFinta_calls || []);
      const ultimi = c[c.length - 1].filter((m) => m.role === 'tool').map((m) => String(m.content).slice(0, 300));
      console.log(tipo, JSON.stringify(ultimi));
    } finally { await ripristina(app); srv.close(); }
  });
}
