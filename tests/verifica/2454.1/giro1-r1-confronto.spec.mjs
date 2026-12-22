// Prove del giro 1 di #2454.1: lo strumento di confronto ramo/main lanciato davvero, su un deposito temporaneo con la
// sua main e il suo ramo. Un caso per ogni strada della segnalazione; si guarda il verdetto che legge chi verifica.
import { test, expect } from '@playwright/test';
import { spawnSync } from 'node:child_process';
import { mkdirSync, realpathSync, symlinkSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';

const STRUMENTO = resolve('scripts/spec-su-main.mjs');
const TESTA = "import { test, expect } from '@playwright/test';\nimport { readFileSync } from 'node:fs';\nconst v = () => readFileSync('valore.txt', 'utf8').trim();\n";
const caso = (titolo, atteso) => `test('${titolo}', () => { expect(v()).toBe('${atteso}'); });\n`;

const MAIN = {
  '.gitignore': 'node_modules\n.shots\n',
  'package.json': '{ "name": "finto", "version": "1.0.0", "type": "module" }\n',
  'playwright.config.js': "import { defineConfig } from '@playwright/test';\nexport default defineConfig({ testDir: './tests', workers: 1 });\n",
  'valore.txt': 'vecchio\n',
  'tests/riscritto.spec.mjs': TESTA + caso('comportamento', 'vecchio'),
  'tests/aggiunto.spec.mjs': TESTA + caso('rosso da sempre', 'mai'),
  'tests/toccato.spec.mjs': TESTA + caso('rosso da sempre', 'mai'),
  'tests/uguale.spec.mjs': TESTA + caso('rosso da sempre', 'mai'),
  'tests/corretto-da-main.spec.mjs': TESTA + caso('attesa sbagliata', 'mai'),
};
// Il comportamento nuovo sarebbe «nuovo», ma il ramo lo rompe: esce «rotto».
const RAMO = {
  'valore.txt': 'rotto\n',
  'tests/riscritto.spec.mjs': TESTA + caso('comportamento', 'nuovo'),
  'tests/aggiunto.spec.mjs': MAIN['tests/aggiunto.spec.mjs'] + caso('caso del ramo', 'nuovo'),
  'tests/toccato.spec.mjs': `${MAIN['tests/toccato.spec.mjs']}// un commento del ramo\n`,
  'tests/nuovo.spec.mjs': TESTA + caso('cosa che il ramo aggiunge', 'nuovo'),
};
// main va avanti dopo la partenza del ramo e corregge da sé una prova rossa che il ramo non tocca.
const MAIN_DOPO = { 'tests/corretto-da-main.spec.mjs': `${TESTA}test('attesa sbagliata', () => { expect(v()).not.toBe('mai'); });\n` };

let verdetti = {};
let uscita = '';

test.beforeAll(() => {
  test.setTimeout(280_000);
  const dir = cartellaTemporanea('verifica-2454-1-');
  const origine = join(dir, 'origine');
  const lavoro = join(dir, 'lavoro');
  const git = (cwd, ...a) => {
    const r = spawnSync('git', ['-c', 'user.name=prova', '-c', 'user.email=prova@filo.invalid', '-c', 'commit.gpgsign=false', ...a], { cwd, encoding: 'utf8' });
    if (r.status !== 0) throw new Error(`git ${a.join(' ')}: ${r.stderr}`);
  };
  const scrivi = (radice, file) => {
    for (const [f, testo] of Object.entries(file)) {
      mkdirSync(dirname(join(radice, f)), { recursive: true });
      writeFileSync(join(radice, f), testo);
    }
    git(radice, 'add', '-A');
    git(radice, 'commit', '-q', '-m', 'passo');
  };
  mkdirSync(origine);
  git(origine, 'init', '-q', '-b', 'main');
  scrivi(origine, MAIN);
  git(dir, 'clone', '-q', origine, lavoro);
  git(lavoro, 'checkout', '-q', '-b', 'claude/ramo');
  scrivi(lavoro, RAMO);
  scrivi(origine, MAIN_DOPO);
  symlinkSync(realpathSync(resolve('node_modules')), join(lavoro, 'node_modules'), 'junction');

  const env = { ...process.env, FILO_REPO_ROOT: lavoro };
  for (const k of Object.keys(env)) if (/^(TEST_|PW_|PLAYWRIGHT_)/.test(k)) delete env[k];
  const nomi = ['riscritto', 'aggiunto', 'toccato', 'uguale', 'nuovo', 'corretto-da-main'];
  const r = spawnSync(process.execPath, [STRUMENTO, ...nomi.map((n) => `tests/${n}.spec.mjs`)], { cwd: lavoro, encoding: 'utf8', env, timeout: 270_000 });
  uscita = `${r.stdout || ''}\n${r.stderr || ''}`;
  const righe = uscita.slice(uscita.lastIndexOf('▸ Ramo ')).split('\n');
  verdetti = Object.fromEntries(nomi.map((n) => {
    const i = righe.findIndex((l) => l.includes(`tests/${n}.spec.mjs: ramo `));
    return [n, i < 0 ? '' : `${righe[i].trim()}\n${righe[i + 1].trim()}`];
  }));
  console.log(uscita.slice(uscita.lastIndexOf('▸ Ramo ')));
});

test('il caso riscritto dal ramo, col comportamento nuovo rotto, è del ramo', () => {
  expect(verdetti.riscritto, uscita).toContain('ramo rosso, main verde');
  expect(verdetti.riscritto).toContain('Rosso solo sul ramo: lo ha rotto il ramo');
});

test('il caso aggiunto accanto a uno già rosso su main è del ramo, e solo lui', () => {
  expect(verdetti.aggiunto, uscita).toMatch(/un caso è rosso solo sul ramo, e quello è del ramo: «caso del ramo»/);
  expect(verdetti.aggiunto).toContain('Gli altri rossi del ramo (1) c\'erano già su main');
});

test('un rosso che su main c\'era davvero resta di main, spec toccato o no', () => {
  expect(verdetti.toccato, uscita).toContain('c\'era già su main, non è del ramo');
  expect(verdetti.uguale).toContain('c\'era già su main, non è del ramo');
});

test('lo spec che su main non c\'è corre anche lì, e il suo rosso non assolve il ramo', () => {
  expect(verdetti.nuovo, uscita).toContain('ramo rosso, main rosso');
  expect(verdetti.nuovo).not.toContain('non è del ramo');
  expect(verdetti.nuovo).toContain('resta del ramo');
});

test('r1 una prova rossa che main ha corretto dopo la partenza del ramo non risulta cambiata né rotta dal ramo', () => {
  expect(verdetti['corretto-da-main'], uscita).toContain('ramo rosso, main verde');
  expect(uscita).not.toMatch(/tests\/corretto-da-main\.spec\.mjs: il ramo lo cambia/);
  expect(verdetti['corretto-da-main']).not.toContain('lo ha rotto il ramo');
});
