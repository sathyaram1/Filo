// Verifica #3247 giro 2, riscritta su #3262: le attese da 400 s erano quattro aspetta in chiamate distinte dello stesso
// messaggio, che girano in fila. Il gancio vero rifiuta dal secondo in poi, e resta il rifiuto della catena in una chiamata.
import { test, expect } from '@playwright/test';
import { spawnSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const ASP = 'node "/tmp/filo-strumenti-1/scripts/routine-channel.mjs" aspetta abc';

function gancio(tool_input, extra = {}) {
  const r = spawnSync('bash', [join(REPO, '.claude', 'hooks', 'attesa-in-primo-piano.sh')], {
    input: JSON.stringify({ tool_name: 'Bash', tool_input, ...extra }),
    env: { ...process.env, CLAUDE_PROJECT_DIR: REPO },
    encoding: 'utf8',
  });
  expect(r.status, r.stderr).toBe(0);
  return r.stdout.trim() ? JSON.parse(r.stdout).hookSpecificOutput.permissionDecision : 'passa';
}

test('quattro aspetta in chiamate distinte dello stesso messaggio: passa il primo, gli altri tre sono rifiutati', () => {
  const input = (i) => ({ command: `cd /tmp/filo-lavori/1 && ${ASP}`, description: `Wait for finish:check ${i}` });
  // Come le scrive Claude Code: un blocco per riga, lo stesso message.id, tutte prima che la prima chiamata parta.
  const righe = [1, 2, 3, 4].map((i) => JSON.stringify({
    type: 'assistant', message: { id: 'msg_quattro', role: 'assistant', content: [{ type: 'tool_use', id: `toolu_${i}`, name: 'Bash', input: input(i) }] },
  }));
  const transcript = join(cartellaTemporanea('verifica-3247-'), 'sessione.jsonl');
  writeFileSync(transcript, `${righe.join('\n')}\n`);
  const esiti = [1, 2, 3, 4].map((i) => gancio(input(i), { transcript_path: transcript, tool_use_id: `toolu_${i}` }));
  expect(esiti).toEqual(['passa', 'deny', 'deny', 'deny']);
});

test('la catena di aspetta in una chiamata resta rifiutata; da solo, o in sottofondo, passa', () => {
  expect(gancio({ command: Array(4).fill(`${ASP} 2>&1 | tail -5`).join(' || '), description: 'Wait for finish:check' })).toBe('deny');
  expect(gancio({ command: `cd /tmp/filo-lavori/1 && ${ASP}`, description: 'Wait for finish:check' })).toBe('passa');
  expect(gancio({ command: `${ASP} || ${ASP}`, run_in_background: true })).toBe('passa');
});
