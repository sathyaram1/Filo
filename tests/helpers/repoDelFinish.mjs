// Un repo usa-e-getta con origin in cui `npm run finish` gira com'è, sulla strada delle routine. Nessuna credenziale
// passa al figlio: la richiesta al server non parte mai. La strada del PC dell'owner sta in finishUnitLontane.test.mjs.

import { execFileSync, spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cartellaTemporanea } from './percorsi.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
// Quello che finish-local importa, fino in fondo: il repo finto deve poterlo lanciare com'è.
const SERVONO = ['scripts', 'src/shared', 'src/main/auth', 'src/main/services/mergeApprovalSignal.js'];

/** `file`: { percorso: testo } da scrivere sopra la copia, prima del commit di partenza che va su main. */
export function repoFinto(prefisso, file = {}) {
  const casa = cartellaTemporanea(prefisso);
  const origin = join(casa, 'origin.git');
  const lavoro = join(casa, 'lavoro');
  const senzaHook = join(casa, 'nessun-hook');
  mkdirSync(senzaHook);
  execFileSync('git', ['init', '-q', '--bare', '--initial-branch=main', origin]);
  const tracciati = execFileSync('git', ['ls-files', '-z', '--', ...SERVONO], { cwd: ROOT, encoding: 'utf8' }).split('\0').filter(Boolean);
  for (const f of tracciati) {
    mkdirSync(dirname(join(lavoro, f)), { recursive: true });
    copyFileSync(join(ROOT, f), join(lavoro, f));
  }
  const scrivi = (dove, testo) => { mkdirSync(dirname(join(lavoro, dove)), { recursive: true }); writeFileSync(join(lavoro, dove), testo, 'utf8'); };
  scrivi('package.json', JSON.stringify({ name: 'finto', version: '0.0.1', private: true, scripts: { 'test:unit': 'node scripts/run-unit-tests.mjs' } }));
  scrivi('.gitignore', 'node_modules\n.claude\n');
  for (const [dove, testo] of Object.entries(file)) scrivi(dove, testo);
  const git = (...a) => execFileSync('git', a, { cwd: lavoro, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  git('init', '-q', '--initial-branch=main');
  for (const [k, v] of [['user.email', 't@t'], ['user.name', 't'], ['commit.gpgsign', 'false'], ['core.autocrlf', 'false'], ['core.hooksPath', senzaHook]]) git('config', k, v);
  git('add', '-A');
  git('commit', '-qm', 'base');
  git('remote', 'add', 'origin', origin);
  git('push', '-q', 'origin', 'main');
  const commit = (msg) => { git('add', '-A'); git('commit', '-qm', msg); return git('rev-parse', 'HEAD'); };
  return { casa, lavoro, git, scrivi, commit };
}

/** Il verdetto superato della verifica locale e la pratica, come li scrive verify-local. */
export function verificato(r, rami) {
  const stato = Object.fromEntries(rami.map(([ramo, sha], i) => [ramo, { verdict: 'pass', sha, feedbackId: `finto${i}`, feedbackNum: 1009 }]));
  r.scrivi('.claude/verify-local.json', JSON.stringify(stato));
}

export function finish(r, ...argomenti) {
  const env = { ...process.env, FILO_ROUTINE_API: 'http://127.0.0.1:9', FILO_UNIT_LONTANE: '0' };
  // Dentro `node --test` i test del repo finto diventerebbero figli di questo; le variabili di npm porterebbero il
  // `npm run` annidato al package.json vero; le credenziali farebbero partire la richiesta vera.
  for (const k of Object.keys(env)) {
    if (k === 'NODE_TEST_CONTEXT' || k === 'INIT_CWD' || /^npm_/i.test(k)) delete env[k];
  }
  for (const k of ['FILO_ADMIN_REFRESH_TOKEN', 'FILO_SA_KEY', 'GOOGLE_APPLICATION_CREDENTIALS']) delete env[k];
  const p = spawnSync(process.execPath, [join('scripts', 'finish-local.mjs'), ...argomenti], {
    cwd: r.lavoro, env, encoding: 'utf8', windowsHide: true, maxBuffer: 64 * 1024 * 1024,
  });
  return { status: p.status, out: `${p.stdout || ''}\n${p.stderr || ''}` };
}
