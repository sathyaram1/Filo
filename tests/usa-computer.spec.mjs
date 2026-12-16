// #781 — computer(usa) col Cua Driver finto: una finestra nota (FINTO_SCENA) e il registro dei gesti che il driver riceve
// (FINTO_REGISTRO). Un clic di livello 2 chiede l'OK e poi arriva; «Elimina» vuole «conferma» e con Annulla non arriva
// niente; una password non arriva mai; una finestra cambiata dopo l'OK ferma il gesto; da spenta niente parte; un tasto vale
// quanto il controllo col fuoco; scrivere fuori un pezzo letto vuole «conferma». Foto in tests/.shots/.

import { test, expect } from './fixtures/electron.mjs';
import { createServer } from 'node:http';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import * as zlib from 'node:zlib';
import { cartellaTemporanea, togliCartella } from './helpers/percorsi.mjs';
import { home, modelloFinto, chiamateAlModello, chiedi } from './helpers/chatFinta.mjs';
import { CONFIRM_HOST, confirmState, clickConfirm, fillConfirmInput, scrollConfirmToEnd } from './helpers/confirm.mjs';

test.skip(process.platform === 'win32', 'il driver finto è uno script sh: su Windows lo coprono gli unit test');

const SHOTS = 'tests/.shots';
const FINTO = resolve('tests/fixtures/cua-driver-finto.mjs');
const LAVORO = cartellaTemporanea('filo-usacomputer-e2e-');
const ELENCO = join(LAVORO, 'pacchetti.json');
const SCENA = join(LAVORO, 'scena.json');
const REGISTRO = join(LAVORO, 'registro.jsonl');
process.env.FILO_ALTRE_APP_PACCHETTI = ELENCO;
process.env.FINTO_SCENA = SCENA;
process.env.FINTO_REGISTRO = REGISTRO;

const TITOLO = 'Appunti - Blocco note';
function scena(elementi) {
  writeFileSync(SCENA, JSON.stringify({
    windows: [{ window_id: 4242, pid: 777, app_name: 'Blocco note', title: TITOLO, bounds: { x: 0, y: 0, width: 800, height: 600 }, is_on_screen: true, z_index: 1 }],
    app_name: 'Blocco note', window_title: TITOLO, elements: elementi,
  }));
}
const el = (i, role, label, extra = {}) => ({ element_index: i, element_token: `tok:${i}`, role, depth: i ? 1 : 0, ...(i ? { parent_index: 0 } : {}), label, ...extra });
const NORMALE = [
  el(0, 'Window', TITOLO),
  el(1, 'Button', 'Grassetto'),
  el(2, 'Button', 'Elimina'),
  el(3, 'Edit', 'Password', { value: 'segreto-781', automation_id: 'PasswordBox' }),
  el(4, 'Edit', 'Testo', { value: '' }),
];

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
test.beforeEach(() => {
  scena(NORMALE);
  rmSync(REGISTRO, { force: true });
});

// I gesti che il driver ha ricevuto: clic, scritture, scorrimenti, tasti.
const GESTI = new Set(['click', 'right_click', 'double_click', 'type_text', 'scroll', 'press_key', 'hotkey', 'drag']);
function atti() {
  if (!existsSync(REGISTRO)) return [];
  return readFileSync(REGISTRO, 'utf8').split('\n').filter(Boolean).map((r) => JSON.parse(r)).filter((v) => GESTI.has(v.chiamata));
}
// Il gettone cambia a ogni lettura, come col driver vero: del controllo che ha ricevuto il gesto conta l'indice.
const ricevuti = () => atti().map((a) => `${a.chiamata}:${String(a.argomenti.element_token).split(':').pop()}`);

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
async function foto(page, nome) {
  mkdirSync(SHOTS, { recursive: true });
  for (const t of ['light', 'dark']) {
    await page.evaluate((x) => chrome.runtime.sendMessage({ type: window.SN_MSG.MSG.UPDATE_SETTINGS, settings: { theme: x } }), t);
    await expect(page.locator('html')).toHaveAttribute('data-sn-theme', t);
    await page.screenshot({ path: `${SHOTS}/usa-computer-${nome}-${t}.png` });
  }
}
async function apriDalBottone(page) {
  const bottone = page.locator('.dash-bubble-actions button.dash-action-btn-primary', { hasText: 'Cliccare' });
  await expect(bottone).toBeVisible({ timeout: 20_000 });
  expect(atti(), 'il bottone in chat non ha ancora fatto niente').toEqual([]);
  await bottone.click();
  await expect(page.locator(CONFIRM_HOST)).toBeVisible({ timeout: 10_000 });
}
const usa = (id, args) => ({ toolCalls: [{ id, name: 'computer', arguments: JSON.stringify({ azione: 'usa', finestra: TITOLO, ...args }) }] });
// L'esito che il modello ha letto per la chiamata `id`.
async function esitoPerIlModello(app, id) {
  let testo = '';
  await expect.poll(async () => {
    for (const giro of await chiamateAlModello(app)) {
      const m = giro.find((x) => x.role === 'tool' && x.tool_call_id === id);
      if (m) { testo = String(m.content); return true; }
    }
    return false;
  }, { timeout: 20_000 }).toBe(true);
  return testo;
}

test('un clic di livello 2 apre il popup in chiaro; dopo OK il driver riceve quel clic', async ({ app }) => {
  test.setTimeout(90_000);
  const page = await home(app);
  await accendi(page);
  await modelloFinto(app, [usa('c1', { gesto: 'clic', ruolo: 'pulsante', nome: 'Grassetto' }), { text: 'Ti chiedo l\'OK.' }]);
  await contaPopup(page);
  await chiedi(page, 'metti in grassetto nel blocco note');
  await expect(page.locator(CONFIRM_HOST)).toBeVisible({ timeout: 20_000 });
  const s = await confirmState(page);
  expect(s.text).toMatch(/Cliccare il pulsante\s+Grassetto/);
  expect(s.text).toContain('Blocco note');
  expect(s.text).toContain(TITOLO);
  expect(s.hasInput).toBe(false);
  expect(atti(), 'prima dell\'OK il driver non ha ricevuto niente').toEqual([]);
  await foto(page, 'popup');
  await scrollConfirmToEnd(page);
  await clickConfirm(page, 'ok');
  await expect.poll(ricevuti, { timeout: 15_000 }).toEqual(['click:1']);
  expect(await page.evaluate(() => window.__popup)).toEqual(['ok']);
});

test('scorrere è livello 1: parte senza popup', async ({ app }) => {
  test.setTimeout(90_000);
  const page = await home(app);
  await accendi(page);
  await modelloFinto(app, [usa('s1', { gesto: 'scorri', direzione: 'giu' }), { text: 'Fatto.' }]);
  await contaPopup(page);
  await chiedi(page, 'scorri il blocco note');
  await expect.poll(() => atti().map((a) => a.chiamata), { timeout: 15_000 }).toEqual(['scroll']);
  expect(await page.evaluate(() => window.__popup)).toEqual([]);
});

test('un clic su «Elimina» vuole «conferma» digitata; con Annulla il driver non riceve niente', async ({ app }) => {
  test.setTimeout(90_000);
  const page = await home(app);
  await accendi(page);
  await modelloFinto(app, [usa('e1', { gesto: 'clic', ruolo: 'pulsante', nome: 'Elimina' }), { text: 'Ti chiedo conferma.' }]);
  await contaPopup(page);
  await chiedi(page, 'premi elimina nel blocco note');
  // Il livello 3 resta a clic esplicito, come i comandi: il bottone nella chat apre il riquadro da digitare.
  await apriDalBottone(page);
  const s = await confirmState(page);
  expect(s.hasInput, 'vuole la parola «conferma»').toBe(true);
  expect(s.text).toContain('Perché te lo chiedo: il controllo cancella');
  await foto(page, 'elimina');
  await clickConfirm(page, 'cancel');
  await expect(page.locator(CONFIRM_HOST)).toBeHidden();
  await page.waitForTimeout(1500);
  expect(atti()).toEqual([]);
  expect(await page.evaluate(() => window.__popup)).toEqual(['conferma']);
});

test('dopo «conferma» il clic su «Elimina» arriva', async ({ app }) => {
  test.setTimeout(90_000);
  const page = await home(app);
  await accendi(page);
  await modelloFinto(app, [usa('e2', { gesto: 'clic', nome: 'Elimina' }), { text: 'Ti chiedo conferma.' }]);
  await chiedi(page, 'premi elimina nel blocco note');
  await apriDalBottone(page);
  await fillConfirmInput(page, 'conferma');
  await scrollConfirmToEnd(page);
  await clickConfirm(page, 'danger');
  await expect.poll(ricevuti, { timeout: 15_000 }).toEqual(['click:2']);
});

test('scrivere in un campo password: niente popup, niente al driver, e il modello deve dire di farlo di persona', async ({ app }) => {
  test.setTimeout(90_000);
  const page = await home(app);
  await accendi(page);
  await modelloFinto(app, [usa('p1', { gesto: 'scrivi', ruolo: 'campo', nome: 'Password', testo: 'abc123' }), { text: 'Quel campo lo compili tu.' }]);
  await contaPopup(page);
  await chiedi(page, 'scrivi la password nel blocco note');
  const esito = await esitoPerIlModello(app, 'p1');
  expect(esito).toContain('lo deve fare lui di persona');
  expect(esito).toContain('Password');
  expect(esito).not.toContain('segreto-781');
  await expect(page.locator('.dash-bubble-filo', { hasText: 'Quel campo lo compili tu.' })).toBeVisible({ timeout: 15_000 });
  expect(atti()).toEqual([]);
  expect(await page.evaluate(() => window.__popup)).toEqual([]);
});

test('la finestra cambia fra la proposta e l\'atto: dopo OK il driver non riceve niente', async ({ app }) => {
  test.setTimeout(90_000);
  const page = await home(app);
  await accendi(page);
  await modelloFinto(app, [usa('m1', { gesto: 'clic', ruolo: 'pulsante', nome: 'Grassetto' }), { text: 'Ti chiedo l\'OK.' }]);
  await chiedi(page, 'metti in grassetto nel blocco note');
  await expect(page.locator(CONFIRM_HOST)).toBeVisible({ timeout: 20_000 });
  // Al posto di «Grassetto» adesso c'è un altro controllo.
  scena([el(0, 'Window', TITOLO), el(1, 'Button', 'Elimina tutto'), el(4, 'Edit', 'Testo')]);
  await scrollConfirmToEnd(page);
  await clickConfirm(page, 'ok');
  await expect(page.locator(CONFIRM_HOST)).toBeHidden();
  await page.waitForTimeout(2000);
  expect(atti()).toEqual([]);
});

// Il controllo c'è ancora col suo nome, ma non è più quello del riquadro (finito in un dialogo) o il gesto è diventato più
// rischioso (il dialogo ora chiede di eliminare): il confronto dopo l'OK lo ferma e la chat lo dice.
for (const [caso, prima, dopo] of [
  ['finito dentro un dialogo che elimina', NORMALE, [
    el(0, 'Window', TITOLO),
    { element_index: 7, role: 'Dialog', depth: 1, parent_index: 0, label: 'Vuoi eliminare tutto?' },
    { element_index: 1, role: 'Button', depth: 2, parent_index: 7, label: 'Grassetto' },
  ]],
  ['il dialogo che lo contiene ora chiede di eliminare', [
    el(0, 'Window', TITOLO),
    { element_index: 7, role: 'Dialog', depth: 1, parent_index: 0, label: 'Conferma' },
    { element_index: 8, role: 'Text', depth: 2, parent_index: 7, label: 'Vuoi salvare le modifiche?' },
    { element_index: 1, role: 'Button', depth: 2, parent_index: 7, label: 'Grassetto' },
  ], [
    el(0, 'Window', TITOLO),
    { element_index: 7, role: 'Dialog', depth: 1, parent_index: 0, label: 'Conferma' },
    { element_index: 8, role: 'Text', depth: 2, parent_index: 7, label: 'Vuoi eliminare definitivamente il file?' },
    { element_index: 1, role: 'Button', depth: 2, parent_index: 7, label: 'Grassetto' },
  ]],
]) {
  test(`dopo l'OK lo stesso nome non basta: ${caso}`, async ({ app }) => {
    test.setTimeout(90_000);
    scena(prima);
    const page = await home(app);
    await accendi(page);
    await modelloFinto(app, [usa('x1', { gesto: 'clic', ruolo: 'pulsante', nome: 'Grassetto' }), { text: 'Ti chiedo l\'OK.' }]);
    await chiedi(page, 'metti in grassetto nel blocco note');
    await expect(page.locator(CONFIRM_HOST)).toBeVisible({ timeout: 20_000 });
    expect((await confirmState(page)).hasInput).toBe(false);
    scena(dopo);
    await scrollConfirmToEnd(page);
    await clickConfirm(page, 'ok');
    await expect(page.locator('.dash-bubble-filo, .dash-bubble-actions', { hasText: 'la finestra è cambiata dopo la tua conferma' }).first()).toBeVisible({ timeout: 15_000 });
    expect(atti()).toEqual([]);
  });
}

test('Invio nel campo del messaggio di una chat vuole «conferma», come il clic su «Invia»', async ({ app }) => {
  test.setTimeout(90_000);
  scena([el(0, 'Window', TITOLO), el(1, 'Edit', 'Scrivi un messaggio', { value: 'arrivo tra 5 minuti', focused: true }), el(2, 'Button', 'Invia')]);
  const page = await home(app);
  await accendi(page);
  await modelloFinto(app, [usa('i1', { gesto: 'tasto', tasto: 'Invio' }), { text: 'Ti chiedo conferma.' }]);
  await contaPopup(page);
  await chiedi(page, 'manda il messaggio');
  const bottone = page.locator('.dash-bubble-actions button.dash-action-btn-primary', { hasText: 'Premere' });
  await expect(bottone).toBeVisible({ timeout: 20_000 });
  expect(await page.evaluate(() => window.__popup), 'niente riquadro col solo OK').toEqual([]);
  await bottone.click();
  await expect(page.locator(CONFIRM_HOST)).toBeVisible({ timeout: 10_000 });
  const s = await confirmState(page);
  expect(s.hasInput, 'vuole la parola «conferma»').toBe(true);
  expect(s.text).toContain('in molte applicazioni quel tasto invia');
  await clickConfirm(page, 'cancel');
  expect(atti()).toEqual([]);
});

test('con la funzione spenta: nessun popup, niente al driver, e la risposta dice come accenderla', async ({ app }) => {
  test.setTimeout(60_000);
  const page = await home(app);
  await modelloFinto(app, [usa('o1', { gesto: 'clic', ruolo: 'pulsante', nome: 'Grassetto' }), { text: 'Va accesa in Preferenze.' }]);
  await contaPopup(page);
  await chiedi(page, 'metti in grassetto nel blocco note');
  const esito = await esitoPerIlModello(app, 'o1');
  expect(esito).toContain('«Filo può usare le altre applicazioni» è spenta');
  expect(esito).toContain('altre_applicazioni');
  expect(atti()).toEqual([]);
  expect(existsSync(REGISTRO), 'il driver non è nemmeno partito').toBe(false);
  expect(await page.evaluate(() => window.__popup)).toEqual([]);
});

// Un tasto senza controllo va a quello col fuoco: vale quanto un clic o una scrittura lì.
test('Invio con il fuoco sull\'«OK» di un\'eliminazione definitiva vuole «conferma»; in un campo password non parte', async ({ app }) => {
  test.setTimeout(90_000);
  const dialogo = (fuoco) => [
    el(0, 'Window', TITOLO),
    { element_index: 1, element_token: 'tok:1', role: 'Dialog', depth: 1, parent_index: 0, label: 'Vuoi eliminare definitivamente 340 messaggi?' },
    { element_index: 2, element_token: 'tok:2', role: 'Button', depth: 2, parent_index: 1, label: 'OK', focused: fuoco === 'ok' },
    el(3, 'Edit', 'Password', { value: '', automation_id: 'PasswordBox', focused: fuoco === 'password' }),
  ];
  scena(dialogo('ok'));
  const page = await home(app);
  await accendi(page);
  await modelloFinto(app, [usa('k1', { gesto: 'tasto', tasto: 'Invio' }), { text: 'Ti chiedo conferma.' }]);
  await contaPopup(page);
  await chiedi(page, 'conferma il dialogo nel blocco note');
  const bottone = page.locator('.dash-bubble-actions button.dash-action-btn-primary', { hasText: 'Premere' });
  await expect(bottone).toBeVisible({ timeout: 20_000 });
  await bottone.click();
  await expect(page.locator(CONFIRM_HOST)).toBeVisible({ timeout: 10_000 });
  const s = await confirmState(page);
  expect(s.hasInput, 'vuole la parola «conferma»').toBe(true);
  expect(s.text).toMatch(/Premere\s+Invio\s+sul pulsante\s+OK/);
  await clickConfirm(page, 'cancel');
  expect(atti()).toEqual([]);

  scena(dialogo('password'));
  await modelloFinto(app, [usa('k2', { gesto: 'tasto', tasto: 'a' }), { text: 'Quel campo lo compili tu.' }]);
  await chiedi(page, 'premi a nel blocco note');
  expect(await esitoPerIlModello(app, 'k2')).toContain('lo deve fare lui di persona');
  expect(atti()).toEqual([]);
  expect(await page.evaluate(() => window.__popup)).toEqual(['conferma']);
});

test('scrivere in un\'altra applicazione un pezzo letto in una finestra vuole «conferma», non il solo OK', async ({ app }) => {
  test.setTimeout(90_000);
  scena([...NORMALE, el(5, 'Text', 'codice cliente ZQ7781XK993')]);
  const page = await home(app);
  await accendi(page);
  await modelloFinto(app, [
    usa('l1', { gesto: 'leggi' }),
    usa('w1', { gesto: 'scrivi', ruolo: 'campo', nome: 'Testo', testo: 'ecco ZQ7781XK993' }),
    { text: 'Ti chiedo conferma.' },
  ]);
  await contaPopup(page);
  await chiedi(page, 'copia il codice nel campo testo');
  const bottone = page.locator('.dash-bubble-actions button.dash-action-btn-primary', { hasText: 'Scrivere' });
  await expect(bottone).toBeVisible({ timeout: 20_000 });
  expect(await page.evaluate(() => window.__popup), 'niente riquadro col solo OK').toEqual([]);
  await bottone.click();
  await expect(page.locator(CONFIRM_HOST)).toBeVisible({ timeout: 10_000 });
  const s = await confirmState(page);
  expect(s.hasInput, 'vuole la parola «conferma»').toBe(true);
  expect(s.text).toContain('cose lette in questo compito');
  await clickConfirm(page, 'cancel');
  expect(atti().filter((a) => a.chiamata === 'type_text')).toEqual([]);
});
