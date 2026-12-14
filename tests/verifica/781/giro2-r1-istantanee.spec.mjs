// #781 giro 2, rilievo 1: col componente vero ogni lettura della finestra rinnova i gettoni dei controlli (istantanea nuova,
// la vecchia rifiutata). Il driver finto di qui fa lo stesso: dopo l'OK il clic deve arrivare, col gettone della lettura fresca.
import { test, expect } from '../../fixtures/electron.mjs';
import { createServer } from 'node:http';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import * as zlib from 'node:zlib';
import { cartellaTemporanea, togliCartella } from '../../helpers/percorsi.mjs';
import { home, modelloFinto, chiamateAlModello, chiedi } from '../../helpers/chatFinta.mjs';
import { CONFIRM_HOST, clickConfirm, scrollConfirmToEnd } from '../../helpers/confirm.mjs';

test.skip(process.platform === 'win32', 'il driver finto è uno script sh');

const FINTO = resolve('tests/verifica/781/driver-istantanee.mjs');
const LAVORO = cartellaTemporanea('filo-781-istantanee-');
const ELENCO = join(LAVORO, 'pacchetti.json');
const SCENA = join(LAVORO, 'scena.json');
const REGISTRO = join(LAVORO, 'registro.jsonl');
process.env.FILO_ALTRE_APP_PACCHETTI = ELENCO;
process.env.FINTO_SCENA = SCENA;
process.env.FINTO_REGISTRO = REGISTRO;

const TITOLO = 'Appunti - Blocco note';
const el = (i, role, label, extra = {}) => ({ element_index: i, role, depth: i ? 1 : 0, ...(i ? { parent_index: 0 } : {}), label, ...extra });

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
let server;

test.beforeAll(async () => {
  server = createServer((req, res) => { res.writeHead(200, { 'Content-Length': FILE.length }); res.end(FILE); });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  writeFileSync(ELENCO, JSON.stringify({
    VERSIONE: '0.0.1-prova',
    BASE: `http://127.0.0.1:${server.address().port}/`,
    PACCHETTI: { [`${process.platform}-${process.arch}`]: { file: 'finto.tar.gz', sha256: createHash('sha256').update(FILE).digest('hex'), byte: FILE.length, formato: 'tar.gz', eseguibile: 'cua-driver' } },
  }));
  writeFileSync(SCENA, JSON.stringify({
    windows: [{ window_id: 4242, pid: 777, app_name: 'Blocco note', title: TITOLO, bounds: { x: 0, y: 0, width: 800, height: 600 }, is_on_screen: true, z_index: 1 }],
    app_name: 'Blocco note', window_title: TITOLO,
    elements: [el(0, 'Window', TITOLO), el(1, 'Button', 'Grassetto'), el(2, 'Edit', 'Testo', { value: '' })],
  }));
  rmSync(REGISTRO, { force: true });
});
test.afterAll(async () => {
  await new Promise((r) => { server.closeAllConnections?.(); server.close(r); });
  togliCartella(LAVORO);
});

const voci = () => (existsSync(REGISTRO) ? readFileSync(REGISTRO, 'utf8').split('\n').filter(Boolean).map((r) => JSON.parse(r)) : []);

test('r1 con gettoni che cambiano a ogni lettura, dopo l\'OK il clic su «Grassetto» arriva al driver', async ({ app }) => {
  test.setTimeout(90_000);
  const page = await home(app);
  await page.evaluate(() => chrome.runtime.sendMessage({ type: window.SN_MSG.MSG.UPDATE_SETTINGS, settings: { altreApp: { enabled: true } } }));
  await expect.poll(async () => (await page.evaluate(() => chrome.runtime.sendMessage({ type: window.SN_MSG.MSG.ALTRE_APP_STATO }))).stato.fase,
    { timeout: 20_000 }).toBe('pronto');
  await modelloFinto(app, [
    { toolCalls: [{ id: 'c1', name: 'computer', arguments: JSON.stringify({ azione: 'usa', finestra: TITOLO, gesto: 'clic', ruolo: 'pulsante', nome: 'Grassetto' }) }] },
    { text: 'Fatto.' },
  ]);
  await chiedi(page, 'metti in grassetto nel blocco note');
  await expect(page.locator(CONFIRM_HOST)).toBeVisible({ timeout: 20_000 });
  await scrollConfirmToEnd(page);
  await clickConfirm(page, 'ok');
  // Quello che il modello ha letto come esito del gesto: dice perché il clic non è partito.
  let esito = '';
  await expect.poll(async () => {
    for (const giro of await chiamateAlModello(app)) {
      const m = giro.find((x) => x.role === 'tool' && x.tool_call_id === 'c1');
      if (m) { esito = String(m.content); return true; }
    }
    return false;
  }, { timeout: 20_000 }).toBe(true);
  expect(voci().filter((v) => v.chiamata === 'click').length, `esito per il modello: ${esito}\nregistro: ${JSON.stringify(voci())}`).toBe(1);
  expect(voci().filter((v) => v.rifiutato)).toEqual([]);
});
