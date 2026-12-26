// #3254 giro 1, rilievo 3 — un file che arriva mentre la scheda è in giudizio si butta e si richiede da capo.
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { test, expect } from '../../fixtures/electron.mjs';

const NEGOZIO = 'negozio-finto.test';
test.use({ hostInPiu: [NEGOZIO] });

async function server(rispondi) {
  const s = createServer((req, res) => {
    let corpo = '';
    req.on('data', (c) => { corpo += c; });
    req.on('end', () => rispondi(req, res, corpo));
  });
  await new Promise((r) => s.listen(0, '127.0.0.1', r));
  return { porta: s.address().port, chiudi: () => { s.closeAllConnections?.(); return new Promise((r) => s.close(r)); } };
}
const FILE = (res, nome, testo) => {
  res.writeHead(200, { 'Content-Type': 'application/x-prova', 'Content-Disposition': `attachment; filename="${nome}"` });
  res.end(testo);
};
const NO = (res) => { res.writeHead(200, { 'Content-Type': 'text/html' }); res.end('indirizzo non valido'); };

// Su main il giudizio non c'è: la stessa prova dice che il file arrivava.
const modello = (app) => app.evaluate(() => {
  globalThis.SN_SCHEDE_GIUDIZIO?._perProve.usaModelloFinto(async () => { await new Promise((ok) => setTimeout(ok, 500)); return 'voluta'; });
});
const contenuti = async (shell) => ((await shell.evaluate(() => window.filoShell.downloads.list())).items || [])
  .map((i) => { try { return readFileSync(i.savePath || i.path || i.filePath, 'utf8'); } catch (_) { return `${i.filename || ''} ${i.state}`; } });

test('r3 un documento da un indirizzo che vale una volta sola si scarica', async ({ app, shell, openTab, testServer }) => {
  await modello(app);
  let n = 0;
  const s = await server((req, res) => { n += 1; if (n > 1) NO(res); else FILE(res, 'referto.dat', 'REFERTO'); });
  const page = await openTab(testServer.html(`<button id="b" style="width:200px;height:60px" onclick="window.open('http://${NEGOZIO}:${s.porta}/referto')">Scarica</button>`, { pubblico: true }));
  await page.click('#b');
  await expect.poll(() => contenuti(shell), { timeout: 8000 }).toEqual(['REFERTO']);
  await s.chiudi();
});

test('r3 un documento chiesto con un modulo che la pagina invia da sé si scarica', async ({ app, shell, openTab, testServer }) => {
  await modello(app);
  const s = await server((req, res, corpo) => { if (req.method === 'POST' && corpo === 'n=42') FILE(res, 'fattura.dat', 'FATTURA 42'); else NO(res); });
  const page = await openTab(testServer.html(`<form id="f" method="post" target="_blank" action="http://${NEGOZIO}:${s.porta}/fattura"><input type="hidden" name="n" value="42"></form>
    <button id="b" style="width:200px;height:60px" onclick="document.getElementById('f').submit()">Scarica la fattura</button>`, { pubblico: true }));
  await page.click('#b');
  await expect.poll(() => contenuti(shell), { timeout: 8000 }).toEqual(['FATTURA 42']);
  await s.chiudi();
});
