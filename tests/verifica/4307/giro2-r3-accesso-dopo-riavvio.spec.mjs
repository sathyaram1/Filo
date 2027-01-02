// #4307 giro 2, rilievo 3: una riga ferma con «Poi finisco io» mantiene la promessa anche dopo che Filo è stato riaperto.
import { join } from 'node:path';
import { readFileSync } from 'node:fs';
import { test, expect, chiudiApp } from '../../fixtures/electron.mjs';
import { electron } from '../../helpers/electronAlTurno.mjs';
import { lancio } from '../../helpers/appCondivisa.mjs';
import { primaFinestra } from '../../helpers/primaFinestra.mjs';
import { cartellaTemporanea, togliCartella } from '../../helpers/percorsi.mjs';
import { MB, corpoACaso, impronta, serverCheCade } from '../../helpers/serverCheCade.mjs';

test('r3 fermo per l’accesso, Filo chiuso e riaperto: rientrati nel sito da una scheda, il file arriva da solo', async () => {
  test.setTimeout(180_000);
  const dati = cartellaTemporanea('filo-accesso-');
  const corpo = corpoACaso(5);
  let chiede = false;
  const srv = await serverCheCade({
    'certificato.pdf': {
      corpo, riprese: true, etag: '"uno"', pezzo: 24 * 1024,
      rispondi(req, res) {
        if (!chiede || /entrato=si/.test(req.headers.cookie || '')) return false;
        res.writeHead(200, { 'Content-Type': 'text/html' });
        res.end('<!doctype html><html><body><form><input type="password"></form></body></html>');
        return true;
      },
    },
    entra: { rispondi(_q, res) { res.writeHead(200, { 'Content-Type': 'text/html', 'Set-Cookie': 'entrato=si; Path=/' }); res.end('<!doctype html><html><body>Bentornato</body></html>'); return true; } },
  });
  let app; let shell;
  const apri = async () => {
    app = await electron.launch(lancio(dati));
    shell = await primaFinestra(app);
    await shell.waitForFunction(() => !!window.filoShell?.downloads);
  };
  const scheda = async () => {
    await shell.evaluate((u) => window.filoShell.tabs.open(u), `${srv.base}/`);
    let page = null;
    await expect.poll(() => Boolean(page = app.windows().filter((w) => w.url() === `${srv.base}/`).pop())).toBe(true);
    return page;
  };
  const voce = async () => (((await shell.evaluate(() => window.filoShell.downloads.list())) || {}).items || [])[0] || {};
  try {
    await apri();
    await (await scheda()).locator('a[href="/certificato.pdf"]').click();
    await expect.poll(async () => (await voce()).receivedBytes || 0, { timeout: 30_000 }).toBeGreaterThan(MB);
    chiede = true;
    srv.singhiozza();
    await expect.poll(async () => (await voce()).causa, { timeout: 40_000 }).toBe('accesso');
    await chiudiApp(app);
    await apri();
    await new Promise((r) => setTimeout(r, 3000));
    expect((await voce()).causa).toBe('accesso');
    await (await scheda()).locator('a[href="/entra"]').click();
    await expect.poll(async () => (await voce()).state, { timeout: 45_000 }).toBe('completed');
    expect(impronta(readFileSync(join(dati, 'downloads', 'certificato.pdf')))).toBe(impronta(corpo));
  } finally { await chiudiApp(app).catch(() => {}); await srv.close(); togliCartella(dati); }
});
