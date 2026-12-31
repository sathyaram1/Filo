// #1170 giro 3, rilievo 3: il worker che nello stesso comando risponde alla domanda di fine sessione (o la chiede) e
// poi rilascia: il rilascio non si vede, e il rapporto dopo riconta i turni dell'orchestratore. Non apre Filo.

import { test, expect } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const importa = (...p) => import(pathToFileURL(resolve(ROOT, ...p)).href);
const { cartellaTemporanea, togliCartella } = await importa('tests', 'helpers', 'percorsi.mjs');
const { generaRapporto } = await importa('scripts', 'session-report.mjs');

const IO = 'node "/tmp/s/scripts/routine-channel.mjs"';
const H = (s) => `2026-10-07T${s}.000Z`;
const turno = (id, ts, content = [{ type: 'text', text: id }]) => JSON.stringify({
  type: 'assistant', timestamp: ts, sessionId: 'orch',
  message: { id, model: 'claude-opus-5-5', usage: { input_tokens: 0, output_tokens: 10, cache_creation_input_tokens: 0, cache_read_input_tokens: 30000 }, content },
});
const esito = (id, ts, testo) => JSON.stringify({
  type: 'user', timestamp: ts, sessionId: 'orch', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content: testo }] },
});
const bash = (id, command) => [{ type: 'tool_use', id, name: 'Bash', input: { command } }];
const lancio = (id) => [{ type: 'tool_use', id, name: 'Agent', input: { subagent_type: 'routine-worker', prompt: 'p' } }];

for (const [nome, comando, uscita] of [
  ['risposta e rilascio', `${IO} risposta --biglietto tkt-w1 <<'FINE'\nniente\nFINE\n${IO} release tkt-w1 --role verifier`, 'OK: risposta registrata.\nOK: biglietto rilasciato.'],
  ['domanda e rilascio', `${IO} domanda --biglietto tkt-w1; ${IO} release tkt-w1 --role verifier`, 'C\'è qualcosa?\nOK: biglietto rilasciato.'],
]) {
  test(`r3 ${nome} in un comando solo: il rapporto dopo non riconta i turni dell'orchestratore`, async () => {
    const base = cartellaTemporanea('filo-1170-g3b-');
    try {
      const sub = join(base, 'orch', 'subagents');
      mkdirSync(sub, { recursive: true });
      writeFileSync(join(base, 'orch.jsonl'), [
        turno('o1', H('09:00:00')),
        turno('o2', H('09:01:00'), lancio('ag1')),
        esito('ag1', H('09:30:30'), 'fatto'),
        turno('o3', H('09:31:00')),
        turno('o4', H('09:32:00'), lancio('ag2')),
      ].join('\n') + '\n');
      writeFileSync(join(sub, 'agent-w1.jsonl'), [
        turno('w1-a', H('09:02:00')), turno('w1-r', H('09:30:00'), bash('rel-w1', comando)), esito('rel-w1', H('09:30:10'), uscita),
      ].join('\n') + '\n');
      const w2 = join(sub, 'agent-w2.jsonl');
      writeFileSync(w2, [turno('w2-a', H('09:33:00')), turno('w2-r', H('10:00:00'), bash('rel-w2', `${IO} release tkt-w2 --role verifier`))].join('\n') + '\n');
      const due = await generaRapporto({ transcript: w2, role: 'verifier', ticket: 'tkt-w2' });
      expect(due.orchestrator.turns).toBe(2);
    } finally { togliCartella(base); }
  });
}
