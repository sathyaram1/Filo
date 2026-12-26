// #3154, giro 1: due strade rare per cui il biglietto della sessione arriva ancora sul repo pubblico.

import { test, expect } from '@playwright/test';
import { randomBytes } from 'node:crypto';
import { appendFileSync, cpSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT, git, rigaJson, runHookRaw, scene, stdinEdit, togliScene } from '../../helpers/scenaHook.mjs';

const RAMO = 'worker/prova';

test.afterAll(() => togliScene());

// Gli strumenti stanno nel ramo e su main, come nel repo vero: così un worker può averne uno rotto a metà modifica.
function ramo() {
  const s = scene();
  const commit = (m) => { git(s.work, ['add', '-A']); git(s.work, ['-c', 'user.email=t@t', '-c', 'user.name=t', 'commit', '-q', '-m', m]); };
  cpSync(join(ROOT, 'scripts'), join(s.work, 'scripts'), { recursive: true });
  cpSync(join(ROOT, 'src', 'shared'), join(s.work, 'src', 'shared'), { recursive: true });
  commit('strumenti');
  git(s.work, ['push', '-q', 'origin', 'main']);
  git(s.work, ['checkout', '-q', '-b', RAMO]);
  const ticket = randomBytes(32).toString('base64url');
  appendFileSync(join(s.work, '.git', 'info', 'exclude'), '\n.claude/routine-ticket.json\n.claude/routine-beat-hook.stamp\n');
  writeFileSync(join(s.work, '.claude', 'routine-ticket.json'), JSON.stringify({ ticket, since: new Date().toISOString() }));
  writeFileSync(join(s.work, '.claude', 'routine-beat-hook.stamp'), '');
  return { ...s, ticket };
}
const salva = (s, f, testo) => { writeFileSync(join(s.work, f), testo); return runHookRaw(s.work, stdinEdit(join(s.work, f))); };
const avviso = (r) => { const l = rigaJson(r); return l ? JSON.parse(l).hookSpecificOutput.additionalContext : ''; };
const file = (s) => git(s.origin, ['ls-tree', '-r', '--name-only', RAMO]);

test('r1 col file delle forme rotto a metà modifica il biglietto non parte, e la sessione lo sa', () => {
  const s = ramo();
  salva(s, 'a.js', 'a\n');
  const forme = 'src/shared/guardianoStatico.js';
  salva(s, forme, `${readFileSync(join(s.work, forme), 'utf8')}\nconst a = {;\n`);
  const r = salva(s, 'b.js', `const t = '${s.ticket}';\n`);
  expect(git(s.origin, ['log', '-S', s.ticket, '--format=%h', RAMO, '--'])).toBe('');
  expect(avviso(r)).not.toBe('');
});

test('r1 quando il controllo non parte e il ramo resta fermo, l\'avviso dice perché', () => {
  const s = ramo();
  salva(s, 'a.js', 'a\n');
  const f = 'scripts/lib/routine-ticket.mjs';
  salva(s, f, `${readFileSync(join(s.work, f), 'utf8')}\nconst a = {;\n`);
  const r = salva(s, 'b.js', 'const un_nome_lungo_piu_di_trentadue_caratteri = 1;\n');
  // Dopo il nome della cartella oggi non c'è niente: la riga finisce lì.
  expect(avviso(r).split('\n')[0]).toMatch(/': \S/);
});

test('r2 il biglietto nel nome di un file vuoto non parte', () => {
  const s = ramo();
  salva(s, 'a.js', 'a\n');
  salva(s, `${s.ticket}.fatto`, '');
  expect(file(s)).toContain('a.js');
  expect(file(s)).not.toContain(s.ticket);
});
