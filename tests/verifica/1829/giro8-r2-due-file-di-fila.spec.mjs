// Verifica #1829 giro 8: l'utente scrive due indirizzi e il modello li scarica uno dopo l'altro senza dichiararlo. Il nome
// del primo file è quello che c'è già nell'indirizzo scritto dall'utente: non è testo di altri, e il secondo parte da solo.
import { test, expect } from '../../fixtures/electron.mjs';
import { createServer } from 'node:http';
import { home, modelloFinto, chiedi, ripristina } from '../../helpers/chatFinta.mjs';

test('r2 due indirizzi scritti dall\'utente, scaricati uno dopo l\'altro: arrivano tutti e due senza una domanda in mezzo', async ({ app, shell }) => {
  test.setTimeout(90_000);
  const srv = createServer((req, res) => {
    const nome = req.url.split('/').pop();
    res.writeHead(200, { 'Content-Type': 'text/csv', 'Content-Disposition': `attachment; filename="${nome}"` });
    res.end('1 Sol Ring\n');
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const base = `http://sito-pubblico.test:${srv.address().port}`;
  try {
    await modelloFinto(app, [
      { toolCalls: [{ id: 'd1', name: 'SCARICA_FILE', arguments: JSON.stringify({ url: `${base}/uno.csv` }) }] },
      { toolCalls: [{ id: 'd2', name: 'SCARICA_FILE', arguments: JSON.stringify({ url: `${base}/due.csv` }) }] },
      { text: 'Finito qui.' },
    ]);
    const page = await home(app);
    await chiedi(page, `scaricami ${base}/uno.csv e ${base}/due.csv`);
    await expect(page.locator('.dash-bubble', { hasText: 'Finito qui.' }).first()).toBeVisible({ timeout: 40_000 });
    await expect.poll(async () => (((await shell.evaluate(() => window.filoShell.downloads.list())) || {}).items || [])
      .filter((v) => v.state === 'completed').map((v) => v.filename).sort(), { timeout: 10_000 }).toEqual(['due.csv', 'uno.csv']);
  } finally {
    await ripristina(app);
    srv.closeAllConnections?.();
    await new Promise((r) => srv.close(r));
  }
});
