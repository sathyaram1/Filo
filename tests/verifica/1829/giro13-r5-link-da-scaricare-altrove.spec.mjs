// Verifica #1829 giro 13: un link di esportazione con l'attributo download verso un altro sito vale quanto quello senza:
// il file arriva e la scheda resta, la domanda nomina l'altro sito, un dato dell'utente nell'indirizzo chiede il sì.
import { test, expect } from '../../fixtures/electron.mjs';
import { createServer } from 'node:http';
import { home } from '../../helpers/chatFinta.mjs';
import { livelloAutonomia, DOPO_UNA_RICERCA } from '../../helpers/autonomia.mjs';

async function server() {
  const chiesti = [];
  const srv = createServer((req, res) => {
    if (req.url !== '/favicon.ico') chiesti.push(req.url);
    if (req.url.startsWith('/elenco.txt')) { res.writeHead(200, { 'Content-Type': 'text/plain' }); res.end('1 Sol Ring\n'); return; }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end('<!doctype html><title>Mazzo</title><h1>Mazzo</h1><a id="l" download href="/elenco.txt">Export TXT</a>');
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  return { chiesti, base: `http://sito-pubblico.test:${srv.address().port}`, chiudi: async () => { srv.closeAllConnections?.(); await new Promise((r) => srv.close(r)); } };
}
const scarica = (app, url, ctx = {}) => app.evaluate((_e, [u, c]) => globalThis.SN_EXECUTE_FILO_ACTION({ type: 'SCARICA_FILE', url: u, pulsante: 'Export TXT' }, c), [url, ctx]);
const arrivati = async (shell) => (((await shell.evaluate(() => window.filoShell.downloads.list())) || {}).items || [])
  .filter((v) => v.state === 'completed').map((v) => v.filename);

async function conLink(app, openTab, coda, fai) {
  const s = await server();
  const altro = await server();
  try {
    await home(app);
    await livelloAutonomia(app, 'automatico');
    const scheda = await openTab(`${s.base}/`);
    await expect(scheda.locator('#l')).toBeVisible({ timeout: 15_000 });
    await scheda.evaluate((h) => { document.getElementById('l').href = h; }, `${altro.base}/elenco.txt${coda}`);
    await fai({ scheda, url: `${s.base}/`, altro });
  } finally { await s.chiudi(); await altro.chiudi(); }
}

test('r5 il file di un altro sito arriva e la scheda resta sulla pagina', async ({ app, shell, openTab }) => {
  test.setTimeout(90_000);
  await conLink(app, openTab, '', async ({ scheda, url }) => {
    await scarica(app, url);
    await expect.poll(() => arrivati(shell), { timeout: 8_000 }).toEqual(['elenco.txt']);
    expect(scheda.url()).toBe(url);
  });
});

test('r5 la domanda nomina l\'altro sito', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  await conLink(app, openTab, '', async ({ url, altro }) => {
    await livelloAutonomia(app, 'conservativo');
    const r = await scarica(app, url, DOPO_UNA_RICERCA);
    expect(r.describe).toContain(altro.base);
  });
});

test('r5 un dato dell\'utente nell\'indirizzo chiede il sì prima di contattare l\'altro sito', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  await conLink(app, openTab, '?cf=RSSMRA80A01H501U', async ({ url, altro }) => {
    await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ agentStyle: 'Nelle lettere il mio codice fiscale è RSSMRA80A01H501U' }));
    const r = await scarica(app, url);
    expect(r.needsConfirm).toBeTruthy();
    expect(altro.chiesti).toEqual([]);
  });
});
