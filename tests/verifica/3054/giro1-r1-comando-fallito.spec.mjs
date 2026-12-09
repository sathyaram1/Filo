// #3054 giro 1: un comando della shell che mostra un file e poi esce diverso da 0 arriva a PostToolUseFailure, non a
// PostToolUse: il promemoria di Read deve partire anche lì, perché il file l'agente l'ha visto lo stesso.
import { test, expect } from '@playwright/test';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const RADICE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const GANCIO = path.join(RADICE, '.claude/hooks/letture-shell.sh');

function lancia(evento) {
  const r = spawnSync('bash', [GANCIO], {
    input: JSON.stringify(evento),
    env: { ...process.env, CLAUDE_PROJECT_DIR: RADICE },
    encoding: 'utf8',
  });
  return r.stdout || '';
}

test('r1 il comando che mostra un file e poi fallisce ricorda Read come quello riuscito', () => {
  const comando = `cd "${RADICE}" && sed -n '1,40p' package.json && node -e "process.exit(1)"`;
  const evento = {
    session_id: `verifica-3054-${Date.now()}-${Math.random()}`,
    hook_event_name: 'PostToolUseFailure',
    cwd: RADICE,
    tool_name: 'Bash',
    tool_input: { command: comando },
    error: 'Exit code 1',
  };
  const uscita = lancia(evento);
  expect(uscita, 'nessun promemoria dopo un comando fallito').toContain('package.json');
  expect(JSON.parse(uscita).hookSpecificOutput.hookEventName).toBe('PostToolUseFailure');
});

test('r1 il gancio è registrato anche sui comandi della shell falliti', () => {
  const impostazioni = JSON.parse(readFileSync(path.join(RADICE, '.claude/settings.local.json'), 'utf8'));
  const voci = (impostazioni.hooks.PostToolUseFailure || [])
    .filter((v) => (v.hooks || []).some((h) => /letture-shell\.sh/.test(h.command)));
  expect(voci.some((v) => new RegExp(`^(?:${v.matcher})$`).test('Bash'))).toBe(true);
});
