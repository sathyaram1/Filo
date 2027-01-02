// La connessione cade e il sito risponde di nuovo subito: la ripresa la fa Chromium da sé, e i controlli valgono lo stesso.
import { test, expect } from './filo.mjs';
import { corpoACaso, impronta, serverCheCade, MB } from '../../helpers/serverCheCade.mjs';

// Al primo giro il file, piano; dal secondo risponde `dopo`.
function cheCambia(nome, corpo, dopo) {
  const c = { giri: 0, res: null };
  c.manda = (res, codice, intestazioni, byte) => {
    res.writeHead(codice, { 'Content-Type': 'application/octet-stream', 'Content-Disposition': `attachment; filename="${nome}"`, ...intestazioni });
    let i = 0;
    const t = setInterval(() => {
      if (res.destroyed) { clearInterval(t); return; }
      if (i >= byte.length) { clearInterval(t); res.end(); return; }
      res.write(byte.subarray(i, i += 49152));
    }, 20);
  };
  c.rispondi = (req, res) => {
    c.res = res;
    if (c.giri++) { dopo(req, res, c); return true; }
    c.manda(res, 200, { ETag: '"a"', 'Accept-Ranges': 'bytes', 'Content-Length': corpo.length }, corpo);
    return true;
  };
  return c;
}
const pagina = (testo) => (_q, res) => { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); res.end(`<!doctype html><html><body>${testo}</body></html>`); };

for (const [cosa, testo] of [['di accesso', '<form><input type="password"></form>'], ['di un wi-fi pubblico', 'Benvenuto nel wi-fi dell’albergo']]) {
  test(`r1 caduta breve, e al ritorno la pagina ${cosa}: non diventa il file e non si dice «Scaricato»`, async ({ filo }) => {
    test.setTimeout(120_000);
    const f = cheCambia('certificato.pdf', corpoACaso(6), pagina(testo));
    const srv = await serverCheCade({ 'certificato.pdf': f });
    try {
      await filo.clicca(srv, 'certificato.pdf');
      await filo.oltre('certificato.pdf', 2 * MB);
      f.res.destroy();
      await expect.poll(() => f.giri, { timeout: 30_000 }).toBeGreaterThan(1);
      await expect.poll(async () => (await filo.voce('certificato.pdf')).state, { timeout: 70_000 }).not.toBe('progressing');
      expect((await filo.voce('certificato.pdf')).state).not.toBe('completed');
      expect(filo.file()).not.toContain('certificato.pdf');
    } finally { await srv.close(); }
  });
}

test('r1 caduta breve, e il file sul sito è cambiato: arriva la versione nuova intera, mai metà e metà', async ({ filo }) => {
  test.setTimeout(150_000);
  const nuovo = corpoACaso(6);
  const f = cheCambia('girato.bin', corpoACaso(6), (req, res, c) => {
    const da = Number((/bytes=(\d+)-/.exec(req.headers.range || '') || [])[1] || 0);
    c.manda(res, da ? 206 : 200, { ETag: '"b"', 'Accept-Ranges': 'bytes', 'Content-Length': nuovo.length - da, ...(da ? { 'Content-Range': `bytes ${da}-${nuovo.length - 1}/${nuovo.length}` } : {}) }, nuovo.subarray(da));
  });
  const srv = await serverCheCade({ 'girato.bin': f });
  try {
    await filo.clicca(srv, 'girato.bin');
    await filo.oltre('girato.bin', 2 * MB);
    f.res.destroy();
    await filo.diventa('girato.bin', 'completed', 120_000);
    expect(filo.impronta('girato.bin')).toBe(impronta(nuovo));
  } finally { await srv.close(); }
});
