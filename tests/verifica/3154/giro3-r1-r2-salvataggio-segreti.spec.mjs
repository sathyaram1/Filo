// Verifica #3154, giro 3: il biglietto e il salvataggio automatico, nei casi che il controllo ancora non copre. Senza Electron.

import '../../helpers/senzaSessione.mjs';
import { test, expect } from '@playwright/test';
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { appendFileSync, copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT, git, mettiControlliVeri, remoto, scene, stdinEdit, togliScene } from '../../helpers/scenaHook.mjs';
import { installaControlloSpedizione } from '../../../scripts/lib/copie-di-dati.mjs';

const RAMO = 'worker/prova';
test.afterAll(togliScene);

function ramo(controlli) {
  const s = scene();
  git(s.work, ['checkout', '-q', '-b', RAMO]);
  controlli(s.work);
  const ticket = randomBytes(32).toString('base64url');
  appendFileSync(join(s.work, '.git', 'info', 'exclude'), '\n/.claude/\n/scripts/\n/src/\n');
  writeFileSync(join(s.work, '.claude', 'routine-ticket.json'), JSON.stringify({ ticket, since: new Date().toISOString() }));
  writeFileSync(join(s.work, '.claude', 'routine-beat-hook.stamp'), '');
  return { ...s, ticket };
}
// L'hook della cartella della sessione, come nelle routine: chi lavora sta in un altro clone.
const salva = (s, file, testo) => {
  writeFileSync(join(s.work, file), testo);
  const env = { ...process.env, CLAUDE_PROJECT_DIR: s.work };
  delete env.FILO_ROUTINE;
  return spawnSync('bash', [join(ROOT, '.claude', 'hooks', 'auto-commit-merge.sh')], { cwd: s.work, encoding: 'utf8', input: stdinEdit(join(s.work, file)), env });
};
const storia = (s) => (remoto(s.work, RAMO) ? git(s.origin, ['log', '-p', '--text', '--format=%B', RAMO]) : '');

test('r1 col file che accende il controllo rotto a metà modifica, il ramo fermo dice perché', () => {
  const s = ramo(mettiControlliVeri);
  const f = join(s.work, 'scripts', 'copie-in-scena.mjs');
  const buono = readFileSync(f, 'utf8');
  writeFileSync(f, `${buono}\n}{ a metà`);
  const r = salva(s, 'b.js', `const t = '${s.ticket}';\n`);
  expect(storia(s)).not.toContain(s.ticket);
  const avviso = JSON.parse(r.stdout).hookSpecificOutput.additionalContext;
  // Dopo la cartella salvata viene il motivo: vuoto, la sessione sa che il ramo è fermo e non cosa rimettere a posto.
  expect(avviso).toMatch(/\/work': *\S/);
});

const controlloDiPrima = (work) => {
  mkdirSync(join(work, 'scripts', 'lib'), { recursive: true });
  // Il controllo com'era prima: conosce le copie dei dati e non i segreti.
  writeFileSync(join(work, 'scripts', 'copie-in-scena.mjs'), '// un controllo di prima: nessun errore, niente da dire\n');
  copyFileSync(join(ROOT, 'scripts', 'lib', 'lease-atteso.mjs'), join(work, 'scripts', 'lib', 'lease-atteso.mjs'));
};

test('r2 in un ramo nato prima dei segreti un push a mano col biglietto si ferma', () => {
  const s = ramo(controlloDiPrima);
  expect(installaControlloSpedizione(s.work)).toBe('installato');
  writeFileSync(join(s.work, 'b.js'), `const t = '${s.ticket}';\n`);
  git(s.work, ['add', 'b.js']);
  git(s.work, ['-c', 'user.email=t@t', '-c', 'user.name=t', 'commit', '-q', '-m', 'a mano']);
  try { git(s.work, ['push', '-q', 'origin', RAMO]); } catch (_) { /* fermato: è quello che si vuole */ }
  expect(storia(s)).not.toContain(s.ticket);
});

test('r2 in un ramo nato prima dei segreti un commit fatto a mano col biglietto non parte', () => {
  const s = ramo(controlloDiPrima);
  writeFileSync(join(s.work, 'b.js'), `const t = '${s.ticket}';\n`);
  git(s.work, ['add', 'b.js']);
  git(s.work, ['-c', 'user.email=t@t', '-c', 'user.name=t', 'commit', '-q', '-m', 'a mano']);
  salva(s, 'a.js', 'a\n');
  expect(storia(s)).not.toContain(s.ticket);
});
