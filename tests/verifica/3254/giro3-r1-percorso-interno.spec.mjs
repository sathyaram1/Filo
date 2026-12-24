// Giro 3 di #3254, rilievo 1: il file di una scheda voluta mostra la cartella interna di Filo mentre scende e se si annulla.
import { createServer } from 'node:http';
import { test, expect } from '../../fixtures/electron.mjs';

const NEGOZIO = 'negozio-finto.test';
test.use({ hostInPiu: [NEGOZIO] });

const lista = async (shell) => ((await shell.evaluate(() => window.filoShell.downloads.list())).items || []);

test('r1 il percorso di un file che scende o annullato non è mai la cartella interna di Filo', async ({ app, shell, openTab, testServer }) => {
  await app.evaluate(() => globalThis.SN_SCHEDE_GIUDIZIO._perProve.usaModelloFinto(async () => { await new Promise((ok) => setTimeout(ok, 400)); return 'voluta'; }));
  const s = createServer(async (req, res) => {
    res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Length': '6000000', 'Content-Disposition': 'attachment; filename="film.dat"' });
    for (let i = 0; i < 30 && !res.destroyed; i++) { res.write(Buffer.alloc(200_000, 65)); await new Promise((ok) => setTimeout(ok, 200)); }
    res.end();
  });
  await new Promise((r) => s.listen(0, '127.0.0.1', r));
  try {
    const page = await openTab(testServer.html(`<title>Film</title><button id="b" style="width:200px;height:60px" onclick="window.open('http://${NEGOZIO}:${s.address().port}/x')">Scarica</button>`, { pubblico: true }));
    await page.click('#b');
    await expect.poll(async () => (await lista(shell)).map((i) => i.state), { timeout: 8000 }).toEqual(['progressing']);
    const [in_corso] = await lista(shell);
    await shell.evaluate((id) => window.filoShell.downloads.cancel(id), in_corso.id);
    await expect.poll(async () => (await lista(shell)).map((i) => i.state), { timeout: 8000 }).toEqual(['cancelled']);
    const [annullato] = await lista(shell);
    expect.soft(in_corso.savePath, '«Copia percorso» mentre scende').not.toContain('quarantena');
    expect.soft(annullato.savePath, 'riga e «Apri cartella» di uno annullato').not.toContain('quarantena');
  } finally { s.closeAllConnections?.(); s.close(); }
});
