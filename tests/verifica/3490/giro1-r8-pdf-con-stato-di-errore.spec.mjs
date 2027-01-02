import { createServer } from 'node:http';
import { test, expect } from '../../fixtures/electron.mjs';
import { home } from '../../helpers/chatFinta.mjs';
import { davanti, lettoreDi, pdf } from './aiuti.mjs';

test('r8 — un PDF che il sito manda insieme a un «non trovato» si apre lo stesso nel lettore', async ({ app, shell }) => {
  await home(app);
  const dati = pdf([{ testi: [[60, 700, 14, 'Il documento non e piu qui']] }]);
  const server = createServer((_req, res) => { res.writeHead(404, { 'Content-Type': 'application/pdf' }); res.end(dati); });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  try {
    await shell.evaluate((u) => window.filoShell.tabs.open(u), `http://127.0.0.1:${server.address().port}/sparito.pdf`);
    await expect.poll(async () => (await davanti(app)).url).toContain('sparito.pdf');
    await expect((await lettoreDi(app, 'sparito.pdf')).locator('#numero')).toHaveText('1 di 1');
  } finally { server.close(); server.closeAllConnections(); }
});
