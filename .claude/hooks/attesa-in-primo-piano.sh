#!/bin/bash
# Gancio PreToolUse di Bash e PowerShell (#3055): la regola sta in scripts/lib/attesa-in-primo-piano.mjs. Qui solo il
# salto che non costa un processo, perché gira prima di ogni comando: senza un timeout né una parola d'attesa non c'è
# niente da decidere.
INPUT=""
[ -t 0 ] || INPUT=$(cat 2>/dev/null)
[[ $INPUT == *'"timeout"'* || $INPUT == *[Ss]leep* || $INPUT == *--pid* || $INPUT == *timeout* ]] || exit 0
PROJECT_DIR="${CLAUDE_PROJECT_DIR:-$PWD}"
printf '%s' "$INPUT" | node "$PROJECT_DIR/scripts/lib/attesa-in-primo-piano.mjs" 2>/dev/null
exit 0
