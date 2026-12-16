// Verifica #1829 giro 2: l'esportazione della pagina è un link, non un pulsante che crea il file. Chiesta in chat col
// nome del link, il file arriva nei Download come col clic dell'utente, e la scheda del sito resta dov'era.
import { test, expect } from '../../fixtures/electron.mjs';
import { createServer } from 'node:http';
import { home, modelloFinto, chiedi, ripristina } from '../../helpers/chatFinta.mjs';

const MAZZO = '1 Sol Ring\n1 Command Tower\n';

async function sito(nome, intestazioni, extra = '') {
  const srv = createServer((req, res) => {
    if (new URL(req.url, 'http://x').pathname === `/${nome}`) {
      res.writeHead(200, intestazioni);
      res.end(MAZZO);
    } else {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(`<!doctype html><title>Mazzo</title><h1>Mazzo</h1><a id="esporta" href="/${nome}"${extra}>Export</a>`);
    }
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  return { base: `http://sito-pubblico.test:${srv.address().port}`, chiudi: async () => { try { srv.closeAllConnections?.(); } catch (_) {} await new Promise((r) => srv.close(r)); } };
}

const voci = async (shell) => ((await shell.evaluate(() => window.filoShell.downloads.list())) || {}).items || [];

async function chiediEsportazione(app, openTab, s) {
  const url = `${s.base}/decks/1`;
  const scheda = await openTab(url);
  await expect(scheda.locator('#esporta')).toBeVisible({ timeout: 15000 });
  await modelloFinto(app, [
    { toolCalls: [{ id: 'd1', name: 'SCARICA_FILE', arguments: JSON.stringify({ url, pulsante: 'Export' }) }] },
    { text: 'Fatto.' },
  ]);
  const page = await home(app);
  await chiedi(page, 'scaricami l\'export del mazzo che ho aperto');
  await expect(page.locator('.dash-bubble', { hasText: 'Fatto.' })).toBeVisible({ timeout: 30000 });
  return { scheda, url };
}

test('r1 il link «Export» porta a un .txt che il browser mostra: il file arriva nei Download e la scheda resta sul mazzo', async ({ app, shell, openTab }) => {
  test.setTimeout(90_000);
  const s = await sito('deck.txt', { 'Content-Type': 'text/plain; charset=utf-8' });
  try {
    const { scheda, url } = await chiediEsportazione(app, openTab, s);
    await expect.poll(async () => (await voci(shell)).filter((v) => /deck/.test(v.filename) && v.state === 'completed').length, { timeout: 10000 }).toBe(1);
    expect(scheda.url()).toBe(url);
  } finally { await ripristina(app); await s.chiudi(); }
});

test('r1 il link «Export» si apre in una scheda nuova: il file arriva nei Download, come col clic dell\'utente', async ({ app, shell, openTab }) => {
  test.setTimeout(90_000);
  const s = await sito('deck.csv', { 'Content-Type': 'text/csv', 'Content-Disposition': 'attachment; filename="deck.csv"' }, ' target="_blank"');
  try {
    await chiediEsportazione(app, openTab, s);
    await expect.poll(async () => (await voci(shell)).filter((v) => v.filename === 'deck.csv' && v.state === 'completed').length, { timeout: 10000 }).toBe(1);
  } finally { await ripristina(app); await s.chiudi(); }
});
