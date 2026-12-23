import { test, expect } from '../../fixtures/electron.mjs';
import { createServer } from 'node:http';
import { home, modelloFinto, chiedi, ripristina, chiamateAlModello } from '../../helpers/chatFinta.mjs';
import { livelloAutonomia } from '../../helpers/autonomia.mjs';
import { CONFIRM_HOST, clickConfirm, scrollConfirmToEnd } from '../../helpers/confirm.mjs';

async function sito(pagine = {}) {
  const chiesti = [];
  const srv = createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    if (u.pathname !== '/favicon.ico') chiesti.push(req.url);
    if (/\.(csv|txt)$/.test(u.pathname)) {
      res.writeHead(200, { 'Content-Type': 'text/csv', 'Content-Disposition': `attachment; filename="${u.pathname.split('/').pop()}"` });
      res.end('1 Sol Ring\n');
    } else {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(`<!doctype html><title>Mazzo</title><h1>Mazzo</h1>${pagine[u.pathname] || ''}`);
    }
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  return { base: `http://sito-pubblico.test:${srv.address().port}`, chiesti, chiudi: async () => { srv.closeAllConnections?.(); await new Promise((r) => srv.close(r)); } };
}
const voci = async (shell) => (((await shell.evaluate(() => window.filoShell.downloads.list())) || {}).items || []).map((v) => `${v.filename}:${v.state}`);
const ascolta = (m, s) => console.log(`## ${m}:`, typeof s === 'string' ? s : JSON.stringify(s, null, 1));
const ultimo = async (app) => {
  const c = await chiamateAlModello(app);
  const m = c[c.length - 1] || [];
  return m.slice(-4).map((x) => `${x.role}: ${String(typeof x.content === 'string' ? x.content : JSON.stringify(x.content)).slice(-500)}`);
};

test('E2 col link rigenerato intanto', async ({ app, shell, openTab }) => {
  test.setTimeout(120_000);
  const altro = await sito();
  const s = await sito({ '/decks/2': `<a id="e" href="">Export CSV</a><script>let n=0;const f=()=>{document.getElementById('e').href='${altro.base}/a/mazzo2.csv?t='+(++n)};f();setInterval(f,700)</script>` });
  try {
    const url = `${s.base}/decks/2`;
    const scheda = await openTab(url);
    await expect(scheda.locator('#e')).toBeVisible({ timeout: 15000 });
    await modelloFinto(app, [
      { toolCalls: [{ id: 'l1', name: 'LEGGI_PAGINA', arguments: JSON.stringify({ url }) }] },
      { toolCalls: [{ id: 'd1', name: 'SCARICA_FILE', arguments: JSON.stringify({ url, pulsante: 'Export CSV' }) }] },
      { text: 'Finito.' },
    ]);
    await livelloAutonomia(app, 'conservativo');
    const page = await home(app);
    await chiedi(page, 'scaricami l\'export csv del mazzo che ho aperto');
    const b = page.locator('.dash-action-btn-primary').last();
    await expect(b).toBeVisible({ timeout: 30000 });
    await b.click();
    await expect(page.locator(CONFIRM_HOST)).toBeVisible({ timeout: 10000 });
    await scrollConfirmToEnd(page).catch(() => {});
    await page.waitForTimeout(1500);
    await clickConfirm(page, 'ok');
    await page.waitForTimeout(6000);
    await page.screenshot({ path: 'tests/.shots/g8-cambiata.png' });
    ascolta('modello', await ultimo(app));
    ascolta('download', await voci(shell));
    ascolta('altro sito', altro.chiesti);
  } finally { await ripristina(app); await s.chiudi(); await altro.chiudi(); }
});

test('E3 due file uno dopo l\'altro da indirizzi, a Normale; poi un sito che l\'utente chiede', async ({ app, shell }) => {
  test.setTimeout(120_000);
  const s = await sito({ '/m': '<p>ciao</p>' });
  try {
    await modelloFinto(app, [
      { toolCalls: [{ id: 'd1', name: 'SCARICA_FILE', arguments: JSON.stringify({ url: `${s.base}/uno.csv` }) }] },
      { toolCalls: [{ id: 'd2', name: 'SCARICA_FILE', arguments: JSON.stringify({ url: `${s.base}/due.csv` }) }] },
      { toolCalls: [{ id: 'd3', name: 'NAVIGA', arguments: JSON.stringify({ url: 'https://www.wikipedia.org' }) }] },
      { text: 'Finito.' },
    ]);
    const page = await home(app);
    await chiedi(page, `scaricami ${s.base}/uno.csv e ${s.base}/due.csv, poi apri wikipedia`);
    await page.waitForTimeout(12000);
    ascolta('modello', await ultimo(app));
    ascolta('download', await voci(shell));
    const schede = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().filter((w) => w._filoTabs).flatMap((w) => w._filoTabs.tabs.map((t) => t.url)));
    ascolta('schede', schede);
  } finally { await ripristina(app); await s.chiudi(); }
});

// Il modello trova il secondo indirizzo da sé, dopo il primo: gemello del caso del lavoro, ma con l'indirizzo indovinato.
test('E4 file rifiutato o pagina, poi il riprova', async ({ app, shell }) => {
  test.setTimeout(120_000);
  const s = await sito({ '/m': '<p>ciao</p>' });
  const esegui = (a, c = {}) => app.evaluate((_e, [x, y]) => globalThis.SN_EXECUTE_FILO_ACTION(x, y), [a, c]);
  try {
    await home(app);
    for (const a of [{ url: '' }, { url: '   ' }, { url: 'javascript:alert(1)' }, { url: 'file:///etc/passwd' }, { url: 'data:text/csv,a' }, { url: `${s.base}/m` }, { url: `${s.base}/uno.csv#x` },
      { url: `${s.base}/uno.csv`, pulsante: 'Esporta' }, { url: `${s.base}/${'a'.repeat(3000)}.csv` }, { url: 'filo://newtab' }]) {
      const r = await esegui({ type: 'SCARICA_FILE', ...a });
      ascolta(JSON.stringify(a).slice(0, 80), { e: r.executed, c: r.needsConfirm, o: r.output && { ...r.output, url: String(r.output.url || '').slice(0, 60), nome: String(r.output.nome || '').slice(0, 40) } });
    }
    ascolta('download', (await voci(shell)).map((x) => x.slice(0, 80)));
  } finally { await s.chiudi(); }
});
