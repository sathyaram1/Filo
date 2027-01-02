// Le prove di finish:check in GitHub (#4475): un ramo con una prova rossa resta fermo, l'esito di un altro commit non
// vale, e ciò che GitHub non dice torna da correre qui. Codice: scripts/lib/prove-in-github.mjs.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { cartellaTemporanea, togliCartella } from '../helpers/percorsi.mjs';
import {
  ATTESA_CORSA_MS, ATTESA_MACCHINA_MS, PARTI_UNIT, PASSO_PROVE, dividiSpec, lanciaInGithub, motivoPerQui, proveInGithub, registroUnit, siDivide, testoEsiti,
} from '../../scripts/lib/prove-in-github.mjs';
import { specChiesti } from '../../scripts/lib/spec-che-usano.mjs';

const ROOT = join(import.meta.dirname, '..', '..');
const SHA = 'a'.repeat(40);
const PARTI = [
  { nome: 'spec 1', lanci: ['tests/a.spec.mjs', '--fully-parallel --shard=1/2 tests/lungo.spec.mjs'], specs: ['tests/a', 'tests/lungo'] },
  { nome: 'spec 2', lanci: ['--fully-parallel --shard=2/2 tests/lungo.spec.mjs'], specs: ['tests/lungo'] },
  { nome: 'rossi noti 1', lanci: ['tests/noto.spec.mjs'], specs: ['tests/noto'], noti: true },
  { nome: 'unit 1', unit: '1/1' },
];
const job = (nome, passo = 'success', altro = {}) => ({
  id: nome, name: nome, status: 'completed', conclusion: passo === 'success' ? 'success' : 'failure', html_url: 'https://github.com/x',
  steps: [{ name: 'Install dipendenze', conclusion: 'success' }, { name: PASSO_PROVE, conclusion: passo }], ...altro,
});

/** Un GitHub finto: `corsa` e `jobs` come li darebbe l'API, con l'orologio che va avanti a ogni attesa. */
function corsaFinta({ corsa = {}, jobs, registri = {}, sha = SHA, parti = PARTI }) {
  const casa = cartellaTemporanea('filo-prove-github-');
  const chiamate = [];
  let ms = 0;
  const gh = (args) => {
    chiamate.push(args.join(' '));
    const url = args.find((a) => a.startsWith('repos/'));
    if (url.endsWith('/dispatches')) return '{"workflow_run_id":7}';
    if (url.endsWith('/cancel')) return '';
    if (url.endsWith('/logs')) return registri[url.split('/').at(-2)] || '';
    if (url.includes('/jobs')) return JSON.stringify({ jobs });
    return JSON.stringify({ id: 7, head_sha: SHA, status: 'completed', ...corsa });
  };
  const c = lanciaInGithub({ repo: 'io/filo', branch: 'worker/x', sha, parti, cartella: casa, gh, ora: () => ms, aspetta: (n) => { ms += n; } });
  try { return { esiti: c.attendi(), chiamate, ms }; } finally { togliCartella(casa); }
}

test('tutte verdi sul commit provato: nessuno spec da rifare qui', () => {
  const { esiti } = corsaFinta({ jobs: PARTI.map((p) => job(p.nome)) });
  assert.deepEqual(esiti.verdi.sort(), ['tests/a', 'tests/lungo', 'tests/noto']);
  assert.equal(esiti.unit, 'verdi');
  assert.deepEqual(esiti.rosse, []);
  assert.doesNotMatch(testoEsiti(esiti), /lo corro qui/);
  // Finite le parti, GitHub chiude la corsa con qualche secondo di ritardo: non è una coda.
  const quasi = corsaFinta({ corsa: { status: 'in_progress' }, jobs: PARTI.map((p) => job(p.nome)) });
  assert.deepEqual([quasi.ms, quasi.esiti.nota, quasi.esiti.unit], [0, '', 'verdi']);
});

test('un pezzo rosso fa rosso lo spec intero, e il racconto dice quale prova', () => {
  const registro = '2027-01-02T10:00:00.0000000Z   1) tests/lungo.spec.mjs:3:1 › la casella resta piena\n2027-01-02T10:00:00.1000000Z     Error: vuota\n2027-01-02T10:00:01.0000000Z ##[error]Process completed with exit code 1.\naltro';
  const { esiti } = corsaFinta({ jobs: [job('spec 1'), job('spec 2', 'failure'), job('rossi noti 1'), job('unit 1')], registri: { 'spec 2': registro } });
  assert.deepEqual(esiti.rosse.map((p) => p.nome), ['spec 2']);
  assert.ok(!esiti.verdi.includes('tests/lungo') && esiti.verdi.includes('tests/a'));
  assert.match(testoEsiti(esiti), /✗ spec 2: tests\/lungo\n {2}1\) tests\/lungo\.spec\.mjs:3:1 › la casella resta piena\n {4}Error: vuota\n {2}Registro/);
});

test('accanto a uno spec rosso quelli passati restano verdi, ma solo se il conto del registro torna', () => {
  const specs = ['tests/buono', 'tests/rotto'];
  const parti = [{ nome: 'spec 1', lanci: ['tests/buono.spec.mjs tests/rotto.spec.mjs'], specs }];
  const registro = (coda) => [
    '  ✓  1 tests/buono.spec.mjs:3:1 › la casella si apre (1.0s)',
    '  ✘  2 tests/rotto.spec.mjs:3:1 › la casella resta piena (1.0s)',
    '  ✘  3 tests/rotto.spec.mjs:3:1 › la casella resta piena (retry #1) (1.0s)',
    '  1) tests/rotto.spec.mjs:3:1 › la casella resta piena ────',
    ...coda, '##[error]Process completed with exit code 1.',
  ].map((r) => `2027-01-02T10:00:00.0000000Z ${r}`).join('\n');
  const esitiCon = (coda) => corsaFinta({ parti, jobs: [job('spec 1', 'failure')], registri: { 'spec 1': registro(coda) } }).esiti;
  const conto = esitiCon(['  1 failed', '  1 passed (5.0s)']);
  assert.deepEqual(conto.verdi, ['tests/buono']);
  assert.match(testoEsiti(conto), /✗ spec 1: tests\/rotto\n/);
  for (const coda of [[], ['  2 failed', '  1 passed (5.0s)'], ['  1 failed', '  1 did not run', '  1 passed (5.0s)'], ['  1 failed', '  1 passed (5.0s)', '  1 error was not a part of any test, see above for details']]) {
    assert.deepEqual(esitiCon(coda).verdi, [], coda.join(' | '));
  }
});

test('con --solo partono gli spec chiesti e basta: uno che non c\'è ferma, e per fondere non vale', () => {
  const chiesti = (args, checkOnly = true) => specChiesti(args, { checkOnly, esiste: (f) => f === 'tests/a.spec.mjs' });
  assert.deepEqual(chiesti(['--solo', 'tests/a.spec.mjs', 'tests\\a.spec.mjs']), { solo: ['tests/a'], ignoti: [], errore: '' });
  assert.deepEqual(chiesti(['--solo']).solo, []);
  assert.match(chiesti(['--solo', 'tests/a.spec.mjs', 'tests/z.spec.mjs']).errore, /non ci sono: tests\/z/);
  assert.match(chiesti(['--solo'], false).errore, /--check/);
  assert.deepEqual(chiesti(['tests/a.spec.mjs']), { solo: null, ignoti: ['tests/a.spec.mjs'], errore: '' });
});

test('l\'esito di un altro commit non vale, verde o rosso che sia', () => {
  for (const passo of ['success', 'failure']) {
    const { esiti } = corsaFinta({ corsa: { head_sha: 'b'.repeat(40) }, jobs: PARTI.map((p) => job(p.nome, passo)) });
    assert.deepEqual([esiti.verdi, esiti.rosse, esiti.unit], [[], [], 'senza'], passo);
    assert.match(testoEsiti(esiti), /non questo commit.*lo corro qui/);
  }
});

test('una macchina caduta prima delle prove o fermata a metà non è né verde né rossa: si corre qui', () => {
  const caduta = { ...job('spec 1'), conclusion: 'failure', steps: [{ name: 'Install dipendenze', conclusion: 'failure' }, { name: PASSO_PROVE, conclusion: 'skipped' }] };
  const { esiti } = corsaFinta({ jobs: [caduta, job('spec 2'), job('rossi noti 1'), { ...job('unit 1', 'cancelled'), conclusion: 'cancelled' }] });
  assert.deepEqual(esiti.rosse, []);
  assert.deepEqual(esiti.verdi, ['tests/noto']);
  assert.equal(esiti.unit, 'senza');
  assert.match(testoEsiti(esiti), /lo corro qui/);
});

test('senza una macchina libera o con una corsa appesa si smette di aspettare, si ferma la corsa e si corre qui', () => {
  const coda = corsaFinta({ corsa: { status: 'queued' }, jobs: PARTI.map((p) => ({ name: p.nome, status: 'queued', steps: [] })) });
  assert.ok(coda.ms > ATTESA_MACCHINA_MS && coda.ms < ATTESA_MACCHINA_MS + 60_000);
  assert.ok(coda.chiamate.some((c) => c.endsWith('/runs/7/cancel')));
  assert.deepEqual([coda.esiti.verdi, coda.esiti.unit], [[], 'senza']);
  // Le parti già finite restano buone.
  const appesa = corsaFinta({ corsa: { status: 'in_progress' }, jobs: [job('rossi noti 1'), { name: 'spec 1', status: 'in_progress', steps: [] }] });
  assert.ok(appesa.ms > ATTESA_CORSA_MS);
  assert.deepEqual(appesa.esiti.verdi, ['tests/noto']);
});

test('coi rossi fra gli unit arriva il registro di tutte le parti, per giudicarli come quelli di qui', () => {
  const riga = '{"esito":"fail","nome":"x","file":"/home/runner/work/Filo/Filo/tests/unit/a.test.mjs","riga":1}';
  const { esiti } = corsaFinta({ jobs: [job('unit 1', 'failure'), ...PARTI.slice(0, 3).map((p) => job(p.nome))], registri: { 'unit 1': `2027-01-02T10:00:00Z [registro-unit] ${riga}\nok 1 - y\n` } });
  assert.equal(esiti.unit, 'rossi');
  assert.deepEqual(esiti.righeUnit, [JSON.parse(riga)]);
  assert.deepEqual(registroUnit('niente'), []);
});

test('gli spec si dividono alla pari, e uno lungo a pezzi solo se ogni sua prova sta da sola', () => {
  const tempi = new Map([['tests/lungo.spec.mjs', 12 * 60_000], ['tests/insieme.spec.mjs', 12 * 60_000], ['tests/b.spec.mjs', 60_000]]);
  const testi = { 'tests/lungo.spec.mjs': "test('x', () => {});", 'tests/insieme.spec.mjs': 'test.beforeAll(() => {});' };
  const parti = dividiSpec(['tests/b', 'tests/lungo', 'tests/insieme'], { tempi, testoDi: (f) => testi[f] || '' });
  const lanci = parti.flatMap((p) => p.lanci);
  assert.deepEqual(lanci.filter((l) => l.includes('lungo')).sort(), [1, 2, 3, 4, 5].map((i) => `--fully-parallel --shard=${i}/5 tests/lungo.spec.mjs`));
  assert.equal(lanci.filter((l) => l.includes('insieme')).length, 1);
  assert.deepEqual([...new Set(parti.flatMap((p) => p.specs))].sort(), ['tests/b', 'tests/insieme', 'tests/lungo']);
  assert.deepEqual(dividiSpec([]), []);
  for (const t of ['test.describe.configure({ mode: \'serial\' });', 'let app;', '']) assert.equal(siDivide(t), false, t);
});

test('solo nelle routine, e con GitHub che non risponde si corre tutto qui dicendolo', () => {
  const cloud = { CLAUDE_CODE_REMOTE: 'true' };
  assert.equal(motivoPerQui({ env: cloud, checkOnly: true }), '');
  assert.ok(motivoPerQui({ env: {}, checkOnly: true }) && motivoPerQui({ env: cloud, checkOnly: false }) && motivoPerQui({ env: { ...cloud, FILO_PROVE_QUI: '1' }, checkOnly: true }));
  const detti = [];
  const base = { env: cloud, checkOnly: true, repo: 'io/filo', branch: 'worker/x', sha: SHA, blocking: ['tests/a', 'tests/b'], dir: ROOT, cartella: ROOT, scrivi: (s) => detti.push(s) };
  assert.equal(proveInGithub({ ...base, spingi: () => '', gh: () => { throw new Error('HTTP 422'); } }), null);
  assert.equal(proveInGithub({ ...base, spingi: () => 'spinta rifiutata', gh: () => assert.fail('non si lancia') }), null);
  assert.match(detti.join('\n'), /HTTP 422[\s\S]*spinta rifiutata/);
  let mandate = '';
  const c = proveInGithub({ ...base, verdi: new Set(['tests/b']), spingi: () => '', gh: (a) => { mandate = a.join(' '); return '{"workflow_run_id":7}'; } });
  assert.equal(c.parti.length, 1 + PARTI_UNIT);
  assert.match(mandate, /ref=worker\/x/);
  assert.ok(mandate.includes('tests/a.spec.mjs') && !mandate.includes('tests/b.spec.mjs'), 'uno spec già verde non si rifà');
});

test('il workflow prova il commit della corsa, senza scrivere, e ha il passo che lo strumento legge', () => {
  const y = readFileSync(join(ROOT, '.github', 'workflows', 'prove-ramo.yml'), 'utf8');
  assert.match(y, new RegExp(`- name: ${PASSO_PROVE}$`, 'm'));
  assert.match(y, /ref: \$\{\{ github\.sha \}\}/);
  assert.match(y, /^permissions:\n {2}contents: read\n\n/m);
  assert.doesNotMatch(y, /secrets\.|github\.token|continue-on-error/);
});
