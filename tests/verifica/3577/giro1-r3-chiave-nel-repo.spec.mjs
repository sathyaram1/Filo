// Verifica #3577, giro 1, rilievo 3: la chiave non finisce mai in una cartella del repo pubblico, nemmeno se il comando
// parte da una copia di lavoro (worktree) o la cartella scelta è un collegamento.
import { test, expect } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { pathToFileURL } from 'node:url';

const ROOT = resolve(process.cwd());
// prova riparata: chiamava il comando col nome che aveva alla critica, e il rilievo 1 gliel'ha cambiato.
const COMANDO = ['scripts/release-android-chiave.mjs', 'scripts/android-chiave.mjs'].map((f) => join(ROOT, f)).find((f) => existsSync(f));
const { esegui } = await import(pathToFileURL(COMANDO).href);
const gh = (args) => ({ manca: false, ok: true, uscita: args[1] === 'list' ? '[]' : '', errore: '' });

function repoConCopia() {
  const casa = realpathSync(mkdtempSync(join(tmpdir(), 'filo-3577-')));
  const repo = join(casa, 'Filo');
  const git = (...a) => execFileSync('git', ['-c', 'user.name=p', '-c', 'user.email=p@p', ...a], { cwd: repo });
  mkdirSync(join(repo, 'docs'), { recursive: true });
  cpSync(join(ROOT, 'package.json'), join(repo, 'package.json'));
  writeFileSync(join(repo, 'docs', 'uno.md'), 'x\n');
  git('init', '-q');
  git('add', '-A');
  git('commit', '-qm', 'uno');
  const copia = join(repo, '.claude', 'worktrees', 'a');
  git('worktree', 'add', '-q', copia, '-b', 'claude/a');
  return { casa, repo, copia };
}

const chiedi = (dove, radice) => esegui([dove], { gh, pubblicata: async () => '', radice, log: () => {}, bit: 2048 });

test('r3 lanciato da una copia di lavoro, rifiuta la cartella principale di Filo', async () => {
  const { casa, repo, copia } = repoConCopia();
  try {
    await chiedi(join(repo, 'docs'), copia).catch(() => {});
    expect(existsSync(join(repo, 'docs', 'filo-android-chiave.pem')), 'la chiave sta nel repo pubblico').toBe(false);
  } finally { rmSync(casa, { recursive: true, force: true }); }
});

test('r3 un collegamento che porta dentro Filo si rifiuta', async () => {
  const { casa, repo } = repoConCopia();
  try {
    symlinkSync(join(repo, 'docs'), join(casa, 'chiavi'), 'junction');
    await chiedi(join(casa, 'chiavi'), repo).catch(() => {});
    expect(existsSync(join(repo, 'docs', 'filo-android-chiave.pem')), 'la chiave sta nel repo pubblico').toBe(false);
  } finally { rmSync(casa, { recursive: true, force: true }); }
});
