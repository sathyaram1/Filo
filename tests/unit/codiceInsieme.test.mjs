// I moduli del processo principale da un file solo (src/main/codiceInsieme.js): stesso comportamento di quando si
// caricano uno per uno, e un file cambiato o assente torna alla strada di sempre.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { cpSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { crc32 } from 'node:zlib';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cartellaTemporanea, togliCartella } from '../helpers/percorsi.mjs';

const RADICE = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const MODULO = join(RADICE, 'src', 'main', 'codiceInsieme.js');
const C = createRequire(import.meta.url)(MODULO);

function albero(file) {
  const radice = cartellaTemporanea('filo-insieme-');
  for (const c of ['src/main', 'src/shared', 'src/preload']) mkdirSync(join(radice, c), { recursive: true });
  for (const [rel, testo] of Object.entries(file)) {
    mkdirSync(dirname(join(radice, rel)), { recursive: true });
    writeFileSync(join(radice, rel), testo);
  }
  return radice;
}

// Un processo a parte: accendersi cambia come si caricano i moduli di chi lo chiama.
function gira(radice, codice, primaDi = '') {
  const programma = `
    const C = require(${JSON.stringify(MODULO)}); const path = require('node:path');
    const radice = ${JSON.stringify(radice)}; const dati = path.join(radice, 'dati');
    const app = { getPath: () => dati, isPackaged: false };
    ${primaDi}
    const acceso = C.accendi(app, { env: {}, radice });
    const chiedi = require('node:module').createRequire(path.join(radice, 'src', 'main', 'main.js'));
    console.log(JSON.stringify((() => { ${codice} })()));
    C.scrivi();`;
  return JSON.parse(execFileSync(process.execPath, ['-e', programma], { encoding: 'utf8' }).trim().split('\n').pop());
}
const componi = (radice) => C.perIlPacchetto({ radice, timbri: true, cartella: join(radice, 'dati', C.CARTELLA) });

test('i moduli arrivano dal file unito, si chiedono fra loro e restano gli stessi di prima', () => {
  const radice = albero({
    'src/main/a.js': "'use strict';\nconst b = require('./sotto/b');\nmodule.exports = { b, io: __filename, stretto: (function () { return this === undefined; })() };\n",
    'src/main/sotto/b.js': "exports.nome = 'b'; exports.condiviso = require('../../shared/c.js');",
    'src/shared/c.js': '// senza a capo in fondo\nmodule.exports = { n: 1 }; // fine',
  });
  try {
    assert.equal(componi(radice), 3);
    const r = gira(radice, `const a = chiedi('./a'); const c = chiedi('../shared/c');
      return { acceso, a, stesso: a.b.condiviso === c, daUnito: require('node:module')._cache[a.io].loaded, stato: C.stato() };`);
    assert.equal(r.acceso, true);
    assert.equal(r.a.io, join(radice, 'src', 'main', 'a.js'));
    assert.equal(r.a.stretto, true);
    assert.equal(r.a.b.nome, 'b');
    assert.equal(r.stesso, true);
    assert.deepEqual(r.stato, { moduli: 3, buona: false });
    assert.equal(readdirSync(join(radice, 'dati', C.CARTELLA)).filter((n) => n.endsWith('.bin')).length, 1);
    assert.equal(gira(radice, "chiedi('./a'); return C.stato();").buona, true, 'la seconda volta il codice è già compilato');
  } finally { togliCartella(radice); }
});

test('i caratteri fuori da Latin-1 arrivano uguali, e il file unito resta a un byte per carattere', () => {
  const testo = [
    "// ✓ un commento",
    "module.exports = { a: 'perché — «così» 😀', b: `€${1}…`, c: 'a\\—b', d: 'c\\\\—d',",
    "  e: /[—…]/.test('…'), f: /^[😀-😂]$/u.test('😁'), g: Function('return ' + (() => '→').toString())()() };",
  ].join('\n');
  const radice = albero({ 'src/main/a.js': testo, 'src/main/grezzo.js': 'module.exports = String.raw`a — b`;' });
  try {
    assert.equal(componi(radice), 1, 'chi ne ha in un String.raw resta fuori');
    assert.doesNotMatch(C.componi({ radice }).codice, /[^\x00-\xff]/);
    const r = gira(radice, "return { acceso, a: chiedi('./a'), grezzo: chiedi('./grezzo') };");
    assert.deepEqual(r, { acceso: true, a: { a: 'perché — «così» 😀', b: '€1…', c: 'a—b', d: 'c\\—d', e: true, f: true, g: '→' }, grezzo: 'a — b' });
  } finally { togliCartella(radice); }
});

test('un errore nomina il modulo vero e la sua riga', () => {
  const radice = albero({
    'src/main/a.js': '// uno\n// due\nmodule.exports = 1;\n',
    'src/main/cade.js': "'use strict';\n\nmodule.exports = () => {\n  throw new Error('caduto');\n};\n",
  });
  try {
    componi(radice);
    const stack = gira(radice, "try { chiedi('./cade')(); } catch (e) { return e.stack; }");
    assert.match(stack, /^Error: caduto\n/);
    assert.ok(stack.includes(`${join(radice, 'src', 'main', 'cade.js')}:4:`), stack);
    assert.ok(!stack.includes('moduli.js'), stack);
  } finally { togliCartella(radice); }
});

test('un file cambiato, uno che manca e uno rotto si caricano come sempre', () => {
  const radice = albero({
    'src/main/cambia.js': "module.exports = 'vecchio';",
    'src/main/rotto.js': 'module.exports = (;',
    'src/main/pigro.js': "module.exports = () => import('node:os');",
  });
  try {
    assert.equal(componi(radice), 1, 'il rotto e chi usa import() restano fuori');
    writeFileSync(join(radice, 'src/main/cambia.js'), "module.exports = 'nuovo, più lungo';");
    writeFileSync(join(radice, 'src/main/nato.js'), "module.exports = 'nato';");
    const r = gira(radice, `let rotto = ''; try { chiedi('./rotto'); } catch (e) { rotto = e.name; }
      let manca = ''; try { chiedi('./manca'); } catch (e) { manca = e.code; }
      return { cambia: chiedi('./cambia'), nato: chiedi('./nato'), rotto, manca, pigro: typeof chiedi('./pigro') };`);
    assert.deepEqual(r, { cambia: 'nuovo, più lungo', nato: 'nato', rotto: 'SyntaxError', manca: 'MODULE_NOT_FOUND', pigro: 'function' });
  } finally { togliCartella(radice); }
});

test('la copia compilata rovinata o di un altro codice non si usa', () => {
  const radice = albero({ 'src/main/a.js': "module.exports = 'uno';" });
  try {
    componi(radice);
    gira(radice, "return chiedi('./a');");
    const r = gira(radice, "return { a: chiedi('./a'), buona: C.stato().buona };", `
      const fs = require('node:fs'); const d = path.join(dati, C.CARTELLA); const f = path.join(d, fs.readdirSync(d).find((n) => n.endsWith('.bin')));
      const b = fs.readFileSync(f); b[b.length - 5] ^= 255; fs.writeFileSync(f, b);`);
    assert.deepEqual(r, { a: 'uno', buona: false });
    const stessaLunghezza = albero({ 'src/main/a.js': "module.exports = 'due';" });
    try {
      assert.notEqual(C.componi({ radice }).indice.impronta, C.componi({ radice: stessaLunghezza }).indice.impronta);
    } finally { togliCartella(stessaLunghezza); }
  } finally { togliCartella(radice); }
});

test('dai sorgenti, senza un file composto apposta, non cambia niente', () => {
  const radice = albero({ 'src/main/a.js': 'module.exports = 1;' });
  try { assert.deepEqual(gira(radice, "return { acceso, a: chiedi('./a') };"), { acceso: false, a: 1 }); } finally { togliCartella(radice); }
});

test('il codice vero di Filo ci sta tutto, e ogni modulo comincia alla riga dichiarata', () => {
  const { codice, indice } = C.componi();
  assert.doesNotMatch(codice, /[^\x00-\xff]/);
  const righe = codice.split('\n');
  for (const [rel, n] of indice.file) assert.ok(righe[n - 1].startsWith(`${JSON.stringify(rel)}:function(`), rel);
  for (const rel of ['src/main/window.js', 'src/main/services/loader.js', 'src/shared/pavimento.js']) assert.ok(indice.file.some((f) => f[0] === rel), rel);
  assert.deepEqual(C.componi().indice, indice, 'due composizioni uguali: il Mac universale impacchetta due copie');
});

test('la copia compilata che viaggia col pacchetto vale dal primo avvio; una che il motore rifiuta lascia il posto a quella scritta qui', () => {
  const radice = albero({ 'src/main/main.js': '', 'src/main/a.js': 'exports.v = () => 7;' });
  try {
    const pacchetto = join(radice, 'pacchetto');
    // Come nel pacchetto: il file unito e la copia compilata in una cartella, i dati dell'utente in un'altra.
    const nelPacchetto = 'app.isPackaged = true; app.getPath = () => path.join(radice, "utente");';
    const modulo = join(radice, 'C.js');
    writeFileSync(modulo, readFileSync(MODULO, 'utf8').replace("path.join(RADICE, 'generato', CARTELLA)", JSON.stringify(pacchetto)));
    const apri = () => JSON.parse(execFileSync(process.execPath, ['-e', `
      const C = require(${JSON.stringify(modulo)}); const path = require('node:path'); const radice = ${JSON.stringify(radice)};
      const app = {}; ${nelPacchetto}
      C.accendi(app, { env: {}, radice });
      const v = require('node:module').createRequire(path.join(radice, 'src', 'main', 'main.js'))('./a').v();
      console.log(JSON.stringify({ v, ...C.stato() }));
      C.scrivi();`], { encoding: 'utf8' }).trim());
    C.perIlPacchetto({ radice, cartella: pacchetto });
    const utente = join(radice, 'utente', C.CARTELLA);
    assert.deepEqual(apri(), { v: 7, moduli: 1, buona: false });
    const [nome] = readdirSync(utente);
    cpSync(join(utente, nome), join(pacchetto, nome));

    writeFileSync(join(utente, 'di-prima.bin'), 'x');
    rmSync(join(utente, nome));
    assert.equal(apri().buona, true, 'il primo avvio usa quella del pacchetto');
    assert.deepEqual(readdirSync(utente), [], 'e toglie quelle delle versioni di prima');

    const altroMotore = readFileSync(join(pacchetto, nome));
    altroMotore.writeUInt32LE(0, 12);
    altroMotore.writeUInt32LE(crc32(altroMotore.subarray(8)), 0);
    writeFileSync(join(pacchetto, nome), altroMotore);
    assert.deepEqual(apri(), { v: 7, moduli: 1, buona: false });
    assert.equal(apri().buona, true, 'dal secondo avvio vale quella scritta qui');
  } finally { togliCartella(radice); }
});
