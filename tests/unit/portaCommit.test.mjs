// I passi di git che lo strumento fa al posto dei ruoli (#1647, D-359), dalla riga di comando vera e su depositi veri.
// Rosso senza il lavoro: il canale non conosce porta-commit, porta-ramo e punta-nuova.

import '../helpers/senzaSessione.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cartellaTemporanea, togliCartella } from '../helpers/percorsi.mjs';
import { checkDelivery, clearExpectation, ensureSessionExcludes, writeExpectation } from '../../scripts/lib/branch-integrity.mjs';

const CANALE = fileURLToPath(new URL('../../scripts/routine-channel.mjs', import.meta.url));
const ASSEGNATO = 'worker/1736-20261204T090107Z';
const SERVER = 'https://github.com/sathyaram1/filo-security.git';

const git = (cwd, ...a) => execFileSync('git', ['-c', 'core.autocrlf=false', ...a], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const committa = (cwd, file, testo) => {
  writeFileSync(join(cwd, file), testo);
  git(cwd, 'add', '-A'); git(cwd, 'commit', '-qm', file);
  return git(cwd, 'rev-parse', 'HEAD');
};
function nasci(base, nome) {
  const dir = join(base, nome);
  mkdirSync(dir);
  git(dir, 'init', '-q', '--initial-branch=main');
  git(dir, 'config', 'user.email', 't@t'); git(dir, 'config', 'user.name', 't');
  git(dir, 'config', 'core.autocrlf', 'false'); git(dir, 'config', 'commit.gpgsign', 'false');
  return dir;
}
const lancia = (root, args, cwd = root) => {
  const r = spawnSync(process.execPath, [CANALE, ...args], {
    cwd, encoding: 'utf8', env: { ...process.env, FILO_REPO_ROOT: root, FILO_TOOLS_ROOT: root, FILO_NO_BEAT: '1' },
  });
  return { code: r.status, testo: `${r.stdout}${r.stderr}` };
};

/** La cartella posizionata sul ramo assegnato, e un worktree su un ramo suo. */
function app(t, { attesa = true } = {}) {
  const base = cartellaTemporanea('filo-porta-');
  t.after(() => togliCartella(base));
  const work = nasci(base, 'work');
  committa(work, 'f.txt', 'uno\ndue\ntre\n');
  git(work, 'checkout', '-q', '-b', ASSEGNATO);
  ensureSessionExcludes(work);
  if (attesa) writeExpectation(work, { branch: ASSEGNATO, id: 'fid' });
  const wt = join(base, 'altro');
  git(work, 'worktree', 'add', '-q', wt, '-b', 'claude/altro');
  return { work, wt };
}

test('porta-commit: i commit fatti in un altro worktree arrivano sul ramo assegnato, in ordine, da qualunque cartella', (t) => {
  const { work, wt } = app(t);
  const a = committa(wt, 'a.txt', 'a\n');
  const b = committa(wt, 'b.txt', 'b\n');
  const fermo = checkDelivery(work, ASSEGNATO);
  assert.equal(fermo.ok, false);
  // Il comando è quello che il rifiuto scrive.
  const args = fermo.reason.match(/routine-channel\.mjs (porta-commit [0-9a-f ]+)`/)[1].split(' ');
  const r = lancia(work, args, wt);
  assert.equal(r.code, 0, r.testo);
  assert.equal(git(work, 'log', '--reverse', '--format=%s', 'main..HEAD'), 'a.txt\nb.txt');
  assert.equal(git(work, 'rev-parse', '--abbrev-ref', 'HEAD'), ASSEGNATO);
  assert.equal(checkDelivery(work, ASSEGNATO).ok, true, 'e la consegna adesso parte');
  // Ripetuto non fa doppioni.
  const di_nuovo = lancia(work, ['porta-commit', a, b]);
  assert.equal(di_nuovo.code, 0, di_nuovo.testo);
  assert.match(di_nuovo.testo, /li ha già/);
  assert.equal(git(work, 'rev-list', '--count', 'main..HEAD'), '2');
});

test('porta-commit: fuori dal ramo assegnato ci torna e porta da sé i commit del lavoro, anche da main e da una HEAD staccata', (t) => {
  for (const dove of [['checkout', '-q', '-b', 'claude/x'], ['checkout', '-q', 'main'], ['checkout', '-q', '--detach']]) {
    const { work } = app(t);
    git(work, ...dove);
    committa(work, 'mio.txt', 'mio\n');
    const r = lancia(work, ['porta-commit']);
    assert.equal(r.code, 0, `${dove.join(' ')}: ${r.testo}`);
    assert.equal(git(work, 'rev-parse', '--abbrev-ref', 'HEAD'), ASSEGNATO);
    assert.equal(readFileSync(join(work, 'mio.txt'), 'utf8'), 'mio\n');
  }
});

test('porta-commit: un conflitto si risolve e si rilancia, i commit dopo arrivano lo stesso e la consegna non li chiede più', (t) => {
  const { work, wt } = app(t);
  committa(work, 'f.txt', 'uno\ndue qui\ntre\n');
  const a = committa(wt, 'f.txt', 'uno\ndue là\ntre\n');
  const b = committa(wt, 'b.txt', 'b\n');
  const r = lancia(work, ['porta-commit', a, b]);
  assert.equal(r.code, 1);
  assert.match(r.testo, /conflitto in f\.txt/);
  const presto = lancia(work, ['porta-commit']);
  assert.equal(presto.code, 1, 'coi segni ancora dentro non chiude');
  assert.match(presto.testo, /restano segni di conflitto in f\.txt/);
  writeFileSync(join(work, 'f.txt'), 'uno\ndue qui e là\ntre\n');
  const fine = lancia(work, ['porta-commit']);
  assert.equal(fine.code, 0, fine.testo);
  assert.equal(readFileSync(join(work, 'f.txt'), 'utf8'), 'uno\ndue qui e là\ntre\n');
  assert.ok(existsSync(join(work, 'b.txt')), 'il resto della fila');
  assert.equal(git(work, 'status', '--porcelain'), '');
  assert.equal(checkDelivery(work, ASSEGNATO).ok, true, 'la copia col contenuto cambiato conta come portata');
});

test('porta-commit: un conflitto risolto tenendo la versione di qui non blocca la fila', (t) => {
  const { work, wt } = app(t);
  committa(work, 'f.txt', 'uno\ndue qui\ntre\n');
  const a = committa(wt, 'f.txt', 'uno\ndue là\ntre\n');
  const b = committa(wt, 'b.txt', 'b\n');
  for (const [i, lista] of [[a, b], [a]].entries()) {
    if (i) git(work, 'reset', '-q', '--hard', 'HEAD~2');
    assert.equal(lancia(work, ['porta-commit', ...lista]).code, 1);
    writeFileSync(join(work, 'f.txt'), 'uno\ndue qui\ntre\n');
    const fine = lancia(work, ['porta-commit']);
    assert.equal(fine.code, 0, fine.testo);
    assert.equal(git(work, 'status', '--porcelain'), '');
    assert.equal(git(work, 'log', '--format=%b', 'main..HEAD').includes('Conflicts'), false);
    assert.equal(existsSync(join(work, 'b.txt')), i === 0);
  }
});

test('porta-commit si ferma senza toccare niente: modifiche aperte, commit inventati, opzioni, fusioni, nessun commit, un’operazione a metà', (t) => {
  const { work, wt } = app(t);
  const a = committa(wt, 'a.txt', 'a\n');
  const punta = git(work, 'rev-parse', 'HEAD');
  const no = (args, perche) => {
    const r = lancia(work, ['porta-commit', ...args]);
    assert.equal(r.code, 1, `${args}: ${r.testo}`);
    assert.match(r.testo, perche);
    assert.equal(git(work, 'rev-parse', 'HEAD'), punta);
  };
  no([], /di' quali commit/);
  no(['deadbeefdeadbeef'], /non è un commit di questo deposito/);
  no(['HEAD~1'], /non è un commit/);
  no(['--abort'], /Campo non capito/);
  writeFileSync(join(work, 'aperto.txt'), 'x\n');
  no([a], /modifiche fuori dai commit/);
  git(work, 'add', '-A'); git(work, 'stash', '-q');
  git(wt, 'checkout', '-q', '-b', 'ramo2', 'HEAD~1'); committa(wt, 'c.txt', 'c\n');
  git(wt, 'merge', '-q', '--no-edit', 'claude/altro');
  no([git(wt, 'rev-parse', 'HEAD')], /è una fusione/);
  writeFileSync(join(work, '.git', 'MERGE_HEAD'), `${a}\n`);
  no([a], /una fusione è a metà/);
});

test('porta-commit senza sapere qual è il ramo assegnato lavora sul ramo in cui sta, mai sulla linea principale', (t) => {
  const { work, wt } = app(t, { attesa: false });
  const a = committa(wt, 'a.txt', 'a\n');
  assert.equal(lancia(work, ['porta-commit', a]).code, 0);
  assert.ok(existsSync(join(work, 'a.txt')));
  git(work, 'checkout', '-q', 'main');
  const r = lancia(work, ['porta-commit', a]);
  assert.equal(r.code, 1);
  assert.match(r.testo, /linea principale/);
});

test('porta-commit prende solo i commit nati qui durante il lavoro: quelli scaricati e quelli di prima si rifiutano, a nome e da sé', (t) => {
  const { work, wt } = app(t);
  // Il lavoro di un altro, scaricato mentre questo lavoro è in corso: la data del commit è di adesso.
  const altri = nasci(resolve(work, '..'), 'altri');
  git(altri, 'fetch', '-q', work, 'main'); git(altri, 'reset', '-q', '--hard', 'FETCH_HEAD');
  const straniero = committa(altri, 'straniero.txt', 'x\n');
  git(work, 'fetch', '-q', altri, 'main:refs/remotes/origin/worker/altri');
  const punta = git(work, 'rev-parse', 'HEAD');
  const mio = committa(wt, 'mio.txt', 'mio\n');
  for (const lista of [[straniero], [mio, straniero]]) {
    const r = lancia(work, ['porta-commit', ...lista]);
    assert.equal(r.code, 1, r.testo);
    assert.match(r.testo, /nato qui durante questo lavoro/);
    assert.equal(git(work, 'rev-parse', 'HEAD'), punta, 'niente è entrato, nemmeno il commit buono della lista');
  }
  // Un commit di questo deposito, ma fatto prima dell'inizio del lavoro.
  const attesa = JSON.parse(readFileSync(join(work, '.claude', 'branch-expect.json'), 'utf8'));
  writeFileSync(join(work, '.claude', 'branch-expect.json'), JSON.stringify({ ...attesa, since: new Date(Date.now() + 3600e3).toISOString() }));
  assert.match(lancia(work, ['porta-commit', mio]).testo, /non è nato qui durante questo lavoro/);
  writeFileSync(join(work, '.claude', 'branch-expect.json'), JSON.stringify(attesa));
  // Senza nomi, dalla punta di un altro con sopra un commit mio: arriva solo il mio.
  git(work, 'checkout', '-q', '--detach', straniero);
  committa(work, 'sopra.txt', 'mio\n');
  const r = lancia(work, ['porta-commit']);
  assert.equal(r.code, 0, r.testo);
  assert.equal(git(work, 'log', '--format=%s', 'main..HEAD'), 'sopra.txt');
  assert.equal(existsSync(join(work, 'straniero.txt')), false);
});

test('porta-commit: valgono come nati qui anche i commit corretti, ribasati e di un worktree già tolto', (t) => {
  const { work, wt } = app(t);
  committa(wt, 'a.txt', 'a\n');
  git(wt, 'commit', '-q', '--amend', '-m', 'corretto');
  committa(wt, 'b.txt', 'b\n');
  git(work, 'checkout', '-q', 'main'); committa(work, 'm.txt', 'm\n'); git(work, 'checkout', '-q', ASSEGNATO);
  git(wt, 'rebase', '-q', 'main');
  assert.equal(lancia(work, ['porta-commit', git(wt, 'rev-parse', 'HEAD~1'), git(wt, 'rev-parse', 'HEAD')]).code, 0);
  const terzo = committa(wt, 'c.txt', 'c\n');
  git(work, 'worktree', 'remove', wt);
  const r = lancia(work, ['porta-commit', terzo]);
  assert.equal(r.code, 0, r.testo);
  assert.equal(git(work, 'log', '--reverse', '--format=%s', 'main..HEAD'), 'corretto\nb.txt\nc.txt');
});

/** Un commit di un altro scaricato in `work`, con la stessa identità di chi lavora, come fra due worker. */
function scaricato(work) {
  const altri = nasci(resolve(work, '..'), 'altri');
  git(altri, 'fetch', '-q', work, 'main'); git(altri, 'reset', '-q', '--hard', 'FETCH_HEAD');
  const sha = committa(altri, 'straniero.txt', 'x\n');
  git(work, 'fetch', '-q', altri, 'main:refs/remotes/origin/worker/altri');
  return sha;
}

test('porta-commit: il lavoro di un altro non diventa nato qui rifacendolo con rebase, cherry-pick o amend (#1736)', (t) => {
  const { work, wt } = app(t);
  const straniero = scaricato(work);
  git(work, 'checkout', '-q', 'main'); committa(work, 'm.txt', 'm\n'); git(work, 'checkout', '-q', ASSEGNATO);
  const punta = git(work, 'rev-parse', 'HEAD');
  const rifai = {
    rebase: () => { git(wt, 'checkout', '-q', '--detach', straniero); git(wt, 'rebase', '-q', 'main'); },
    'cherry-pick': () => { git(wt, 'checkout', '-q', '--detach', 'main'); git(wt, 'cherry-pick', straniero); },
    amend: () => { git(wt, 'checkout', '-q', '--detach', straniero); git(wt, 'commit', '-q', '--amend', '-m', 'mio'); },
    'amend con autore nuovo': () => { git(wt, 'checkout', '-q', '--detach', straniero); git(wt, 'commit', '-q', '--amend', '--reset-author', '-m', 'mio'); },
  };
  for (const [come, fai] of Object.entries(rifai)) {
    fai();
    const copia = git(wt, 'rev-parse', 'HEAD');
    assert.notEqual(copia, straniero);
    const r = lancia(work, ['porta-commit', copia]);
    assert.equal(r.code, 1, `${come}: ${r.testo}`);
    assert.match(r.testo, /è rifatto qui .* da un commit che non è nato in questo lavoro/, come);
    assert.equal(git(work, 'rev-parse', 'HEAD'), punta);
  }
  // Senza nomi: il mio arriva, la copia resta dov'è e lo strumento lo dice.
  git(work, 'checkout', '-q', '--detach', straniero); git(work, 'rebase', '-q', 'main');
  const copia = git(work, 'rev-parse', 'HEAD');
  committa(work, 'sopra.txt', 'mio\n');
  const r = lancia(work, ['porta-commit']);
  assert.equal(r.code, 0, r.testo);
  assert.match(r.testo, new RegExp(`Lasciati dove sono, .*: ${copia.slice(0, 12)}\\.`));
  assert.ok(existsSync(join(work, 'sopra.txt')));
  assert.equal(existsSync(join(work, 'straniero.txt')), false);
});

test('porta-commit: un commit mio resta mio dopo un amend che cambia autore e titolo, e uno del ramo del lavoro anche se scaricato', (t) => {
  const { work, wt } = app(t);
  // Il ramo del lavoro ripreso da origin: il suo commit è scaricato, e un rebase altrove lo rifà con un conflitto risolto.
  const altri = nasci(resolve(work, '..'), 'altri');
  git(altri, 'fetch', '-q', work, 'main'); git(altri, 'reset', '-q', '--hard', 'FETCH_HEAD');
  committa(altri, 'f.txt', 'uno\ndue prima\ntre\n');
  git(work, 'fetch', '-q', altri, 'main'); git(work, 'reset', '-q', '--hard', 'FETCH_HEAD');
  git(wt, 'checkout', '-q', '--detach', ASSEGNATO);
  git(work, 'checkout', '-q', 'main'); committa(work, 'f.txt', 'uno\ndue main\ntre\n'); git(work, 'checkout', '-q', ASSEGNATO);
  assert.throws(() => git(wt, 'rebase', '-q', 'main'));
  writeFileSync(join(wt, 'f.txt'), 'uno\ndue main e prima\ntre\n'); git(wt, 'add', '-A');
  git(wt, '-c', 'core.editor=true', 'rebase', '--continue');
  assert.deepEqual(checkDelivery(work, ASSEGNATO).altrove.commit, [git(wt, 'rev-parse', 'HEAD')], 'la consegna lo vede ancora');
  committa(wt, 'a.txt', 'a\n');
  git(wt, 'commit', '-q', '--amend', '--author=Altro <a@a>', '--date=2020-01-01T00:00:00Z', '-m', 'corretto');
  const r = lancia(work, ['porta-commit', git(wt, 'rev-parse', 'HEAD')]);
  assert.equal(r.code, 0, r.testo);
  assert.equal(git(work, 'log', '-1', '--format=%s'), 'corretto');
});

/** Il clone del server sul ramo del lavoro, con le punte di due tentativi di prima e di un lavoro altrui fra i rami remoti. */
function server(t) {
  const base = cartellaTemporanea('filo-porta-server-');
  t.after(() => togliCartella(base));
  const root = nasci(base, 'app');
  committa(root, 'x.txt', 'x\n');
  const clone = nasci(base, 'filo-security');
  git(clone, 'remote', 'add', 'origin', SERVER);
  committa(clone, 'f.txt', 'base\n');
  git(clone, 'checkout', '-q', '-b', 'vecchio');
  committa(clone, 'lavoro.txt', 'prima\n'); committa(clone, 'f.txt', 'vecchio\n');
  git(clone, 'update-ref', 'refs/remotes/origin/worker/V-1', 'HEAD');
  git(clone, 'checkout', '-q', '-b', 'secondo', 'main');
  committa(clone, 'altro.txt', 'secondo\n');
  git(clone, 'update-ref', 'refs/remotes/origin/worker/V-2', 'HEAD');
  git(clone, 'update-ref', 'refs/remotes/origin/worker/ALTRUI-1', 'HEAD');
  git(clone, 'checkout', '-q', '-b', 'worker/N-2', 'main');
  writeExpectation(root, { branch: 'worker/N-2', id: 'fid', tentativi: ['worker/V-1', 'worker/V-2', 'worker/mai'] });
  return { root, clone };
}

test('porta-ramo porta solo i tentativi scritti da dispatch, e solo sul ramo di questo lavoro', (t) => {
  const { root, clone } = server(t);
  const punta = git(clone, 'rev-parse', 'HEAD');
  const no = (args, perche) => {
    const r = lancia(root, args);
    assert.equal(r.code, 1, r.testo);
    assert.match(r.testo, perche);
    assert.equal(git(clone, 'rev-parse', 'HEAD'), punta);
    assert.equal(git(clone, 'status', '--porcelain'), '');
  };
  no(['porta-ramo', clone, 'worker/ALTRUI-1'], /non è un tentativo di prima di questo lavoro: si portano solo worker\/V-1, worker\/V-2/);
  writeExpectation(root, { branch: 'worker/N-2', id: 'fid' });
  no(['porta-ramo', clone, 'worker/V-1'], /questa consegna non ne ha/);
  writeExpectation(root, { branch: 'worker/N-3', id: 'fid', tentativi: ['worker/V-1'] });
  for (const args of [['porta-ramo', clone, 'worker/V-1'], ['punta-nuova', clone]]) no(args, /il ramo di questo lavoro è "worker\/N-3"/);
  clearExpectation(root);
  for (const args of [['porta-ramo', clone, 'worker/V-1'], ['punta-nuova', clone]]) no(args, /non so qual è il ramo di questo lavoro/);
});

test('porta-ramo rifiuta il tentativo di un altro feedback anche se l\'elenco della consegna lo nomina (#1736)', (t) => {
  const { root, clone } = server(t);
  const [mio, prima, altrui] = ['worker/mio-20261204T090107Z', 'worker/mio-20261201T090107Z', 'worker/altrui-20261201T090107Z'];
  git(clone, 'checkout', '-q', '-b', mio);
  for (const [ramo, da] of [[prima, 'worker/V-1'], [altrui, 'worker/V-2']]) git(clone, 'update-ref', `refs/remotes/origin/${ramo}`, `refs/remotes/origin/${da}`);
  writeExpectation(root, { branch: mio, id: 'mio', tentativi: [prima, altrui] });
  const punta = git(clone, 'rev-parse', 'HEAD');
  const r = lancia(root, ['porta-ramo', clone, altrui]);
  assert.equal(r.code, 1, r.testo);
  assert.match(r.testo, /è il lavoro di un altro feedback/);
  assert.equal(git(clone, 'rev-parse', 'HEAD'), punta);
  assert.equal(lancia(root, ['porta-ramo', clone, prima]).code, 0);
});

test('porta-ramo: un conflitto risolto tenendo tutta la versione di qui chiude pulito, coi file pronti o no', (t) => {
  for (const pronti of [false, true]) {
    const { root, clone } = server(t);
    // Il tentativo di prima cambia solo f.txt: senza lavoro.txt non resta altro da portare.
    git(clone, 'checkout', '-q', '-b', 'solo', 'main'); committa(clone, 'f.txt', 'vecchio\n');
    git(clone, 'update-ref', 'refs/remotes/origin/worker/V-1', 'HEAD');
    git(clone, 'checkout', '-q', 'worker/N-2');
    const punta = committa(clone, 'f.txt', 'nuovo\n');
    assert.equal(lancia(root, ['porta-ramo', clone, 'worker/V-1']).code, 1);
    assert.match(lancia(root, ['porta-ramo', clone, 'worker/V-2']).testo, /worker\/V-1 è a metà nel clone/);
    writeFileSync(join(clone, 'f.txt'), 'nuovo\n');
    if (pronti) git(clone, 'add', '-A');
    const fine = lancia(root, ['porta-ramo', clone, 'worker/V-1']);
    assert.equal(fine.code, 0, fine.testo);
    assert.match(fine.testo, /Niente da portare/);
    assert.equal(git(clone, 'rev-parse', 'HEAD'), punta);
    assert.equal(git(clone, 'status', '--porcelain'), '');
    assert.equal(lancia(root, ['porta-ramo', clone, 'worker/V-2']).code, 0, 'e il tentativo dopo passa');
    assert.equal(git(clone, 'log', '-1', '--format=%s'), 'worker/V-2 portato sul ramo nuovo');
  }
});

test('porta-ramo: dopo un «Niente da portare» le modifiche aperte fermano il tentativo dopo, e un conflitto annullato si rifà', (t) => {
  const { root, clone } = server(t);
  assert.equal(lancia(root, ['porta-ramo', clone, 'worker/V-1']).code, 0);
  assert.match(lancia(root, ['porta-ramo', clone, 'worker/V-1']).testo, /Niente da portare/);
  const punta = git(clone, 'rev-parse', 'HEAD');
  for (const pronte of [false, true]) {
    writeFileSync(join(clone, 'f.txt'), 'aperta\n');
    if (pronte) git(clone, 'add', '-A');
    const r = lancia(root, ['porta-ramo', clone, 'worker/V-2']);
    assert.equal(r.code, 1, r.testo);
    assert.match(r.testo, /modifiche fuori dai commit/);
    assert.equal(git(clone, 'rev-parse', 'HEAD'), punta);
  }
  git(clone, 'reset', '-q', '--hard', 'main');
  committa(clone, 'f.txt', 'nuovo\n');
  assert.equal(lancia(root, ['porta-ramo', clone, 'worker/V-1']).code, 1);
  git(clone, 'reset', '-q', '--hard');
  assert.match(lancia(root, ['porta-ramo', clone, 'worker/V-1']).testo, /conflitto in f\.txt/, 'si riparte da capo, non «niente da portare»');
});

test('porta-ramo: il tentativo di prima diventa un commit solo sul ramo del clone, anche dopo un conflitto', (t) => {
  const { root, clone } = server(t);
  const r = lancia(root, ['porta-ramo', clone, 'worker/V-1']);
  assert.equal(r.code, 0, r.testo);
  assert.equal(git(clone, 'log', '--format=%s', 'main..HEAD'), 'worker/V-1 portato sul ramo nuovo');
  assert.equal(readFileSync(join(clone, 'lavoro.txt'), 'utf8'), 'prima\n');
  assert.match(lancia(root, ['porta-ramo', clone, 'worker/V-1']).testo, /Niente da portare/);

  git(clone, 'reset', '-q', '--hard', 'main');
  committa(clone, 'f.txt', 'nuovo\n');
  const fermo = lancia(root, ['porta-ramo', clone, 'worker/V-1']);
  assert.equal(fermo.code, 1);
  assert.match(fermo.testo, /conflitto in f\.txt/);
  assert.match(lancia(root, ['porta-ramo', clone, 'worker/V-1']).testo, /restano segni di conflitto/);
  writeFileSync(join(clone, 'f.txt'), 'vecchio e nuovo\n');
  const fine = lancia(root, ['porta-ramo', clone, 'worker/V-1']);
  assert.equal(fine.code, 0, fine.testo);
  assert.equal(git(clone, 'rev-list', '--count', 'main..HEAD'), '2');
  assert.equal(git(clone, 'status', '--porcelain'), '');
});

test('punta-nuova: un commit vuoto sul ramo del clone, e nessuna modifica pronta ci finisce dentro', (t) => {
  const { root, clone } = server(t);
  const prima = git(clone, 'rev-parse', 'HEAD');
  const r = lancia(root, ['punta-nuova', clone]);
  assert.equal(r.code, 0, r.testo);
  assert.equal(git(clone, 'rev-parse', 'HEAD~1'), prima);
  assert.equal(git(clone, 'diff', '--name-only', 'HEAD~1', 'HEAD'), '');
  writeFileSync(join(clone, 'f.txt'), 'pronta\n'); git(clone, 'add', '-A');
  assert.equal(lancia(root, ['punta-nuova', clone]).code, 1);
});

test('nel clone lo strumento lavora solo su filo-security, fuori da Filo e su un ramo di lavoro', (t) => {
  const { root, clone } = server(t);
  const punta = git(clone, 'rev-parse', 'HEAD');
  const no = (args, perche) => { const r = lancia(root, args); assert.equal(r.code, 1, r.testo); assert.match(r.testo, perche); };
  no(['porta-ramo', clone, '--upload-pack=x'], /Campo non capito/);
  no(['porta-ramo', clone, '../x'], /vuole la cartella del clone/);
  no(['porta-ramo', clone, 'worker/mai'], /non c'è origin\/worker\/mai/);
  no(['porta-ramo', clone, 'worker/V-1', 'altro'], /di troppo/);
  no(['punta-nuova', root], /dentro il checkout di Filo/);
  no(['punta-nuova', resolve(clone, '..')], /non c'è un clone/);
  git(clone, 'checkout', '-q', 'main');
  no(['punta-nuova', clone], /serve il ramo del lavoro/);
  git(clone, 'checkout', '-q', 'worker/N-2');
  git(clone, 'remote', 'set-url', 'origin', 'https://github.com/altri/repo.git');
  no(['punta-nuova', clone], /non filo-security/);
  assert.equal(git(clone, 'rev-parse', 'HEAD'), punta);
});
