// Verifica #1829 giro 8: il link di esportazione della pagina porta all'archivio del sito su un altro indirizzo, firmato
// con un token (Supabase e simili). Il token l'ha scritto la pagina nel suo link: chiesto in chat il file arriva, subito o
// dopo un sì, come col clic dell'utente, anche se Filo prima ha letto la pagina.
import { test, expect } from '../../fixtures/electron.mjs';
import { createServer } from 'node:http';
import { home, modelloFinto, chiedi, ripristina } from '../../helpers/chatFinta.mjs';
import { CONFIRM_HOST, clickConfirm, scrollConfirmToEnd } from '../../helpers/confirm.mjs';

const TOKEN = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.dozjgNryP4J3jVmNHl0w5N_XgL0n3I9PlFUP0THsR8U';

async function server(risposta) {
  const srv = createServer(risposta);
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  return { base: `http://sito-pubblico.test:${srv.address().port}`, chiudi: async () => { srv.closeAllConnections?.(); await new Promise((r) => srv.close(r)); } };
}

test('r1 letta la pagina, il link «Export CSV» firmato con un token su un altro indirizzo si scarica', async ({ app, shell, openTab }) => {
  test.setTimeout(90_000);
  const archivio = await server((_q, res) => {
    res.writeHead(200, { 'Content-Type': 'text/csv', 'Content-Disposition': 'attachment; filename="mazzo.csv"' });
    res.end('1 Sol Ring\n');
  });
  const s = await server((_q, res) => {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(`<!doctype html><title>Mazzo</title><h1>Mazzo</h1><p>Mazzo di Mario</p><a id="e" href="${archivio.base}/storage/v1/object/sign/exports/mazzo.csv?token=${TOKEN}">Export CSV</a>`);
  });
  const url = `${s.base}/decks/1`;
  try {
    const scheda = await openTab(url);
    await expect(scheda.locator('#e')).toBeVisible({ timeout: 15_000 });
    await modelloFinto(app, [
      { toolCalls: [{ id: 'l1', name: 'LEGGI_PAGINA', arguments: JSON.stringify({ url }) }] },
      { toolCalls: [{ id: 'd1', name: 'SCARICA_FILE', arguments: JSON.stringify({ url, pulsante: 'Export CSV' }) }] },
      { text: 'Finito qui.' },
    ]);
    const page = await home(app);
    await chiedi(page, 'scaricami l\'export csv del mazzo che ho aperto');
    await expect(page.locator('.dash-bubble', { hasText: 'Finito qui.' }).first()).toBeVisible({ timeout: 30_000 });
    const chiede = page.locator('.dash-action-btn-primary').first();
    if (await chiede.isVisible().catch(() => false)) {
      await chiede.click();
      await expect(page.locator(CONFIRM_HOST)).toBeVisible({ timeout: 10_000 });
      await scrollConfirmToEnd(page).catch(() => {});
      await clickConfirm(page, 'ok');
    }
    await expect.poll(async () => (((await shell.evaluate(() => window.filoShell.downloads.list())) || {}).items || [])
      .filter((v) => v.state === 'completed').map((v) => v.filename), { timeout: 15_000 }).toEqual(['mazzo.csv']);
  } finally {
    await ripristina(app);
    await s.chiudi();
    await archivio.chiudi();
  }
});
