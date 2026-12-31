// Gli avvisi dei rossi su main con un elenco oltre i 64 KB di un tubo: il taglio con `| head` faceva uscire il passo
// prima di aprire il feedback, cioè proprio quando quasi tutto è rosso (#2402.1). I passi di importanti.yml girano davvero,
// su una storia vera con `gh` finto. La regola su tutti i workflow: tests/unit/tuboCheSmettePresto.test.mjs.

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ALLARME_FINTO, eseguiPasso, haBash, passi, scriptDelPasso, senzaCommenti } from '../helpers/azioniGithub.mjs';
import { testoEntroIlTetto } from '../../scripts/build-alarm.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const leggi = (...p) => readFileSync(resolve(ROOT, ...p), 'utf8');
const PASSI = passi(senzaCommenti(leggi('.github', 'workflows', 'importanti.yml')));

const N_COMMIT = 2500;
const N_ROSSI = 3000;
const REGISTRO = Array.from({ length: N_ROSSI }, (_, i) => `not ok ${i + 1} - prova ${i} ${'y'.repeat(40)}`).join('\n');
const STORIA = Array.from({ length: N_COMMIT }, (_, i) => {
  const msg = `merge-gate: fusione numero ${i} ${'x'.repeat(40)}`;
  return `commit refs/heads/main\ncommitter p <p@f> ${1700000000 + i} +0000\ndata ${msg.length}\n${msg}\n`;
}).join('\n');
// L'ultimo verde è il primo commit della storia: tutti gli altri sono sospetti.
const GH = [
  '#!/usr/bin/env bash',
  'case "$*" in',
  '  *jobs*) echo \'{"jobs":[{"name":"unit-windows","conclusion":"success"},{"name":"importanti","conclusion":"success"},{"name":"aggiornamenti","conclusion":"success"}]}\' ;;',
  '  *) echo "{\\"workflow_runs\\":[{\\"id\\":1,\\"conclusion\\":\\"success\\",\\"head_sha\\":\\"$(git rev-list --max-parents=0 HEAD)\\"}]}" ;;',
  'esac',
].join('\n');

const DI_NODE = ['rossi-unit.mjs', 'ultima-suite-verde.mjs', 'rilascio-subito.mjs', 'rossi-sulla-punta.mjs', 'test-importanti.mjs', 'lib/lanci-nascosti.cjs'];

function gira(nome, { prima = '', file = {}, env = {} } = {}) {
  const passo = PASSI.find((p) => p.nome === nome);
  assert.ok(passo, `in importanti.yml manca il passo «${nome}»`);
  const r = eseguiPasso(`cd "$CARTELLA_PASSO"\n${prima}\n${scriptDelPasso(passo.corpo)}`, {
    env: { CARTELLA_PASSO: '{{dir}}', GITHUB_REF: 'refs/heads/main', GITHUB_REPOSITORY: 'o/r', COMMIT_PROVATO: 'ab'.padEnd(40, '0'), ...env },
    file: {
      'scripts/build-alarm.mjs': ALLARME_FINTO, 'scripts/build-alarm-vero.mjs': leggi('scripts', 'build-alarm.mjs'),
      ...Object.fromEntries(DI_NODE.map((f) => [`scripts/${f}`, leggi('scripts', f)])), ...file,
    },
    leggi: ['allarme.json'],
  });
  const [titolo, testo = ''] = r.letti['allarme.json'] ? JSON.parse(r.letti['allarme.json']) : [];
  return { stato: r.stato, registro: r.registro, titolo, testo };
}

describe('i due avvisi aprono il feedback anche con migliaia di commit dopo l\'ultimo verde', {
  skip: (process.platform === 'win32' && '`avviso` gira su Linux, e qui `gh` è uno script bash') || (!haBash && 'serve bash'),
}, () => {
  const avviso = (nome, file = {}) => gira(nome, {
    prima: 'chmod +x bin/gh; git init -q -b main; git fast-import --quiet < storia.txt',
    file: { 'bin/gh': GH, 'storia.txt': STORIA, ...file },
  });
  const quarantaCommit = (testo) => {
    assert.equal((testo.match(/merge-gate: fusione numero/g) || []).length, 40);
    assert.match(testo, new RegExp(`\\), ${N_COMMIT - 1}:\\n[0-9a-f]+ merge-gate: fusione numero ${N_COMMIT - 1} `), 'dal più nuovo');
    assert.match(testo, new RegExp(`elenco tagliato: altri ${N_COMMIT - 1 - 40} commit`), 'il taglio si dice');
  };

  // Il registro di Playwright quando un aiuto condiviso rotto fa rosso tutto: gli errori coi colori, poi l'elenco dei rossi.
  const registroRotto = (n, causa) => {
    const titolo = (i) => `tests/aggiornamento.spec.mjs:${i}:1 › caso ${i} ${'z'.repeat(90)}`;
    const errori = Array.from({ length: n }, (_, i) => `  ${i + 1}) ${titolo(i)}\n\n    Error: \x1b[31m${causa}\x1b[39m\n\n${'    > 219 |   await apri();\n'.repeat(8)}`);
    return `${errori.join('\n')}\n  ${n} failed\n${Array.from({ length: n }, (_, i) => `    ${titolo(i)} `).join('\n')}\n  0 passed (2.4m)\nROSSE in 147.9 s.\n`;
  };

  // #2313.1: nel feedback che il server tiene l'errore c'è sempre, i commit tagliati restano nel registro.
  test('prove importanti e catena tutte rosse', () => {
    const r = avviso('Prove importanti rosse su main - apri un feedback', {
      'esiti-importanti/importanti.log': registroRotto(60, 'aiuto delle importanti rotto'),
      'esiti-catena/catena.log': registroRotto(60, 'aiuto della catena rotto'),
    });
    assert.equal(r.stato, 0, r.registro);
    assert.equal(r.titolo, 'Prove importanti rosse su main: commit non pubblicabile');
    quarantaCommit(r.testo);
    const spedito = testoEntroIlTetto(r.testo);
    assert.ok(spedito.includes('Error: aiuto delle importanti rotto\n'), spedito);
    assert.ok(spedito.includes('Error: aiuto della catena rotto\n'), spedito);
    assert.equal(spedito.match(/ROSSE in 147\.9 s\./g).length, 2, 'anche il riepilogo delle due corse');
    assert.match(spedito, /Commit entrati su main dopo l'ultimo verde/);
    quarantaCommit(r.registro);
  });

  test('unit su Windows, con migliaia di rossi', () => {
    const r = avviso('Unit rossi su Windows in main - apri un feedback', { 'esiti-unit/unit.log': REGISTRO });
    assert.equal(r.stato, 0, r.registro);
    assert.equal(r.titolo, 'Unit test rossi su Windows: commit non pubblicabile');
    assert.match(r.testo, new RegExp(`Test rossi \\(${N_ROSSI}\\):\\n✖ `));
    quarantaCommit(r.testo);
  });
});

// Un allarme coi sospetti sbagliati fa cercare il guasto nei commit di un altro controllo (#1184.4), e uno muto su una
// correzione già entrata fa rifare un lavoro fatto (#1229).
describe('ogni avviso parte dall\'ultimo verde del suo controllo e dice le correzioni già entrate', {
  skip: (process.platform === 'win32' && '`avviso` gira su Linux, e qui `gh` è uno script bash') || (!haBash && 'serve bash'),
}, () => {
  // main: c1 … c6, provato c5. Su c2 rossi gli unit, su c4 rosse le prove importanti: nessuna corsa verde intera.
  const PRIMA = [
    'chmod +x bin/gh; mkdir -p tests/unit; git init -q -b main; git config user.email p@f; git config user.name p',
    'for n in 1 2 3 4 5; do git commit -q --allow-empty -m "fusione c$n"; done',
    'echo x > tests/unit/a.test.mjs; echo x > tests/importanti.spec.mjs; git add tests; git commit -q -m "fusione c6"',
    'git remote add origin .; git checkout -q --detach main~1',
  ].join('\n');
  const lavori = (importanti, unit) => JSON.stringify({ jobs: [
    { name: 'importanti', conclusion: importanti }, { name: 'aggiornamenti', conclusion: 'success' }, { name: 'unit-windows', conclusion: unit }] });
  const GH_DIVISO = [
    '#!/usr/bin/env bash',
    'case "$*" in',
    `  *runs/4/jobs*) echo '${lavori('failure', 'success')}' ;;`,
    `  *runs/2/jobs*) echo '${lavori('success', 'failure')}' ;;`,
    '  *status=success*) echo \'{"workflow_runs":[]}\' ;;',
    '  *) echo "{\\"workflow_runs\\":[{\\"id\\":4,\\"conclusion\\":\\"failure\\",\\"head_sha\\":\\"$(git rev-parse main~2)\\"},{\\"id\\":2,\\"conclusion\\":\\"failure\\",\\"head_sha\\":\\"$(git rev-parse main~4)\\"}]}" ;;',
    'esac',
  ].join('\n');
  const REGISTRO_A = "not ok 1 - a\n  ---\n  location: 'D:\\\\a\\\\Filo\\\\Filo\\\\tests\\\\unit\\\\a.test.mjs:3:1'\n  ...\n";

  const controlla = (nome, { sospetti, tocca, file = {}, env }) => {
    const r = gira(nome, { prima: PRIMA, env, file: { 'bin/gh': GH_DIVISO, ...file } });
    assert.ok(r.titolo, `l'allarme si apre comunque: ${r.registro}`);
    const [dopo, elenco = ''] = r.testo.split('Commit entrati su main dopo l\'ultimo verde');
    assert.deepEqual([...elenco.matchAll(/fusione (c\d)/g)].map((m) => m[1]), sospetti, r.testo);
    assert.ok(dopo.includes(`fusione c6 · tocca ${tocca}\n`), dopo);
  };

  test('le prove importanti: dal loro verde, anche con gli unit rossi su quel commit', () => {
    controlla('Prove importanti rosse su main - apri un feedback', {
      sospetti: ['c5', 'c4', 'c3'], tocca: 'tests/importanti.spec.mjs', env: { ESITO_IMPORTANTI: 'failure', ESITO_CATENA: 'success' },
    });
  });

  test('gli unit su Windows: dal loro verde, anche con le prove importanti rosse su quel commit', () => {
    controlla('Unit rossi su Windows in main - apri un feedback', {
      sospetti: ['c5'], tocca: 'tests/unit/a.test.mjs', file: { 'esiti-unit/unit.log': REGISTRO_A },
    });
  });
});

describe('il passo che chiude rossi gli unit su Windows', { skip: !haBash && 'serve bash' }, () => {
  const NOME = 'Unit rossi su Windows - la corsa resta rossa';

  test('con migliaia di rossi li elenca, dice il taglio e non dice che non ce ne sono', () => {
    const r = gira(NOME, { file: { 'unit.log': REGISTRO } });
    assert.equal(r.stato, 1, 'la corsa resta rossa');
    assert.match(r.registro, /✖ \? {2}prova 0 y/);
    assert.match(r.registro, /elenco tagliato: altri \d+ rossi/);
    assert.doesNotMatch(r.registro, /nessuna riga not ok/);
  });

  test('senza registro dice che gli unit non sono partiti', () => {
    const r = gira(NOME);
    assert.equal(r.stato, 1);
    assert.match(r.registro, /nessuna riga not ok: gli unit non sono partiti/);
  });
});
