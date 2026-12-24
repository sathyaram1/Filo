#!/bin/bash
# Hook di SALVATAGGIO: committa e spedisce il ramo di lavoro, a ogni modifica.
#
# Cosa fa, e basta: nella cartella di chi ha modificato (sotto), se ci sono
# modifiche le committa sul ramo che quella cartella ha sotto i piedi e spedisce
# QUEL ramo su origin. E' il trasporto del lavoro (lo rende visibile a verifica e
# server) e il paracadute se la sessione muore di colpo.
#
# Cosa NON fa (e non deve tornare a fare): fondere, e toccare il ramo
# principale. La fusione automatica c'era fino al 2026-08-07 ed e' stata tolta
# (il perche' e' scritto piu' sotto); sul ramo principale questo hook non
# committa e non spedisce, in nessuna forma del repo — vedi is_main_line.
#
# Idempotente e silenzioso: se non c'e' niente da salvare non fa niente. Non
# fallisce mai per contratto (esce sempre 0); quando si astiene lo dice su
# stderr e prosegue.

PROJECT_DIR="${CLAUDE_PROJECT_DIR:-$(pwd)}"
# Gli script accanto a questo hook, letti prima del cd (un percorso relativo vale dalla cartella di partenza).
case "${BASH_SOURCE[0]}" in
  /*|?:*) HOOK_SCRIPTS="${BASH_SOURCE[0]%/*}/../../scripts" ;;
  */*) HOOK_SCRIPTS="$PWD/${BASH_SOURCE[0]%/*}/../../scripts" ;;
  *) HOOK_SCRIPTS="$PWD/../../scripts" ;;
esac
cd "$PROJECT_DIR" || exit 0

git rev-parse --git-dir >/dev/null 2>&1 || exit 0

# ─── QUELLO CHE CLAUDE CODE PASSA ALL'HOOK ──────────────────────────────────
#
# Un JSON su stdin: il nome dell'evento (per rispondere nella forma che Claude
# Code ascolta, piu' sotto), il file toccato, cwd, transcript e sessione. Da un terminale, senza un
# tubo, non si legge niente: resterebbe in attesa di una riga che non arriva.
HOOK_INPUT=""
[ -t 0 ] || HOOK_INPUT=$(cat 2>/dev/null)
HOOK_EVENT=$(printf '%s' "$HOOK_INPUT" | sed -n 's/.*"hook_event_name"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p' | head -1)
[ -z "$HOOK_EVENT" ] && HOOK_EVENT="PostToolUse"

# ─── LA CARTELLA DI CHI HA MODIFICATO (#1157) ────────────────────────────────
#
# Si salva UNA cartella: la radice git del file appena modificato
# (`tool_input.file_path` o `notebook_path`). Passare da tutte le cartelle del
# repo fa pestare due worker in parallelo sui lock, e un clone separato non
# compare nemmeno in `git worktree list`. Senza un file
# (lancio a mano, stdin vuoto) vale la cartella di `cwd`, poi PROJECT_DIR; mai
# le altre. Un file di un ALTRO repo (filo-security) non si salva: si salva a
# mano. Le barre di Windows nel JSON arrivano raddoppiate.
#
# Senza sottoprocessi: su Windows ogni processo costa decine di millisecondi,
# secondi a macchina carica, e l'hook gira a ogni Edit (#1157). Le funzioni
# rispondono in REPLY.
BS='\'
campo_json() {
  local re="\"($1)\"[[:space:]]*:[[:space:]]*\"(([^\"\\\\]|\\\\.)*)\""
  REPLY=''
  [[ $HOOK_INPUT =~ $re ]] && REPLY=${BASH_REMATCH[2]}
  return 0
}
percorso_json() {
  campo_json "$1"
  while [[ $REPLY == *"$BS$BS"* ]]; do REPLY=${REPLY//"$BS$BS"/$BS}; done
  REPLY=${REPLY//"$BS"//}
}
percorso_json 'file_path|notebook_path'; HOOK_FILE=$REPLY
percorso_json cwd; HOOK_CWD=$REPLY
percorso_json transcript_path; HOOK_TRANSCRIPT=$REPLY
campo_json session_id; HOOK_SESSION=$REPLY
# Il pre-push dichiara la spinta col biglietto della sessione (#1362): a un hook la sessione la dice stdin.
[ -n "$HOOK_SESSION" ] && export CLAUDE_CODE_SESSION_ID="$HOOK_SESSION"
minuscolo() {
  if [ "${BASH_VERSINFO[0]:-0}" -ge 4 ]; then eval 'REPLY=${1,,}'; else REPLY=$(printf '%s' "$1" | tr '[:upper:]' '[:lower:]'); fi
  while [[ $REPLY == */ ]]; do REPLY=${REPLY%/}; done
}
url_norm() { minuscolo "$1"; REPLY=${REPLY%.git}; while [[ $REPLY == */ ]]; do REPLY=${REPLY%/}; done; }
# La radice git di un percorso, risalendo fino alla prima cartella che esiste.
radice_di() {
  local d="$1" su
  while [ -n "$d" ] && [ ! -d "$d" ]; do
    su=$(dirname "$d"); [ "$su" = "$d" ] && return 1; d="$su"
  done
  [ -n "$d" ] && git -C "$d" rev-parse --show-toplevel 2>/dev/null
}
RADICE_PROGETTO=$(git rev-parse --show-toplevel 2>/dev/null)
# Una cartella del progetto: la sua radice, un suo worktree (stessa .git) o un clone con lo stesso origin. I valori
# del progetto si chiedono a git una volta sola, e solo se servono.
COMUNE_PROGETTO=''; ORIGIN_PROGETTO=''
del_progetto() {
  local c
  minuscolo "$1"; c=$REPLY
  minuscolo "$RADICE_PROGETTO"; [ "$c" = "$REPLY" ] && return 0
  [ -n "$COMUNE_PROGETTO" ] || { minuscolo "$(git rev-parse --path-format=absolute --git-common-dir 2>/dev/null)"; COMUNE_PROGETTO=${REPLY:--}; }
  minuscolo "$(git -C "$1" rev-parse --path-format=absolute --git-common-dir 2>/dev/null)"
  [ -n "$REPLY" ] && [ "$REPLY" = "$COMUNE_PROGETTO" ] && return 0
  [ -n "$ORIGIN_PROGETTO" ] || { url_norm "$(git remote get-url origin 2>/dev/null)"; ORIGIN_PROGETTO=${REPLY:--}; }
  url_norm "$(git -C "$1" remote get-url origin 2>/dev/null)"
  [ -n "$REPLY" ] && [ "$REPLY" = "$ORIGIN_PROGETTO" ]
}
CARTELLA=""
if [ -n "$HOOK_FILE" ]; then
  r=$(radice_di "$HOOK_FILE")
  if [ -n "$r" ] && del_progetto "$r"; then
    CARTELLA="$r"
  else
    echo "[auto-commit] '$HOOK_FILE' non sta in una cartella di questo progetto: li' non salvo (si salva a mano)." >&2
  fi
fi
if [ -z "$CARTELLA" ] && [ -n "$HOOK_CWD" ]; then
  r=$(radice_di "$HOOK_CWD")
  [ -n "$r" ] && del_progetto "$r" && CARTELLA="$r"
fi
[ -z "$CARTELLA" ] && CARTELLA="$RADICE_PROGETTO"
[ -n "$CARTELLA" ] || exit 0

# I fallimenti della spedizione e le astensioni, raccolti qui per dirli alla
# sessione alla fine: a un push fallito segue cosa fare per spedire, a
# un'astensione no.
FALLIMENTI_FILE=$(mktemp 2>/dev/null || printf '%s' "${TMPDIR:-/tmp}/auto-commit-fallimenti.$$")
: > "$FALLIMENTI_FILE" 2>/dev/null
AVVISI_FILE=$(mktemp 2>/dev/null || printf '%s' "${TMPDIR:-/tmp}/auto-commit-avvisi.$$")
: > "$AVVISI_FILE" 2>/dev/null

# Un fallimento si dice DUE volte: su stderr (il registro di debug) e nel
# file, da cui alla fine diventa il contesto che la sessione vede davvero.
# $1 = la cartella, $2 = il testo.
segnala_fallimento() {
  echo "[auto-commit] '$1': $2" >&2
  [ -n "$FALLIMENTI_FILE" ] && printf '%s\n' "[auto-commit] '$1': $2" >> "$FALLIMENTI_FILE" 2>/dev/null
}
# Un'astensione (un rebase o una fusione a meta') vale lo stesso: fino al
# giro 4 della verifica (16/09/2026) stava solo su stderr, e la sessione che
# risolveva i conflitti con Edit non sapeva che quel salvataggio non era
# avvenuto finche' non provava a consegnare.
segnala_avviso() {
  echo "[auto-commit] '$1': $2" >&2
  [ -n "$AVVISI_FILE" ] && printf '%s\n' "[auto-commit] '$1': $2" >> "$AVVISI_FILE" 2>/dev/null
}

# ─── I RAMI CHE QUESTO AUTOMATISMO NON TOCCA MAI ─────────────────────────────
#
# Fino al 2026-08-21 qui c'era `TARGET_BRANCH="${FILO_MAIN_BRANCH:-main}"`: il
# nome del ramo principale preso dall'AMBIENTE, e usato come guardia. Una
# guardia che si sposta con una variabile non e' una guardia — bastava
# esportarne una perche' "sei sul ramo principale" diventasse falso e la riga
# che spedisce il ramo spedisse il ramo principale, a ogni singola modifica.
# E' la stessa forma tolta da scripts/finish-local.mjs, rimasta nel file accanto.
#
# Adesso i nomi sono INCHIODATI: `main` e `master` (il repo potrebbe cambiare
# convenzione senza che questo file lo sappia — la guardia sbaglia in direzione
# sicura). Il default DICHIARATO da origin si AGGIUNGE ai due, non li
# sostituisce: se qualcuno riuscisse a raccontare un default diverso, main e
# master resterebbero comunque protetti.
#
# Letto nel repo della cartella salvata: un clone ha il suo.
RAMO_DEFAULT=$(git -C "$CARTELLA" symbolic-ref --quiet --short refs/remotes/origin/HEAD 2>/dev/null | sed 's#^origin/##')

# La linea principale, comunque sia scritto il nome. Una HEAD staccata NON e' la
# linea principale: e' "nessun ramo", e si tratta a parte (is_spedibile) — li' il
# salvataggio locale resta, e' il paracadute, e non c'e' niente da spedire.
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

# Il biglietto della cartella e' finito (rilasciato, o il battito ha risposto che e' morto): il ramo puo' gia' essere
# di un altro worker, e spedirci sopra gli cambia la storia sotto i piedi (#1480, D-90). Lo segna routine-ticket.mjs.
biglietto_finito() {
  [ -f "$1/.claude/routine-ticket.json" ] && grep -q '"morto"' "$1/.claude/routine-ticket.json" 2>/dev/null
}

# ─── Chi sta lavorando? (spec docs/ROUTINE-BRANCH-INTEGRITY.md §Via 1) ────────────
#
# Fino al 2026-08-07 questo hook distingueva "lavoro di una routine, da
# trattenere" da "lavoro dell'owner, da pubblicare" GUARDANDO IL NOME DEL RAMO:
# un elenco di prefissi vietati (worker/*, feature/*), e tutto il resto veniva
# pubblicato sul ramo principale a ogni modifica. Il nome è un indizio, non un
# fatto: il 24 luglio un'istanza di routine che non era passata su un ramo di
# lavoro ha pubblicato il proprio codice direttamente, saltando il cancello di
# sicurezza — che nel frattempo esaminava un gemello abbandonato.
#
# Ora al ramo principale non pubblica niente, mai (piu' sotto). La routine si
# riconosce per dire nella storia da dove arriva un commit (l'autore): e' la
# domanda di isRoutineInstance (scripts/lib/routine-role.mjs), nella forma che
# non costa un processo. L'export di FILO_ROUTINE non arriva al gancio, che
# Claude Code lancia col suo ambiente (#1966): vale il biglietto che dispatch
# scrive nella cartella.
is_routine_session() {
  { [ -n "$FILO_ROUTINE" ] && [ "$FILO_ROUTINE" != "0" ]; } || [ -f "$CARTELLA/.claude/routine-ticket.json" ]
}

# I prefissi restano come RETE, non più come regola primaria: proteggono anche
# le sessioni locali che stanno lavorando a qualcosa che non deve ancora uscire
# (è così che è protetto questo stesso lavoro).
is_gated_branch() {
  case "$1" in
    worker/*|feature/*) return 0 ;;
    *) return 1 ;;
  esac
}
export -f is_gated_branch 2>/dev/null || true

# ─── LA SPEDIZIONE NON TACE ──────────────────────────────────────────────────
#
# Fino al 2026-09-16 il push era `… >/dev/null 2>&1 || true`. Dopo un rebase
# la storia locale diverge da quella su origin, git rifiuta il push, e l'hook
# non diceva niente: il ramo su origin restava vecchio e il cancello del server
# rileggeva lo stesso conflitto all'infinito (giro del 14/09).
#
# Ora: un push normale; se git lo rifiuta perche' la storia e' divergente, un
# secondo tentativo con --force-with-lease. Il lease e' contro il ref remoto
# che questa copia conosce (refs/remotes/origin/<ramo>): se nel frattempo
# qualcun altro ha spinto sullo stesso ramo, git rifiuta, ed e' giusto cosi'.
# Qualunque altro esito negativo — o il secondo rifiuto — finisce in UNA riga
# su stderr, col motivo di git, nello stesso posto dove l'hook dice che si
# astiene dal ramo principale.
motivo_git() {
  printf '%s\n' "$1" | grep -vE '^hint:|^To |^[[:space:]]*$' | head -3 | tr '\n' ' ' | sed 's/[[:space:]]*$//'
}
spedisci_ramo() {
  local ramo="$1" dove="$2" esito esito2
  esito=$(git push origin "refs/heads/$ramo:refs/heads/$ramo" 2>&1) && return 0
  case "$esito" in
    # E' il SERVER a dire di no (un pre-receive, una regola del repo, il push
    # protection sui segreti): «! [remote rejected]». Non e' storia divergente
    # e un rebase non lo cura: si dice per quello che e', col motivo del
    # remoto, e non si ritenta col lease (verifica del giro 4).
    *"[remote rejected]"*)
      segnala_fallimento "$dove" "il ramo '$ramo' NON e' arrivato su origin. Il server remoto ha RIFIUTATO il push (una regola del repo, un pre-receive, il push protection?): $(motivo_git "$esito")"
      return 1 ;;
    *rejected*|*non-fast-forward*|*"fetch first"*|*"stale info"*)
      # Il lease col valore atteso di lease-atteso.mjs, stessa regola del rilascio (#1776). Senza node resta
      # --force-if-includes: in un clone appena nato rifiuta sempre, ma non calpesta nessuno.
      local regola="$dove/scripts/lib/lease-atteso.mjs" atteso
      [ -f "$regola" ] || regola="$HOOK_SCRIPTS/lib/lease-atteso.mjs"
      if [ -f "$regola" ] && command -v node >/dev/null 2>&1; then
        if ! atteso=$(node "$regola" "$dove" "$ramo" 2>/dev/null); then
          segnala_fallimento "$dove" "il ramo '$ramo' NON e' arrivato su origin. Storia divergente, e il rinvio con --force-with-lease non parte: su origin '$ramo' e' a un commit che questo ramo non ha mai avuto (qualcun altro ha spinto su questo ramo?)"
          return 1
        fi
        esito2=$(git push --force-with-lease="refs/heads/$ramo:$atteso" origin "refs/heads/$ramo:refs/heads/$ramo" 2>&1) && return 0
      else
        esito2=$(git push --force-with-lease="refs/heads/$ramo" --force-if-includes origin "refs/heads/$ramo:refs/heads/$ramo" 2>&1) && return 0
      fi
      segnala_fallimento "$dove" "il ramo '$ramo' NON e' arrivato su origin. Storia divergente, e anche il rinvio con --force-with-lease e' stato rifiutato (qualcun altro ha spinto su questo ramo?): $(motivo_git "$esito2")"
      return 1 ;;
  esac
  segnala_fallimento "$dove" "il ramo '$ramo' NON e' arrivato su origin: $(motivo_git "$esito")"
  return 1
}

# Identità di chi committa: distingue nella storia le due provenienze.
if is_routine_session; then
  COMMIT_AS_NAME="claude-routine"
  COMMIT_AS_EMAIL="claude@routine"
else
  COMMIT_AS_NAME="claude-local"
  COMMIT_AS_EMAIL="claude@local"
fi

# ─── UNA COPIA DEI DATI DEL SERVER NON PARTE (#1108) ─────────────────────────
#
# Il repo e' pubblico: un file spedito resta nella storia anche se tolto subito, quindi la forma si
# controlla qui, sui file in scena, e non dopo. La riconosce scripts/copie-in-scena.mjs (quello della
# cartella salvata, o in mancanza quello accanto a questo hook); il resto del lavoro si salva comunque.
controllo_copie() {
  local controllo="$1/scripts/copie-in-scena.mjs"
  [ -f "$controllo" ] || controllo="$HOOK_SCRIPTS/copie-in-scena.mjs"
  [ -f "$controllo" ] && command -v node >/dev/null 2>&1 && printf '%s' "$controllo"
}
# Vero se fra i nomi letti (separati da NUL) c'e' qualcosa che non e' codice o immagine: solo allora si paga node.
# Un .md si legge: una copia incollata in una nota e' una copia (#1360).
forse_dati() {
  local f
  while IFS= read -r -d '' f; do
    case "$f" in
      ''|*.js|*.mjs|*.cjs|*.ts|*.css|*.html|*.sh|*.ps1|*.png|*.jpg|*.jpeg|*.gif|*.webp|*.svg|*.ico) ;;
      *) return 0 ;;
    esac
  done
  return 1
}
togli_copie_di_dati() {
  local wt="$1" f elenco="" controllo
  controllo=$(controllo_copie "$wt") || return 0
  git diff --cached --name-only -z --diff-filter=ACMR 2>/dev/null | forse_dati || return 0
  while IFS= read -r -d '' f; do
    git reset -q -- "$f" >/dev/null 2>&1 || git rm -q --cached -- "$f" >/dev/null 2>&1
    elenco="$elenco${elenco:+, }$f"
  done < <(node "$controllo" "$wt" 2>/dev/null)
  [ -n "$elenco" ] && segnala_avviso "$wt" "NON committo e NON spedisco $elenco: ha la forma di una copia dei dati del server (documenti Firestore o feedback con testo e identificativi), e il repo e' pubblico. Spostalo nella cartella temporanea del sistema (os.tmpdir()); i dati finti per le prove vanno in tests/fixtures/. In questa cartella git non lo vede piu'; il resto del lavoro e' salvato."
  return 0
}
# ─── UN SEGRETO NON PARTE (#3154) ────────────────────────────────────────────
#
# Il biglietto della sessione o una chiave incollati in un file, anche di codice: il file resta fuori dal commit finche'
# il valore c'e', e git continua a vederlo (corretto, parte al salvataggio dopo). Il filtro e' FORSE_SEGRETI di
# scripts/lib/segreti-nel-lavoro.mjs, copiato perche' leggerlo di la' costerebbe node a ogni Edit: una sentinella le confronta.
FORSE_SEGRETI='[A-Za-z0-9_-]{32,}|(sk-|sk_|pk_|rk_|gh[pousr]_|github_pat_|xox[baprs]-|AIza|AKIA|glpat-|tvly-)[A-Za-z0-9_-]{10}|PRIVATE KEY'
forse_segreti() { tr -d '\000' | LC_ALL=C grep -qE "$FORSE_SEGRETI"; }
togli_segreti() {
  local wt="$1" f cosa elenco="" controllo="$1/scripts/segreti-in-scena.mjs"
  [ -f "$controllo" ] || controllo="$HOOK_SCRIPTS/segreti-in-scena.mjs"
  [ -f "$controllo" ] && command -v node >/dev/null 2>&1 || return 0
  git diff --cached -U0 --text --no-color --no-ext-diff 2>/dev/null | forse_segreti || return 0
  while IFS= read -r -d '' f && IFS= read -r -d '' cosa; do
    git reset -q -- "$f" >/dev/null 2>&1 || git rm -q --cached -- "$f" >/dev/null 2>&1
    elenco="$elenco${elenco:+, }$f ($cosa)"
  done < <(node "$controllo" "$wt" 2>/dev/null)
  [ -n "$elenco" ] && segnala_avviso "$wt" "NON committo e NON spedisco $elenco: il repo e' pubblico, e un segreto spedito resta nella storia anche se lo togli subito dopo. Nel file metti al suo posto un valore finto (una chiave finta si riconosce da una parola come «finta» o «prova», o da una fila come 0123456789), o sposta il file fuori dal repo: al salvataggio dopo parte. Il resto del lavoro e' salvato."
  return 0
}
# Il controllo che conta e' sulla spedizione: un commit fatto a mano, o dal rilascio, non passa da quelli sopra.
# Toglie copie e segreti dai commit da spedire e stampa cosa ha fatto; esce 3 se il ramo non puo' partire.
copie_da_spedire() {
  local wt="$1" ramo="$2" controllo
  controllo=$(controllo_copie "$wt") || return 0
  git log --format= --name-only -z --diff-filter=ACMR "refs/heads/$ramo" --not --remotes=origin 2>/dev/null | forse_dati \
    || git log --format=%B --cc -U0 --text --no-color --no-ext-diff "refs/heads/$ramo" --not --remotes=origin 2>/dev/null | forse_segreti \
    || return 0
  node "$controllo" --spedizione "$wt" "$COMMIT_AS_NAME" "$COMMIT_AS_EMAIL" 2>/dev/null
}
# Questo hook gira in ogni sessione: mette il pre-push che ferma la copia su ogni altra strada (push a mano, nota
# diagnostica). Un pre-push che c'e' gia', nostro o altrui, o una cartella di hook condivisa: node non si paga.
metti_controllo_spedizione() {
  local dove controllo
  [ -n "$(git config --get core.hooksPath 2>/dev/null)" ] && return 0
  dove=$(git rev-parse --git-path hooks/pre-push 2>/dev/null) || return 0
  [ -e "$dove" ] && return 0
  controllo=$(controllo_copie "$1") || return 0
  node "$controllo" --installa "$1" >/dev/null 2>&1
  return 0
}

salva_cartella() {
  local wt="$1"
  cd "$wt" || return 0
  metti_controllo_spedizione "$wt"

  BRANCH=$(git rev-parse --abbrev-ref HEAD 2>/dev/null)

  # ─── SUL RAMO PRINCIPALE NON SI COMMITTA ───────────────────────────────────
  #
  # Se una sessione modifica file mentre la cartella si trova sul ramo
  # principale, questo hook ci committava sopra. Quel lavoro non ha nessun modo
  # di arrivare agli utenti — al ramo principale ci si arriva solo dal cancello,
  # che fonde un RAMO — e intanto sporca la copia locale del ramo principale,
  # che al prossimo `git pull` diverge o si trascina dietro commit che nessuno
  # ha esaminato.
  #
  # Astenersi non e' un errore: le modifiche restano nella cartella (niente e'
  # perso), lo si dice a voce chiara e si prosegue.
  if is_main_line "$BRANCH"; then
    if [ -n "$(git status --porcelain 2>/dev/null)" ]; then
      echo "[auto-commit] '$wt' si trova sul ramo principale ('$BRANCH'): NON committo e NON spedisco. Le modifiche sono ancora li'. Spostale in una cartella dedicata: git worktree add .claude/worktrees/<nome> -b claude/<nome>" >&2
    fi
    return 0
  fi

  # ─── NEL MEZZO DI UN CONFLITTO NON SI COMMITTA ─────────────────────────────
  #
  # Un rebase o una fusione fermi su un conflitto: l'agente risolve un file con
  # un Edit, e questo hook riparte. Fino al 2026-09-16 (giro del 14/09, terza
  # verifica) `git add -A` metteva in scena anche i file ANCORA in conflitto,
  # coi segni <<<<<<< dentro, e il commit li portava nella storia: durante un
  # rebase inghiottiva il commit che il rebase stava riportando (il suo
  # messaggio sparito, «auto: a.txt, b.txt» al suo posto, e --continue diceva
  # «Successfully rebased»); durante una fusione la chiudeva col file rotto e la
  # spediva su origin, dove la leggono il server e chi verifica. Qui ci si
  # ferma: le modifiche restano nella cartella, il rebase resta a meta', e chi
  # lo ha iniziato lo finisce (git add, git rebase --continue o git commit).
  # Il salvataggio riparte al primo Edit dopo.
  GIT_DIR_QUI=$(git rev-parse --git-dir 2>/dev/null)
  if [ -d "$GIT_DIR_QUI/rebase-merge" ] || [ -d "$GIT_DIR_QUI/rebase-apply" ] \
     || [ -f "$GIT_DIR_QUI/MERGE_HEAD" ] || [ -f "$GIT_DIR_QUI/CHERRY_PICK_HEAD" ] || [ -f "$GIT_DIR_QUI/REVERT_HEAD" ] \
     || [ -n "$(git ls-files -u 2>/dev/null | head -1)" ]; then
    segnala_avviso "$wt" "un rebase o una fusione e' a meta' (o ci sono file ancora in conflitto): NON committo e NON spedisco, o metterei in commit i segni di conflitto. Finiscilo (risolvi i file, git add, poi git rebase --continue o git commit): al primo salvataggio dopo il ramo parte."
    return 0
  fi

  # ─── UN COMMIT CHE NON RIESCE NON TACE ─────────────────────────────────────
  #
  # Un index.lock rimasto a terra (un git morto a meta') ferma gia' `git add`;
  # un pre-commit che rifiuta ferma il commit. Fino al giro 5 della verifica
  # (16/09/2026) tutti e due finivano in /dev/null e la sessione lavorava
  # convinta di essere salvata. Ora passano alla sessione dallo stesso canale
  # del push fallito, col motivo di git. Un fallimento qui non e' un push a
  # vuoto: non c'e' niente di committato, e la coda dice questo.
  ESITO_ADD=$(git add -A 2>&1) || {
    segnala_avviso "$wt" "le modifiche NON sono state committate (git add e' fallito): $(motivo_git "$ESITO_ADD"). Il salvataggio non e' avvenuto e le modifiche restano nella cartella: se e' un index.lock a terra e nessun git e' in corso, si toglie; al primo salvataggio dopo si riprova."
    return 0
  }
  togli_copie_di_dati "$wt"
  togli_segreti "$wt"
  if git diff --cached --quiet 2>/dev/null; then
    return 0
  fi

  # Commit message: list the changed files (first 3 + count) instead of a bare
  # timestamp, so `git log` stays useful for archaeology. Git already records
  # the date; the file list is the only signal the hook can cheaply provide.
  CHANGED=$(git diff --cached --name-only 2>/dev/null | sed '/^$/d')
  N=$(printf '%s\n' "$CHANGED" | sed '/^$/d' | wc -l | tr -d ' ')
  SUMMARY=$(printf '%s\n' "$CHANGED" | head -3 | awk 'NR>1{printf ", "}{printf "%s",$0}')
  [ "${N:-0}" -gt 3 ] && SUMMARY="$SUMMARY (+$((N-3)) file)"
  [ -z "$SUMMARY" ] && SUMMARY=$(date +%Y-%m-%dT%H:%M:%S)
  ESITO_COMMIT=$(git -c user.email="$COMMIT_AS_EMAIL" -c user.name="$COMMIT_AS_NAME" commit -q -m "auto: $SUMMARY" 2>&1) || {
    segnala_avviso "$wt" "le modifiche NON sono state committate (git commit e' fallito): $(motivo_git "$ESITO_COMMIT"). Il salvataggio non e' avvenuto e le modifiche restano nella cartella, in scena: un pre-commit che rifiuta dice il perche' qui sopra; al primo salvataggio dopo si riprova."
    return 0
  }

  # NESSUNA fusione automatica sul ramo principale (cambiato il 2026-08-07).
  # Il salvataggio continuo resta — e' cio' che salva il lavoro quando una
  # sessione viene interrotta di colpo — ma al ramo principale ci si arriva UNA
  # VOLTA, a lavoro finito: `npm run finish` in locale (controlli + fusione),
  # il server stesso per le routine, dopo verifica e controllo di sicurezza.
  #
  # Perche': una versione viene costruita e distribuita agli utenti ogni 6 ore
  # prendendo il ramo principale COSI' COM'E'. Pubblicando a ogni modifica, quella
  # fotografia poteva cogliere un lavoro a meta'. In piu' ogni pubblicazione
  # spostava il ramo principale sotto i piedi delle routine in corso, e faceva
  # giudicare al cancello di sicurezza una versione diversa da quella poi fusa.
  # Durabilita': ogni ramo di lavoro viene spedito subito, anche quando la sua
  # storia e' stata riscritta da un rebase (spedisci_ramo, piu' su). E' il
  # pezzo che ha salvato il lavoro dopo le interruzioni improvvise, e vale
  # anche in locale ora che la fusione sul ramo principale e' differita.
  #
  # LA DESTINAZIONE SI DICHIARA. `git push origin "$BRANCH"` dice a git COSA
  # spedire ma non DOVE: la destinazione la sceglie la configurazione locale.
  # Con `push.default=upstream` (o `tracking`) e
  # `branch.<ramo>.merge=refs/heads/main` — che git imposta DA SE' quando un
  # ramo nasce da origin/main, cioe' gia' cosi' su ogni ramo di lavoro — questa
  # riga scriverebbe su refs/heads/main. A OGNI Edit. Sono `git config`: un file
  # non versionato, nessuna credenziale, invisibile a chi guarda il diff.
  # Il refspec sorgente:destinazione pienamente qualificato toglie la scelta
  # alla configurazione.
  #
  # Una HEAD staccata non ha un ramo da spedire: il commit qui sopra resta come
  # paracadute locale e basta. Il ramo principale non arriva nemmeno qui.
  if is_spedibile "$BRANCH" && biglietto_finito "$wt"; then
    segnala_avviso "$wt" "il biglietto di questo lavoro e' finito (rilasciato, o morto per il battito): ho committato in locale ma NON spedisco '$BRANCH', che adesso puo' essere di un altro worker. Se stai ancora lavorando fermati: questo lavoro non si consegna piu'."
  elif is_spedibile "$BRANCH"; then
    if COPIE_NEL_RAMO=$(copie_da_spedire "$wt" "$BRANCH"); then
      [ -n "$COPIE_NEL_RAMO" ] && segnala_avviso "$wt" "$COPIE_NEL_RAMO"
      spedisci_ramo "$BRANCH" "$wt" || true
    else
      segnala_fallimento "$wt" "$COPIE_NEL_RAMO"
    fi
  fi
}
salva_cartella "$CARTELLA"

# ─── NESSUNA pubblicazione automatica sul ramo principale ────────────────────
#
# Qualunque sia la forma del repo (una cartella o venti, sul ramo principale o
# su un ramo di lavoro), questo hook NON fa mai atterrare niente sul ramo
# principale. Ci si arriva solo da:
#
#   - `npm run finish`            (locale: controlli, poi si chiede la fusione)
#   - il server                   (routine: dopo verifica, controllo di sicurezza e unit sulla fusione)
#
# La regola non dipende da FILO_ROUTINE: quella marcatura distingue le
# provenienze nella storia, ma appenderci la sicurezza rimetterebbe la
# protezione dietro un'istruzione che qualcuno puo' dimenticare — il guasto del
# 24 luglio 2026 in persona, quando un'istanza che lavorava sul ramo principale
# ha pubblicato senza passare dal cancello.
#
# Il lavoro non si perde: ogni ramo di lavoro e' gia' stato committato e spedito
# qui sopra. Una cartella che si trova sul ramo principale non viene toccata, e
# l'hook lo dice li' — qui non serve ripeterlo.

# ─── Battito del semaforo (scripts/lib/routine-beat.mjs) ─────────────────────
#
# Il processo staccato che dovrebbe battere ogni 10 minuti in cloud non
# sopravvive alla sessione di comando che lo ha avviato: sui feedback il
# battito specchiato si ferma sempre a pochi secondi dal biglietto, il semaforo
# cade a meta' lavorazione e la consegna arriva con un biglietto morto (#507 e
# registro dei rifiuti: dead_ticket su consegne di lavori interi). Questo hook
# gira a ogni salvataggio — cioe' esattamente quando qualcuno sta lavorando — e
# rilancia un battito SINGOLO, non piu' di uno ogni 5 minuti. Senza biglietto
# (macchina dell'owner, giro finito) non fa niente; con un biglietto morto il
# battito esce da solo al primo rifiuto.
# Biglietto e timbro sono quelli della cartella salvata: con un clone per
# worker, ogni worker ha il suo (#1157). Transcript e sessione servono al
# consumo del battito (#1156).
TICKET_FILE="$CARTELLA/.claude/routine-ticket.json"
BEAT_STAMP="$CARTELLA/.claude/routine-beat-hook.stamp"
if [ -f "$TICKET_FILE" ] && ! biglietto_finito "$CARTELLA" && command -v node >/dev/null 2>&1; then
  now_s=$(date +%s)
  last_s=$(date -r "$BEAT_STAMP" +%s 2>/dev/null || echo 0)
  if [ $((now_s - last_s)) -ge 300 ]; then
    touch "$BEAT_STAMP" 2>/dev/null
    (
      cd "$CARTELLA" || exit 0
      export FILO_REPO_ROOT="$CARTELLA"
      [ -n "$HOOK_TRANSCRIPT" ] && export FILO_TRANSCRIPT="$HOOK_TRANSCRIPT"
      [ -n "$HOOK_SESSION" ] && export FILO_SESSION_ID="$HOOK_SESSION"
      node scripts/routine-channel.mjs heartbeat >/dev/null 2>&1 &
    )
  fi
fi

# ─── UN PUSH FALLITO ARRIVA ALLA SESSIONE ────────────────────────────────────
#
# Fino al 2026-09-16 (giro del 14/09, verifica) il fallimento stava solo su
# stderr, con uscita 0. Per Claude Code, stderr di un hook che esce con 0 va
# al solo registro di debug: non alla sessione, non a chi guarda — e in una
# routine non guarda nessuno. Era ancora un push a vuoto in silenzio.
# L'unico canale da un hook PostToolUse alla sessione e' un JSON su stdout con
# `additionalContext` (l'uscita 2 non vale per questo evento; un'uscita
# diversa da zero mostra la prima riga di stderr a chi guarda, e basta).
# Quando tutto e' arrivato, stdout resta vuoto: niente contesto a ogni Edit.
# Le astensioni (rebase o fusione a meta') passano dallo stesso canale, senza
# la coda che dice di spedire: li' non c'e' niente da spedire.
#
# Il testo diventa una stringa JSON: backslash e virgolette si scappano, e
# OGNI carattere di controllo se ne va (ritorno carrello e tab in spazi, gli
# altri via). Fino al giro 4 della verifica si sostituiva il solo tab: un
# ritorno carrello nel messaggio del remoto — git lo lascia passare com'e',
# a seconda di come spezza i pacchetti — rendeva il JSON illeggibile e il
# fallimento tornava muto.
stringa_json() {
  tr '\r\t' '  ' | tr -d '\000-\010\013\014\016-\037' | sed 's/\\/\\\\/g; s/"/\\"/g' | awk 'NR>1{printf "\\n"}{printf "%s",$0}'
}
if [ -s "$FALLIMENTI_FILE" ] || [ -s "$AVVISI_FILE" ]; then
  TESTO=$(cat "$FALLIMENTI_FILE" "$AVVISI_FILE" 2>/dev/null | stringa_json)
  CODA=""
  [ -s "$FALLIMENTI_FILE" ] && CODA="\\nIl lavoro e' committato in locale ma NON e' su origin: sistemalo prima di consegnare (git push del ramo; se la storia diverge, un rebase su origin e poi il push)."
  # In una routine un push a mano resta fermo sul controllo dei permessi, che in cloud nessuno approva (#1797).
  is_routine_session && [ -s "$FALLIMENTI_FILE" ] \
    && CODA="\\nIl lavoro e' committato in locale ma NON e' su origin: il salvataggio riprova al prossimo file che modifichi e il rilascio lo rispedisce da se'. Non spingere a mano: in cloud il controllo dei permessi lo ferma. Se anche il rilascio non riesce a spedirlo, e' un guasto da dichiarare."
  # Con una copia dei dati nei commit il push e' proprio cio' che non va fatto: prima la copia esce dalla storia.
  grep -q 'NON spedisco il ramo:' "$FALLIMENTI_FILE" 2>/dev/null \
    && CODA="\\nIl lavoro e' committato in locale ma NON e' su origin: prima togli la copia dalla storia come detto sopra, poi il salvataggio spedisce da solo; un push a mano viene fermato dallo stesso controllo."
  printf '{"hookSpecificOutput":{"hookEventName":"%s","additionalContext":"SALVATAGGIO: %s%s"}}\n' "$HOOK_EVENT" "$TESTO" "$CODA"
fi
rm -f "$FALLIMENTI_FILE" "$AVVISI_FILE" 2>/dev/null

exit 0
