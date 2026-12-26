// Esplorazione: lo stesso indirizzo pericoloso, da un clic e dalla casella dell'indirizzo; e la chat con la scheda aperta.
import { test } from '../../fixtures/electron.mjs';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { home, modelloFinto, chiedi, ripristina } from '../../helpers/chatFinta.mjs';

test.use({ hostInPiu: ['paypa1.com'] });
const SHOTS = join(process.cwd(), 'tests', '.shots');
async function sito() {
  const visti = [];
  const srv = createServer((req, res) => {
    visti.push(`${req.headers.host}${req.url}`);
    if (req.url.startsWith('/f/')) { res.writeHead(200, { 'Content-Type': 'text/csv', 'Content-Disposition': 'attachment' }); res.end('a,b\n');
    } else { res.writeHead(200, { 'Content-Type': 'text/html' }); res.end(`<!doctype html><title>P</title><a id=x href="http://paypa1.com:${srv.address().port}/f/clic.csv">Estratto</a>`); }
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  return { visti, porta: srv.address().port, chiudi: async () => { srv.closeAllConnections?.(); await new Promise((r) => srv.close(r)); } };
}
const voci = async (shell) => ((await shell.evaluate(() => window.filoShell.downloads.list())) || {}).items || [];
const avvisi = (app) => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().filter((w) => w._filoTabs).flatMap((w) => w._filoTabs.tabs.map((t) => `${t.url} avviso=${t.sbAvviso ? t.sbAvviso.level : '-'}`)));

test('clic', async ({ app, shell, openTab }) => {
  test.setTimeout(60_000);
  const s = await sito();
  const p = await openTab(`http://sito-pubblico.test:${s.porta}/`);
  await p.evaluate(() => { setTimeout(() => document.getElementById('x').click(), 50); }).catch(() => {});
  await shell.waitForTimeout(4000);
  console.log('CLIC', await avvisi(app), (await voci(shell)).map((v) => v.state), s.visti);
  await s.chiudi();
});
test('apri a parole', async ({ app, shell }) => {
  test.setTimeout(60_000);
  const s = await sito();
  try {
    await modelloFinto(app, [{ toolCalls: [{ id: 'n0', name: 'NAVIGA', arguments: JSON.stringify({ url: `http://paypa1.com:${s.porta}/f/apri.csv` }) }] }, { text: 'Fatto.' }]);
    const page = await home(app);
    await chiedi(page, `apri http://paypa1.com:${s.porta}/f/apri.csv`);
    await shell.waitForTimeout(7000);
    console.log('NAVIGA', await avvisi(app), (await voci(shell)).map((v) => v.state), s.visti);
  } finally { await ripristina(app); await s.chiudi(); }
});
test('chat con la scheda del sito aperta', async ({ app, shell, openTab }) => {
  test.setTimeout(90_000);
  const s = await sito();
  try {
    await openTab(`http://paypa1.com:${s.porta}/pagina`).catch((e) => console.log('openTab', e.message));
    await modelloFinto(app, [{ toolCalls: [{ id: 'd0', name: 'SCARICA_FILE', arguments: JSON.stringify({ url: `http://paypa1.com:${s.porta}/f/aperta.csv` }) }] }, { text: 'Fatto.' }]);
    const page = await home(app);
    await chiedi(page, `scaricami http://paypa1.com:${s.porta}/f/aperta.csv`);
    await shell.waitForTimeout(25_000);
    console.log('APERTA', await avvisi(app), (await voci(shell)).map((v) => v.state), s.visti);
    console.log(await app.evaluate(() => JSON.stringify((globalThis.__chatFinta_calls || []).at(-1).filter((m) => m.role === 'tool')).slice(0, 500)));
    await page.screenshot({ path: join(SHOTS, 'g11-aperta.png') });
  } finally { await ripristina(app); await s.chiudi(); }
});
