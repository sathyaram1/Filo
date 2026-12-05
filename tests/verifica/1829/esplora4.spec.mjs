// Esplorazione della verifica #1829 giro 1: si cancella prima della critica.
import { test, expect } from '../../fixtures/electron.mjs';
import { createServer } from 'node:http';
import { home, modelloFinto, chiedi, ripristina, chiamateAlModello } from '../../helpers/chatFinta.mjs';

async function server(rotte) {
  const srv = createServer((req, res) => {
    globalThis.__richieste = (globalThis.__richieste || []).concat(req.url);
    const r = rotte[req.url.split('?')[0]];
    if (!r) { res.writeHead(404, { 'Content-Type': 'text/html' }); res.end('<h1>no</h1>'); return; }
    res.writeHead(200, r.headers); res.end(r.body);
  });
  await new Promise((ok) => srv.listen(0, '127.0.0.1', ok));
  return { porta: srv.address().port, chiudi: () => new Promise((ok) => { try { srv.closeAllConnections?.(); } catch (_) {} srv.close(ok); }) };
}
const lista = (shell) => shell.evaluate(() => window.filoShell.downloads.list()).then((r) => (r && r.items) || []);

for (const ordine of [['mazzo.txt'], ['mazzo.txt', 'mazzo.csv'], ['a.csv', 'b.csv']]) {
  test(`ordine ${ordine.join(' ')}`, async ({ app, shell }) => {
    test.setTimeout(120_000);
    globalThis.__richieste = [];
    const s = await server({
      '/mazzo.csv': { headers: { 'Content-Type': 'text/csv' }, body: 'qty,name\n1,Sol Ring\n' },
      '/a.csv': { headers: { 'Content-Type': 'text/csv' }, body: 'a\n' },
      '/b.csv': { headers: { 'Content-Type': 'text/csv' }, body: 'b\n' },
      '/mazzo.txt': { headers: { 'Content-Type': 'text/plain' }, body: '1 Sol Ring\n' },
    });
    try {
      const base = `http://sito-pubblico.test:${s.porta}`;
      await modelloFinto(app, [
        ...ordine.map((n, i) => ({ toolCalls: [{ id: `d${i}`, name: 'SCARICA_FILE', arguments: JSON.stringify({ url: `${base}/${n}` }) }] })),
        { text: 'Fatto.' },
      ]);
      const page = await home(app);
      const t0 = Date.now();
      await chiedi(page, `scaricami ${ordine.map((n) => `${base}/${n}`).join(' e ')}`);
      await expect(page.locator('.dash-bubble', { hasText: 'Fatto.' })).toBeVisible({ timeout: 60000 }).catch(() => {});
      console.log('ORDINE', ordine.join(' '), 'tempo', Date.now() - t0, 'richieste', globalThis.__richieste.join(','));
      const l = await lista(shell);
      console.log('LISTA', l.map((r) => `${r.filename}:${r.state}`).join(' | '));
      const c = await chiamateAlModello(app);
      console.log('TOOL', JSON.stringify(c.at(-1).filter((x) => x.role === 'tool').map((x) => x.content.slice(0, 160))));
    } finally { await ripristina(app); await s.chiudi(); }
  });
}
