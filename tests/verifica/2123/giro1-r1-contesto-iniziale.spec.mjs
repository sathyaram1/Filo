// #2123 giro 1: il rilascio conta dal momento del biglietto, che nasce DOPO la prima richiesta (quella che lancia
// dispatch). La «prima richiesta» del rapporto deve restare la prima della sessione, non quella dopo la stampa di dispatch.
import { test, expect } from '@playwright/test';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { generaRapporto } from '../../../scripts/session-report.mjs';
import { cartellaTemporanea, togliCartella } from '../../helpers/percorsi.mjs';

const T = (s) => `2026-12-06T10:${s}.000Z`;
const uso = (input, cw, cr, out) => ({ input_tokens: input, cache_creation_input_tokens: cw, cache_read_input_tokens: cr, output_tokens: out });
const assistente = (id, usage, content, ts) => JSON.stringify({ type: 'assistant', sessionId: 's', timestamp: ts, message: { id, model: 'claude-opus-5-5', role: 'assistant', usage, content } });
const risultato = (id, content, ts) => JSON.stringify({ type: 'user', sessionId: 's', timestamp: ts, message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, is_error: false, content }] } });
const bash = (id) => [{ type: 'tool_use', id, name: 'Bash', input: { command: 'node dispatch.mjs --ticket x' } }];

// Il biglietto (il marcatore che dispatch scrive) nasce mentre gira la prima chiamata: dopo la prima richiesta.
const SINCE = T('00:02');

async function rapportoDi(righe) {
  const dir = cartellaTemporanea('verifica-2123-');
  try {
    const file = join(dir, 'sessione.jsonl');
    writeFileSync(file, righe.join('\n') + '\n', 'utf8');
    return await generaRapporto({ transcript: file, role: 'verifier', ticket: 'x', cwd: dir, env: {}, configDir: dir, since: SINCE });
  } finally {
    togliCartella(dir);
  }
}

test('r1 con le istruzioni del ruolo in un file, la prima richiesta è quella che apre la sessione', async () => {
  const rep = await rapportoDi([
    JSON.stringify({ type: 'user', sessionId: 's', timestamp: T('00:00'), message: { role: 'user', content: 'lancia dispatch' } }),
    assistente('a1', uso(10, 30000, 0, 5), bash('d1'), T('00:01')),
    risultato('d1', '{"role":"verifier","payload":{"feedback":"' + 'testo del feedback '.repeat(200) + '"},"istruzioniFile":"/tmp/x/00-ruolo.md"}', T('00:03')),
    assistente('a2', uso(5, 4000, 30010, 5), [{ type: 'tool_use', id: 'r1', name: 'Read', input: { file_path: '/tmp/x/00-ruolo.md' } }], T('00:04')),
    risultato('r1', '     1\t## La tua cartella\n    13\t# Ruolo: verifier — verifica', T('00:05')),
    assistente('a3', uso(5, 16000, 34015, 5), [{ type: 'text', text: 'ok' }], T('00:06')),
  ]);
  expect(rep.contestoIniziale).toEqual({ primo: 30010, ruolo: 50020 });
});

test('r1 con le istruzioni del ruolo stampate da dispatch, la prima richiesta resta più piccola di quella col ruolo', async () => {
  const rep = await rapportoDi([
    JSON.stringify({ type: 'user', sessionId: 's', timestamp: T('00:00'), message: { role: 'user', content: 'lancia dispatch' } }),
    assistente('a1', uso(10, 30000, 0, 5), bash('d1'), T('00:01')),
    risultato('d1', '{"role":"verifier","instructions":"## Cartella\\n\\n# Ruolo: verifier — verifica"}', T('00:03')),
    assistente('a2', uso(5, 15000, 30010, 5), [{ type: 'text', text: 'ok' }], T('00:04')),
  ]);
  expect(rep.contestoIniziale).toEqual({ primo: 30010, ruolo: 45015 });
});
