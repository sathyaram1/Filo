// #1170 giro 3, rilievo 2: un rilascio col semaforo perso è rifiutato, ma il server ne tiene i dollari (sessione e
// orchestratore, #2295): i turni dell'orchestratore di quel rapporto non devono tornare in quello dopo. Non apre Filo.

import { test, expect } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const importa = (...p) => import(pathToFileURL(resolve(ROOT, ...p)).href);
const { cartellaTemporanea, togliCartella } = await importa('tests', 'helpers', 'percorsi.mjs');
const { generaRapporto } = await importa('scripts', 'session-report.mjs');
const { rilascioFallito } = await importa('scripts', 'lib', 'canale-chiusura.mjs');

const H = (s) => `2026-10-07T${s}.000Z`;
const turno = (sessionId, id, ts, content = [{ type: 'text', text: id }]) => JSON.stringify({
  type: 'assistant', timestamp: ts, sessionId,
  message: { id, model: 'claude-opus-5-5', usage: { input_tokens: 0, output_tokens: 10, cache_creation_input_tokens: 0, cache_read_input_tokens: 30000 }, content },
});
const esito = (sessionId, id, ts, testo) => JSON.stringify({
  type: 'user', timestamp: ts, sessionId, message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content: testo }] },
});
const rilascio = (w) => [{ type: 'tool_use', id: `rel-${w}`, name: 'Bash', input: { command: `node "/tmp/s/scripts/routine-channel.mjs" release tkt-${w} --role verifier` } }];
const lancio = (id) => [{ type: 'tool_use', id, name: 'Agent', input: { subagent_type: 'routine-worker', prompt: 'p' } }];

test('r2 i turni di un rilascio rifiutato per semaforo perso, di cui il server tiene i dollari, non tornano nel rapporto dopo', async () => {
  const base = cartellaTemporanea('filo-1170-g3-');
  try {
    const sub = join(base, 'orch', 'subagents');
    mkdirSync(sub, { recursive: true });
    writeFileSync(join(base, 'orch.jsonl'), [
      turno('orch', 'o1', H('09:00:00')),
      turno('orch', 'o2', H('09:01:00'), lancio('ag1')),
      esito('orch', 'ag1', H('10:20:30'), 'fatto'),
      turno('orch', 'o3', H('10:21:00')),
      turno('orch', 'o4', H('10:22:00'), lancio('ag2')),
    ].join('\n') + '\n');
    const w1 = join(sub, 'agent-w1.jsonl');
    const w2 = join(sub, 'agent-w2.jsonl');
    const primaDellEsito = [turno('orch', 'w1-a', H('09:02:00')), turno('orch', 'w1-r', H('10:20:00'), rilascio('w1'))];
    writeFileSync(w1, primaDellEsito.join('\n') + '\n');
    const uno = await generaRapporto({ transcript: w1, role: 'verifier', ticket: 'tkt-w1' });
    expect(uno.orchestrator.turns).toBe(2);

    const no = rilascioFallito({ status: 409, body: { ok: false, reason: 'dead_ticket' }, reason: 'dead_ticket' });
    writeFileSync(w1, [...primaDellEsito, esito('orch', 'rel-w1', H('10:20:10'), `rilascio non riuscito (dead_ticket)\n${no.testo}`)].join('\n') + '\n');
    writeFileSync(w2, [turno('orch', 'w2-a', H('10:23:00')), turno('orch', 'w2-r', H('11:00:00'), rilascio('w2'))].join('\n') + '\n');
    const due = await generaRapporto({ transcript: w2, role: 'verifier', ticket: 'tkt-w2' });
    // o3 e o4: o1 e o2 il server li ha già contati col primo.
    expect(due.orchestrator.turns).toBe(2);
  } finally { togliCartella(base); }
});
