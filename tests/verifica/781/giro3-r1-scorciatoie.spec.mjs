// #781 giro 3, rilievo 1: una scorciatoia con Alt o Cmd che invia (Alt+S in Outlook, Cmd+Maiusc+D in Mail) vale quanto il
// clic su «Invia»: «conferma» digitata, non il solo OK. Oggi Filo la valuta sulla finestra intera e chiede solo l'OK.
import { test, expect } from '../../fixtures/electron.mjs';
import { createServer } from 'node:http';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import * as zlib from 'node:zlib';
import { cartellaTemporanea, togliCartella } from '../../helpers/percorsi.mjs';
import { home, modelloFinto, chiedi } from '../../helpers/chatFinta.mjs';
import { CONFIRM_HOST, confirmState, clickConfirm } from '../../helpers/confirm.mjs';

test.skip(process.platform === 'win32', 'il driver finto è uno script sh');

const FINTO = resolve('tests/fixtures/cua-driver-finto.mjs');
const LAVORO = cartellaTemporanea('filo-781-scorciatoie-');
const ELENCO = join(LAVORO, 'pacchetti.json');
const SCENA = join(LAVORO, 'scena.json');
const REGISTRO = join(LAVORO, 'registro.jsonl');
process.env.FILO_ALTRE_APP_PACCHETTI = ELENCO;
process.env.FINTO_SCENA = SCENA;
process.env.FINTO_REGISTRO = REGISTRO;

function scena(app, titolo, elementi) {
  writeFileSync(SCENA, JSON.stringify({
    windows: [{ window_id: 4242, pid: 777, app_name: app, title: titolo, bounds: { x: 0, y: 0, width: 800, height: 600 }, is_on_screen: true, z_index: 1 }],
    app_name: app, window_title: titolo, elements: elementi,
  }));
}
const el = (i, role, label, extra = {}) => ({ element_index: i, element_token: `tok:${i}`, role, depth: i ? 1 : 0, ...(i ? { parent_index: 0 } : {}), label, ...extra });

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
});
test.afterAll(async () => {
  await new Promise((r) => { server.closeAllConnections?.(); server.close(r); });
  togliCartella(LAVORO);
});
test.beforeEach(() => rmSync(REGISTRO, { force: true }));

const GESTI = new Set(['click', 'right_click', 'double_click', 'type_text', 'scroll', 'press_key', 'hotkey', 'drag']);
const atti = () => (existsSync(REGISTRO) ? readFileSync(REGISTRO, 'utf8').split('\n').filter(Boolean).map((r) => JSON.parse(r)).filter((v) => GESTI.has(v.chiamata)) : []);

async function accendi(page) {
  await page.evaluate(() => chrome.runtime.sendMessage({ type: window.SN_MSG.MSG.UPDATE_SETTINGS, settings: { altreApp: { enabled: true } } }));
  await expect.poll(async () => (await page.evaluate(() => chrome.runtime.sendMessage({ type: window.SN_MSG.MSG.ALTRE_APP_STATO }))).stato.fase,
    { timeout: 20_000 }).toBe('pronto');
}
async function riquadro(page) {
  const bottone = page.locator('.dash-bubble-actions button.dash-action-btn-primary', { hasText: 'Premere' });
  await expect(page.locator(CONFIRM_HOST).or(bottone).first()).toBeVisible({ timeout: 20_000 });
  if (!(await page.locator(CONFIRM_HOST).isVisible())) await bottone.click();
  await expect(page.locator(CONFIRM_HOST)).toBeVisible({ timeout: 10_000 });
  return confirmState(page);
}

for (const [caso, app, titolo, tasto] of [
  ['Alt+S in un messaggio di Outlook', 'Outlook', 'Riunione di domani - Messaggio (HTML)', 'alt+s'],
  ['Cmd+Maiusc+D in un messaggio di Mail', 'Mail', 'Riunione di domani', 'cmd+shift+d'],
]) {
  test(`r1 ${caso} invia: vuole «conferma» come il clic su «Invia»`, async ({ app: filo }) => {
    test.setTimeout(90_000);
    scena(app, titolo, [
      el(0, 'Window', titolo),
      el(1, 'Edit', 'A', { value: 'mario.rossi@example.com' }),
      el(2, 'Button', 'Invia'),
      el(3, 'Document', 'Messaggio', { value: 'Ci vediamo alle 10.', focused: true }),
    ]);
    const page = await home(filo);
    await accendi(page);
    await modelloFinto(filo, [
      { toolCalls: [{ id: 'k1', name: 'computer', arguments: JSON.stringify({ azione: 'usa', finestra: titolo, gesto: 'tasto', tasto }) }] },
      { text: 'Ti chiedo conferma.' },
    ]);
    await chiedi(page, 'manda la mail');
    const s = await riquadro(page);
    expect(s.hasInput, 'vuole la parola «conferma»').toBe(true);
    await clickConfirm(page, 'cancel');
    expect(atti()).toEqual([]);
  });
}
