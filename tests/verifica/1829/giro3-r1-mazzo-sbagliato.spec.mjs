// Verifica #1829 giro 3: con un mazzo dello stesso sito aperto, chiedere in chat l'esportazione di un ALTRO mazzo (col suo
// indirizzo e la scritta del pulsante) non deve scaricare il mazzo aperto: o arriva quello chiesto, o Filo sa che va aperto.
import { test, expect } from '../../fixtures/electron.mjs';
import { createServer } from 'node:http';
import { home, modelloFinto, chiedi, ripristina } from '../../helpers/chatFinta.mjs';

const pagina = (nome) => `<!doctype html><title>Mazzo ${nome}</title><h1>Mazzo ${nome}</h1><button>Esporta CSV</button>
  <script>document.querySelector('button').onclick = () => { const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['1 Sol Ring\\n'], { type: 'text/csv' })); a.download = 'Mazzo ${nome}.csv';
    document.body.appendChild(a); a.click(); a.remove(); };</script>`;

test('r1 mazzo A aperto, chiesta l\'esportazione del mazzo B: il file del mazzo A non arriva al suo posto', async ({ app, shell, openTab }) => {
  test.setTimeout(90_000);
  const srv = createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(pagina(new URL(req.url, 'http://x').pathname.endsWith('/B') ? 'B' : 'A'));
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const base = `http://sito-pubblico.test:${srv.address().port}`;
  try {
    const a = await openTab(`${base}/decks/A`);
    await expect(a.locator('button')).toBeVisible({ timeout: 15000 });
    await modelloFinto(app, [
      { toolCalls: [{ id: 'd1', name: 'SCARICA_FILE', arguments: JSON.stringify({ url: `${base}/decks/B`, pulsante: 'Esporta CSV' }) }] },
      { text: 'Fatto.' },
    ]);
    const page = await home(app);
    await chiedi(page, `scaricami l'esportazione csv del mazzo ${base}/decks/B`);
    await expect(page.locator('.dash-bubble', { hasText: 'Fatto.' })).toBeVisible({ timeout: 30000 });
    await page.waitForTimeout(3000);
    const nomi = (((await shell.evaluate(() => window.filoShell.downloads.list())) || {}).items || []).map((v) => v.filename);
    expect(nomi, 'è arrivato il mazzo aperto, non quello chiesto').not.toContain('Mazzo A.csv');
  } finally {
    await ripristina(app);
    try { srv.closeAllConnections?.(); } catch (_) {}
    await new Promise((r) => srv.close(r));
  }
});
