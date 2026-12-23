#!/bin/bash
# cap-observe.sh — DIAGNOSTIC hook (step 1 of the dynamic session-limit gate).
#
# Wired to StopFailure ONLY (see .claude/settings.local.json). StopFailure fires
# when a turn ends on an API error — including the plan's rate/usage-limit kill —
# and carries error_type + error_message. Being error-only by nature, it stays
# SILENT during normal operation: no per-turn noise, the routine runs exactly as
# before, and the hook speaks up only on an actual failure.
#
# Why NOT SubagentStop: we wired it too at first and observed (2026-07-18) that in
# this harness SubagentStop fires with stop_reason=null on EVERY subagent end,
# clean or not — so it cannot tell a cut worker from a normal completion and would
# commit an observation on every worker. Dropped to keep normal runs quiet. A cut
# worker is still caught: the orchestrator's own next call hits the limit →
# StopFailure, and the next routine's startup bonifica finds the orphan claim /
# half-written state. (If SubagentStop is ever re-wired, the script below only
# records a clearly failure-shaped one — explicit error field or a limit marker
# in the text — never a clean end.)
#
# Why NOT Stop: per the docs, Stop does NOT fire on API errors.
#
# Records the EVENT + its signature, not the usage cost (reading ccusage in a
# possibly-dying container is unreliable); the cost is correlated from the
# orchestrator's high-water checkpoint. Best-effort, never fails the session
# (always exit 0). Committed+pushed so it survives the ephemeral cloud container
# (only git persists across routine runs).

PROJECT_DIR="${CLAUDE_PROJECT_DIR:-$(pwd)}"
cd "$PROJECT_DIR" || exit 0
git rev-parse --git-dir >/dev/null 2>&1 || exit 0

# ─── I RAMI CHE QUESTO AUTOMATISMO NON TOCCA MAI ─────────────────────────────
#
# Il nome del ramo principale NON si prende dall'ambiente: qui e' una GUARDIA, e
# una guardia che si sposta con una variabile non e' una guardia (stessa regola
# di scripts/finish-local.mjs). I nomi inchiodati sono due: `master` c'e' perche'
# il repo potrebbe cambiare convenzione senza che questo file lo sappia — la
# guardia sbaglia in direzione sicura. Il default DICHIARATO da origin si
# AGGIUNGE ai due, non li sostituisce.
#
RAMO_DEFAULT=$(git symbolic-ref --quiet --short refs/remotes/origin/HEAD 2>/dev/null | sed 's#^origin/##')

# La linea principale, comunque sia scritto il nome. Una HEAD staccata NON e' la
# linea principale: e' "nessun ramo", e si tratta a parte (is_spedibile).
is_main_line() {
  local b="${1#refs/heads/}"; b="${b#origin/}"
  b=$(printf '%s' "$b" | tr '[:upper:]' '[:lower:]')
  [ -z "$b" ] && return 1
  case "$b" in main|master) return 0 ;; esac
  [ -n "$RAMO_DEFAULT" ] && [ "$b" = "$(printf '%s' "$RAMO_DEFAULT" | tr '[:upper:]' '[:lower:]')" ] && return 0
  return 1
}

# Un ramo che questo automatismo puo' spedire: deve essere un ramo (non una HEAD
# staccata) e non essere la linea principale. Nel dubbio: no.
is_spedibile() {
  [ -n "$1" ] && [ "$1" != "HEAD" ] && ! is_main_line "$1"
}

INPUT=$(cat)
# Il pre-push dichiara la spinta col biglietto della sessione (#1362): a un hook la sessione la dice stdin.
SESSIONE=$(printf '%s' "$INPUT" | sed -n 's/.*"session_id"[[:space:]]*:[[:space:]]*"\([A-Za-z0-9_-]*\)".*/\1/p' | head -1)
[ -n "$SESSIONE" ] && export CLAUDE_CODE_SESSION_ID="$SESSIONE"

# One node pass: parse stdin, apply the re-entrancy guard + failure filter, and
# emit the JSONL observation line — or emit nothing, in which case we exit.
LINE=$(printf '%s' "$INPUT" | TS="$(date -u +%Y-%m-%dT%H:%M:%SZ)" node -e '
let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{
  let j={};try{j=JSON.parse(s)}catch{}
  if (j.stop_hook_active) return;                 // re-entrancy guard
  const ev=j.hook_event_name||"";
  if (ev==="Stop") return;                        // never fires on error; ignore if it does
  if (ev==="SubagentStop") {                      // not wired; record only if truly failure-shaped
    const blob=((j.error_type||"")+" "+(j.error_message||"")+" "+(j.last_assistant_message||"")).toLowerCase();
    const looksCut=/session limit|usage limit|rate.?limit|out of .*credit|quota/.test(blob);
    if (!j.error_type && !looksCut) return;
  }
  const out={ ts:process.env.TS, event:ev,
    error_type:j.error_type||null,
    error_message:(j.error_message||"").slice(0,300)||null,
    stop_reason:j.stop_reason||null,
    agent_type:j.agent_type||null,
    last_msg:(j.last_assistant_message||"").slice(0,120)||null };
  process.stdout.write(JSON.stringify(out));
})' 2>/dev/null)

[ -z "$LINE" ] && exit 0

# NOTA: prima scriveva in feedback-triage/ (la coda su git, smontata con la
# spec docs/ROUTINE-AUTH-SPEC.md); il diagnostico resta su git perché è l'unica cosa
# che sopravvive al container effimero, ma vive in .claude/, non nella coda.
OBS=".claude/cap-observations.jsonl"
printf '%s\n' "$LINE" >> "$OBS"

CUR_BRANCH=$(git rev-parse --abbrev-ref HEAD 2>/dev/null)

# ─── IL RAMO PRINCIPALE NON SI SPEDISCE, MAI ─────────────────────────────────
#
# Questo hook spediva il ramo corrente senza chiedersi QUALE fosse. Se una
# sessione lavora in una cartella che si trova sul ramo principale, la riga qui
# sotto provava a pubblicarlo — e il commit della diagnostica ci sarebbe finito
# sopra. Oggi GitHub lo rifiuterebbe (sul ramo principale scrive solo l'identita'
# del server), ma un automatismo che tenta e viene respinto in silenzio e' un
# guasto invisibile, e la difesa non deve dipendere da un solo muro.
#
# Astenersi non e' un errore: la nota diagnostica resta scritta nella cartella,
# lo si dice a voce chiara e si prosegue.
if is_main_line "$CUR_BRANCH"; then
  echo "[cap-observe] La cartella si trova sul ramo principale ('$CUR_BRANCH'): la nota diagnostica resta scritta in $OBS, non committata e non spedita." >&2
  exit 0
fi

git add "$OBS" 2>/dev/null
git -c user.email=claude@local -c user.name=claude-local commit -q -m "cap-observe: session-limit diagnostic" -- "$OBS" 2>/dev/null
# LA DESTINAZIONE SI DICHIARA (stessa regola di auto-commit-merge.sh): il ramo
# di lavoro si spedisce con un refspec sorgente:destinazione pienamente
# qualificato, cosi' dove atterra non lo decide la configurazione locale di git.
# `git push origin HEAD` regge ai veleni provati (push.default, remote.*.push),
# ma la regola vale senza eccezioni proprio per non doverla riverificare a ogni
# forma nuova. Se la HEAD e' staccata non c'e' ramo da spedire: si salta.
#
# LA SPEDIZIONE NON TACE (stessa regola di auto-commit-merge.sh): un push
# rifiutato scrive UNA riga su stderr col motivo di git, invece di sparire
# dietro un `|| true`. La nota diagnostica resta comunque committata qui, e il
# hook non fallisce mai la sessione: l'uscita e' zero in ogni caso.
if is_spedibile "$CUR_BRANCH"; then
  if ! esito=$(git push origin "refs/heads/$CUR_BRANCH:refs/heads/$CUR_BRANCH" 2>&1); then
    motivo=$(printf '%s\n' "$esito" | grep -vE '^hint:|^To |^[[:space:]]*$' | head -3 | tr '\n' ' ' | sed 's/[[:space:]]*$//')
    echo "[cap-observe] il ramo '$CUR_BRANCH' NON e' arrivato su origin (la nota diagnostica resta committata in locale): $motivo" >&2
  fi
fi
exit 0
