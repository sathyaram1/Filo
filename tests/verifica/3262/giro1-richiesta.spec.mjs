// Verifica #3262 giro 1: un transcript con la forma vista in una sessione vera (tre chiamate da 35 s nello stesso
// messaggio, eseguite in fila): il gancio vero rifiuta dalla seconda, il rapporto conta tre attese e un fermo a parte.
import { test, expect } from '@playwright/test';
import { spawnSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const ASP = (i) => `cd /tmp/filo-lavori/1 && node "/tmp/filo-strumenti-1/scripts/routine-channel.mjs" aspetta abc # ${i}`;
const USO = { input_tokens: 10, cache_creation_input_tokens: 0, cache_read_input_tokens: 90000, output_tokens: 10 };

// Gli istanti osservati: i blocchi scritti a 0,7 s l'uno dall'altro, i risultati a 35 s l'uno dall'altro.
function transcript() {
  const t = (s) => new Date(Date.UTC(2026, 11, 18, 8, 24, 0) + s * 1000).toISOString();
  const righe = [];
  const chiamata = (i, s) => righe.push({ type: 'assistant', timestamp: t(s), message: { id: 'msg_tre', role: 'assistant', model: 'claude-opus-5-5', usage: USO,
    content: [{ type: 'tool_use', id: `toolu_${i}`, name: 'Bash', input: { command: ASP(i), description: `Wait ${i}` } }] } });
  const risultato = (i, s) => righe.push({ type: 'user', timestamp: t(s), message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: `toolu_${i}`, content: 'Ancora al lavoro.' }] } });
  righe.push({ type: 'user', timestamp: t(0), message: { role: 'user', content: 'via' } });
  chiamata(1, 10.7); chiamata(2, 11.5); chiamata(3, 12.2);
  risultato(1, 47.6); risultato(2, 82.8); risultato(3, 118);
  righe.push({ type: 'assistant', timestamp: t(120), message: { id: 'msg_fine', role: 'assistant', model: 'claude-opus-5-5', usage: USO, content: [{ type: 'text', text: 'fine' }] } });
  const f = join(cartellaTemporanea('verifica-3262-'), 'sessione.jsonl');
  writeFileSync(f, `${righe.map((r) => JSON.stringify(r)).join('\n')}\n`);
  return f;
}

function gancio(f, i) {
  const r = spawnSync('bash', [join(REPO, '.claude', 'hooks', 'attesa-in-primo-piano.sh')], {
    input: JSON.stringify({ hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_input: { command: ASP(i) }, tool_use_id: `toolu_${i}`, transcript_path: f }),
    env: { ...process.env, CLAUDE_PROJECT_DIR: REPO },
    encoding: 'utf8',
  });
  expect(r.status).toBe(0);
  return r.stdout.trim() ? JSON.parse(r.stdout).hookSpecificOutput.permissionDecision : 'passa';
}

test('tre aspetta nello stesso messaggio: il gancio lascia il primo e rifiuta gli altri', () => {
  const f = transcript();
  expect([1, 2, 3].map((i) => gancio(f, i))).toEqual(['passa', 'deny', 'deny']);
});

test('il rapporto conta tre attese da circa 35 s, il fermo del messaggio a parte, e la somma sta nella sessione', () => {
  const f = transcript();
  const r = spawnSync('node', [join(REPO, 'scripts', 'session-report.mjs'), '--transcript', f], { cwd: REPO, encoding: 'utf8', env: { ...process.env, FILO_ROUTINE: '' } });
  const rep = JSON.parse(r.stdout.slice(r.stdout.indexOf('{'), r.stdout.lastIndexOf('}') + 1));
  const mie = rep.attese.filter((a) => /^Wait \d/.test(a.cosa)).map((a) => a.s);
  expect(mie).toHaveLength(3);
  for (const s of mie) expect(s).toBeGreaterThanOrEqual(34), expect(s).toBeLessThanOrEqual(38);
  expect(mie.reduce((a, b) => a + b, 0)).toBeLessThanOrEqual(rep.durationS);
  expect(rep.blocchiMessaggio).toEqual([{ cosa: 'aspetta ×3 nello stesso messaggio', chiamate: 3, aspetta: 3, s: 107 }]);
});
