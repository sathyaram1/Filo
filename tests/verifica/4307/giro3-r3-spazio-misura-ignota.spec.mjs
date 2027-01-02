// #4307 giro 3, rilievo 3: se il sito non dice quanto pesa il file, Filo non inventa quanto spazio manca.
import { test, expect } from '../../fixtures/electron.mjs';
import { MB, serverCheCade, corpoACaso } from '../../helpers/serverCheCade.mjs';

test('r3 disco pieno a metà di un file di peso ignoto: la riga non dice quanto manca né un totale', async ({ app, shell }) => {
  test.setTimeout(120_000);
  const corpo = corpoACaso(10);
  const srv = await serverCheCade({
    'muto.bin': {
      corpo,
      rispondi(_q, res) {
        res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Disposition': 'attachment' });
        let i = 0;
        const t = setInterval(() => {
          if (res.destroyed || i >= corpo.length) { clearInterval(t); if (!res.destroyed) res.end(); return; }
          res.write(corpo.subarray(i, i += 32 * 1024));
        }, 20);
        return true;
      },
    },
  });
  const riga = async () => (((await shell.evaluate(() => window.filoShell.downloads.list())) || {}).items || []).find((r) => r.url.startsWith(srv.base)) || {};
  try {
    await shell.evaluate((u) => window.filoShell.tabs.open(u), `${srv.base}/`);
    let page = null;
    await expect.poll(() => Boolean(page = app.windows().find((w) => w.url() === `${srv.base}/`))).toBe(true);
    // Il disco si riempie davvero: Chromium lo dice chiudendo il file, e da qui si simula con la sua stessa voce.
    await app.evaluate(({ session }) => {
      session.defaultSession.on('will-download', (_e, item) => {
        const conta = setInterval(() => {
          if (item.getReceivedBytes() < 3 * 1024 * 1024) return;
          clearInterval(conta);
          const fs = process.getBuiltinModule('node:fs');
          fs.promises.statfs = async () => ({ bavail: 0, bsize: 4096 });
          item.emit('done', {}, 'interrupted');
        }, 20);
      });
    });
    await page.locator('a[href="/muto.bin"]').click();
    await expect.poll(async () => (await riga()).causa, { timeout: 40_000 }).toBe('spazio');
    const r = await riga();
    expect(r.manca || 0).toBe(0);
    expect(r.totalBytes).toBe(0);
    expect(MB).toBeGreaterThan(0);
  } finally {
    await shell.evaluate((i) => i && window.filoShell.downloads.remove(i), (await riga()).id);
    await srv.close();
  }
});
