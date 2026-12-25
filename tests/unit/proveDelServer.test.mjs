// #3970: in un lavoro server finish:check corre anche le prove del server, e la critica ne porta i rossi col confronto con
// main. Senza un esito per i commit di adesso la critica non parte; un guasto o un rosso di main non ferma nessuno.
// Il server qui è finto: del suo codice in Filo non entra niente.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cartellaTemporanea, togliCartella } from '../helpers/percorsi.mjs';
import { esitoProveServer, provaDelServer, trovaRossi } from '../../scripts/lib/prove-del-server.mjs';
import { fileProveServer, lavoroServer, proveServerPerIlVerdetto, testoProveMancanti } from '../../scripts/lib/registro-prove-server.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const RAMO = 'worker/w1';
const git = (dir, ...args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t.invalid', '-c', 'commit.gpgsign=false', ...args], { cwd: dir, encoding: 'utf8' }).trim();
const scrivi = (dir, rel, testo) => { mkdirSync(dirname(join(dir, rel)), { recursive: true }); writeFileSync(join(dir, rel), testo); };
const salva = (dir, msg) => { git(dir, 'add', '-A'); git(dir, 'commit', '-q', '--no-verify', '-m', msg); return git(dir, 'rev-parse', 'HEAD'); };
const prova = (titolo, corpo = '') => `require('node:test').test('${titolo}', () => { ${corpo} });\n`;
const ROSSO = "throw new Error('no');";
// La regola del server, ridotta a ciò che serve qui: i nomi dal TAP e il confronto con main.
const REGOLA = `const fileDi = (p) => p.slice(p.lastIndexOf('/functions/') + 1);
exports.rossiDalRegistro = (t) => [...t.matchAll(/^not ok \\d+ - (.*)\\n[\\s\\S]*?location: '(.*?):\\d+:\\d+'/gm)].map((m) => fileDi(m[2]) + ' › ' + m[1]);
exports.confrontaRossi = (ramo, main) => ({ nuovi: ramo.filter((x) => !main.includes(x)), ereditati: ramo.filter((x) => main.includes(x)) });
`;

/** Un'app e un server finti, coi rami omonimi del lavoro; `suMain` e `sulRamo`: i file delle functions. */
function scena(suMain, sulRamo) {
  const base = cartellaTemporanea('filo-3970-prove-server-');
  const app = join(base, 'app');
  const clone = join(base, 'filo-security');
  mkdirSync(app); mkdirSync(clone);
  git(app, 'init', '-q', '-b', RAMO);
  scrivi(app, 'src/a.js', '1\n');
  salva(app, 'lavoro');
  git(app, 'update-ref', 'refs/remotes/origin/main', 'HEAD');
  git(clone, 'init', '-q', '-b', 'main');
  scrivi(clone, '.gitignore', 'node_modules\n');
  scrivi(clone, 'functions/package.json', JSON.stringify({ name: 'finto', scripts: { test: 'node --test' }, engines: { node: process.versions.node.split('.')[0] } }));
  scrivi(clone, 'functions/src/routine/rossiEreditati.js', REGOLA);
  scrivi(clone, 'functions/tools/server-fondi.js', '');
  for (const [f, t] of Object.entries(suMain)) scrivi(clone, `functions/${f}`, t);
  salva(clone, 'main');
  mkdirSync(join(clone, 'functions/node_modules'));
  git(clone, 'update-ref', 'refs/remotes/origin/main', 'HEAD');
  git(clone, 'checkout', '-q', '-b', RAMO);
  for (const [f, t] of Object.entries(sulRamo)) scrivi(clone, `functions/${f}`, t);
  salva(clone, 'parte server');
  const lavoro = () => lavoroServer(app, { cartella: () => join(clone, 'functions'), marcatore: () => ({ principale: base }) });
  const corri = () => provaDelServer({ root: app, app: git(app, 'rev-parse', 'HEAD'), lavoro: lavoro() });
  const campo = () => proveServerPerIlVerdetto(app, git(app, 'rev-parse', 'HEAD'), { lavoro: lavoro() });
  return { base, app, clone, lavoro, corri, campo, chiudi: () => togliCartella(base) };
}

test('coi rami veri: il rosso del ramo ferma i controlli, quello che ha anche main no, e la critica porta tutti e due', () => {
  const s = scena({ 'test/vecchia.test.js': prova('rossa da prima', ROSSO), 'test/buona.test.js': prova('buona') },
    { 'test/buona.test.js': prova('buona', ROSSO), 'test/nuova.test.js': prova('nuova', ROSSO) });
  try {
    assert.deepEqual(s.campo(), { manca: true }, 'prima della corsa la critica non parte');
    const e = s.corri();
    assert.equal(e.rosso, true, e.testo);
    assert.match(e.testo, /buona\.test\.js › buona/);
    assert.match(e.testo, /nuova\.test\.js › nuova/);
    assert.doesNotMatch(e.testo, /rossa da prima/, 'un rosso di main non è del ramo');
    const { campo } = s.campo();
    assert.deepEqual([...campo.rossi].sort(), ['functions/test/buona.test.js › buona', 'functions/test/nuova.test.js › nuova', 'functions/test/vecchia.test.js › rossa da prima']);
    assert.deepEqual(campo.rossiMain, ['functions/test/vecchia.test.js › rossa da prima']);
    assert.equal(campo.server, git(s.clone, 'rev-parse', RAMO));
    assert.equal(git(s.app, 'status', '--porcelain'), '', 'del server nel ramo dell’app non resta niente');
    assert.equal(git(s.clone, 'worktree', 'list').split('\n').length, 1, 'le copie si tolgono');
    const ancora = s.corri();
    assert.match(ancora.testo, /esito già salvato/, 'sugli stessi commit non si ricorre');
    assert.equal(ancora.rosso, true);
  } finally { s.chiudi(); }
});

test('verdi: la critica parte senza campo, e un commit di codice dopo la corsa la rende vecchia, una prova del giro no', () => {
  const s = scena({ 'test/buona.test.js': prova('buona') }, { 'src/x.js': '' });
  try {
    assert.equal(s.corri().rosso, false);
    assert.deepEqual(s.campo(), { campo: null });
    scrivi(s.app, 'tests/verifica/3970/giro1-r1-x.spec.mjs', '1');
    salva(s.app, 'prove del giro');
    scrivi(s.clone, 'functions/test/verifica-3970-giro1-r1-x.test.js', prova('x', ROSSO));
    salva(s.clone, 'prove del giro sul server');
    assert.deepEqual(s.campo(), { campo: null }, 'le prove del giro non cambiano l’esito');
    assert.equal(s.corri().rosso, false, 'e il loro rosso è un rilievo di chi verifica, non un rosso del lavoro');
    scrivi(s.clone, 'functions/src/x.js', '1');
    salva(s.clone, 'altro codice del server');
    assert.deepEqual(s.campo(), { manca: true });
  } finally { s.chiudi(); }
});

test('un rosso del ramo già corretto su main del server non è un rosso del lavoro', () => {
  const s = scena({ 'test/vecchia.test.js': prova('vecchia', ROSSO) }, { 'src/x.js': '' });
  try {
    git(s.clone, 'checkout', '-q', 'main');
    scrivi(s.clone, 'functions/test/vecchia.test.js', prova('vecchia'));
    salva(s.clone, 'main corregge');
    git(s.clone, 'update-ref', 'refs/remotes/origin/main', 'HEAD');
    git(s.clone, 'checkout', '-q', RAMO);
    const e = s.corri();
    assert.equal(e.rosso, false, e.testo);
    assert.deepEqual(s.campo(), { campo: null });
  } finally { s.chiudi(); }
});

test('una corsa che non riesce lo dice, non ferma i controlli né la critica, e la volta dopo si riprova', () => {
  const s = scena({ 'test/buona.test.js': prova('buona') }, { 'src/x.js': '' });
  try {
    scrivi(s.clone, 'functions/package.json', JSON.stringify({ name: 'finto', scripts: {} }));
    salva(s.clone, 'senza prove');
    const e = s.corri();
    assert.equal(e.rosso, false);
    assert.match(e.testo, /Prove del server non corse: .*rosse sul ramo senza un nome/);
    assert.match(s.campo().nonRiuscita, /senza un nome/);
    assert.doesNotMatch(s.corri().testo, /esito già salvato/);
  } finally { s.chiudi(); }
});

test('una corsa ferma a metà non vale come verde', () => {
  const s = scena({ 'test/buona.test.js': prova('buona') }, { 'src/x.js': '' });
  try {
    s.corri();
    const f = fileProveServer(s.app);
    writeFileSync(f, JSON.stringify({ ...JSON.parse(readFileSync(f, 'utf8')), inCorso: true }));
    assert.deepEqual(s.campo(), { manca: true });
    assert.match(testoProveMancanti('/x/prove-server.mjs'), /^critica non registrata: è un lavoro server[\s\S]*node "\/x\/prove-server\.mjs"$/);
  } finally { s.chiudi(); }
});

test('fuori da un clone di worker, o senza parte nel server, il passo non c’è', () => {
  const s = scena({ 'test/buona.test.js': prova('buona') }, { 'src/x.js': '' });
  try {
    const cartella = () => join(s.clone, 'functions');
    assert.equal(lavoroServer(s.app, { cartella, marcatore: () => null }), null, 'sul PC dell’owner');
    assert.equal(lavoroServer(s.app, { cartella: () => '', marcatore: () => ({}) }), null);
    git(s.clone, 'reset', '-q', '--hard', 'refs/remotes/origin/main');
    assert.equal(s.lavoro(), null, 'un ramo del server senza commit suoi');
    assert.equal(provaDelServer({ root: s.app, app: 'x', lavoro: null }), null);
    assert.equal(proveServerPerIlVerdetto(s.app, 'x', { lavoro: null }), null);
  } finally { s.chiudi(); }
});

test('un rosso che da solo non si ripete non conta, e su main non si corre niente per lui', () => {
  const A = 'functions/test/a.test.js › di tempi';
  const corse = [];
  const copie = { ramo: () => ({ c: 'ramo' }), fusione: () => ({ c: 'fusione' }), main: () => ({ c: 'main' }) };
  const corri = (x) => { corse.push([x.c, x.file]); return x.c === 'ramo' ? { verde: false, uscita: A } : { verde: true, uscita: '' }; };
  assert.deepEqual(trovaRossi({ corri, leggi: () => (t) => [t], copie, inMain: () => true }), { rossi: [], rossiMain: [], instabili: [A] });
  assert.deepEqual(corse, [['ramo', undefined], ['fusione', ['functions/test/a.test.js']]]);
  assert.match(esitoProveServer({ reg: { rossi: [] }, instabili: [A] }).testo, /Rossi una volta e non ripetuti/);
});

test('le due strade: finish:check le corre dopo gli unit e resta rosso, la critica ne porta l’esito o si ferma', () => {
  const finish = readFileSync(join(ROOT, 'scripts', 'finish-local.mjs'), 'utf8');
  assert.match(finish, /provaDelServer\(\{ root: ROOT, app: shaProvato/);
  assert.match(finish, /if \(serverRosso\) \{[^\n]*process\.exit\(1\)/);
  const record = readFileSync(join(ROOT, 'scripts', 'lib', 'dispatch-record.mjs'), 'utf8');
  assert.match(record, /if \(proveServer && proveServer\.manca\) return \{ rejected: true/);
  assert.match(record, /deliverToChannel\('verdict', \{[\s\S]*?proveServer: proveServer\.campo[\s\S]*?\}\);/);
});
