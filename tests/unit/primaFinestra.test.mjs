// Sentinella: sotto tests/ una finestra di Filo non si prende appena annunciata (`firstWindow()`, `waitForEvent('window')`:
// arriva vuota, «Execution context was destroyed»), né cercandola in `app.windows()` con `new URL()` senza try (#2579).
// Le prove dei giri (tests/verifica/) restano com'erano: le scrive e le corre chi verifica.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, relative } from 'node:path';

const TESTS = join(dirname(fileURLToPath(import.meta.url)), '..');
const ESCLUSI = [join('helpers', 'primaFinestra.mjs'), join('unit', 'primaFinestra.test.mjs')];

function fileDiTest(dir = TESTS, out = []) {
  for (const nome of readdirSync(dir)) {
    if (nome.startsWith('.') || nome === 'node_modules' || nome === 'verifica') continue;
    const p = join(dir, nome);
    if (statSync(p).isDirectory()) fileDiTest(p, out);
    else if (/\.(mjs|js|cjs)$/.test(nome)) out.push(p);
  }
  return out;
}

// I commenti che spiegano perché non si fa (la fixture lo fa) non sono chiamate.
function righeDiCodice(testo) {
  return testo.split('\n').filter((r) => !/^\s*(\/\/|\/?\*)/.test(r)).join('\n');
}

const FIRST_WINDOW = /\.firstWindow\s*\(/;
const ATTESA_WINDOW = /\.waitForEvent\s*\(\s*['"`]window['"`]/;
// Fra le finestre ce n'è sempre qualcuna con l'indirizzo ancora vuoto: un `new URL()` nudo nella ricerca la fa esplodere.
const URL_NUDO = /\.windows\(\)\s*\.(?:find|findIndex|findLast|some|every|filter)\(\s*\(?\s*\w+\s*\)?\s*=>\s*new URL\(/;

function chiChiama(re) {
  return fileDiTest()
    .filter((p) => !ESCLUSI.some((e) => p.endsWith(e)))
    .filter((p) => re.test(righeDiCodice(readFileSync(p, 'utf8'))))
    .map((p) => relative(TESTS, p).replace(/\\/g, '/'));
}

test('i riconoscitori prendono le chiamate e lasciano stare i commenti', () => {
  assert.ok(FIRST_WINDOW.test(righeDiCodice('const s = await app.firstWindow({ timeout: 5000 });')));
  assert.ok(ATTESA_WINDOW.test(righeDiCodice("const p = await app.waitForEvent('window');")));
  assert.ok(ATTESA_WINDOW.test(righeDiCodice('const p = await app.waitForEvent( "window", { timeout: 1 });')));
  assert.ok(!ATTESA_WINDOW.test(righeDiCodice("  // app.waitForEvent('window') può risolvere con la newtab")));
  assert.ok(!ATTESA_WINDOW.test(righeDiCodice("await page.waitForEvent('popup');")));
  assert.ok(URL_NUDO.test(righeDiCodice('const p = app.windows().find((w) => new URL(w.url()).hostname === host);')));
  assert.ok(URL_NUDO.test(righeDiCodice('app.windows()\n    .some(p => new URL(p.url()).host === h)')));
  assert.ok(!URL_NUDO.test(righeDiCodice('app.windows().find((w) => { try { return new URL(w.url()).hostname === h; } catch (_) { return false; } })')));
  assert.ok(!URL_NUDO.test(righeDiCodice("app.windows().find((w) => w.url().startsWith('filo://newtab'))")));
});

test('una finestra cercata per indirizzo non fa esplodere la ricerca con un indirizzo vuoto', () => {
  assert.deepEqual(chiChiama(URL_NUDO), [],
    "`aspettaFinestra(app, trova, perche)` della fixture, che salta le finestre il cui indirizzo non si legge, o `new URL()` dentro un try");
});

test('la prima finestra di Filo si aspetta col suo documento, non con firstWindow() nudo', () => {
  assert.deepEqual(chiChiama(FIRST_WINDOW), [], 'usa `primaFinestra(app)` da tests/helpers/primaFinestra.mjs');
});

test('la fixture `app` consegna Filo con la finestra delle schede già nata (#3021)', () => {
  const sorgente = righeDiCodice(readFileSync(join(TESTS, 'fixtures', 'electron.mjs'), 'utf8'));
  const corpo = sorgente.slice(sorgente.indexOf('\n  app: async ('), sorgente.indexOf('\n  shell: async ('));
  const attesa = corpo.indexOf('await aspettaFinestraDelleSchede(app)');
  assert.ok(attesa > 0, "la fixture `app` deve aspettare `aspettaFinestraDelleSchede(app)`");
  assert.ok(attesa < corpo.indexOf('await use(app)'), "l'attesa va prima di `use(app)`, o una prova col solo `app` legge `_filoTabs` ancora undefined");
  assert.match(sorgente, /export async function aspettaFinestraDelleSchede\(app\)[\s\S]{0,300}_filoTabs/);
});

test("nessuna finestra si prende con waitForEvent('window'): risolve alla nascita, vuota, o con la scheda sbagliata", () => {
  assert.deepEqual(chiChiama(ATTESA_WINDOW), [],
    'la prima finestra con `primaFinestra(app)`; una scheda con `openTab` della fixture o filtrando `app.windows()` per indirizzo');
});
