// Verifica #3247 giro 2: le forme delle attese da 401 s (quattro aspetta in una chiamata) vengono rifiutate in primo
// piano dal gancio vero, con o senza timeout; l'aspetta da solo, o in sottofondo, passa.
import { test, expect } from '@playwright/test';
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const ASP = 'node "/tmp/filo-strumenti-1/scripts/routine-channel.mjs" aspetta abc';

function gancio(tool_input) {
  const r = spawnSync('bash', [join(REPO, '.claude', 'hooks', 'attesa-in-primo-piano.sh')], {
    input: JSON.stringify({ tool_name: 'Bash', tool_input }),
    env: { ...process.env, CLAUDE_PROJECT_DIR: REPO },
    encoding: 'utf8',
  });
  expect(r.status, r.stderr).toBe(0);
  return r.stdout.trim() ? JSON.parse(r.stdout).hookSpecificOutput.permissionDecision : 'passa';
}

test('quattro aspetta di fila in primo piano sono rifiutati, con o senza timeout', () => {
  const quattro = Array(4).fill(`${ASP} 2>&1 | tail -5`).join(' || ');
  expect(gancio({ command: quattro, description: 'Wait for finish:check' })).toBe('deny');
  expect(gancio({ command: quattro, description: 'Wait for finish:check', timeout: 270000 })).toBe('deny');
  expect(gancio({ command: `${ASP} >/dev/null; ${ASP} >/dev/null`, description: 'Wait for remaining specs' })).toBe('deny');
});

test('un aspetta da solo, o la catena in sottofondo, passa', () => {
  expect(gancio({ command: `cd /tmp/filo-lavori/1 && ${ASP}`, description: 'Wait for finish:check' })).toBe('passa');
  expect(gancio({ command: `${ASP} || ${ASP}`, run_in_background: true })).toBe('passa');
});
