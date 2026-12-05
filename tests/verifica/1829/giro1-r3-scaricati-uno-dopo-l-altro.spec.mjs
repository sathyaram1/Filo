// Verifica #1829 giro 1: uno scaricamento riuscito non chiude il lavoro della chat. Se Filo scarica i file uno dopo
// l'altro (il secondo trovato dopo il primo), arrivano tutti e due e Filo risponde.
import { test, expect } from '../../fixtures/electron.mjs';
import { createServer } from 'node:http';
import { home, modelloFinto, chiedi, ripristina } from '../../helpers/chatFinta.mjs';
import { confirmState, clickConfirm } from '../../helpers/confirm.mjs';

async function server(rotte) {
  const srv = createServer((req, res) => {
    const r = rotte[req.url.split('?')[0]];
    if (!r) { res.writeHead(404, { 'Content-Type': 'text/html' }); res.end('<h1>no</h1>'); return; }
    res.writeHead(200, r.headers); res.end(r.body);
  });
  await new Promise((ok) => srv.listen(0, '127.0.0.1', ok));
  return { porta: srv.address().port, chiudi: () => new Promise((ok) => { try { srv.closeAllConnections?.(); } catch (_) {} srv.close(ok); }) };
}

const lista = (shell) => shell.evaluate(() => window.filoShell.downloads.list()).then((r) => (r && r.items) || []);

test('r3 «scaricami il csv e il txt», scaricati uno dopo l\'altro: arrivano tutti e due e Filo risponde', async ({ app, shell }) => {
  test.setTimeout(120_000);
  const s = await server({
    '/mazzo.csv': { headers: { 'Content-Type': 'text/csv' }, body: 'qty,name\n1,Sol Ring\n' },
    '/mazzo.txt': { headers: { 'Content-Type': 'text/plain' }, body: '1 Sol Ring\n' },
  });
  try {
    const base = `http://sito-pubblico.test:${s.porta}`;
    await modelloFinto(app, [
      { toolCalls: [{ id: 'd1', name: 'SCARICA_FILE', arguments: JSON.stringify({ url: `${base}/mazzo.csv` }) }] },
      { toolCalls: [{ id: 'd2', name: 'SCARICA_FILE', arguments: JSON.stringify({ url: `${base}/mazzo.txt` }) }] },
      { text: 'Ti ho scaricato tutti e due i file.' },
    ]);
    const page = await home(app);
    await chiedi(page, `scaricami ${base}/mazzo.csv e ${base}/mazzo.txt`);
    await expect.poll(async () => {
      if (await confirmState(page).catch(() => null)) await clickConfirm(page, 'ok');
      const l = await lista(shell);
      return ['mazzo.csv', 'mazzo.txt'].map((n) => l.find((r) => r.url === `${base}/${n}`)?.state || '-').join(' ');
    }, { timeout: 40_000 }).toBe('completed completed');
    await expect(page.locator('.dash-bubble', { hasText: 'Ti ho scaricato tutti e due i file.' })).toBeVisible({ timeout: 15_000 });
  } finally { await ripristina(app); await s.chiudi(); }
});
