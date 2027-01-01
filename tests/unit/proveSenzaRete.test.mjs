// Una prova unit non raggiunge la produzione, qualunque codice stia provando (#4027): le prove di #1742 corse sul codice
// vecchio avevano creato feedback finti. Il file di prova si lancia davvero da ogni porta; gli indirizzi sono `.invalid`,
// che senza il blocco non arrivano a nessuno. Regola: scripts/lib/prove-senza-rete.cjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { cartellaTemporanea, togliCartella } from '../helpers/percorsi.mjs';
import { corriFile, esitiDaTap } from '../../scripts/lib/prova-test-nuovi.mjs';

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const FILE = 'tests/unit/rete.test.mjs';

const PROVE = `
import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import https from 'node:https';
import { execFileSync } from 'node:child_process';
const arriva = (modulo, url) => new Promise((ok, no) => modulo.get(url, ok).on('error', no));
const RIFIUTO = /^TypeError.*PROVA_SENZA_RETE.*servizio-vero\\.invalid/;
test('fetch', () => assert.rejects(fetch('https://servizio-vero.invalid/v1/feedback', { method: 'POST', body: '{}' }), RIFIUTO));
test('http', () => assert.rejects(arriva(http, 'http://servizio-vero.invalid/'), RIFIUTO));
test('https', () => assert.rejects(arriva(https, 'https://servizio-vero.invalid/'), RIFIUTO));
test('un nome risolto dalla prova vale per dove porta', async () => {
  const verso = (ip) => (_n, o, cb) => (o.all ? cb(null, [{ address: ip, family: 4 }]) : cb(null, ip, 4));
  await assert.rejects(arriva(https, { host: 'servizio-vero.invalid', lookup: verso('192.0.2.1') }), RIFIUTO);
  const s = http.createServer((_q, r) => r.end('ok'));
  await new Promise((ok) => s.listen(0, '127.0.0.1', ok));
  try { assert.equal((await arriva(http, { host: 'sito.invalid', port: s.address().port, lookup: verso('127.0.0.1') })).statusCode, 200); }
  finally { s.closeAllConnections(); s.close(); }
});
test('un programma lanciato dalla prova', () => {
  const uscita = execFileSync(process.execPath, ['-e', "fetch('https://servizio-vero.invalid/').catch((e) => console.log(String(e)))"], { encoding: 'utf8' });
  assert.match(uscita, RIFIUTO);
});
test('questa macchina risponde', async () => {
  const s = http.createServer((_q, r) => r.end('ok'));
  await new Promise((ok) => s.listen(0, '127.0.0.1', ok));
  try {
    for (const h of ['127.0.0.1', 'localhost']) assert.equal(await (await fetch('http://' + h + ':' + s.address().port)).text(), 'ok');
    assert.equal((await arriva(http, 'http://127.0.0.1:' + s.address().port)).statusCode, 200);
  } finally { s.closeAllConnections(); s.close(); }
});
test('una fetch sostituita', async () => {
  globalThis.fetch = async () => 'finta';
  assert.equal(await fetch('https://servizio-vero.invalid/'), 'finta');
});
`;
const CASI = ['fetch', 'http', 'https', 'un nome risolto dalla prova vale per dove porta', 'un programma lanciato dalla prova', 'questa macchina risponde', 'una fetch sostituita'];

/** L'ambiente di chi lancia a mano: questa prova stessa gira già con la rete chiusa, e la porta provata deve chiuderla da sé. */
function ambienteAperto() {
  const env = { ...process.env, NODE_OPTIONS: '' };
  for (const k of ['NODE_TEST_CONTEXT', 'FILO_PROVE_SENZA_RETE']) delete env[k];
  return env;
}

function albero(t, testo) {
  const dir = cartellaTemporanea('filo-prove-senza-rete-');
  t.after(() => togliCartella(dir));
  mkdirSync(join(dir, 'tests', 'unit'), { recursive: true });
  writeFileSync(join(dir, FILE), testo);
  return dir;
}

const conNode = (args, env) => {
  const r = spawnSync(process.execPath, args, { cwd: REPO, env, encoding: 'utf8' });
  return { esiti: esitiDaTap(r.stdout), uscita: r.stdout + r.stderr };
};
const conAiuto = (nome) => (t) => {
  const aiuto = pathToFileURL(join(REPO, 'tests', 'helpers', nome)).href;
  return conNode(['--test', '--test-reporter=tap', join(albero(t, `import ${JSON.stringify(aiuto)};${PROVE}`), FILE)], ambienteAperto());
};

const PORTE = {
  'npm run test:unit': (t) => conNode([join(REPO, 'scripts', 'run-unit-tests.mjs')],
    { ...ambienteAperto(), FILO_UNIT_DIR: join(albero(t, PROVE), 'tests', 'unit') }),
  'la prova dei test nuovi, sul codice vecchio': (t) => corriFile(albero(t, PROVE), { tipo: 'unit', file: FILE }, { env: ambienteAperto() }),
  'node --test a mano, con senzaSessione': conAiuto('senzaSessione.mjs'),
  'node --test a mano, con l\'ingresso dei feedback finto': conAiuto('ingressoFinto.mjs'),
};

test('da ogni porta fuori si rifiuta con l\'indirizzo, questa macchina e i finti restano', async (t) => {
  for (const [porta, corri] of Object.entries(PORTE)) {
    await t.test(porta, (s) => {
      const { esiti, uscita } = corri(s);
      assert.deepEqual(CASI.map((c) => [c, esiti.get(c)]), CASI.map((c) => [c, 'verde']), uscita);
    });
  }
});

test('uno spec che carica il codice di Filo nel processo delle prove non esce: la config di Playwright chiude la rete', () => {
  const codice = `await import(${JSON.stringify(pathToFileURL(join(REPO, 'playwright.config.js')).href)});
await fetch('https://servizio-vero.invalid/').catch((e) => console.log(String(e)));`;
  const { uscita } = conNode(['--input-type=module', '-e', codice], ambienteAperto());
  assert.match(uscita, /PROVA_SENZA_RETE.*servizio-vero\.invalid/);
});

test('sul codice vecchio la chiamata bloccata è un rosso atteso, non un errore della prova', (t) => {
  const dir = albero(t, "import { test } from 'node:test';\ntest('invia', async () => { await fetch('https://servizio-vero.invalid/'); });\n");
  let uscita = '';
  const lancia = (...a) => { const r = spawnSync(...a); uscita = r.stdout; return r; };
  const r = corriFile(dir, { tipo: 'unit', file: FILE }, { env: ambienteAperto(), lancia });
  assert.deepEqual([r.esiti.get('invia'), r.partito, r.errore], ['rosso', true, undefined]);
  assert.match(uscita, /PROVA_SENZA_RETE.*servizio-vero\.invalid/, 'il rosso è del blocco, non della rete che manca');
});
