// I messaggi divisi in parti (#2497): Node e le pagine filo:// hanno gli stessi, nessuna parte resta fuori dall'elenco, e
// una parte mancante o un messaggio scritto due volte si ferma col suo nome.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import Module, { createRequire } from 'node:module';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { ENTRATA, partiDeiMessaggi } from '../helpers/sorgenteMessaggi.mjs';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const leggi = (f) => readFileSync(join(ROOT, f), 'utf8');
const PARTI = partiDeiMessaggi();

const caricaModulo = Module._load;
Module._load = function (nome, ...resto) {
  return nome === 'electron' ? { protocol: {}, net: {} } : caricaModulo.call(this, nome, ...resto);
};
const { filoHandler } = require(join(ROOT, 'src/main/protocol.js'));
Module._load = caricaModulo;

// Una pagina: niente require, solo gli script che riceve.
function pagina(...testi) {
  const sb = vm.createContext({});
  for (const t of testi) vm.runInContext(t, sb);
  return sb;
}

test('una pagina che chiede messages.js riceve gli stessi messaggi di Node', async () => {
  const res = await filoHandler({ url: 'filo://shared/messages.js' });
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type'), /javascript/);
  const dellaPagina = pagina(await res.text()).SN_MSG;
  require(join(ROOT, ENTRATA));
  assert.ok(Object.keys(dellaPagina.MSG).length > 600);
  assert.deepEqual(JSON.parse(JSON.stringify(dellaPagina)), JSON.parse(JSON.stringify(globalThis.SN_MSG)));
});

test('ogni file di messages/ è fra le parti e si unisce da sé in una fusione', () => {
  const file = readdirSync(join(ROOT, 'src/shared/messages')).map((f) => `src/shared/messages/${f}`).sort();
  assert.deepEqual(file, PARTI.map((p) => p.file).sort());
  const attributi = execFileSync('git', ['check-attr', 'merge', '--', ...file], { cwd: ROOT, encoding: 'utf8' }).trim().split('\n');
  assert.deepEqual(attributi.filter((r) => !r.endsWith(': merge: elenchi')), []);
});

test('nessun messaggio è scritto due volte, né col nome né col valore', () => {
  // Dentro una parte il secondo nome uguale vince in silenzio: si vede solo nel sorgente.
  const righe = PARTI.flatMap(({ file }) => [...leggi(file).matchAll(/^ {4}([A-Z_0-9]+): '([^']+)'/gm)]);
  const doppi = (n) => righe.map((r) => r[n]).filter((x, i, tutti) => tutti.indexOf(x) !== i);
  assert.deepEqual([doppi(1), doppi(2)], [[], []]);
  assert.equal(righe.length, Object.keys(pagina(...PARTI.map((p) => leggi(p.file)), leggi(ENTRATA)).SN_MSG.MSG).length);
});

test('una parte mancante o un messaggio in due parti fermano il caricamento col loro nome', () => {
  const testi = PARTI.map((p) => leggi(p.file));
  PARTI.forEach(({ nome }, i) => {
    assert.throws(() => pagina(...testi.filter((_, j) => j !== i), leggi(ENTRATA)), new RegExp(`«${nome}»`));
  });
  const doppione = "globalThis.SN_MSG_PARTI.redteam.OPEN_URL = 'open_url';";
  assert.throws(() => pagina(...testi, doppione, leggi(ENTRATA)), /OPEN_URL.*messages\/redteam\.js/);
});
