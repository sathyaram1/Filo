// #4307 giro 3, rilievo 2: il collegamento scaduto si ritrova anche in una pagina che ne ha altri uguali tranne il numero
// del file, e non si prende mai quello di un altro file.
import { readFileSync } from 'node:fs';
import { test, expect } from '../../fixtures/electron.mjs';
import { MB, corpoACaso, impronta, serverCheCade } from '../../helpers/serverCheCade.mjs';

test('r2 due file con lo stesso indirizzo e un numero diverso: scaduta la firma, arriva da solo quello cliccato', async ({ app, shell }) => {
  test.setTimeout(120_000);
  const corpi = { 1: corpoACaso(4), 2: corpoACaso(4) };
  let firma = 'k1';
  const dammi = (q, res) => {
    const u = new URL(q.url, 'http://x');
    if (u.searchParams.get('firma') !== firma) { res.writeHead(403); res.end(); return true; }
    const id = u.searchParams.get('id');
    const c = corpi[id];
    const m = /^bytes=(\d+)-$/.exec(q.headers.range || '');
    const da = m && (!q.headers['if-range'] || q.headers['if-range'] === `"${id}"`) ? Number(m[1]) : 0;
    res.writeHead(da ? 206 : 200, {
      'Content-Type': 'application/octet-stream', 'Content-Disposition': `attachment; filename="fattura-${id}.bin"`, ETag: `"${id}"`, 'Accept-Ranges': 'bytes',
      'Content-Length': c.length - da, ...(da ? { 'Content-Range': `bytes ${da}-${c.length - 1}/${c.length}` } : {}),
    });
    let i = da;
    const t = setInterval(() => {
      if (res.destroyed || i >= c.length) { clearInterval(t); if (!res.destroyed) res.end(); return; }
      res.write(c.subarray(i, i += 24 * 1024));
    }, 20);
    return true;
  };
  const srv = await serverCheCade({ 'dammi.bin': { corpo: corpi[1], rispondi: dammi } },
    { pagina: () => [2, 1].map((n) => `<p><a id="f${n}" href="/dammi.bin?id=${n}&firma=${firma}">Scarica</a></p>`).join('') });
  const riga = async () => (((await shell.evaluate(() => window.filoShell.downloads.list())) || {}).items || []).find((r) => r.url.startsWith(srv.base)) || {};
  try {
    await shell.evaluate((u) => window.filoShell.tabs.open(u), `${srv.base}/`);
    let page = null;
    await expect.poll(() => Boolean(page = app.windows().find((w) => w.url() === `${srv.base}/`))).toBe(true);
    await page.locator('#f1').click();
    await expect.poll(async () => (await riga()).receivedBytes || 0, { timeout: 30_000 }).toBeGreaterThan(MB);
    firma = 'k2';
    srv.singhiozza();
    await expect.poll(async () => (await riga()).state, { timeout: 60_000 }).toBe('completed');
    expect(impronta(readFileSync((await riga()).savePath))).toBe(impronta(corpi[1]));
  } finally {
    await shell.evaluate((i) => i && window.filoShell.downloads.remove(i), (await riga()).id);
    await srv.close();
  }
});
