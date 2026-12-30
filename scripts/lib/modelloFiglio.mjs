// Un modello di Anthropic come istanza figlia di Claude Code (`claude -p`, nella quota della sessione): gli argomenti per
// una conversazione senza strumenti né impostazioni, e chi ha servito le risposte. Lo usano la prova da utente
// (tests/agent/prova.mjs) e la prova alla cieca delle icone. Prove: tests/unit/provaDaUtente.test.mjs.

import { createRequire } from 'node:module';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
require(join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'src', 'shared', 'politicaModelli.js'));
const POLITICA = globalThis.SN_POLITICA_MODELLI;

/**
 * Chi ha servito le risposte, dal `modelUsage` dell'uscita di Claude Code → { modelli, fornitore, violazione }. Il
 * fornitore 'firstParty' è Anthropic stessa; ogni altro (Bedrock, Vertex…) per un modello Anthropic la politica non lo
 * ammette (`servedPolicyViolation`, la stessa regola dell'app). PURA.
 */
export function servitoDa(modelUsage) {
  const voci = Object.entries(modelUsage || {});
  const modelli = voci.map(([id, u]) => String((u && u.canonicalModel) || id));
  const fornitori = [...new Set(voci.map(([, u]) => String((u && u.provider) || '')))];
  const nome = (p) => (p === 'firstParty' ? 'Anthropic' : p);
  const fornitore = fornitori.map(nome).filter(Boolean).join(', ');
  let violazione = '';
  for (const [id, u] of voci) {
    const v = POLITICA.servedPolicyViolation(nome(String((u && u.provider) || '')), `anthropic/${(u && u.canonicalModel) || id}`, POLITICA.DEFAULT_EXCLUDED_PROVIDERS);
    if (v) { violazione = `${(u && u.canonicalModel) || id} servito da «${nome(u.provider)}» (${v})`; break; }
  }
  return { modelli, fornitore, violazione };
}

/** Gli argomenti di `claude -p` per il modello: niente strumenti, niente impostazioni, niente sessione. PURA. */
export function argomentiModello(modello, prompt) {
  return [
    '-p', '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose',
    '--model', modello, '--tools=', '--no-session-persistence', '--strict-mcp-config', '--setting-sources', '',
    '--system-prompt', prompt,
  ];
}
