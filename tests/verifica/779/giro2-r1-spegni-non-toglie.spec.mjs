// Verifica #779 giro 2, rilievo 1: spenta l'impostazione, un componente che non si lascia togliere (file bloccato, come
// su Windows con un programma che lo tiene aperto) deve dirlo nella pagina, non sparire in silenzio.
// Il blocco si simula col file immutabile di Linux (chattr +i): dove non si può, la prova si salta.
import { test, expect } from '../../fixtures/electron.mjs';
import { createServer } from 'node:http';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import * as zlib from 'node:zlib';
import { cartellaTemporanea, togliCartella } from '../../helpers/percorsi.mjs';

test.skip(process.platform !== 'linux', 'il blocco del file si simula con chattr');

const FINTO = resolve('tests/fixtures/cua-driver-finto.mjs');
const LAVORO = cartellaTemporanea('filo-verifica-779-g2-');
const ELENCO = join(LAVORO, 'pacchetti.json');
process.env.FILO_ALTRE_APP_PACCHETTI = ELENCO;

function tarDi(voci) {
  const blocchi = [];
  for (const [nome, contenuto] of voci) {
    const dati = Buffer.from(contenuto);
    const h = Buffer.alloc(512);
    h.write(nome, 0); h.write('0000755', 100); h.write('0000000', 108); h.write('0000000', 116);
    h.write(dati.length.toString(8).padStart(11, '0'), 124); h.write('00000000000', 136); h.write('0', 156);
    h.write('ustar\u0000', 257, 'latin1'); h.write('00', 263); h.fill(32, 148, 156);
    let s = 0; for (const b of h) s += b;
    h.write(`${s.toString(8).padStart(6, '0')}\u0000 `, 148, 'latin1');
    blocchi.push(h, dati, Buffer.alloc((512 - (dati.length % 512)) % 512));
  }
  blocchi.push(Buffer.alloc(1024));
  return zlib.gzipSync(Buffer.concat(blocchi), { level: 0 });
}

const FILE = tarDi([['cua-driver', `#!/bin/sh\nexec "${process.execPath}" "${FINTO}" "$@"\n`]]);
const SHA = createHash('sha256').update(FILE).digest('hex');
let server;

test.beforeAll(async () => {
  server = createServer((req, res) => { res.writeHead(200, { 'Content-Length': FILE.length }); res.end(FILE); });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  writeFileSync(ELENCO, JSON.stringify({
    VERSIONE: '0.0.1-prova',
    BASE: `http://127.0.0.1:${server.address().port}/`,
    PACCHETTI: { [`${process.platform}-${process.arch}`]: { file: 'finto.tar.gz', sha256: SHA, byte: FILE.length, formato: 'tar.gz', eseguibile: 'cua-driver' } },
  }));
});
test.afterAll(async () => {
  await new Promise((r) => { server.closeAllConnections?.(); server.close(r); });
  togliCartella(LAVORO);
});

test('r1 spenta, il componente che non si toglie lo dice nella pagina invece di sparire', async ({ app, shell, openTab }) => {
  test.setTimeout(60_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const pref = await openTab('filo://preferences/preferences.html');
  await pref.locator('#altreAppEnabled').check();
  await expect(pref.locator('#altreAppFrase')).toHaveText('Il componente è installato e pronto.', { timeout: 25_000 });
  const dir = join(await app.evaluate(() => process.env.FILO_USER_DATA), 'componenti', 'cua-driver');
  const bloccato = join(dir, 'installato.json');
  try { execFileSync('chattr', ['+i', bloccato]); } catch (_) { test.skip(true, 'chattr non disponibile'); }
  try {
    await pref.locator('#altreAppEnabled').uncheck();
    // Il componente resta sul disco: chi ha spento deve leggerlo, con un modo di riprovare.
    await expect.poll(() => existsSync(bloccato), { timeout: 10_000 }).toBe(true);
    await expect(pref.locator('#altreAppStato')).toBeVisible({ timeout: 10_000 });
    await expect(pref.locator('#altreAppFrase')).toContainText('togliere');
    await expect(pref.locator('#altreAppRiprova')).toBeVisible();
  } finally {
    try { execFileSync('chattr', ['-i', bloccato]); } catch (_) {}
  }
});
