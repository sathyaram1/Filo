#!/bin/bash
# Gancio PreToolUse di Bash, PowerShell e Agent (#3055): la regola sta in scripts/lib/attesa-in-primo-piano.mjs. Qui il
# salto che non costa un processo e, se node non decide (ucciso per memoria durante finish:check, assente), il tetto del
# timeout deciso dalla shell: un gancio che tace per un guasto lasciava passare attese da 600 s (#3165).
INPUT=""
[ -t 0 ] || INPUT=$(cat 2>/dev/null)
TETTO_MS=270000
RE_AGENTE='(^|[^\\])"tool_name"[[:space:]]*:[[:space:]]*"(Agent|Task)"'
if ! [[ $INPUT =~ $RE_AGENTE ]]; then
  [[ $INPUT == *timeout* || $INPUT == *[Ss]leep* || $INPUT == *--pid* || $INPUT == *aspetta* ]] || exit 0
fi
PROJECT_DIR="${CLAUDE_PROJECT_DIR:-$PWD}"
ESITO=$(printf '%s' "$INPUT" | node "$PROJECT_DIR/scripts/lib/attesa-in-primo-piano.mjs" 2>/dev/null)
STATO=$?
if [ -n "$ESITO" ]; then printf '%s' "$ESITO"; exit 0; fi
[ "$STATO" -eq 0 ] && exit 0
RE_SHELL='(^|[^\\])"tool_name"[[:space:]]*:[[:space:]]*"(Bash|PowerShell)"'
RE_SOTTOFONDO='(^|[^\\])"run_in_background"[[:space:]]*:[[:space:]]*"?true'
RE_TIMEOUT='(^|[^\\])"timeout"[[:space:]]*:[[:space:]]*"?([0-9]+)'
[[ $INPUT =~ $RE_SHELL ]] || exit 0
[[ $INPUT =~ $RE_SOTTOFONDO ]] && exit 0
[[ $INPUT =~ $RE_TIMEOUT ]] || exit 0
MS=${BASH_REMATCH[2]}
if [ ${#MS} -gt 9 ] || [ $((10#$MS)) -gt $TETTO_MS ]; then
  printf '{"hookSpecificOutput":{"hookEventName":"PreToolUse","permissionDecision":"deny","permissionDecisionReason":"Chiamata rifiutata: in primo piano il timeout non va oltre %s (qui %s), o la cache scade (#3055). Un comando lungo va in sottofondo (run_in_background: true); se resta solo da aspettare, il comando aspetta del canale col tuo biglietto."}}' "$TETTO_MS" "$MS"
fi
exit 0
