// I prompt di sistema divisi in parti (#3520): prompts.js le carica tutte, nessuna resta fuori, due parti non scrivono lo
// stesso prompt, e dove `require` non c'è (le pagine filo://) una parte dimenticata si ferma col suo nome.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { partiDeiPrompt, fileDeiPrompt } from '../helpers/sorgentePrompt.mjs';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const SHARED = join(ROOT, 'src', 'shared');
const leggi = (...p) => readFileSync(join(ROOT, ...p), 'utf8');

// Una pagina senza require: i file arrivano dagli <script>, in fila.
function paginaCon(file) {
  const sb = { console };
  sb.window = sb; sb.globalThis = sb; sb.self = sb;
  vm.createContext(sb);
  for (const f of ['politicaModelli.js', 'modelli.js', 'constants.js', ...file, 'contenutoEsterno.js']) {
    vm.runInContext(readFileSync(join(SHARED, f), 'utf8'), sb, { filename: f });
  }
  return sb;
}

test('#3520 — ogni file che si registra fra le parti dei prompt è nell\'elenco che prompts.js carica, col suo nome', () => {
  const parti = partiDeiPrompt();
  assert.ok(parti.length >= 5, `parti: ${parti.map((p) => p.nome).join(', ')}`);
  const registrate = readdirSync(SHARED).filter((f) => f.endsWith('.js') && f !== 'prompts.js'
    && readFileSync(join(SHARED, f), 'utf8').includes('SN_PROMPTS_PARTI'));
  assert.deepEqual([...registrate].sort(), parti.map((p) => p.file).sort(), 'una parte che prompts.js non carica sparisce in silenzio');
  const sb = paginaCon(parti.map((p) => p.file));
  assert.deepEqual(Object.keys(sb.SN_PROMPTS_PARTI).sort(), parti.map((p) => p.nome).sort());
});

test('#3520 — loader e pagine caricano ogni parte prima di prompts.js', () => {
  const pagine = [['src/main/services/loader.js', (f) => `'${f}'`],
    ['src/pages/options/options.html', (f) => `filo://shared/${f}"`], ['src/pages/manage/manage.html', (f) => `filo://shared/${f}"`]];
  for (const [dove, forma] of pagine) {
    const testo = leggi(dove);
    const entrata = testo.indexOf(forma('prompts.js'));
    assert.ok(entrata > 0, `${dove} non carica prompts.js`);
    for (const { file } of partiDeiPrompt()) {
      const at = testo.indexOf(forma(file));
      assert.ok(at > 0 && at < entrata, `${dove}: ${file} va caricato prima di prompts.js`);
    }
  }
});

test('#3520 — le parti caricate in fila senza require compongono gli stessi prompt di Node, e nessun prompt è scritto due volte', () => {
  const sb = paginaCon(fileDeiPrompt());
  const qui = sb.SN_CONST.PROMPTS;
  require(join(SHARED, 'constants.js'));
  const node = globalThis.SN_CONST.PROMPTS;
  assert.deepEqual(Object.keys(qui).sort(), Object.keys(node).sort());
  assert.ok(Object.keys(node).length > 50, `prompt: ${Object.keys(node).length}`);
  assert.equal(qui.helpStatic(), node.helpStatic());
  assert.equal(qui.helpSistema({}), node.helpSistema({}));
  assert.equal(qui.explain({ selection: 'gatto', sentence: 'il gatto dorme' }), node.explain({ selection: 'gatto', sentence: 'il gatto dorme' }));
  // Object.assign tiene l'ultimo: un doppione fra due parti cancellerebbe l'altro senza dirlo.
  const conta = new Map();
  for (const [nome, parte] of Object.entries(sb.SN_PROMPTS_PARTI)) {
    const deps = new Proxy({}, { get: () => new Proxy(() => '', { get: (t, k) => (k === Symbol.toPrimitive ? () => '' : '') }) });
    for (const chiave of Object.keys(parte(deps))) conta.set(chiave, [...(conta.get(chiave) || []), nome]);
  }
  assert.deepEqual([...conta].filter(([, dove]) => dove.length > 1), []);
  assert.deepEqual([...conta.keys()].sort(), Object.keys(node).sort());
});

test('#3520 — senza una parte la pagina si ferma con un errore che la nomina', () => {
  for (const { nome, file } of partiDeiPrompt()) {
    const sb = paginaCon(fileDeiPrompt().filter((f) => f !== file));
    assert.throws(() => sb.SN_CONST.PROMPTS, new RegExp(`«${nome}»`), file);
  }
});

test('#3520 — nessun file dei prompt supera le 1.000 righe', () => {
  for (const f of fileDeiPrompt()) {
    const righe = readFileSync(join(SHARED, f), 'utf8').split('\n').length;
    assert.ok(righe <= 1000, `${f}: ${righe} righe`);
  }
});
