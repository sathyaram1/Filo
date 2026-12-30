// Verifica #3492 giro 9, rilievo 1: un collegamento che oggi porta un altro audio (il giornale radio) non mostra il testo
// di quello di ieri, e si può trascrivere.
import { test, expect } from '../../fixtures/electron.mjs';
import { createServer } from 'node:http';
import { parlato } from '../../helpers/audioDiProva.mjs';
import { lettori, trascrizioneFinta, trascrivi, chiudi } from './lettore.mjs';

test('r1 lo stesso indirizzo con un audio nuovo non ha il testo di quello vecchio', async ({ app, shell, openTab }) => {
  await trascrizioneFinta(app);
  let corpo = parlato(40);
  const server = createServer((q, r) => {
    if (!q.url.endsWith('.wav')) { r.setHeader('content-type', 'text/html'); r.end('<a id="v" href="/gr_ultimo.wav">ultimo notiziario</a>'); return; }
    r.setHeader('content-type', 'audio/wav');
    r.setHeader('cache-control', 'no-cache');
    r.setHeader('etag', `"${corpo.length}"`);
    r.setHeader('accept-ranges', 'bytes');
    const m = /bytes=(\d+)-(\d*)/.exec(q.headers.range || '');
    const da = m ? Number(m[1]) : 0;
    const a = m && m[2] ? Number(m[2]) : corpo.length - 1;
    if (m) { r.statusCode = 206; r.setHeader('content-range', `bytes ${da}-${a}/${corpo.length}`); }
    r.end(corpo.subarray(da, a + 1));
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  const apriOggi = async (giorno) => {
    const pagina = await openTab(`http://127.0.0.1:${server.address().port}/?${giorno}`);
    await pagina.locator('#v').click();
    await expect.poll(() => lettori(app).length, { timeout: 20_000 }).toBe(1);
    return lettori(app)[0];
  };
  try {
    const ieri = await apriOggi('ieri');
    await trascrivi(ieri);
    await expect(ieri.locator('#scorre')).toContainText('tre metri e quaranta');
    await chiudi(app, shell);
    corpo = parlato(80, { seme: 9 });
    const oggi = await apriOggi('oggi');
    await expect(oggi.locator('#dati')).toContainText('1:20', { timeout: 20_000 });
    await expect(oggi.locator('[data-proposta="trascrivi"]')).toBeVisible({ timeout: 10_000 });
    await expect(oggi.locator('#scorre')).not.toContainText('tre metri e quaranta');
  } finally {
    server.close();
  }
});
