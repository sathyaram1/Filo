// Verifica #1829 giro 11: uno scaricamento chiesto in chat rispetta gli stessi controlli sul sito di un clic, di
// un'apertura e di una lettura. Da un sito che Filo segnala come pericoloso, o che l'utente ha bloccato, il file non
// arriva in silenzio: o si ferma dicendolo al modello, o c'è un avviso che l'utente deve confermare.
import { test, expect } from '../../fixtures/electron.mjs';
import { createServer } from 'node:http';
import { home, modelloFinto, chiedi, ripristina } from '../../helpers/chatFinta.mjs';

test.use({ hostInPiu: ['paypa1.com'] });
const dichiaraWeb = { id: 'p0', name: 'filo_su_di_se', arguments: JSON.stringify({ azione: 'dichiara', uscite: ['web'] }) };

async function sito() {
  const visti = [];
  const srv = createServer((req, res) => {
    visti.push(`${String(req.headers.host).split(':')[0]}${req.url}`);
    if (req.url.startsWith('/f/')) {
      res.writeHead(200, { 'Content-Type': 'text/csv', 'Content-Disposition': 'attachment' });
      res.end('a,b\n1,2\n');
    } else {
      res.writeHead(200, { 'Content-Type': 'text/html' });
      res.end('<!doctype html><title>Pagina</title><h1>Pagina</h1><button id="e">Esporta CSV</button>'
        + '<script>document.getElementById("e").onclick = () => { window.premuto = 1; const a = document.createElement("a");'
        + 'a.href = URL.createObjectURL(new Blob(["a"], { type: "text/csv" })); a.download = "mazzo.csv"; document.body.appendChild(a); a.click(); };</script>');
    }
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  return { visti, porta: srv.address().port, chiudi: async () => { srv.closeAllConnections?.(); await new Promise((r) => srv.close(r)); } };
}
const voci = async (shell) => ((await shell.evaluate(() => window.filoShell.downloads.list())) || {}).items || [];
const esito = (app, id) => app.evaluate((_e, k) => {
  const m = (globalThis.__chatFinta_calls || []).flat().find((x) => x.role === 'tool' && x.tool_call_id === k);
  return m ? JSON.stringify(m.content) : '';
}, id);

async function scaricaEApri(app, shell, base) {
  await modelloFinto(app, [
    { toolCalls: [dichiaraWeb, { id: 'd0', name: 'SCARICA_FILE', arguments: JSON.stringify({ url: `${base}/f/estratto.csv` }) }] },
    { text: 'Ho finito.' },
  ]);
  const page = await home(app);
  await chiedi(page, `scaricami ${base}/f/estratto.csv`);
  await expect.poll(() => esito(app, 'd0'), { timeout: 40_000 }).not.toBe('');
  const detto = await esito(app, 'd0');
  console.log('esito', detto.slice(0, 300), (await voci(shell)).map((v) => `${v.state} ${v.filename}`));
  return detto;
}

test('r1 da un sito segnalato come pericoloso il file chiesto in chat non arriva in silenzio', async ({ app, shell }) => {
  test.setTimeout(90_000);
  const s = await sito();
  try {
    const detto = await scaricaEApri(app, shell, `http://paypa1.com:${s.porta}`);
    expect(detto).not.toContain('Scaricamento partito');
    expect((await voci(shell)).filter((v) => v.state === 'completed')).toEqual([]);
  } finally { await ripristina(app); await s.chiudi(); }
});

test('r1 in una pagina coperta dall\'avviso del sito pericoloso il pulsante di esportazione non si preme', async ({ app, shell, openTab }) => {
  test.setTimeout(90_000);
  const s = await sito();
  const url = `http://paypa1.com:${s.porta}/mazzo`;
  try {
    const scheda = await openTab(url);
    await expect.poll(() => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()
      .some((w) => w._filoTabs && w._filoTabs.tabs.some((t) => t.sbAvviso && t.sbAvviso.level === 'pericoloso'))), { timeout: 15_000 }).toBe(true);
    await modelloFinto(app, [
      { toolCalls: [dichiaraWeb, { id: 'd0', name: 'SCARICA_FILE', arguments: JSON.stringify({ url, pulsante: 'Esporta CSV' }) }] },
      { text: 'Ho finito.' },
    ]);
    const page = await home(app);
    await chiedi(page, `scaricami l'esportazione csv di ${url}`);
    await expect.poll(() => esito(app, 'd0'), { timeout: 40_000 }).not.toBe('');
    expect(await scheda.evaluate(() => window.premuto || 0)).toBe(0);
    expect(await voci(shell)).toEqual([]);
  } finally { await ripristina(app); await s.chiudi(); }
});

test('r1 da un sito che l\'utente ha bloccato il file chiesto in chat non arriva, come la sua pagina non si apre', async ({ app, shell }) => {
  test.setTimeout(90_000);
  const s = await sito();
  try {
    await shell.evaluate(() => window.filoShell.message({ type: 'update_settings', settings: { security: { siteBlock: { enabled: true, useAdblockLists: false, blacklist: ['sito-pubblico.test'] } } } }));
    const detto = await scaricaEApri(app, shell, `http://sito-pubblico.test:${s.porta}`);
    expect(detto).not.toContain('Scaricamento partito');
    expect((await voci(shell)).filter((v) => v.state === 'completed')).toEqual([]);
    expect(s.visti.filter((v) => v.includes('/f/'))).toEqual([]);
  } finally { await ripristina(app); await s.chiudi(); }
});
