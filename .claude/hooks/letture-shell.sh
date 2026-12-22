#!/bin/bash
# Gancio PostToolUse (#3054): a chi guarda un file dalla shell ricorda che per Edit serve Read. Esce sempre 0; qui solo
# il salto che non costa un processo, la regola sta in scripts/lib/letture-shell.mjs.
INPUT=""
[ -t 0 ] || INPUT=$(cat 2>/dev/null)
PROJECT_DIR="${CLAUDE_PROJECT_DIR:-$PWD}"

# Un comando della shell che non nomina nessun verbo che mostra un file non ha niente da ricordare.
TESTA=${INPUT%%'"tool_response"'*}
if [[ $TESTA =~ \"tool_name\"[[:space:]]*:[[:space:]]*\"(Bash|PowerShell)\" ]]; then
  RE_VISTA='(^|[^A-Za-z0-9_.-])(sed|head|tail|cat|nl|less|more|bat|grep|egrep|fgrep|rg|awk|git|Get-Content|gc|type|Select-String|sls)([^A-Za-z0-9_.-]|$)'
  [[ $TESTA =~ $RE_VISTA ]] || exit 0
fi

SCRIPT="$PROJECT_DIR/scripts/lib/letture-shell.mjs"
[ -f "$SCRIPT" ] || exit 0
command -v node >/dev/null 2>&1 || exit 0
LIMITE=""
if command -v timeout >/dev/null 2>&1; then LIMITE="timeout 10"; fi
printf '%s' "$INPUT" | $LIMITE node "$SCRIPT" 2>/dev/null
exit 0
