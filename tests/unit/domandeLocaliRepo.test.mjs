// #1202.4: le strade delle domande locali che passano da un repo vero: `orchestra togli` col suo worktree, e il comando
// `domande` con la parte del server ancora fuori da main. Le regole stanno in domandeLocali.test.mjs.

import '../helpers/senzaSessione.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cartellaTemporanea } from '../helpers/percorsi.mjs';
import { TETTO_ATTESA_MS } from '../helpers/attese.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const g = (cwd, ...a) => execFileSync('git', a, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const scrivi = (f, testo) => { mkdirSync(dirname(f), { recursive: true }); writeFileSync(f, testo, 'utf8'); return f; };
const { chiaveRilievo } = await import('../../scripts/lib/domande-locali.mjs');

const corretto = {
  level: 2, sede: 'i', decision: true, inCorrezione: true, text: 'Il bordo è grigio: caldo?',
  domanda: {
    titolo: 'Bordo caldo o freddo?', priorita: 'quando_puoi',
    opzioni: [
      { testo: 'Caldo', pro: 'Come il resto.', contro: 'Un giro.', azione: { tipo: 'riprendi', feedbackId: 'LAVORO' } },
      { testo: 'Grigio', pro: 'Niente lavoro.', contro: 'Stona.', azione: { tipo: 'riprendi', feedbackId: 'LAVORO' } },
    ],
  },
};
// Al posto del server: tiene quello che gli arriva, e risponde come dice FINTA_DOMANDA.
const FINTA = `import { appendFileSync, readFileSync } from 'node:fs';
if (process.env.FINTA_DOMANDA !== 'ok') { console.error('fetch failed'); process.exit(3); }
appendFileSync(process.env.FINTA_ARRIVATE, readFileSync(0, 'utf8') + '\\n');
console.log('OK: domanda D-9 aperta (fidata).');
`;

function repo(dir) {
  mkdirSync(dir, { recursive: true });
  g(dir, 'init', '-q', '-b', 'main');
  g(dir, 'config', 'user.email', 't@t');
  g(dir, 'config', 'user.name', 't');
  return dir;
}
const commit = (dir, msg) => { g(dir, 'add', '-A'); g(dir, 'commit', '-qm', msg); };
/** Filo con i suoi strumenti veri e la domanda finta, il worktree del lavoro «sette» e la sua pratica in `fase`. */
function scena(fase) {
  const base = cartellaTemporanea('domande-repo-');
  const filo = repo(join(base, 'Filo'));
  for (const f of g(ROOT, 'ls-files', '--', 'scripts', 'src/shared', 'src/main/auth').split('\n')) {
    mkdirSync(dirname(join(filo, f)), { recursive: true });
    copyFileSync(join(ROOT, f), join(filo, f));
  }
  scrivi(join(filo, 'scripts', 'domanda.mjs'), FINTA);
  scrivi(join(filo, '.gitignore'), '.claude/\n');
  scrivi(join(filo, 'package.json'), '{"name":"finto","version":"0.0.1"}');
  commit(filo, 'base');
  g(base, 'init', '-q', '--bare', '-b', 'main', 'origin.git');
  g(filo, 'remote', 'add', 'origin', join(base, 'origin.git'));
  g(filo, 'push', '-q', 'origin', 'main');
  const wt = join(filo, '.claude', 'worktrees', 'sette');
  g(filo, 'worktree', 'add', '-q', '-b', 'claude/sette', wt);
  const registro = scrivi(join(wt, '.claude', 'verify-local.json'), JSON.stringify({ 'claude/sette': { verdict: 'pass', feedbackId: 'fid7', derived: [corretto] } }));
  const orch = join(base, 'orchestratore');
  const pratica = { num: 7, slug: 'sette', fase, compito: 'lavoro', giri: 1, giriTotali: 1, tentativi: {}, avvisi: [], derivatiAperti: [], fusa: {}, istanze: [] };
  const stato = scrivi(join(orch, 'stato.json'), JSON.stringify({ coda: [7], pratiche: { 7: pratica } }));
  const arrivate = join(base, 'arrivate.txt');
  const node = (cwd, args, finta = '') => {
    const env = { ...process.env, FILO_ORCH_DIR: orch, FINTA_DOMANDA: finta, FINTA_ARRIVATE: arrivate };
    delete env.FILO_REPO_ROOT;
    const r = spawnSync(process.execPath, args, { cwd, encoding: 'utf8', env, timeout: TETTO_ATTESA_MS });
    return { code: r.status, out: `${r.stdout}${r.stderr}` };
  };
  return {
    base, filo, wt, registro,
    togli: (finta) => node(filo, ['scripts/orchestratore-locale.mjs', 'togli', '7'], finta),
    domande: (finta) => node(wt, ['scripts/verify-local.mjs', 'domande'], finta),
    inElenco: () => !!JSON.parse(readFileSync(stato, 'utf8')).pratiche[7],
    arrivate: () => (existsSync(arrivate) ? readFileSync(arrivate, 'utf8').trim().split('\n').map((r) => JSON.parse(r)) : []),
  };
}

test('orchestra togli, lavoro fuso: riprova la domanda mancata; se non parte non butta niente, se parte toglie', () => {
  const s = scena('fuso');
  const no = s.togli('giu');
  assert.equal(no.code, 1, no.out);
  assert.match(no.out, /#7 non tolta: un rilievo o una domanda non si è aperta[\s\S]*fetch failed[\s\S]*Riprova togli/);
  assert.ok(existsSync(s.registro) && s.inElenco(), 'la domanda sta solo lì');
  const si = s.togli('ok');
  assert.equal(si.code, 0, si.out);
  assert.deepEqual(s.arrivate().map((d) => [d.titolo, d.blocca, d.opzioni.map((o) => o.azione.feedbackId)]), [['Bordo caldo o freddo?', false, ['fid7', 'fid7']]]);
  assert.ok(!existsSync(s.wt) && !s.inElenco(), si.out);
});

test('orchestra togli, lavoro non fuso: dice quali domande non arriveranno, e non ne apre', () => {
  const s = scena('fermo');
  const r = s.togli('ok');
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /lavoro non fuso: all’owner non arrivano le domande sui rilievi corretti \(«Bordo caldo o freddo\?»\)/);
  assert.deepEqual(s.arrivate(), []);
  assert.ok(!existsSync(s.wt) && !s.inElenco());
});

test('domande: con la parte del server ancora fuori da main si rifiuta; fuso anche quella, apre e se la ricorda', () => {
  const s = scena('fuso');
  const server = repo(join(s.base, 'filo-security'));
  scrivi(join(server, 'functions', 'tools', 'server-pubblica.js'), '');
  commit(server, 'base');
  g(server, 'update-ref', 'refs/remotes/origin/main', 'HEAD');
  g(server, 'checkout', '-q', '-b', 'claude/sette');
  scrivi(join(server, 'functions', 'x.js'), '');
  commit(server, 'parte del server');
  const no = s.domande('ok');
  assert.equal(no.code, 1, no.out);
  assert.match(no.out, /La parte del server non è ancora su main/);
  assert.deepEqual(s.arrivate(), []);
  g(server, 'update-ref', 'refs/remotes/origin/main', 'HEAD');
  const si = s.domande('ok');
  assert.equal(si.code, 0, si.out);
  assert.equal(s.arrivate().length, 1);
  assert.deepEqual(JSON.parse(readFileSync(s.registro, 'utf8'))['claude/sette'].domandeAperte, [{ chiave: chiaveRilievo(corretto), id: 'D-9' }]);
});
