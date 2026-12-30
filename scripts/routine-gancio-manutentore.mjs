// Il gancio PreToolUse del manutentore (#4007): rifiuta prima che partano i comandi che al rilascio gli costerebbero la
// fiducia. Il criterio è quello del rapporto (vietatiNellaChiamata), che resta a contare dietro: se qui qualcosa non
// si legge la chiamata passa. Regole: tests/unit/manutentoreNonFidati.test.mjs; lo lancia .claude/hooks/rete-manutentore.sh.

import { readFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { RETE_NON_CAPITA, vietatiNellaChiamata } from './routine-rete-shell.mjs';

export const AGENTE_MANUTENTORE = 'routine-manutentore';

function leggiMeta(file) {
  try { return JSON.parse(readFileSync(file, 'utf8')) || {}; } catch (_) { return {}; }
}

/**
 * La chiamata è del manutentore o di un sotto-agente lanciato da lui, che il rapporto somma al suo? Nella stessa
 * sessione girano anche altri worker: il legame è `parentAgentId` nel meta accanto a ogni transcript.
 */
export function eDelManutentore(input, meta = leggiMeta) {
  if (input.agent_type === AGENTE_MANUTENTORE) return true;
  const tp = typeof input.transcript_path === 'string' ? input.transcript_path : '';
  if (!tp) return false;
  const dir = basename(dirname(tp)) === 'subagents' ? dirname(tp) : join(dirname(tp), basename(tp, '.jsonl'), 'subagents');
  let id = input.agent_id;
  for (let i = 0; i < 10 && typeof id === 'string' && /^[\w-]{1,80}$/.test(id); i += 1) {
    const m = meta(join(dir, `agent-${id}.meta.json`));
    if (m.agentType === AGENTE_MANUTENTORE) return true;
    id = m.parentAgentId;
  }
  return false;
}

/** Il perché del rifiuto, con cosa fare adesso. PURA. */
export function motivoVietato(vietati) {
  const programma = (vietati.find((v) => v.programma) || {}).programma;
  const cosa = programma === RETE_NON_CAPITA ? 'il comando non si riesce a leggere (virgolette o parentesi non chiuse?), e nel dubbio vale come rete'
    : programma ? `«${programma}» chiama la rete` : 'legge il contenuto di un ramo di un worker';
  return `Chiamata rifiutata: ${cosa}, e il manutentore resta fidato solo se non lo fa (#4007). Il comando non è partito e `
    + 'non conta: la fiducia della sessione è intatta, prosegui. Non rilanciarlo in un\'altra forma: decidi sui numeri di '
    + '`npm run manutentore`. Se era solo testo, scrivilo con Write in un file e passa quello.';
}

/** La risposta del gancio a una chiamata, o null se passa. */
export function decidi(input, meta = leggiMeta) {
  if (!input || typeof input !== 'object') return null;
  const vietati = vietatiNellaChiamata(input.tool_name, input.tool_input);
  if (!vietati.length || !eDelManutentore(input, meta)) return null;
  return { hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: motivoVietato(vietati) } };
}

if (resolve(process.argv[1] || '') === resolve(fileURLToPath(import.meta.url))) {
  let input = null;
  try { input = JSON.parse(readFileSync(0, 'utf8') || '{}'); } catch (_) { input = null; }
  const esito = decidi(input);
  if (esito) process.stdout.write(JSON.stringify(esito));
}
