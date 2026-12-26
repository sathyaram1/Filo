// Verifica #3970, giro 2 (dopo il riallineamento), rilievo 1: un lavoro tutto nel server (ramo dell'app uguale a main,
// #3920) con una prova del server rossa per il ramo. I controlli di fine lavoro devono finire rossi come quando il lavoro
// tocca anche l'app.
import '../../helpers/senzaSessione.mjs';
import { test, expect } from './../../fixtures/electron.mjs';
import { execFileSync, spawnSync } from 'node:child_process';
import { appendFileSync, cpSync, mkdirSync, symlinkSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cartellaTemporanea, togliCartella } from '../../helpers/percorsi.mjs';
import { togliCollegamento } from '../../../scripts/lib/unit-sulla-fusione.mjs';
import { MARCATORE_WORKER } from '../../../scripts/lib/dati-worker.mjs';

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const MODULI = resolve(dirname(createRequire(import.meta.url).resolve('@playwright/test/package.json')), '..', '..');
const RAMO = 'worker/w1';
const git = (dir, ...args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t.invalid', '-c', 'commit.gpgsign=false', ...args], { cwd: dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const scrivi = (dir, rel, testo) => { mkdirSync(dirname(join(dir, rel)), { recursive: true }); writeFileSync(join(dir, rel), testo); };
const salva = (dir, msg) => { git(dir, 'add', '-A'); git(dir, 'commit', '-q', '--no-verify', '-m', msg); };
const REGOLA = `const fileDi = (p) => p.slice(p.lastIndexOf('/functions/') + 1);
exports.rossiDalRegistro = (t) => [...t.matchAll(/^not ok \\d+ - (.*)\\n[\\s\\S]*?location: '(.*?):\\d+:\\d+'/gm)].map((m) => fileDi(m[2]) + ' › ' + m[1]);
exports.confrontaRossi = (ramo, main) => ({ nuovi: ramo.filter((x) => !main.includes(x)), ereditati: ramo.filter((x) => main.includes(x)) });
`;

/** I controlli di fine lavoro in un clone di worker, col server che ha una prova rossa sul ramo; `app`: il lavoro tocca anche l'app. */
function controlli({ app }) {
  const casa = cartellaTemporanea('filo-3970-g2-');
  const [origine, semina, lavoro, server] = ['origine.git', 'semina', 'lavoro', 'filo-security'].map((d) => join(casa, d));
  try {
    git(casa, 'init', '-q', '--bare', '-b', 'main', origine);
    mkdirSync(semina); mkdirSync(server);
    cpSync(join(REPO, 'scripts'), join(semina, 'scripts'), { recursive: true });
    for (const d of [['main', 'services'], ['main', 'auth'], ['shared']]) cpSync(join(REPO, 'src', ...d), join(semina, 'src', ...d), { recursive: true });
    cpSync(join(REPO, 'package.json'), join(semina, 'package.json'));
    scrivi(semina, 'tests/unit/verde.test.mjs', "import { test } from 'node:test';\ntest('verde', () => {});\n");
    git(semina, 'init', '-q', '-b', 'main');
    salva(semina, 'inizio');
    git(semina, 'push', '-q', origine, 'main');
    git(casa, 'clone', '-q', origine, lavoro);
    git(lavoro, 'checkout', '-q', '-b', RAMO);
    symlinkSync(MODULI, join(lavoro, 'node_modules'), 'junction');
    appendFileSync(join(lavoro, '.git', 'info', 'exclude'), `\nnode_modules\n${MARCATORE_WORKER}\n`);
    writeFileSync(join(lavoro, MARCATORE_WORKER), JSON.stringify({ principale: casa }));
    if (app) { scrivi(lavoro, 'nota.txt', '1\n'); salva(lavoro, 'parte app'); }

    git(server, 'init', '-q', '-b', 'main');
    scrivi(server, '.gitignore', 'node_modules\n');
    scrivi(server, 'functions/package.json', JSON.stringify({ name: 'finto', scripts: { test: 'node --test' }, engines: { node: process.versions.node.split('.')[0] } }));
    scrivi(server, 'functions/src/routine/rossiEreditati.js', REGOLA);
    scrivi(server, 'functions/tools/server-fondi.js', '');
    scrivi(server, 'functions/test/buona.test.js', "require('node:test').test('buona', () => {});\n");
    salva(server, 'main');
    mkdirSync(join(server, 'functions/node_modules'));
    git(server, 'update-ref', 'refs/remotes/origin/main', 'HEAD');
    git(server, 'checkout', '-q', '-b', RAMO);
    scrivi(server, 'functions/test/buona.test.js', "require('node:test').test('buona', () => { throw new Error('no'); });\n");
    salva(server, 'parte server');

    const { NODE_TEST_CONTEXT: _figlio, ...env } = process.env;
    const r = spawnSync(process.execPath, [join(lavoro, 'scripts', 'finish-local.mjs'), '--check'], { cwd: lavoro, encoding: 'utf8', env: { ...env, FILO_ROUTINE: '', FILO_UNIT_LONTANE: '0' } });
    return { codice: r.status, out: `${r.stdout}${r.stderr}` };
  } finally {
    togliCollegamento(join(lavoro, 'node_modules'));
    togliCartella(casa);
  }
}

test('controllo: col lavoro che tocca anche l’app la prova del server rossa ferma i controlli', () => {
  test.setTimeout(180_000);
  const { codice, out } = controlli({ app: true });
  expect(out).toContain('buona.test.js › buona');
  expect(codice, out).toBe(1);
});

test('r1 lavoro tutto nel server: la prova del server rossa per il ramo ferma i controlli', () => {
  test.setTimeout(180_000);
  const { codice, out } = controlli({ app: false });
  expect(out).toContain('non cambia niente rispetto a main');
  expect(out, 'i controlli nominano la prova rossa').toContain('buona.test.js › buona');
  expect(codice, out).toBe(1);
});
