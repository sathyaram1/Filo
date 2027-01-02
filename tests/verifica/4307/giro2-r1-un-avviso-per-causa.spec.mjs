// #4307 giro 2, rilievo 1: un solo rientro nel sito da fare è una notizia sola, non un avviso per ogni file fermo.
import { test, expect } from '../../fixtures/electron.mjs';
import { MB, corpoACaso, serverCheCade } from '../../helpers/serverCheCade.mjs';

test('r1 quattro download dello stesso sito con l’accesso scaduto fanno un avviso solo', async ({ app, shell }) => {
  test.setTimeout(120_000);
  const nomi = ['uno.pdf', 'due.pdf', 'tre.pdf', 'quattro.pdf'];
  const file = Object.fromEntries(nomi.map((n) => [n, { corpo: corpoACaso(5), riprese: true, etag: '"e"', pezzo: 12 * 1024 }]));
  const srv = await serverCheCade(file);
  const voci = async () => ((await shell.evaluate(() => window.filoShell.downloads.list())) || {}).items.filter((r) => r.url.startsWith(srv.base));
  try {
    for (const n of nomi) {
      await shell.evaluate((u) => window.filoShell.tabs.open(u), `${srv.base}/?${n}`);
      let page = null;
      await expect.poll(() => Boolean(page = app.windows().find((w) => w.url() === `${srv.base}/?${n}`))).toBe(true);
      await page.locator(`a[href="/${n}"]`).click();
    }
    await expect.poll(async () => (await voci()).filter((r) => r.receivedBytes > MB / 4).length, { timeout: 30_000 }).toBe(4);
    for (const n of nomi) {
      file[n].rispondi = (_q, res) => {
        res.writeHead(200, { 'Content-Type': 'text/html' });
        res.end('<!doctype html><html><body><form><input type="password"></form></body></html>');
        return true;
      };
    }
    srv.singhiozza();
    await expect.poll(async () => (await voci()).filter((r) => r.causa === 'accesso').length, { timeout: 40_000 }).toBe(4);
    await new Promise((r) => setTimeout(r, 2000));
    const avvisi = await shell.evaluate(() => [...document.querySelectorAll('.shell-notif-msg')].map((e) => e.textContent).filter((t) => /account/.test(t)));
    expect(avvisi).toHaveLength(1);
  } finally {
    for (const r of await voci()) await shell.evaluate((i) => window.filoShell.downloads.remove(i), r.id);
    await srv.close();
  }
});
