import { test } from '../../fixtures/electron.mjs';
import { createServer } from 'node:http';
import { home, modelloFinto, chiedi, ripristina } from '../../helpers/chatFinta.mjs';

test.use({ hostInPiu: ['paypa1.com'] });
const voci = async (shell) => ((await shell.evaluate(() => window.filoShell.downloads.list())) || {}).items || [];
const dichiaraWeb = { id: 'p0', name: 'filo_su_di_se', arguments: JSON.stringify({ azione: 'dichiara', uscite: ['web'] }) };
const PAGINA = `<!doctype html><title>P</title><h1>Mazzo</h1><button id=e>Esporta CSV</button><script>document.getElementById('e').onclick=()=>{window.premuto=(window.premuto||0)+1;const a=document.createElement('a');
 a.href=URL.createObjectURL(new Blob(['a'],{type:'text/csv'}));a.download='m.csv';document.body.appendChild(a);a.click();};</script>`;

test('pulsante sotto avviso, incognito e doppia richiesta', async ({ app, shell, openTab }) => {
  test.setTimeout(120_000);
  const srv = createServer((req, res) => { res.writeHead(200, { 'Content-Type': 'text/html' }); res.end(PAGINA); });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const url = `http://paypa1.com:${srv.address().port}/mazzo`;
  try {
    const p = await openTab(url).catch((e) => console.log(e.message));
    await shell.waitForTimeout(3000);
    await modelloFinto(app, [
      { toolCalls: [dichiaraWeb, { id: 'd0', name: 'SCARICA_FILE', arguments: JSON.stringify({ url, pulsante: 'Esporta CSV' }) }] },
      { toolCalls: [{ id: 'c0', name: 'CLICCA', arguments: JSON.stringify({ url, testo: 'Esporta CSV' }) }] },
      { text: 'Fatto.' }]);
    const page = await home(app);
    await chiedi(page, `scaricami il csv di ${url}`);
    await shell.waitForTimeout(15_000);
    console.log('PULSANTE', (await voci(shell)).map((v) => `${v.state} ${v.filename}`), 'premuto', await p.evaluate(() => window.premuto || 0));
    console.log(await app.evaluate(() => JSON.stringify((globalThis.__chatFinta_calls || []).at(-1).filter((m) => m.role === 'tool')).slice(0, 1200)));
  } finally { await ripristina(app); srv.closeAllConnections?.(); srv.close(); }
});
