// I due casi del rilievo del giro 1 su porta-ramo, rifatti coi comandi che lancia chi lavora; e che niente di non committato si perda.

import { test, expect } from '@playwright/test';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { cloneDelServer, committa, git, lancia, scrivi } from './aiuti.mjs';

const pulito = (clone) => expect(git(clone, 'status', '--porcelain')).toBe('');

for (const conAdd of [false, true]) {
  test(`conflitto risolto tenendo la versione di qui${conAdd ? ' (con git add)' : ''}: rilanciato, niente da portare e clone pulito`, () => {
    const { app, clone } = cloneDelServer();
    committa(clone, 'f.txt', 'di qui\n');
    const punta = git(clone, 'rev-parse', 'HEAD');
    const fermo = lancia(app, 'porta-ramo', clone, 'worker/primo');
    expect(fermo.code).toBe(1);
    expect(fermo.testo).toContain('conflitto in f.txt');
    // Rilanciato senza risolvere: i segni di conflitto non finiscono in un commit.
    expect(lancia(app, 'porta-ramo', clone, 'worker/primo').testo).toContain('segni di conflitto');
    // Un altro tentativo intanto non passa davanti.
    expect(lancia(app, 'porta-ramo', clone, 'worker/secondo').code).toBe(1);
    scrivi(clone, 'f.txt', 'di qui\n');
    if (conAdd) git(clone, 'add', 'f.txt');
    const r = lancia(app, 'porta-ramo', clone, 'worker/primo');
    expect(r.code, r.testo).toBe(0);
    expect(r.testo).toContain('Niente da portare');
    expect(git(clone, 'rev-parse', 'HEAD')).toBe(punta);
    pulito(clone);
    const poi = lancia(app, 'porta-ramo', clone, 'worker/secondo');
    expect(poi.code, poi.testo).toBe(0);
    expect(readFileSync(join(clone, 'altro.txt'), 'utf8')).toBe('secondo\n');
    pulito(clone);
  });
}

for (const pronte of [false, true]) {
  test(`dopo un «Niente da portare», modifiche ${pronte ? 'pronte per il commit' : 'aperte'}: l'altro tentativo si ferma e non le tocca`, () => {
    const { app, clone } = cloneDelServer();
    expect(lancia(app, 'porta-ramo', clone, 'worker/primo').code).toBe(0);
    expect(lancia(app, 'porta-ramo', clone, 'worker/primo').testo).toContain('Niente da portare');
    const punta = git(clone, 'rev-parse', 'HEAD');
    scrivi(clone, 'f.txt', 'a mano\n');
    if (pronte) git(clone, 'add', 'f.txt');
    const r = lancia(app, 'porta-ramo', clone, 'worker/secondo');
    expect(r.code, r.testo).toBe(1);
    expect(r.testo).toContain('modifiche fuori dai commit');
    expect(git(clone, 'rev-parse', 'HEAD')).toBe(punta);
    expect(readFileSync(join(clone, 'f.txt'), 'utf8')).toBe('a mano\n');
    git(clone, 'commit', '-qam', 'a mano');
    expect(lancia(app, 'porta-ramo', clone, 'worker/secondo').code).toBe(0);
    expect(existsSync(join(clone, 'altro.txt'))).toBe(true);
    expect(git(clone, 'show', '--name-only', '--format=%s', 'HEAD')).toBe('worker/secondo portato sul ramo nuovo\n\naltro.txt');
  });
}

test('conflitto risolto davvero, e uno annullato: il lavoro arriva una volta sola', () => {
  const { app, clone } = cloneDelServer();
  committa(clone, 'f.txt', 'di qui\n');
  expect(lancia(app, 'porta-ramo', clone, 'worker/primo').code).toBe(1);
  git(clone, 'reset', '-q', '--hard');
  expect(lancia(app, 'porta-ramo', clone, 'worker/secondo').code).toBe(0);
  expect(lancia(app, 'porta-ramo', clone, 'worker/primo').code).toBe(1);
  scrivi(clone, 'f.txt', 'di qui\nprimo\n');
  const r = lancia(app, 'porta-ramo', clone, 'worker/primo');
  expect(r.code, r.testo).toBe(0);
  expect(git(clone, 'log', '-1', '--format=%s')).toBe('worker/primo portato sul ramo nuovo');
  expect(readFileSync(join(clone, 'f.txt'), 'utf8')).toBe('di qui\nprimo\n');
  pulito(clone);
});

test('main del clone, il ramo di un altro e un tentativo di un altro lavoro restano fuori', () => {
  const { app, clone } = cloneDelServer();
  git(clone, 'update-ref', 'refs/remotes/origin/worker/altrui', 'main');
  for (const ramo of ['worker/altrui', 'main', '--abort', '../x']) expect(lancia(app, 'porta-ramo', clone, ramo).code, ramo).toBe(1);
  for (const dove of ['main', 'v1']) {
    git(clone, 'checkout', '-q', dove);
    const punta = git(clone, 'rev-parse', 'HEAD');
    expect(lancia(app, 'porta-ramo', clone, 'worker/secondo').code).toBe(1);
    expect(lancia(app, 'punta-nuova', clone).code).toBe(1);
    expect(git(clone, 'rev-parse', 'HEAD')).toBe(punta);
  }
});
