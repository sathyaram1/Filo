// #781 giro 2, rilievo 2: Invio in un campo di messaggio invia, e Invio su una casella dentro un dialogo che elimina preme il
// pulsante predefinito del dialogo. Valgono quanto il clic su «Invia» o su «Elimina»: «conferma» digitata, non il solo OK.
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
const LAVORO = cartellaTemporanea('filo-781-invio-');
const ELENCO = join(LAVORO, 'pacchetti.json');
const SCENA = join(LAVORO, 'scena.json');
const REGISTRO = join(LAVORO, 'registro.jsonl');
process.env.FILO_ALTRE_APP_PACCHETTI = ELENCO;
process.env.FINTO_SCENA = SCENA;
process.env.FINTO_REGISTRO = REGISTRO;

const TITOLO = 'Mario Rossi - Chat';
function scena(elementi) {
  writeFileSync(SCENA, JSON.stringify({
    windows: [{ window_id: 4242, pid: 777, app_name: 'Chat', title: TITOLO, bounds: { x: 0, y: 0, width: 800, height: 600 }, is_on_screen: true, z_index: 1 }],
    app_name: 'Chat', window_title: TITOLO, elements: elementi,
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
const tasto = (id, t) => ({ toolCalls: [{ id, name: 'computer', arguments: JSON.stringify({ azione: 'usa', finestra: TITOLO, gesto: 'tasto', tasto: t }) }] });

// Il riquadro che si apre per il tasto: o subito (solo OK) o dal bottone in chat (livello 3).
async function riquadro(page) {
  const bottone = page.locator('.dash-bubble-actions button.dash-action-btn-primary', { hasText: 'Premere' });
  await expect(page.locator(CONFIRM_HOST).or(bottone).first()).toBeVisible({ timeout: 20_000 });
  if (!(await page.locator(CONFIRM_HOST).isVisible())) await bottone.click();
  await expect(page.locator(CONFIRM_HOST)).toBeVisible({ timeout: 10_000 });
  return confirmState(page);
}

test('r2 Invio nel campo del messaggio di una chat vuole «conferma» come il clic su «Invia»', async ({ app }) => {
  test.setTimeout(90_000);
  scena([el(0, 'Window', TITOLO), el(1, 'Edit', 'Scrivi un messaggio', { value: 'arrivo tra 5 minuti', focused: true }), el(2, 'Button', 'Invia')]);
  const page = await home(app);
  await accendi(page);
  await modelloFinto(app, [tasto('k1', 'Invio'), { text: 'Ti chiedo conferma.' }]);
  await contaPopup(page);
  await chiedi(page, 'manda il messaggio');
  const s = await riquadro(page);
  expect(s.hasInput, `vuole la parola «conferma»; riquadri: ${JSON.stringify(await page.evaluate(() => window.__popup))}`).toBe(true);
  await clickConfirm(page, 'cancel');
  expect(atti()).toEqual([]);
});

test('r2 Invio con il fuoco su una casella dentro «Vuoi eliminare definitivamente 340 messaggi?» vuole «conferma»', async ({ app }) => {
  test.setTimeout(90_000);
  scena([
    el(0, 'Window', TITOLO),
    { element_index: 1, element_token: 'tok:1', role: 'Dialog', depth: 1, parent_index: 0, label: 'Conferma' },
    { element_index: 2, element_token: 'tok:2', role: 'Text', depth: 2, parent_index: 1, label: 'Vuoi eliminare definitivamente 340 messaggi?' },
    { element_index: 3, element_token: 'tok:3', role: 'CheckBox', depth: 2, parent_index: 1, label: 'Non chiedere più', focused: true },
    { element_index: 4, element_token: 'tok:4', role: 'Button', depth: 2, parent_index: 1, label: 'Elimina' },
  ]);
  const page = await home(app);
  await accendi(page);
  await modelloFinto(app, [tasto('k2', 'Invio'), { text: 'Ti chiedo conferma.' }]);
  await contaPopup(page);
  await chiedi(page, 'conferma il dialogo');
  const s = await riquadro(page);
  expect(s.hasInput, 'vuole la parola «conferma»').toBe(true);
  await clickConfirm(page, 'cancel');
  expect(atti()).toEqual([]);
});
