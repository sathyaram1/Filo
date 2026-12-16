// Verifica #1829 giro 3: un file che il sito rifiuta (non trovato, link scaduto) non è uno scaricamento partito: in chat
// Filo deve saperlo e dirlo all'utente, invece di sentirsi dire che il file arriva.
import { test, expect } from '../../fixtures/electron.mjs';
import { createServer } from 'node:http';
import { home, modelloFinto, chiedi, ripristina } from '../../helpers/chatFinta.mjs';

for (const [caso, stato, tipo, corpo] of [
  ['non trovato', 404, 'text/plain', 'Not found'],
  ['link scaduto', 403, 'application/xml', '<Error><Code>AccessDenied</Code><Message>Request has expired</Message></Error>'],
]) {
  test(`r2 in chat, un file che il sito rifiuta (${caso}): Filo non si sente dire che lo scaricamento è partito`, async ({ app, shell }) => {
    test.setTimeout(90_000);
    const srv = createServer((req, res) => { res.writeHead(stato, { 'Content-Type': tipo }); res.end(corpo); });
    await new Promise((r) => srv.listen(0, '127.0.0.1', r));
    const url = `http://sito-pubblico.test:${srv.address().port}/export/mazzo.csv`;
    try {
      await modelloFinto(app, [
        { toolCalls: [{ id: 'd1', name: 'SCARICA_FILE', arguments: JSON.stringify({ url }) }] },
        { text: 'Risposto.' },
      ]);
      const page = await home(app);
      await chiedi(page, `scaricami ${url}`);
      await expect(page.locator('.dash-bubble', { hasText: 'Risposto.' })).toBeVisible({ timeout: 40000 });
      const voce = (((await shell.evaluate(() => window.filoShell.downloads.list())) || {}).items || []).find((v) => v.url === url);
      expect(voce && voce.state, 'il file non è arrivato').not.toBe('completed');
      const calls = await app.evaluate(() => globalThis.__chatFinta_calls || []);
      const detto = JSON.stringify((calls[calls.length - 1] || []).filter((m) => m.role === 'tool'));
      expect(detto).not.toContain('Scaricamento partito');
      expect(detto).toContain('NON scaricato');
    } finally {
      await ripristina(app);
      try { srv.closeAllConnections?.(); } catch (_) {}
      await new Promise((r) => srv.close(r));
    }
  });
}
