// «Sta dentro Filo?» (#3577): chi scrive una chiave o il testo di un feedback deve sentirsi dire di no per ogni cartella
// che il salvataggio pubblica, da qualunque copia parta e con qualunque nome ci arrivi.

import { after, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, readdirSync, symlinkSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { canonicoVero, dentroIlRepo, sottoLaCartella } from '../../scripts/lib/dentro-il-repo.mjs';
import { cartellaTemporanea, togliCartella } from '../helpers/percorsi.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const casa = cartellaTemporanea('filo-dentro-');
after(() => togliCartella(casa));
const git = (cwd, ...a) => execFileSync('git', ['-c', 'user.name=p', '-c', 'user.email=p@p', ...a], { cwd, stdio: 'pipe' });
const repo = (nome, origin) => {
  const d = join(casa, nome);
  mkdirSync(join(d, 'docs'), { recursive: true });
  writeFileSync(join(d, 'docs', 'uno.md'), 'x\n');
  git(d, 'init', '-q');
  git(d, 'add', '-A');
  git(d, 'commit', '-qm', 'uno');
  if (origin) git(d, 'remote', 'add', 'origin', origin);
  return d;
};

const filo = repo('Filo', 'https://github.com/prova/Filo.git');
const copia = join(casa, 'copie', 'a');
git(filo, 'worktree', 'add', '-q', copia, '-b', 'claude/a');
const fuori = join(casa, 'chiavi');
mkdirSync(fuori);

describe('dentro Filo', () => {
  test('la sua cartella, quelle sotto anche se non ci sono ancora, e un nome che comincia per due punti', () => {
    for (const d of [filo, join(filo, 'docs'), join(filo, 'nuova', 'altra'), join(filo, '..chiavi'), join(filo, 'docs', 'uno.md')]) assert.equal(dentroIlRepo(d, filo), true, d);
    for (const d of [casa, fuori, `${filo}-altro`, join(casa, 'non c\'è')]) assert.equal(dentroIlRepo(d, filo), false, d);
  });

  test('da una copia di lavoro la cartella principale, e viceversa', () => {
    assert.equal(dentroIlRepo(join(filo, 'docs'), copia), true);
    assert.equal(dentroIlRepo(join(copia, 'nuova'), filo), true);
  });

  test('un collegamento che porta dentro, anche verso una cartella ancora da creare', () => {
    const link = join(casa, 'collegamento');
    symlinkSync(join(filo, 'docs'), link, 'junction');
    assert.equal(dentroIlRepo(link, filo), true);
    assert.equal(dentroIlRepo(join(link, 'nuova'), filo), true);
    assert.equal(canonicoVero(join(link, 'nuova')), join(canonicoVero(filo), 'docs', 'nuova'));
    assert.equal(sottoLaCartella(link, filo), true);
  });

  test('un altro clone dello stesso repo, con l\'indirizzo scritto in un altro modo; un repo diverso no', () => {
    for (const [i, url] of ['git@github.com:prova/filo.git', 'http://proxy@127.0.0.1:99/git/prova/Filo/'].entries()) assert.equal(dentroIlRepo(repo(`clone ${i}`, url), filo), true, url);
    assert.equal(dentroIlRepo(repo('server', 'https://github.com/prova/filo-security.git'), filo), false);
    assert.equal(dentroIlRepo(repo('senza origin'), repo('nemmeno questo')), false);
  });

  test('un GIT_DIR ereditato da un hook non fa sembrare tutto dentro', () => {
    const prima = process.env.GIT_DIR;
    process.env.GIT_DIR = join(filo, '.git');
    try { assert.equal(dentroIlRepo(fuori, filo), false); } finally { if (prima === undefined) delete process.env.GIT_DIR; else process.env.GIT_DIR = prima; }
  });
});

// Ognuno se la riscriveva, e sbagliavano tutti allo stesso modo.
test('nessun altro script si riscrive la domanda', () => {
  const file = ['scripts', 'scripts/lib'].flatMap((d) => readdirSync(join(ROOT, d)).filter((f) => f.endsWith('.mjs')).map((f) => `${d}/${f}`));
  const copie = file.filter((f) => f !== 'scripts/lib/dentro-il-repo.mjs' && /startsWith\('\.\.'\) && !(path\.)?isAbsolute\(/.test(readFileSync(join(ROOT, f), 'utf8')));
  assert.deepEqual(copie, []);
});
