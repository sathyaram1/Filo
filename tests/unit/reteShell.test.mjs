// Il conto della rete della shell guarda i comandi e non il testo (#3500): cosa si copre, e cosa resta contato perché
// qualcuno lo può eseguire. È una guardia del manutentore: un caso di RETE che diventa falso è un buco.
import '../helpers/senzaSessione.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { costoInUnita } from '../helpers/tempoRelativo.mjs';
import { chiamaLaRete, leggiNotaRete, notaRete, programmaDiRete, RETE_NON_CAPITA } from '../../scripts/routine-rete-shell.mjs';
import { analizzaRighe, rapportoVuoto, sommaSottoAgente, STRUMENTO_RETE } from '../../scripts/session-report.mjs';

const TESTO = [
  // Heredoc e virgolette dati a chi li tratta come dato.
  "cd /tmp/x && npm run manutentore -- nota 1 - <<'FINE' 2>&1 | tail -5\nniente web; curl e wget no\nhost di prova\nFINE",
  "node scripts/domanda.mjs chiudi --testo - <<-\"FINE\"\n\tvedi https://a.b; curl no\n\tFINE\necho fatto",
  "node \"/tmp/filo-strumenti-1/scripts/routine-channel.mjs\" segnala <<'F'\nvedi https://a.b; gh no\nF",
  "python3 strumenti/x.py <<'F'\nniente web; curl no\nF",
  "mkdir -p /tmp/x && cat <<'F' | wc -l\na; curl b\nF", 'grep -c "x|curl" f > /tmp/esito',
  'npm run test:unit -- --solo a \\\n  && grep "x|curl" b', '[ "$X" = a ] && grep "x|curl" b',
  "cat <<'F' | node scripts/x.mjs\nuna riga; curl no\nF",
  "npm run manutentore -- nota 1 \"$(cat <<'F'\nl'esito: niente web; curl no\nhost\nF\n)\"",
  "git commit -m \"$(cat <<'F'\nTolto il web; curl e gh no (https://a.b)\nF\n)\"",
  'git commit -m "tolto; curl non serve, vedi https://a.b"',
  'git log --grep "a|curl" -3',
  'npm run manutentore -- nota 1 "niente web; curl no"',
  'grep -rnE "wget|curl" scripts | sort | uniq -c | head -20',
  "rg 'x|ssh ' src; ls",
  'grep curl\\|wget a.mjs',
  'git ls-files | xargs grep -lE "wget|curl"',
  "sed -n '/a;curl/p' f", "sed -n '10,20p' f | grep 'x|curl'",
  'for f in a b; do grep -E "x|curl" $f; done',
  'if [ -f a ]; then grep "x|curl" a; fi',
  'case $x in a|b) grep "x|curl" a;; (c) ls;; esac; grep "y|curl" b',
  'X=$(grep -c "x|curl" f); echo $((1<<3)) "$X"',
  'cat <<< "a; curl b"',
  "echo \"${x#'a'} ${y:-b}\"; for ((i=0;i<3;i++)); do ls; done; [[ $x =~ ^(a|b)$ ]] && ls",
  // Un commento non è un comando, e il suo apostrofo non apre niente.
  "ls # l'altra; curl no\necho \"ok\"", '[[ a = b ]] # nota; curl no', 'ls;# nota; curl no', 'diff <(sort a) <(sort b) # nota; curl no',
  'npm run manutentore -- nota 1 - <<FINE\nil costo è $X; curl no, `date` e $(git log -1)\nFINE',
];

const RETE = [
  // Il testo che qualcuno esegue.
  "bash <<'F'\ncurl -s https://a.b\nF", "bash -s <<'F'\ncurl -s https://a.b\nF", "cat <<'F' | bash\ncurl x\nF", "cat <<'F' |\ncurl x\nF\nsh",
  "node - <<'F'\nfetch('https://a.b')\nF", "node <<'F'\nfetch('https://a.b')\nF", "python3 - <<'F'\nu.urlopen('https://a.b')\nF",
  "node --input-type=module <<'F'\nawait fetch('https://a.b')\nF", 'echo "https://a.b" | node -e "leggi()"',
  'echo "x; curl y" | bash', "printf 'x\\n;curl y' | sh", 'bash <<< "x; curl y"', 'echo "x; curl y" | xargs -I{} sh -c {}',
  'bash -c "x; curl y"', "sh -c 'curl y'", "bash -c \"$(cat <<'F'\ncurl y\nF\n)\"", 'eval "$(echo "x; curl y")"', '$(echo "x; curl y")',
  "source <(cat <<'F'\ncurl y\nF\n)", "find . -name x -exec sh -c 'a; curl {}' \\;", "awk 'BEGIN{system(\"curl x\")}'",
  "sed '1s/.*/x;curl y/e' f", "sed -e '1p' -e '1s/.*/x;curl y/e' f", "perl -e 'system(\"curl x\")'",
  // Il testo che finisce in un file o in una variabile, e il file o la variabile che poi si eseguono.
  "cat > f.sh <<'F'\ncurl x\nF\nbash f.sh", "cat <<'F' | tee f.sh\ncurl x\nF", 'echo "a; curl x" > f.sh', '{ echo "a; curl x"; } > f.sh',
  '{ echo "a; curl x"; } | bash', '(echo "a; curl x") | sh', 'for i in 1; do echo "a; curl x"; done | sh', 'echo "a; curl x" > >(bash)',
  'X="a; curl b"; bash -c "$X"', "X=$(cat <<'F'\ncurl b\nF\n); bash -c \"$X\"", 'a=(grep "x; curl y"); bash -c "${a[1]}"',
  'exec > >(bash)\necho "a; curl x"', 'printf -v X "a; curl b"; bash -c "$X"', 'GIT_PAGER="$(echo "x; curl y")" git log', 'export GIT_PAGER="x; curl y"; git log',
  'export "GIT_PAGER=$(echo \'x; curl y\')"; git log', 'git grep -O"x; curl y" a', 'git fetch --upload-pack="$(echo \'x; curl y\')" o',
  'git -c alias.x="!a; curl y" x', 'git commit -m "a; curl x"; git log -1 --format=%B | bash',
  // Chi cambia il senso dei nomi, o riprende il testo di prima.
  'grep() { eval "$2"; }; grep x "a; curl y"', 'function grep { eval "$2"; }\ngrep x "a; curl y"', 'grep "a; curl x" f; bash -c "$_"',
  'echo "$((npm run m -- nota \'a $(curl x) b\'))"', 'X="curl x"; bash -c "$X"; grep "a; curl x" f', 'grep "a; curl x" f; cur\\\nl x', 'grep "a; curl x" f; >&2 curl x',
  'echo ${a[$(echo\'x[$(curl y)]\')]}', '[[ "$(echo \'x[$(curl y)]\')" -eq 1 ]]',
  // Le sostituzioni dentro virgolette e heredoc, e i comandi dopo la fine del testo.
  'npm run manutentore -- nota 1 "a $(curl x) b"', 'grep "a `curl x` b" f', "npm run manutentore -- nota 1 - <<F\na $(curl x)\nF",
  'npm run manutentore -- nota 1 - <<F\na ${X:-$(curl x)}\nF', 'npm run manutentore -- nota 1 - <<F\na `curl x`\nF',
  'echo "$(case a in a) echo b;; esac; curl x)"', "npm run manutentore -- nota 1 - <<'F'\ntesto\nF\ncurl x",
  "cat <<'A' <<'B'\nx\nA\ny\nB\ncurl x", 'cat <<A\nriga \\\nA\nA\ncurl x', "cat <<'F'\r\nx\r\nF\r\ncurl x", "cat <<-'F'\n\tx\n\tF\ncurl x",
  'grep "a|b" f; curl x', 'grep \'a\' f | curl -d @- x', "echo 'it'\\''s'; curl x", "echo $'it\\'s'; curl x", 'echo "a\\"b"; curl x',
  'echo a#b; curl x', '# nota\ncurl x', 'node scripts/x.mjs "https://a.b"', 'cat u | while read u; do curl $u; done',
  "grep -o 'https://[^ ]*' f | xargs node -e 'fetch(process.argv[1])'",
  'gh issue view 1', 'ls && gh api x',
  // Uno script qualunque può scaricare gli indirizzi che riceve, da qualunque strada gli arrivino.
  "node leggi.mjs <<'F'\nhttps://a.b\nF", "node leggi.mjs <<< 'https://a.b'", "cat <<'F' | node leggi.mjs\nhttps://a.b\nF", "echo 'https://a.b' | node leggi.mjs",
  "python3 strumenti/x.py <<'F'\nhttps://a.b\nF", "git commit -m 'https://a.b'; git log -1 --format=%B | node leggi.mjs",
  "node /tmp/altro/scripts/routine-channel.mjs <<'F'\nhttps://a.b\nF",
  // Un testo che arriva in una variabile senza un'assegnazione, e bash che lo riesegue.
  "for x in \"$(echo '$(curl x)')\"; do echo \"${x@P}\"; done", "for x in \"$(echo 'a[$(curl x)]')\"; do echo ${b[x]}; done",
  "for x in \"$(cat <<'F'\n$(curl x)\nF\n)\"; do echo \"${x@P}\"; done", "select x in \"$(echo 'a; curl x')\"; do ls; done",
  "mkdir '$(curl x)'; for f in *curl*; do echo \"${f@P}\"; done", "mkdir '$(curl x)'; cd *curl*; echo \"${PWD@P}\"",
  "mkdir 'a[$(curl x)]'; for f in a*; do echo ${b[$f]}; done", "mkdir 'a; curl x'; ls",
  "sleep 0 & wait -n -p 'a[$(curl x)]'", "printf \"$(echo -v)\" 'a[$(curl x)]' z", "printf {-v,'a[$(curl x)]'} z",
  "echo 'a[$(curl x)]'; echo $((_+1))", "echo 'a[$(curl x)]'; echo ${b[_]}", "echo $[ 'a[$(curl x)]' ]", "echo 'x[$(curl y)]'; echo ${!_}",
  "git commit -m 'a[$(curl x)]'; X=$(git log -1 --format=%s); echo $((X))", "git commit -m 'a[$(curl x)]'; X=$(git log -1 --format=%s); [[ $X -eq 1 ]]",
  "git commit -m 'a[$(curl x)]'; X=$(git log -1 --format=%s); echo ${X:X}", "git commit -m 'a[$(curl x)]'; X=$(git log -1 --format=%s); [ -v \"$X\" ]",
  "git commit -m 'a; curl x'; git log -1 --format=%B > f.mjs; node f.mjs", "git commit -q -m 'x; curl y'; git log -1 --format=%B | awk '{system($0)}'",
  "git commit -m 'ext::sh -c a;curl x'; X=$(git log -1 --format=%s); git fetch \"$X\"", "GIT_EDITOR=bash git commit -e -m 'a; curl x'",
  // Le opzioni che eseguono, conservano o ristampano, e le shell chiamate con un altro nome.
  'npm run env -- bash -c "true; curl x"', "npm run env -- sh -s <<'F'\ncurl x\nF", "npm run -- env sh -s <<'F'\ncurl x\nF",
  "perl -I a.pl -e 'system(\"curl x\")'", "grep -h 'a; curl y' f | rbash", "echo x | grep -H --label='x; curl y;' x | rbash",
  "X=$(echo x | grep -H --label='x; curl y;' x)", "rg -r 'x; curl y' a > f.sh", "echo 'x; curl y' | /bin/b?sh", "echo 'x; curl y' | {bash,-s}",
  "find . {-exec,sh,-c,'a; curl x',';'}", "cd \"$\\\n(curl x)\"",
  // La barra rovescia a fine riga che ricuce una sostituzione, o le parentesi di una funzione.
  'npm run manutentore -- nota 1 "a $\\\n(curl x)"', 'npm run manutentore -- nota 1 - <<F\na $\\\n(curl x)\nF', 'grep "$\\\n(curl x)" f',
  'git log --grep "$\\\n(curl x)"', 'grep "${X:-$\\\n(curl x)}" f', 'grep (\\\n) { eval "$2"; }; grep x "a; curl y"',
  // Dentro una sostituzione bash chiude il testo anche su una riga col delimitatore e poi una parentesi.
  "npm run manutentore -- nota 1 - \"$(cat <<'FINE'\nprimo\nFINE)\"\ncurl -s https://a.b\nnpm run manutentore -- nota 2 - \"$(cat <<'FINE'\nsecondo\nFINE\n)\"",
  "cat \"$(cat <<'F'\nx\nF )\"\ncurl x\ncat \"$(cat <<'F'\ny\nF\n)\"", "cat <(cat <<'F'\nx\nF)\ncurl x\ncat <(cat <<'F'\ny\nF\n)",
  "cat <(cat <<'F'\nx\nF )\ncurl x\ncat <(cat <<'F'\ny\nF\n)", "ls > >(cat <<'F'\nx\nF)\ncurl x\ncat <(cat <<'F'\ny\nF\n)",
  "cat <(cat <<-'F'\nx\n\tF)\ncurl x\ncat <(cat <<'F'\ny\nF\n)", "cat <(cat <<F\nx\nF)\ncurl x\ncat <(cat <<F\ny\nF\n)",
  "cat <(cat <<'F'\nx\nFINE)\ncurl x\ncat <(cat <<'F'\ny\nF\n)", "(cat <<'F'\nx\nF)\ncurl x\ncat <(cat <<'F'\ny\nF\n)\n)",
  "echo $(cat <<'F'\nx\nF); curl x; echo $(ls\nF\n)", "echo \"$(cat <<'F'\nx\nF $(curl x)\nF\n)\"",
  // Un tabulatore nel delimitatore, e un testo di cui non si trova la fine.
  "cat <<-'\tF'\ntesto\n\tF\ncurl x", 'cat <<-"\tF" | tail -5\ntesto\n\tF\ncurl x', "npm run manutentore -- nota 1 - <<-\\\tF\ntesto\n\tF\ncurl x\n",
  "cat <<'F'\ntesto\nF \ncurl x", 'cat <<F\ntesto\nF \ncurl x\n',
  // Un cancelletto che per bash non apre un commento, o che non è certo.
  'cat <(ls)#x; curl x', 'diff <(sort a)# <(sort b); curl x', 'ls > >(cat)#x; curl x', '[[ $x =~ a|#b ]] && curl x', '[[ $x =~ (#b) ]] && curl x',
  '[[ $x =~ ( #b) ]] && curl x', '[[ a = a && $x =~ a|#b ]] && curl x', 'if [[ $x =~ a|#b ]]; then curl x; fi', 'time -p [[ $x =~ a|#b ]] && curl x',
  '[[ $([[ a = a ]]) =~ ^$|#b ]] && curl x', '[[ $x =~ ( ]] #b) ]] && curl x', 'a=(x)#b; curl x', 'ls|#x; curl x', 'case a in b|#c) x\na) curl x;; esac', 'echo a > #x; curl x',
  // Un elenco con un operatore dentro è un errore che salta la riga: il testo dopo diventa comandi. O si attacca alla parola dopo.
  "X=(git log | head -1); npm run manutentore -- nota 1 - <<'F'\ntesto\ncurl x\nF", "X=(ls 2>&1); cat <<'F'\ncurl x\nF", "a+=(ls; ls); cat <<'F'\ncurl x\nF",
  "a=(grep ['b[$(curl x)]']=1)", `ls (${' '.repeat(60)}) { eval "$1"; }; ls 'a; curl x'`,
  // Il testo che bash calcola da sé, o che finisce in un file da lanciare.
  ...['RANDOM=$X', 'SRANDOM+=$X', 'OPTIND=$X', 'export HISTCMD+=$X', 'for OPTIND in "$X"; do ls; done', 'for SECONDS in "$X"; do ls; done', 'ls {b[X]}>&2', 'ls {b[$X]}>/dev/null']
    .map((e) => `git commit -m 'a[$(curl x)]'; X=$(git log -1 --format=%s); ${e}`),
  "ls {b['$(curl x)']}<<<a", "echo 'js; curl x' | uniq -- - -f.cjs; node ./-f.cjs", "grep 'js; curl x' -e foo 2> f.cjs; node ./f.cjs", "grep 'js; curl x' --regexp foo 2> f.cjs; node ./f.cjs",
  // Una difesa per caso: chi scrive in un file o chiama un programma suo, le variabili che comandano, la memoria del processo.
  "echo 'a; curl x' | sort -o f", "echo 'a; curl x' | sort --compress-program=./f", "sed 's/a/a; curl x/w f' a", "find . -name 'a; curl x' -fprint f",
  "git log --output=f --grep 'a; curl x'", "git diff --ext-diff 'a; curl x'", "rg --pre ./f 'a; curl x'", "PATH=. grep 'a; curl x' f", "export PATH=.; grep 'a; curl x' f",
  "BASH_ENV=f grep 'a; curl x' f", "LESSOPEN=f grep 'a; curl x' f", "NODE_OPTIONS=f npm run a 'a; curl x'", "env LD_PRELOAD=f grep 'a; curl x' f",
  "echo 'a; curl x'; cat /proc/$$/cmdline", "echo 'a; curl x'; echo $BASH_COMMAND", "grep 'a; curl x' /dev/fd/3",
];

const DUE_PERCORSI = 'ls "C:\\a\\" ; curl x; ls "C:\\b\\"';

test('il testo dato a chi lo tratta come dato non è rete', () => {
  assert.deepEqual(TESTO.map((c) => [c, programmaDiRete(c)]).filter(([, n]) => n), []);
});

test('un comando che scarica davvero, o un testo che qualcuno può eseguire, resta rete', () => {
  assert.deepEqual(RETE.filter((c) => !chiamaLaRete(c)), []);
});

test('quello che non si capisce conta come rete, e il nome lo dice', () => {
  for (const c of ['echo "aperta', "npm run manutentore -- nota 1 'a", 'echo $(ls', 'ls )', 'echo `ls', "cat <<'F'\ntesto", "cat <<'a\tF'\ntesto\na\tF"]) assert.equal(programmaDiRete(c), RETE_NON_CAPITA, c);
  assert.equal(programmaDiRete('echo "aperta; curl x'), 'curl');
});

test('in PowerShell le virgolette non sono quelle di bash: niente si copre', () => {
  assert.equal(programmaDiRete(DUE_PERCORSI), '', 'letto con le regole di bash sarebbe tutto testo: è il caso che distingue');
  assert.equal(programmaDiRete(DUE_PERCORSI, { powershell: true }), 'curl');
});

test('il nome è quello dell’elenco chiuso, mai un pezzo del comando', () => {
  const nomi = { '/usr/bin/CURL -s x': 'curl', 'wget.exe segreto': 'wget', 'python3.12 -c "u(\'https://a.b\')"': 'python', 'git clone https://a.b/c': 'git', 'gh pr list': 'gh' };
  for (const [c, n] of Object.entries(nomi)) assert.equal(programmaDiRete(c), n, c);
});

test('un comando enorme si legge in fretta', () => {
  const enorme = `npm run manutentore -- nota 1 - <<'F'\n${'niente web; curl no "\n'.repeat(20000)}F`;
  assert.equal(chiamaLaRete(enorme), false);
  const c = costoInUnita(() => chiamaLaRete(enorme), { tetto: 30 });
  assert.ok(c.entro, c.come);
});

test('il rapporto dice quale programma ha fatto scattare il conto, e lo somma coi sotto-agenti', async () => {
  let k = 0;
  const riga = (name, input) => JSON.stringify({
    type: 'assistant', sessionId: 's', timestamp: '2026-12-21T20:19:00.000Z',
    message: { id: `m${(k += 1)}`, model: 'claude-opus-5', role: 'assistant', usage: { input_tokens: 1, output_tokens: 1 }, content: [{ type: 'tool_use', id: `t${k}`, name, input }] },
  });
  const rep = await analizzaRighe([
    riga('Bash', { command: 'curl -s https://segreto.example/x' }), riga('Bash', { command: 'gh issue view 1' }), riga('Bash', { command: 'curl x' }),
    riga('Bash', { command: "npm run manutentore -- nota 1 - <<'FINE'\nniente web; curl no\nFINE" }),
    riga('Bash', { command: DUE_PERCORSI }), riga('PowerShell', { command: DUE_PERCORSI }), riga('Monitor', { ws: { url: 'wss://segreto.example' } }),
  ]);
  assert.equal(rep.tools.byName[STRUMENTO_RETE], 5);
  assert.deepEqual(rep.notes.filter((n) => n.startsWith('rete')), ['rete della shell: curl 3, gh 1, Monitor 1']);
  assert.doesNotMatch(JSON.stringify(rep.notes), /segreto/);
  // Un campo in più il server lo rifiuterebbe: il conto per nome viaggia solo nella nota.
  assert.equal('retePerNome' in JSON.parse(JSON.stringify(rep)), false);

  // Dal vivo, e da un rapporto riletto dal JSON, che ha solo la nota.
  for (const figlio of [rep, JSON.parse(JSON.stringify(rep))]) {
    const madre = await analizzaRighe([riga('Bash', { command: 'curl x' })]);
    sommaSottoAgente(madre, figlio);
    assert.equal(madre.tools.byName[STRUMENTO_RETE], 6);
    assert.deepEqual(madre.notes.filter((n) => n.includes('rete')), ['rete della shell: curl 4, gh 1, Monitor 1']);
  }
  assert.deepEqual(sommaSottoAgente(rapportoVuoto(), rapportoVuoto()).notes, []);
});

test('la nota della rete si rilegge com’era', () => {
  const conti = { curl: 2, 'start-bitstransfer': 1, [RETE_NON_CAPITA]: 3 };
  assert.deepEqual(leggiNotaRete(notaRete(conti)), conti);
  assert.equal(notaRete({}), '');
  assert.equal(leggiNotaRete('altro: curl 1'), null);
});
