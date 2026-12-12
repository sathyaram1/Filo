// Verifica #3110, giro 3, rilievo 1: un sotto-agente lanciato (o spostato) in sottofondo ha già la sua risposta nel
// transcript del worker, e il battito lo dà per finito mentre la sua traccia è ancora scritta: il guasto non lo nomina.
import { test, expect } from './../../fixtures/electron.mjs';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { tracceSottoAgenti, attivitaPerBattito } from '../../../scripts/lib/veglia-worker.mjs';

const riga = (o) => JSON.stringify(o);

test('r1 il battito nomina il sotto-agente che lavora in sottofondo mentre il worker aspetta', () => {
  const dir = cartellaTemporanea('verifica-3110-');
  const adesso = Date.now();
  const ora = (minFa) => new Date(adesso - minFa * 60_000).toISOString();
  writeFileSync(join(dir, 'agent-worker.jsonl'), [
    riga({ type: 'assistant', timestamp: ora(20), message: { content: [{ type: 'tool_use', id: 'tu_agente', name: 'Agent', input: { description: 'cerca chi legge il battito', subagent_type: 'lettore', run_in_background: true } }] } }),
    riga({ type: 'user', timestamp: ora(20), message: { content: [{ type: 'tool_result', tool_use_id: 'tu_agente', content: 'Async agent launched successfully. agentId: figlio' }] } }),
    riga({ type: 'assistant', timestamp: ora(2), message: { content: [{ type: 'tool_use', id: 'tu_attesa', name: 'Bash', input: { command: 'node routine-channel.mjs aspetta abc' } }] } }),
  ].join('\n') + '\n');
  writeFileSync(join(dir, 'agent-worker.meta.json'), JSON.stringify({ agentType: 'routine-worker', description: 'worker' }));
  writeFileSync(join(dir, 'agent-figlio.jsonl'), [
    riga({ type: 'assistant', timestamp: ora(1), message: { content: [{ type: 'tool_use', id: 'tu_grep', name: 'Grep', input: { pattern: 'battito' } }] } }),
  ].join('\n') + '\n');
  writeFileSync(join(dir, 'agent-figlio.meta.json'), JSON.stringify({ agentType: 'lettore', description: 'cerca chi legge il battito', parentAgentId: 'worker' }));

  const tracce = tracceSottoAgenti({ dir });
  const battito = attivitaPerBattito({ mio: true, finito: false, processi: 0, comandi: [], tempi: [tracce.ultimoMs], tracce }, adesso);
  expect(battito.attivitaMs, 'il battito misura il lavoro').toBeGreaterThan(0);
  expect(battito.sottoAgente, 'il recupero direbbe «nessun sotto-agente» con il lettore ancora al lavoro').toMatch(/lettore|cerca chi legge il battito/);
});
