// Il nome scritto dal modello in cmd diventa il percorso preso dal PATH, senza la cartella di lavoro (#2312); gli
// script che quel nome avvia la guardano ancora (#2312.1). Qui il testo che parte; con cmd vero in terminaleCmd.test.mjs.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { delimiter, join } from 'node:path';
import { mkdirSync, writeFileSync } from 'node:fs';
import { cartellaTemporanea, collegaFile, togliCartella } from '../helpers/percorsi.mjs';

const require = createRequire(import.meta.url);
const SERVIZI = join(import.meta.dirname, '..', '..', 'src', 'main', 'services');
const { riscrivi, perCmd } = require(join(SERVIZI, 'programmiCmd.js'));
const { programmaDiCmd } = require(join(SERVIZI, 'programmaIntero.js'));

const V = 'NoDefaultCurrentDirectoryInExePath';
const S32 = 'C:\\Windows\\System32';
const PATH_FINTO = {
  whoami: `${S32}\\whoami.exe`, 'whoami.exe': `${S32}\\whoami.exe`, findstr: `${S32}\\findstr.exe`, cmd: `${S32}\\cmd.exe`,
  git: 'C:\\Program Files\\Git\\cmd\\git.exe', node: 'C:\\Program Files (x86)\\nodejs\\node.exe',
  npm: 'C:\\Program Files\\nodejs\\npm.cmd',
};
const trova = (n) => PATH_FINTO[n.toLowerCase()] || null;
const GIT = '"C:\\Program Files\\Git\\cmd\\git.exe"';
const NODE = '"C:\\Program Files (x86)\\nodejs\\node.exe"';

// [comando, testo che parte]: la variabile è spenta, quindi gli script trovano i loro compagni.
const LIBERI = [
  ['whoami', `${S32}\\whoami.exe`],
  ['whoami/all', `${S32}\\whoami.exe/all`],
  ['who^ami /all', `${S32}\\whoami.exe /all`],
  ['"whoami" /all', `${S32}\\whoami.exe /all`],
  ['  @whoami', `  @${S32}\\whoami.exe`],
  ['git status', `${GIT} status`],
  ['git log "--format=%h & whoami"', `${GIT} log "--format=%h & whoami"`],
  ['git status > esito.txt 2>&1', `${GIT} status > esito.txt 2>&1`],
  ['2>nul git status', `2>nul ${GIT} status`],
  ['git log ^& whoami', `${GIT} log ^& whoami`],
  ['echo ^>& whoami', `echo ^>& ${S32}\\whoami.exe`],
  ['cd progetto && git status || whoami', `cd progetto && ${GIT} status || ${S32}\\whoami.exe`],
  ['dir /b | findstr txt', `dir /b | ${S32}\\findstr.exe txt`],
  ['cd ..\nwhoami\r\ngit status', `cd ..\n${S32}\\whoami.exe\r\n${GIT} status`],
  ['dir/b&cd..&cd\\&echo.&echo(whoami', 'dir/b&cd..&cd\\&echo.&echo(whoami'],
  ['.\\build.bat', '.\\build.bat'],
  ['call .\\build.bat release', 'call .\\build.bat release'],
  ['call git status', `call ${GIT} status`],
  ['git pull && .\\build.bat', `${GIT} pull && .\\build.bat`],
  ['"C:\\Mio progetto\\build.bat"', '"C:\\Mio progetto\\build.bat"'],
  ['%JAVA_HOME%\\bin\\java -version', '%JAVA_HOME%\\bin\\java -version'],
  ['(cd sotto & git status) & whoami', `(cd sotto & ${GIT} status) & ${S32}\\whoami.exe`],
  ['whoami )', `${S32}\\whoami.exe )`],
  ['if exist .git (git status) else (echo no)', `if exist .git (${GIT} status) else (echo no)`],
  ['.\\build.bat & start cmd', `.\\build.bat & start ${S32}\\cmd.exe`],
  ['if not "%CD%"=="C:\\x y" whoami', `if not "%CD%"=="C:\\x y" ${S32}\\whoami.exe`],
  ['if /i %A% equ 3 whoami', `if /i %A% equ 3 ${S32}\\whoami.exe`],
  ['for %f in (*.sln) do .\\build.bat %f', 'for %f in (*.sln) do .\\build.bat %f'],
  ['for /f "tokens=1" %i in (nomi.txt) do @git log %i', `for /f "tokens=1" %i in (nomi.txt) do @${GIT} log %i`],
  // Le finestre che il modello apre per l'utente.
  ['start cmd', `start ${S32}\\cmd.exe`],
  ['start "Progetto" /d "C:\\Mio progetto" cmd /k', `start "Progetto" /d "C:\\Mio progetto" ${S32}\\cmd.exe /k`],
  ['start cmd /k "cd /d C:\\progetto"', `start ${S32}\\cmd.exe /k "cd /d C:\\progetto"`],
  ['start cmd /k cd /d C:\\progetto', `start ${S32}\\cmd.exe /k cd /d C:\\progetto`],
  ['start /d C:\\x git gui', `start "" /d C:\\x ${GIT} gui`],
  ['start "Git" git gui', `start "Git" ${GIT} gui`],
  ['start npm start', 'start "" "C:\\Program Files\\nodejs\\npm.cmd" start'],
  ['start https://example.com', 'start https://example.com'],
  ['start .', 'start .'],
  // I nomi dentro `cmd /c` li cerca la cmd nuova: diventano percorsi anche quelli.
  ['cmd /c whoami', `${S32}\\cmd.exe /c "${S32}\\whoami.exe"`],
  ['cmd /s /c "cd sotto && git status"', `${S32}\\cmd.exe /s /c "cd sotto && ${GIT} status"`],
  ['cmd /k node app.js', `${S32}\\cmd.exe /k "${NODE} app.js"`],
  ['cmd /c .\\build.bat', `${S32}\\cmd.exe /c .\\build.bat`],
];

test('un nome del PATH parte col percorso intero, e la cartella resta nella ricerca degli script', () => {
  for (const [comando, testo] of LIBERI) assert.deepEqual(riscrivi(comando, { trova }), { testo, protetto: false }, comando);
});

// Nel dubbio il comando parte com'è scritto, con la cartella fuori dalla ricerca: mai un programma della cartella per nome.
test('un nome che nel PATH non c\'è, o un comando che non si sa leggere, parte com\'è con la cartella fuori dalla ricerca', () => {
  for (const comando of [
    'gradlew build', 'call gradlew build', 'start gradlew', 'start npm run "a b"', 'cmd /c gradlew build', 'start cmd /k "gradlew build"', 'x.txt',
    '%STRUMENTO% build', '%COMSPEC% /c whoami', 'for %f in (*.exe) do %f', 'for /f %i in (\'git tag\') do echo %i',
    'start ""whoami', 'start "Titolo"whoami /all', 'start "aperta whoami', '(whoami', ')whoami', 'if a b whoami', 'cmd /c cmd /c whoami', 'cmd /c whoami ^& dir',
    'git status & gradlew "aperta', 'git status & gradlew %CD%', 'git status & gradlew a)', 'if x==y (cmd /k node app.js)',
  ]) assert.deepEqual(riscrivi(comando, { trova }), { testo: comando, protetto: true }, comando);
});

test('un nome da cercare accanto a uno script: la cartella esce solo per il nome', () => {
  assert.deepEqual(riscrivi('.\\build.bat && gradlew test', { trova }), {
    testo: `(set ${V}=& .\\build.bat) && (set ${V}=1& gradlew test)`, protetto: false,
  });
  // L'attivazione di un ambiente cambia il PATH: il `git` di dopo non è più quello trovato adesso.
  assert.deepEqual(riscrivi('call .\\venv\\Scripts\\activate.bat && git status > a.txt 2>&1', { trova }), {
    testo: `(set ${V}=& call .\\venv\\Scripts\\activate.bat) && (set ${V}=1& git status > a.txt 2>&1)`, protetto: false,
  });
  for (const cambia of ['set "PATH=C:\\x;%PATH%"', 'set PATH=C:\\x', 'path C:\\x', 'path=C:\\x', 'set PATHEXT=.BAT']) {
    assert.deepEqual(riscrivi(`${cambia}&whoami`, { trova }), { testo: `${cambia}&whoami`, protetto: true }, cambia);
  }
  assert.equal(riscrivi('set PATH_MIO=x&whoami', { trova }).protetto, false);
});

test('il PATH si legge come lo legge cmd, e uno script che non tocca il PATH non cambia i nomi dopo', () => {
  const base = cartellaTemporanea('filo-2312-1-');
  try {
    const bin = join(base, 'bin');
    const qui = join(base, 'qui');
    mkdirSync(bin); mkdirSync(qui);
    writeFileSync(join(bin, 'npm'), '');
    writeFileSync(join(bin, 'npm.cmd'), '@ECHO OFF\r\nSETLOCAL\r\nSET PATHEXT=%PATHEXT:;.JS;=;%\r\nnode %*\r\n');
    writeFileSync(join(bin, 'conda.bat'), '@CALL "%~dp0_activate.bat" %*\r\n');
    writeFileSync(join(qui, 'solo.exe'), '');
    const env = { Path: ['.', '', bin].join(delimiter), PATHEXT: '.COM;.EXE;.BAT;.CMD' };
    assert.equal(programmaDiCmd('npm', { env }), join(bin, 'npm.cmd'), 'il file senza estensione cmd non lo avvia');
    assert.equal(programmaDiCmd('npm.cmd', { env }), join(bin, 'npm.cmd'));
    assert.equal(programmaDiCmd('solo', { env }), null);
    // Un alias dello Store: c'è, ma da qui non si apre. Lo cerca cmd, invece di prendere il prossimo del PATH.
    const dopo = join(base, 'dopo');
    mkdirSync(dopo);
    writeFileSync(join(dopo, 'python.exe'), '');
    const conDopo = { ...env, Path: [env.Path, dopo].join(delimiter) };
    assert.equal(programmaDiCmd('python', { env: conDopo }), join(dopo, 'python.exe'));
    if (!collegaFile(join(base, 'manca'), join(bin, 'python.exe'))) assert.equal(programmaDiCmd('python', { env: conDopo }), null);
    assert.equal(perCmd('npm run lint && npm test', env).comando.match(/npm\.cmd/g).length, 2);
    assert.match(perCmd('conda activate x && npm test', env).comando, /=1& npm test\)$/);
    assert.equal(V in perCmd('npm test', env).env, false);
    assert.equal(perCmd('gradlew', { ...env, [V.toLowerCase()]: '' }).env[V], '1');
    assert.equal(Object.keys(perCmd('gradlew', { ...env, [V.toLowerCase()]: '' }).env).filter((k) => k.toLowerCase() === V.toLowerCase()).length, 1);
    // Chi l'ha messa da sé la tiene.
    assert.deepEqual(perCmd('npm test', { ...env, [V]: 'x' }), { comando: 'npm test', env: { ...env, [V]: 'x' } });
  } finally { togliCartella(base); }
});
