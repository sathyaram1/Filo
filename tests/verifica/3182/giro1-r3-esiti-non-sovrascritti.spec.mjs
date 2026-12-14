// Verifica #3182 giro 1, rilievo 3: due alberi diversi con modifiche non salvate sullo stesso commit scrivono l'esito
// nello stesso file, e la seconda corsa cancella la prima senza dirlo.
import { test, expect } from '@playwright/test';
import { spawn, execFileSync } from 'node:child_process';
import { appendFileSync, existsSync, readdirSync, symlinkSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';

const RADICE = fileURLToPath(new URL('../../..', import.meta.url));
const ESITI = join(RADICE, 'tests', '.banco');
const elenco = () => (existsSync(ESITI) ? readdirSync(ESITI).filter((f) => f.endsWith('.json') && !f.startsWith('.')) : []);

function albero(nota) {
  const c = join(cartellaTemporanea('filo-verifica-3182-albero-'), 'a');
  execFileSync('git', ['worktree', 'add', '--detach', c, 'HEAD'], { cwd: RADICE, stdio: 'ignore' });
  symlinkSync(join(RADICE, 'node_modules'), join(c, 'node_modules'), process.platform === 'win32' ? 'junction' : 'dir');
  appendFileSync(join(c, 'src', 'pages', 'downloads', 'downloads.js'), `\n// ${nota}\n`);
  return c;
}

const corri = (app) => new Promise((ok) => {
  const p = spawn(process.execPath, [join(RADICE, 'scripts', 'banco.mjs'), '--app', app, 'barra-laterale', '--ripetizioni', '3,3'],
    { cwd: RADICE, stdio: 'inherit' });
  p.on('exit', (c) => ok(c ?? 1));
});

test('r3 due prove su alberi modificati diversi dello stesso commit tengono entrambi gli esiti', async () => {
  test.setTimeout(30 * 60_000);
  const alberi = [albero('prima prova'), albero('seconda prova')];
  try {
    const prima = new Set(elenco());
    for (const a of alberi) await corri(a);
    const nuovi = elenco().filter((f) => !prima.has(f));
    expect(nuovi.length, `esiti nuovi: ${nuovi.join(', ') || 'nessuno'}`).toBe(2);
  } finally {
    for (const a of alberi) try { execFileSync('git', ['worktree', 'remove', '--force', a], { cwd: RADICE, stdio: 'ignore' }); } catch (_) {}
  }
});
