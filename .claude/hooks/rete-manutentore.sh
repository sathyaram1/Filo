#!/bin/bash
# Gancio PreToolUse di Bash, PowerShell e Monitor (#4007): la regola sta in scripts/routine-gancio-manutentore.mjs. Esce
# sempre 0; qui solo il salto che non costa un processo a chi lavora in una sessione dove il manutentore non c'è.
INPUT=""
[ -t 0 ] || INPUT=$(cat 2>/dev/null)
if [[ $INPUT != *routine-manutentore* ]]; then
  [[ $INPUT == *'"agent_id"'* ]] || exit 0
  RE_TP='"transcript_path"[[:space:]]*:[[:space:]]*"([^"]*)"'
  [[ $INPUT =~ $RE_TP ]] || exit 0
  TP=${BASH_REMATCH[1]//\\\\//}
  grep -qs routine-manutentore "${TP%.jsonl}/subagents/"*.meta.json "${TP%/*}/"*.meta.json || exit 0
fi
SCRIPT="${CLAUDE_PROJECT_DIR:-$PWD}/scripts/routine-gancio-manutentore.mjs"
[ -f "$SCRIPT" ] || exit 0
printf '%s' "$INPUT" | node "$SCRIPT" 2>/dev/null
exit 0
