// Il gancio PreToolUse di Bash e PowerShell (#3055): rifiuta una chiamata in primo piano col timeout oltre il tetto,
// che terrebbe il turno fermo oltre la vita della cache. Non blocca nient'altro e non esce mai diverso da 0.
// Regole: tests/unit/attesaInPrimoPiano.test.mjs; il gancio è .claude/hooks/attesa-in-primo-piano.sh.

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// Il tetto di una chiamata bloccante (#2793): oltre, il turno che segue rischia di trovare la cache scaduta. Il
// rapporto di fine sessione misura le attese con lo stesso numero.
export const ATTESA_BLOCCANTE_MAX_S = 270;
export const STRUMENTI_SHELL = Object.freeze(['Bash', 'PowerShell']);

/** Il perché del rifiuto, per chi ha chiamato: cosa fare al posto della chiamata. PURA. */
export function motivoRifiuto(ms) {
  const tetto = ATTESA_BLOCCANTE_MAX_S * 1000;
  return `Chiamata rifiutata: in primo piano il timeout non va oltre ${tetto} (qui ${ms}). Un'attesa più lunga fa `
    + 'scadere la cache, e il turno dopo riscrive il contesto intero (#2793, #3055). Un comando lungo va in sottofondo '
    + '(run_in_background: true, col timeout sulla sua durata vera): la fine te la annuncia l\'harness. Se resta solo '
    + 'da aspettare, in una routine l\'attesa è il comando aspetta del canale col tuo biglietto, che esce da sé entro il '
    + `timeout predefinito. Un comando breve rilancialo senza timeout, o con uno entro ${tetto}.`;
}

/** La risposta del gancio a una chiamata, o null se passa. PURA. */
export function decidiAttesa(input) {
  if (!input || typeof input !== 'object' || !STRUMENTI_SHELL.includes(input.tool_name)) return null;
  const ti = input.tool_input && typeof input.tool_input === 'object' ? input.tool_input : {};
  if (ti.run_in_background === true || ti.run_in_background === 'true') return null;
  const ms = Number(ti.timeout);
  if (!Number.isFinite(ms) || ms <= ATTESA_BLOCCANTE_MAX_S * 1000) return null;
  return { hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: motivoRifiuto(ms) } };
}

const isMain = resolve(process.argv[1] || '') === resolve(fileURLToPath(import.meta.url));
if (isMain) {
  let input = null;
  try { input = JSON.parse(readFileSync(0, 'utf8') || '{}'); } catch (_) { input = null; }
  const esito = decidiAttesa(input);
  if (esito) process.stdout.write(JSON.stringify(esito));
}
