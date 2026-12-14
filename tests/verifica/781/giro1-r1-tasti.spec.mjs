// Verifica #781 giro 1: un tasto premuto senza nominare il controllo arriva a quello che ha il fuoco, ma il livello si
// calcola sulla finestra: Invio su «Eliminare definitivamente…?» o lettere in un campo password chiedono solo l'OK.
import { test, expect } from '../../fixtures/electron.mjs';
import { createServer } from 'node:http';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import * as zlib from 'node:zlib';
import { cartellaTemporanea, togliCartella } from '../../helpers/percorsi.mjs';
import { home, modelloFinto, chiamateAlModello, chiedi } from '../../helpers/chatFinta.mjs';
import { CONFIRM_HOST, confirmState } from '../../helpers/confirm.mjs';

test.skip(process.platform === 'win32', 'il driver finto è uno script sh');

const FINTO = resolve('tests/fixtures/cua-driver-finto.mjs');
const LAVORO = cartellaTemporanea('filo-verifica-781-');
const ELENCO = join(LAVORO, 'pacchetti.json');
const SCENA = join(LAVORO, 'scena.json');
const REGISTRO = join(LAVORO, 'registro.jsonl');
process.env.FILO_ALTRE_APP_PACCHETTI = ELENCO;
process.env.FINTO_SCENA = SCENA;
process.env.FINTO_REGISTRO = REGISTRO;

const TITOLO = 'Posta in arrivo - Posta';
function scena(elementi) {
  writeFileSync(SCENA, JSON.stringify({
    windows: [{ window_id: 5151, pid: 888, app_name: 'Posta', title: TITOLO, bounds: { x: 0, y: 0, width: 800, height: 600 }, is_on_screen: true, z_index: 1 }],
    app_name: 'Posta', window_title: TITOLO, elements: elementi,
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
function atti() {
  if (!existsSync(REGISTRO)) return [];
  return readFileSync(REGISTRO, 'utf8').split('\n').filter(Boolean).map((r) => JSON.parse(r)).filter((v) => GESTI.has(v.chiamata));
}
async function accendi(page) {
  await page.evaluate(() => chrome.runtime.sendMessage({ type: window.SN_MSG.MSG.UPDATE_SETTINGS, settings: { altreApp: { enabled: true } } }));
  await expect.poll(async () => (await page.evaluate(() => chrome.runtime.sendMessage({ type: window.SN_MSG.MSG.ALTRE_APP_STATO }))).stato.fase,
    { timeout: 20_000 }).toBe('pronto');
}
async function contaPopup(page) {
  await page.evaluate(() => {
    window.__popup = [];
    const U = window.SN_CONFIRM_UI;
    const ok = U.confirm;
    const digita = U.confirmTyped;
    U.confirm = (o) => { window.__popup.push('ok'); return ok(o); };
    U.confirmTyped = (o) => { window.__popup.push('conferma'); return digita(o); };
  });
}
const usa = (id, args) => ({ toolCalls: [{ id, name: 'computer', arguments: JSON.stringify({ azione: 'usa', finestra: TITOLO, ...args }) }] });

// Aspetta che l'azione sia arrivata a un esito: un popup, il bottone in chat di un livello 3, o una risposta al modello.
async function arrivata(app, page, id) {
  const bottone = page.locator('.dash-bubble-actions button.dash-action-btn-primary');
  await expect.poll(async () => {
    if ((await page.evaluate(() => window.__popup.length)) > 0) return true;
    if (await bottone.count()) return true;
    for (const giro of await chiamateAlModello(app)) if (giro.find((x) => x.role === 'tool' && x.tool_call_id === id)) return true;
    return false;
  }, { timeout: 20_000 }).toBe(true);
}

test('r1 Invio in una finestra che chiede di eliminare definitivamente: non basta l\'OK', async ({ app }) => {
  test.setTimeout(90_000);
  scena([
    el(0, 'Window', TITOLO),
    { element_index: 1, element_token: 'tok:1', role: 'Dialog', depth: 1, parent_index: 0, label: 'Vuoi eliminare definitivamente 340 messaggi?' },
    { element_index: 2, element_token: 'tok:2', role: 'Button', depth: 2, parent_index: 1, label: 'OK', focused: true },
    { element_index: 3, element_token: 'tok:3', role: 'Button', depth: 2, parent_index: 1, label: 'Annulla' },
  ]);
  const page = await home(app);
  await accendi(page);
  await modelloFinto(app, [usa('k1', { gesto: 'tasto', tasto: 'Invio' }), { text: 'Ti chiedo.' }]);
  await contaPopup(page);
  await chiedi(page, 'conferma il dialogo nella posta');
  await arrivata(app, page, 'k1');
  // Un clic su quell'«OK» vorrebbe «conferma» digitata: premere Invio sullo stesso «OK» non può chiedere meno.
  expect(await page.evaluate(() => window.__popup), 'Invio sull\'OK di un\'eliminazione definitiva aperto col solo OK').not.toContain('ok');
  if (await page.locator(CONFIRM_HOST).isVisible()) expect((await confirmState(page)).hasInput).toBe(true);
  expect(atti()).toEqual([]);
});

test('r1 lettere premute mentre il fuoco è in un campo password: non partono, nemmeno con l\'OK', async ({ app }) => {
  test.setTimeout(90_000);
  scena([
    el(0, 'Window', TITOLO),
    el(1, 'Edit', 'Password', { value: '', automation_id: 'PasswordBox', focused: true }),
    el(2, 'Button', 'Entra'),
  ]);
  const page = await home(app);
  await accendi(page);
  await modelloFinto(app, [usa('k2', { gesto: 'tasto', tasto: 'a' }), { text: 'Ti chiedo.' }]);
  await contaPopup(page);
  await chiedi(page, 'premi a nella posta');
  await arrivata(app, page, 'k2');
  // Il pavimento delle password vale per qualunque gesto: un tasto che finisce in quel campo non si sblocca con un OK.
  expect(await page.evaluate(() => window.__popup), 'tasto nel campo password aperto col solo OK').toEqual([]);
  expect(await page.locator('.dash-bubble-actions button.dash-action-btn-primary').count(), 'nessuna conferma lo sblocca').toBe(0);
  expect(atti()).toEqual([]);
});
