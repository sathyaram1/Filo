// Più download insieme e la rete che cade: uno, non sempre lo stesso, non riceve mai il segnale della caduta.
import { test, expect } from './filo.mjs';
import { corpoACaso, serverCheCade, MB } from '../../helpers/serverCheCade.mjs';

test('r2 rete giù con sei download: entro venti secondi ogni riga dice che aspetta, nessuna resta «In corso»', async ({ filo }) => {
  test.setTimeout(300_000);
  // Succede a più di metà dei giri: quattro giri bastano a vederlo.
  for (let giro = 0; giro < 4; giro++) {
    const nomi = [1, 2, 3, 4, 5, 6].map((n) => `g${giro}-${n}.bin`);
    const srv = await serverCheCade(Object.fromEntries(nomi.map((n) => [n, { corpo: corpoACaso(20), riprese: true, etag: `"${n}"`, pezzo: 8 * 1024 }])));
    try {
      for (const n of nomi) await filo.clicca(srv, n);
      for (const n of nomi) await filo.oltre(n, MB / 4);
      srv.cadi();
      await expect.poll(async () => (await filo.elenco()).filter((r) => r.state !== 'waiting').map((r) => `${r.filename} ${r.state}`), { timeout: 20_000 }).toEqual([]);
    } finally {
      for (const r of await filo.elenco()) await filo.shell.evaluate((i) => window.filoShell.downloads.remove(i), r.id);
      await srv.close();
    }
  }
});
