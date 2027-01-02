// Un deposito che tiene il file già compresso e lo dà così a chiunque (Content-Encoding: gzip, qualunque cosa si chieda).
import { gzipSync } from 'node:zlib';
import { test, expect } from './filo.mjs';
import { impronta, serverCheCade } from '../../helpers/serverCheCade.mjs';

test('r5 file servito sempre compresso: dopo una caduta arriva lo stesso', async ({ filo }) => {
  test.setTimeout(150_000);
  const testo = Buffer.from(Array.from({ length: 400_000 }, (_, i) => `${i};${Math.random().toString(36)}\n`).join(''));
  const gz = gzipSync(testo);
  let giri = 0;
  const srv = await serverCheCade({
    'dati.csv': {
      rispondi(_req, res) {
        const primo = giri++ === 0;
        res.writeHead(200, { 'Content-Type': 'text/csv', 'Content-Disposition': 'attachment; filename="dati.csv"', 'Content-Encoding': 'gzip', 'Content-Length': gz.length, ETag: '"g"' });
        let i = 0;
        const t = setInterval(() => {
          if (res.destroyed) { clearInterval(t); return; }
          if (primo && i > 2_000_000) { clearInterval(t); srv.cadi(); setTimeout(() => srv.torna(), 5000); return; }
          if (i >= gz.length) { clearInterval(t); res.end(); return; }
          res.write(gz.subarray(i, i += 65536));
        }, 20);
        return true;
      },
    },
  });
  try {
    await filo.clicca(srv, 'dati.csv');
    await filo.diventa('dati.csv', 'completed', 120_000);
    expect(filo.impronta('dati.csv')).toBe(impronta(testo));
  } finally { await srv.close(); }
});
