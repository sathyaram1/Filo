// La consegna vera di dispatch per la verifica di un riallineamento che non ha mosso la punta dell'app, senza aprire Filo.

import '../../helpers/senzaSessione.mjs';
import { test, expect } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { cartellaTemporanea, togliCartella } from '../../helpers/percorsi.mjs';

const git = (dir, ...args) => execFileSync('git', ['-C', dir, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const commit = (dir, file, testo, msg) => {
  writeFileSync(join(dir, file), testo);
  git(dir, 'add', '-A');
  git(dir, '-c', 'user.email=t@t', '-c', 'user.name=t', '-c', 'commit.gpgsign=false', 'commit', '-qm', msg);
  return git(dir, 'rev-parse', 'HEAD');
};

const BASE = cartellaTemporanea('giro1-invariato-');
const origin = join(BASE, 'origin.git');
const altro = join(BASE, 'altro');
const copia = join(BASE, 'copia');
const strumenti = join(BASE, 'strumenti');
let punta = '';
let D;
let S;
let R;
let C;

test.describe.configure({ mode: 'serial' });

test.beforeAll(async () => {
  mkdirSync(origin); mkdirSync(altro);
  git(origin, 'init', '--bare', '-q', '--initial-branch=main');
  git(altro, 'init', '-q', '--initial-branch=main');
  git(altro, 'remote', 'add', 'origin', origin);
  writeFileSync(join(altro, '.gitignore'), '.claude/\n');
  commit(altro, 'b.js', 'uno\n', 'inizio');
  git(altro, 'push', '-q', 'origin', 'main');
  git(altro, 'checkout', '-qb', 'worker/x');
  punta = commit(altro, 'b.js', 'lavoro\n', 'il lavoro di #9');
  git(altro, 'push', '-q', 'origin', 'worker/x');
  execFileSync('git', ['clone', '-q', '--branch', 'worker/x', origin, copia], { stdio: 'ignore' });
  mkdirSync(join(strumenti, 'routines', 'roles'), { recursive: true });
  writeFileSync(join(strumenti, 'routines', 'roles', 'verifier-riallineamento.md'), '# verifica dopo il riallineamento\n');
  const temp = join(BASE, 'tmp');
  mkdirSync(temp);
  Object.assign(process.env, {
    FILO_DISPATCH_STATE_DIR: join(BASE, 'stato'), FILO_REPO_ROOT: copia, FILO_TOOLS_ROOT: strumenti,
    FILO_SERVER_CLONE: join(BASE, 'filo-security'), CLAUDE_CONFIG_DIR: join(BASE, 'claude'), TMPDIR: temp, TEMP: temp, TMP: temp,
  });
  D = await import('../../../scripts/dispatch.mjs');
  R = await import('../../../scripts/lib/routine-role.mjs');
  S = await import('../../../scripts/lib/verifier-scope.mjs');
  C = await import('../../../scripts/lib/confronto-con-main.mjs');
});
test.afterAll(() => { try { togliCartella(BASE); } catch (_) {} });

/** Il perimetro scritto a chi verifica, senza le righe citate dal report. */
function perimetro(report, extra = {}, campi = {}) {
  const bucket = { role: 'verifier', id: 'x', num: '#9', branch: 'worker/x' };
  const reportRebase = S.reportDelRiallineamento(report, { dal: punta, punta });
  let out = '';
  const [o, e] = [process.stdout.write, process.stderr.write];
  process.stdout.write = (s) => { out += s; return true; };
  process.stderr.write = () => true;
  try {
    D.emit(bucket, D.serverCtx(bucket, { payload: { feedback: { text: 't' }, scope: 'riallineamento', perimetro: { shaVerificato: punta, reportRebase, ...campi }, ...extra } }));
  } finally { process.stdout.write = o; process.stderr.write = e; }
  const testo = JSON.parse(out).instructions;
  return testo.slice(testo.indexOf('## Perimetro di questo giro')).split('\n').filter((r) => !r.startsWith('>')).join('\n');
}

test('r1 il ramo del server con un conflitto risolto: il perimetro non dice che non c\'è niente da guardare', () => {
  const p = perimetro('App: nessuna modifica. Server: merge di main, conflitto risolto a mano nelle regole della fiducia.', { lavoroServer: { seServe: false } });
  expect(p).toContain('Il riallineamento non ha cambiato niente');
  expect(p, 'la parte del server resta da verificare, o il testo non dice di chiudere senza rilievi').toMatch(/server/i);
});

test('r1 i file che il server ha trovato in conflitto: il perimetro non dice insieme «non guardare niente» e «guarda questi»', () => {
  const p = perimetro('Nessuna modifica.', {}, { fileInConflitto: ['b.js'] });
  expect(p).toContain('`b.js`');
  expect(p).not.toContain('non ci sono un diff né zone da leggere');
});

test('r2 main che intanto va in conflitto col lavoro: a punta ferma finish:check corre solo gli unit', () => {
  perimetro('Nessuna modifica.');
  expect(R.readMarker(copia).dal).toBe(punta);
  git(altro, 'checkout', '-q', 'main');
  commit(altro, 'b.js', 'da main\n', 'main tocca lo stesso file');
  git(altro, 'push', '-q', 'origin', 'main');
  git(copia, 'fetch', '-q', 'origin');
  const scelta = C.cambiatiPerLaScelta({ base: 'origin/main', marker: R.readMarker(copia), root: copia });
  expect(scelta.changed, scelta.nota).toEqual([]);
});
