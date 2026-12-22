// #3381 giro 2, rilievo 2 — un file vero che il sito manda col tipo di una pagina (un'esportazione CSV fatta da uno
// script che non dichiara il tipo), fermato a metà: «Riprova» lo prende per una pagina al posto del file e lo rifiuta
// ogni volta. I byte già arrivati dicono che quel tipo è del file, non di un errore. Su main arrivava.
import { test, expect } from '../../fixtures/electron.mjs';
import { ascolta, elenco, riga, chiedi, rifai } from '../../helpers/fileDaUnPaese.mjs';

test('r2 un CSV che il sito chiama pagina, fermato a metà: «Riprova» lo porta', async ({ shell, openTab }) => {
  test.setTimeout(90_000);
  const CSV = Buffer.from('data;importo;causale\n1;2;3\n'.repeat(10000));
  let lento = true;
  const srv = await ascolta((req, res) => {
    if (req.url === '/pagina') { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); res.end('<!doctype html><html><body style="padding:40px"><a id="l" download="movimenti.csv" href="/esporta?f=csv">scarica</a></body></html>'); return; }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Content-Length': CSV.length });
    if (lento) res.write(CSV.subarray(0, 100000)); else res.end(CSV);
  });
  try {
    const page = await openTab(`${srv.base}/pagina`);
    await page.waitForFunction(() => document.documentElement.dataset.filoReady === '1');
    await page.locator('#l').click();
    let r = null;
    await expect.poll(async () => { r = (await elenco(shell))[0]; return (r && r.receivedBytes) || 0; }, { timeout: 20000 }).toBeGreaterThan(50000);
    expect(r.filename).toBe('movimenti.csv');
    await chiedi(shell, 'cancel', r.id);
    await expect.poll(async () => (await riga(shell, r.id)).state).toBe('cancelled');
    lento = false;
    expect(await rifai(shell, 'riprova', r.id)).toMatchObject({ state: 'completed', receivedBytes: CSV.length });
  } finally { await srv.close(); }
});
