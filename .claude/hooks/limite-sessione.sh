#!/bin/bash
# Gancio PostToolUse (#3108): avvisa chi lavora che la sessione cloud sta per spegnersi. La regola sta in
# scripts/lib/limite-sessione.mjs; qui solo il salto che non costa un processo: node al più una volta al minuto.
INPUT=""
[ -t 0 ] || INPUT=$(cat 2>/dev/null)
STAMP="${TMPDIR:-/tmp}/filo-limite-sessione.stamp"
now_s=$(date +%s)
last_s=$(date -r "$STAMP" +%s 2>/dev/null || echo 0)
[ $((now_s - last_s)) -ge 60 ] || exit 0
touch "$STAMP" 2>/dev/null
PROJECT_DIR="${CLAUDE_PROJECT_DIR:-$PWD}"
command -v node >/dev/null 2>&1 || exit 0
printf '%s' "$INPUT" | node "$PROJECT_DIR/scripts/lib/limite-sessione.mjs" 2>/dev/null
exit 0
