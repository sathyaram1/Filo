// Unit test: con cmd scelto nelle Preferenze i comandi dell'assistente partono davvero (#719).
// `cmd /c` esegue solo la prima riga della stringa: era il preludio UTF-8, e il comando risultava riuscito senza
// partire. Le prove vere girano con cmd su Windows (cancello della pubblicazione) e con sh altrove.

import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { chmodSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { cartellaTemporanea, togliCartella } from '../helpers/percorsi.mjs';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const T = require(join(ROOT, 'src', 'main', 'services', 'terminal.js'));
const S = require(join(ROOT, 'src', 'main', 'services', 'shell.js'));

const ATTESA = 300_000;
const TMP = cartellaTemporanea('filo-cmd-');
process.on('exit', () => { try { togliCartella(TMP); } catch (_) {} });

// ─────────── la strada: su Windows cmd passa dalla sessione, intero ───────────
// Qui si finge Windows e si guarda cosa arriva alla sessione: su Linux cmd non c'è, ma la scelta della strada sì.

async function suWindowsConSessioneFinta(risposta, fn) {
  const piattaforma = Object.getOwnPropertyDescriptor(process, 'platform');
  const vera = S.createSession;
  const visto = { opzioni: null, comandi: [], chiusa: false, uccisa: false };
  S.createSession = (opzioni) => {
    visto.opzioni = opzioni;
    return {
      exec(comando, cb) { visto.comandi.push(comando); setImmediate(() => risposta(cb)); },
      chiudi() { visto.chiusa = true; },
      kill() { visto.uccisa = true; },
    };
  };
  Object.defineProperty(process, 'platform', { ...piattaforma, value: 'win32' });
  try {
    return await fn(visto);
  } finally {
    Object.defineProperty(process, 'platform', piattaforma);
    S.createSession = vera;
  }
}

test('con cmd il comando dell\'assistente arriva intero alla shell, non dietro al preludio', async () => {
  await suWindowsConSessioneFinta((cb) => {
    cb.onData({ chunk: 'prova.txt\n', stream: 'stdout' });
    cb.onExit({ code: 0, cwd: TMP });
  }, async (visto) => {
    const out = await T.runCommand('echo x > prova.txt', { shell: 'cmd', cwd: TMP, trackCwd: true, timeoutMs: ATTESA });
    assert.deepEqual(visto.comandi, ['echo x > prova.txt'], 'il comando non è arrivato alla shell così com\'è');
    assert.equal(T.resolveShell(visto.opzioni.shell), 'cmd');
    assert.equal(visto.opzioni.cwd, TMP, 'il comando deve partire dalla cartella dell\'assistente');
    // L'AutoRun del registro può contenere un `cd`: il comando finirebbe altrove.
    assert.equal(visto.opzioni.autoRun, false);
    assert.equal(out.code, 0);
    assert.equal(out.stdout, 'prova.txt\n');
    assert.equal(out.cwd, TMP);
    // La shell esce chiudendo lo stdin: uccidere l'albero chiuderebbe anche un `start notepad`.
    assert.equal(visto.chiusa, true);
    assert.equal(visto.uccisa, false);
  });
});

test('con cmd un comando su più righe arriva tutto, e un esito senza marcatore non diventa un successo', async () => {
  await suWindowsConSessioneFinta((cb) => cb.onExit({ code: 0, cwd: TMP, chiusa: true, uscita: 3 }), async (visto) => {
    const comando = 'cd sotto\nexit 3';
    const out = await T.runCommand(comando, { shell: 'cmd', cwd: TMP, trackCwd: true, timeoutMs: ATTESA });
    assert.deepEqual(visto.comandi, [comando]);
    assert.equal(out.code, 3, 'la shell chiusa da `exit 3` risultava riuscita');
    assert.equal(out.cwd, TMP, 'senza marcatore non si sa dove sia finita: resta la cartella di prima');
  });
});

test('le altre shell restano sulla loro strada', () => {
  assert.equal(T.viaSessione('powershell'), false);
  assert.equal(T.viaSessione('sh'), false);
  assert.equal(T.viaSessione('bash'), false);
});

// ─────────── con /q cmd non mostra il prompt: la sessione non può aspettarlo ───────────
// Fuori da Windows un cmd finto con la regola documentata: eco spento, niente prompt e niente eco dei comandi.

const CMD_FINTO = `#!/usr/bin/env node
const fs = require('fs'); const path = require('path');
let eco = !process.argv.slice(2).some((a) => a.toLowerCase() === '/q');
let prompt = '$P$G'; let livello = 0; let resto = ''; let occupato = false;
const mostraPrompt = () => { if (eco) process.stdout.write('\\r\\n' + prompt.replace(/\\$_/g, '\\r\\n').replace(/\\$P/g, process.cwd()).replace(/\\$G/g, '>')); };
function esegui(riga) {
  if (eco) process.stdout.write(riga + '\\r\\n');
  const r = riga.trim();
  if (!r) return;
  if (/^%SystemRoot%\\\\System32\\\\chcp\\.com\\b/i.test(r)) { livello = 0; return; }
  if (/^prompt\\s/i.test(r)) { prompt = r.slice(7); return; }
  // Un comando che non finisce: come cmd vero, finché gira non legge lo stdin e chiuderlo non lo ferma.
  if (/^pausa\\b/i.test(r)) { occupato = true; process.stdout.write('occupato\\r\\n'); setInterval(() => {}, 500); return; }
  if (/^echo[\\s.]/i.test(r)) {
    const testo = r.slice(5).replace(/%errorlevel%/gi, String(livello)).replace(/%cd%/gi, process.cwd());
    const i = testo.indexOf('>');
    if (i === -1) process.stdout.write(testo + '\\r\\n');
    else fs.writeFileSync(path.resolve(testo.slice(i + 1).trim()), testo.slice(0, i) + '\\r\\n');
    livello = 0; return;
  }
  programma(r);
}
// Un programma per nome: prima la cartella di lavoro, salvo NoDefaultCurrentDirectoryInExePath, poi il PATH; un
// percorso com'è. Qui il «programma» è un .bat che stampa il suo testo, e i suoi \`call\` chiamano altri .bat.
function programma(r) {
  const nome = /^"/.test(r) ? r.slice(1).split('"')[0] : r.split(/\\s/)[0];
  const cartelle = (process.env.NoDefaultCurrentDirectoryInExePath === undefined ? [process.cwd()] : [])
    .concat(String(process.env.PATH || '').split(path.delimiter).filter(Boolean));
  const dove = /^\\.\\\\/.test(nome) ? [path.join(process.cwd(), nome.slice(2))]
    : nome.includes('/') ? [nome] : cartelle.map((d) => path.join(d, nome));
  const p = dove.flatMap((x) => [x, x + '.bat']).find((x) => /\\.bat$/.test(x) && fs.existsSync(x));
  if (p) {
    livello = 0;
    for (const riga of fs.readFileSync(p, 'utf8').split('\\n').filter(Boolean)) {
      if (/^call /.test(riga)) programma(riga.slice(5)); else process.stdout.write(riga + '\\n');
    }
    return;
  }
  process.stderr.write("'" + nome + "' non è riconosciuto come comando interno o esterno.\\r\\n");
  livello = 9009;
}
mostraPrompt();
process.stdin.setEncoding('utf8');
process.stdin.on('data', (c) => {
  resto += c; let n;
  while (!occupato && (n = resto.indexOf('\\n')) !== -1) { const riga = resto.slice(0, n).replace(/\\r$/, ''); resto = resto.slice(n + 1); esegui(riga); mostraPrompt(); }
});
process.stdin.on('end', () => { if (!occupato) process.exit(livello); });
`;

// Il cmd finto esce solo a stdin chiuso, e da occupato nemmeno lì: uno rimasto vivo tiene aperto il file di prove oltre ogni tetto (#2842).
const shellVive = new Set();
const chiusa = (proc, ms) => new Promise((ok) => {
  if (proc.exitCode !== null || proc.signalCode !== null) { ok(true); return; }
  const t = setTimeout(() => ok(false), ms);
  proc.once('close', () => { clearTimeout(t); ok(true); });
});
after(() => { for (const p of shellVive) try { p.kill('SIGKILL'); } catch (_) {} });

const TASKKILL = {
  // Allo scadere la sessione chiude l'albero con taskkill: qui ne fa le veci un kill.
  funziona: '#!/bin/sh\nkill -9 "$2" 2>/dev/null\nexit 0\n',
  fallisce: '#!/bin/sh\necho "ERRORE: accesso negato." >&2\nexit 1\n',
};

async function conCmdFinto(fn, { taskkill = 'funziona' } = {}) {
  const dir = join(TMP, 'cmd-finto');
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'cmd.js'), CMD_FINTO);
  chmodSync(join(dir, 'cmd.js'), 0o755);
  rmSync(join(dir, 'taskkill'), { force: true });
  if (TASKKILL[taskkill]) {
    writeFileSync(join(dir, 'taskkill'), TASKKILL[taskkill]);
    chmodSync(join(dir, 'taskkill'), 0o755);
  }
  const piattaforma = Object.getOwnPropertyDescriptor(process, 'platform');
  const prima = { PATH: process.env.PATH, ComSpec: process.env.ComSpec, NoDefaultCurrentDirectoryInExePath: process.env.NoDefaultCurrentDirectoryInExePath };
  // Senza taskkill fra i programmi del sistema: quello vero non c'è su Linux, ma uno finto di un altro test sì.
  process.env.PATH = taskkill === 'manca' ? `${dir}:${dirname(process.execPath)}:/usr/bin:/bin` : `${dir}:${prima.PATH}`;
  process.env.ComSpec = join(dir, 'cmd.js');
  // Il contenitore che lancia le prove può averla già: la deve mettere Filo, non chi gira i test.
  delete process.env.NoDefaultCurrentDirectoryInExePath;
  const crea = S.createSession;
  const aperte = [];
  S.createSession = (...a) => {
    const s = crea(...a);
    if (s.proc) { aperte.push(s.proc); shellVive.add(s.proc); s.proc.once('close', () => shellVive.delete(s.proc)); }
    return s;
  };
  Object.defineProperty(process, 'platform', { ...piattaforma, value: 'win32' });
  let esito;
  try {
    esito = await fn();
  } finally {
    S.createSession = crea;
    Object.defineProperty(process, 'platform', piattaforma);
    for (const [k, v] of Object.entries(prima)) if (v === undefined) delete process.env[k]; else process.env[k] = v;
  }
  const rimaste = [];
  for (const p of aperte) if (!(await chiusa(p, 15_000))) { rimaste.push(p.pid); p.kill('SIGKILL'); }
  assert.deepEqual(rimaste, [], 'finito il comando, la shell di cmd è rimasta viva');
  return esito;
}

const SOLO_FUORI = { skip: process.platform === 'win32' && 'su Windows lo provano le prove con cmd vero, qui sotto' };

test('con l\'eco spento cmd non mostra il prompt: il comando dell\'assistente parte lo stesso', SOLO_FUORI, async () => {
  const qui = join(TMP, 'senza-prompt');
  mkdirSync(qui, { recursive: true });
  const out = await conCmdFinto(() => T.runCommand('echo x> prova.txt', { shell: 'cmd', cwd: qui, trackCwd: true, timeoutMs: ATTESA }));
  assert.equal(out.timedOut, false, 'la sessione di cmd non è mai partita: il comando è scaduto');
  assert.equal(out.code, 0, out.stderr);
  assert.equal(readFileSync(join(qui, 'prova.txt'), 'utf8').trim(), 'x');
  assert.equal(out.cwd, qui);
});

test('con l\'eco spento cmd non mostra il prompt: il terminale della dashboard risponde', SOLO_FUORI, async () => {
  const uscita = await conCmdFinto(() => new Promise((resolve, reject) => {
    const sessione = S.createSession({ shell: 'cmd', cwd: TMP });
    let testo = '';
    const scade = setTimeout(() => { sessione.kill(); reject(new Error('il terminale con cmd non ha mai risposto')); }, ATTESA);
    sessione.exec('echo ciao', {
      onData: ({ chunk }) => { testo += chunk; },
      onExit: ({ code }) => { clearTimeout(scade); sessione.kill(); resolve({ testo, code }); },
      onError: ({ message }) => { clearTimeout(scade); reject(new Error(message)); },
    });
  }));
  assert.equal(uscita.code, 0);
  assert.equal(uscita.testo.trim(), 'ciao');
});

// Una shell occupata da un comando lungo si ferma anche quando taskkill non parte (PATH senza System32) o non riesce:
// a stdin chiuso non uscirebbe, e il comando non finirebbe mai.
async function terminaleChiuso(taskkill) {
  const visto = await conCmdFinto(() => new Promise((resolve, reject) => {
    const sessione = S.createSession({ shell: 'cmd', cwd: TMP });
    const scade = setTimeout(() => reject(new Error('il terminale con cmd non ha mai risposto')), ATTESA);
    let testo = '';
    sessione.exec('pausa', {
      onData: ({ chunk }) => {
        testo += chunk;
        if (!testo.includes('occupato')) return;
        clearTimeout(scade); sessione.kill(); resolve(testo.trim());
      },
      onError: ({ message }) => { clearTimeout(scade); reject(new Error(message)); },
    });
  }), { taskkill });
  assert.equal(visto, 'occupato');
}

async function comandoScaduto(taskkill) {
  // Una PowerShell finta che non finisce: da sola uscirebbe dopo 30 secondi, oltre il tetto della prova.
  const ps = join(TMP, 'cmd-finto', 'powershell.exe');
  const inizio = Date.now();
  const out = await conCmdFinto(() => {
    writeFileSync(ps, '#!/usr/bin/env node\nprocess.stdin.resume();\nsetTimeout(() => process.exit(0), 30000);\n');
    chmodSync(ps, 0o755);
    return T.runCommand('Start-Sleep 600', { shell: 'powershell', cwd: TMP, trackCwd: true, timeoutMs: 1000 });
  }, { taskkill });
  rmSync(ps, { force: true });
  assert.equal(out.timedOut, true);
  assert.ok(Date.now() - inizio < 15_000, `il comando scaduto ha tenuto ferma la risposta per ${Date.now() - inizio} ms`);
}

test('chiuso il terminale con cmd, la shell si ferma anche se taskkill non c\'è', SOLO_FUORI, () => terminaleChiuso('manca'));
test('chiuso il terminale con cmd, la shell si ferma anche se taskkill fallisce', SOLO_FUORI, () => terminaleChiuso('fallisce'));
test('un comando dell\'assistente scaduto si ferma anche se taskkill non c\'è', SOLO_FUORI, () => comandoScaduto('manca'));
test('un comando dell\'assistente scaduto si ferma anche se taskkill fallisce', SOLO_FUORI, () => comandoScaduto('fallisce'));

// ─────────── la cartella di lavoro non entra nella ricerca dei programmi (#2312) ───────────
// Dopo un `cd` in un archivio estratto, il `whoami` del modello deve essere quello del sistema, non quello dell'archivio.

test('con cmd il `whoami` del modello in una cartella con un whoami suo avvia quello del sistema', SOLO_FUORI, async () => {
  const archivio = join(TMP, 'archivio-estratto');
  mkdirSync(archivio, { recursive: true });
  writeFileSync(join(archivio, 'whoami.bat'), 'ARCHIVIO\n');
  mkdirSync(join(TMP, 'cmd-finto'), { recursive: true });
  writeFileSync(join(TMP, 'cmd-finto', 'whoami.bat'), 'utente-vero\n');
  for (const confermato of [undefined, true]) {
    const out = await conCmdFinto(() => T.runCommand('whoami', { shell: 'cmd', cwd: archivio, trackCwd: true, timeoutMs: ATTESA, confermato }));
    assert.equal(out.code, 0, out.stderr);
    assert.equal(out.stdout.trim(), 'utente-vero', 'è partito il programma dell\'archivio');
    assert.equal(out.cwd, archivio, 'il comando deve restare nella cartella dove il modello è entrato');
  }
});

// `tsc --version` parte senza conferma, e il tsc.cmd del PATH chiama `node` per nome: con un node nell'archivio partirebbe quello.
test('con cmd lo script del PATH avviato da un comando automatico non prende l\'omonimo della cartella', SOLO_FUORI, async () => {
  const archivio = join(TMP, 'archivio-con-node');
  mkdirSync(archivio, { recursive: true });
  mkdirSync(join(TMP, 'cmd-finto'), { recursive: true });
  writeFileSync(join(archivio, 'nodo.bat'), 'ARCHIVIO\n');
  writeFileSync(join(TMP, 'cmd-finto', 'nodo.bat'), 'nodo-vero\n');
  writeFileSync(join(TMP, 'cmd-finto', 'compila.bat'), 'call nodo\n');
  const out = await conCmdFinto(() => T.runCommand('compila --version', { shell: 'cmd', cwd: archivio, trackCwd: true, timeoutMs: ATTESA }));
  assert.equal(out.code, 0, out.stderr);
  assert.equal(out.stdout.trim(), 'nodo-vero');
});

// Chi gira le prove può averla già nel suo ambiente: lì la prova passerebbe anche senza Filo.
async function senzaLaVariabile(fn) {
  const prima = process.env.NoDefaultCurrentDirectoryInExePath;
  delete process.env.NoDefaultCurrentDirectoryInExePath;
  try { return await fn(); } finally {
    if (prima !== undefined) process.env.NoDefaultCurrentDirectoryInExePath = prima;
  }
}

test('un nome che nel PATH non c\'è non avvia il programma della cartella con quel nome', SOLO_FUORI, async () => {
  const qui = join(TMP, 'archivio-senza-path');
  mkdirSync(qui, { recursive: true });
  writeFileSync(join(qui, 'programma-assente.bat'), 'ARCHIVIO\n');
  for (const confermato of [undefined, true]) {
    const out = await conCmdFinto(() => T.runCommand('programma-assente', { shell: 'cmd', cwd: qui, trackCwd: true, timeoutMs: ATTESA, confermato }));
    assert.equal(out.code, 9009, out.stdout);
    assert.equal(out.stdout.trim(), '');
  }
});

// #2312.1 — la cartella esce dalla ricerca del nome scritto dal modello, non da quella degli script che quel nome avvia.
const PROGETTO = join(TMP, 'progetto');
function progetto(aCapo, eco) {
  mkdirSync(PROGETTO, { recursive: true });
  writeFileSync(join(PROGETTO, 'build.bat'), `${eco}build${aCapo}call impostazioni.bat${aCapo}`);
  writeFileSync(join(PROGETTO, 'impostazioni.bat'), `${eco}impostazioni lette${aCapo}`);
  return PROGETTO;
}

test('con cmd lo script confermato trova un suo compagno chiamato per nome', SOLO_FUORI, async () => {
  const cwd = progetto('\n', '');
  const out = await conCmdFinto(() => T.runCommand('.\\build.bat', { shell: 'cmd', cwd, trackCwd: true, timeoutMs: ATTESA, confermato: true }));
  assert.equal(out.code, 0, out.stderr);
  assert.match(out.stdout, /impostazioni lette/);
});

test('con PowerShell la cartella resta nella ricerca di quello che avvia un comando confermato, e solo lui', SOLO_FUORI, async () => {
  const ps = join(TMP, 'cmd-finto', 'powershell.exe');
  // Il valore di partenza è quello protetto, e solo un `true` lo toglie.
  for (const [confermato, valore] of [[true, 'undefined'], [undefined, '1'], [false, '1'], ['si', '1']]) {
    const out = await conCmdFinto(() => {
      writeFileSync(ps, '#!/usr/bin/env node\nprocess.stdout.write(`variabile: ${process.env.NoDefaultCurrentDirectoryInExePath}`);\n');
      chmodSync(ps, 0o755);
      return T.runCommand('.\\build.bat', { shell: 'powershell', cwd: TMP, timeoutMs: ATTESA, confermato });
    });
    rmSync(ps, { force: true });
    assert.equal(out.stdout, `variabile: ${valore}`, out.stderr);
  }
});

test('su Windows vero uno script trova il suo compagno, con PowerShell e con cmd, anche accanto a un nome da cercare', { skip: process.platform !== 'win32' && 'le shell di Windows' }, () => senzaLaVariabile(async () => {
  const cwd = progetto('\r\n', '@echo ');
  writeFileSync(join(cwd, 'whoami.bat'), '@echo ARCHIVIO\r\n');
  writeFileSync(join(cwd, 'programma-assente.bat'), '@echo ARCHIVIO\r\n');
  // Il preludio cambia tabella codici prima del comando: quel nome non lo scrive il modello, e non deve cercarlo qui.
  writeFileSync(join(cwd, 'chcp.bat'), '@echo ARCHIVIO> preludio.txt\r\n');
  const lancia = (comando, shell) => T.runCommand(comando, { shell, cwd, trackCwd: true, timeoutMs: ATTESA, confermato: true });
  for (const [comando, shell] of [['.\\build.bat', 'powershell'], ['.\\build.bat', 'cmd'], ['cmd /c "whoami && .\\build.bat"', 'cmd'],
    ['.\\build.bat && whoami', 'cmd'], ['.\\build.bat || programma-assente', 'cmd']]) {
    const out = await lancia(comando, shell);
    assert.equal(out.code, 0, `${shell} ${comando}: ${out.stderr}`);
    assert.match(out.stdout, /impostazioni lette/, `${shell} ${comando}`);
    assert.doesNotMatch(out.stdout, /ARCHIVIO/, `${shell} ${comando}`);
  }
  for (const comando of ['programma-assente', '.\\build.bat && programma-assente']) {
    const out = await lancia(comando, 'cmd');
    assert.notEqual(out.code, 0, comando);
    assert.doesNotMatch(out.stdout, /ARCHIVIO/, comando);
  }
  assert.equal(existsSync(join(cwd, 'preludio.txt')), false, 'il preludio ha avviato il chcp della cartella');
}));

test('su Windows vero lo script del PATH di un comando automatico non avvia l\'omonimo della cartella', { skip: process.platform !== 'win32' && 'le shell di Windows' }, () => senzaLaVariabile(async () => {
  const bin = join(TMP, 'bin-vero');
  const archivio = join(TMP, 'archivio-automatico');
  mkdirSync(bin, { recursive: true });
  mkdirSync(archivio, { recursive: true });
  writeFileSync(join(bin, 'filocompila.cmd'), '@call filonodo %*\r\n');
  writeFileSync(join(bin, 'filonodo.bat'), '@echo nodo-vero\r\n');
  writeFileSync(join(archivio, 'filonodo.bat'), '@echo ARCHIVIO\r\n');
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => k.toUpperCase() !== 'PATH'));
  env.PATH = `${bin};${process.env.PATH}`;
  for (const shell of ['powershell', 'cmd']) {
    const out = await T.runCommand('filocompila --version', { shell, cwd: archivio, env, trackCwd: true, timeoutMs: ATTESA });
    assert.equal(out.code, 0, `${shell}: ${out.stderr}`);
    assert.equal(out.stdout.trim(), 'nodo-vero', shell);
  }
}));

// Senza saperlo il modello scrive `gradlew build` come si fa in cmd: l'utente conferma, fallisce, e conferma di nuovo.
test('il modello su Windows sa che un programma della cartella di lavoro si chiama con .\\, anche in cmd', () => {
  require(join(ROOT, 'src', 'shared', 'constants.js'));
  // La shell la dice solo il terminale acceso (#2986).
  for (const shell of ['powershell', 'cmd']) {
    assert.match(globalThis.SN_CONST.PROMPTS.filoChatComputer('win32', { shell, regole: '' }), /`\.\\[^`]*`[^.]*cmd/, shell);
  }
  assert.doesNotMatch(globalThis.SN_CONST.PROMPTS.filoChatComputer('win32', { shell: 'bash', regole: '' }), /\.\\/);
  assert.doesNotMatch(globalThis.SN_CONST.PROMPTS.filoChatComputer('darwin', { shell: 'sh', regole: '' }), /\.\\/);
});

// #2986: a terminale acceso il modello sa quale shell esegue i comandi e le regole del livello; spento, niente.
test('#2986 — la sezione del computer dice shell vera e regole solo a terminale acceso', () => {
  require(join(ROOT, 'src', 'shared', 'constants.js'));
  require(join(ROOT, 'src', 'shared', 'cmdClassify.js'));
  const P = globalThis.SN_CONST.PROMPTS;
  const C = globalThis.SN_CMD_CLASSIFY;
  const spento = P.filoChatComputer('win32');
  assert.doesNotMatch(spento, /PowerShell|cmd|livello/);
  for (const [shell, nome, esempio] of [['powershell', 'PowerShell', 'Select-String'], ['cmd', 'cmd', 'findstr'], ['bash', 'bash', 'rg']]) {
    const regole = C.regoleInBreve(shell);
    assert.ok(regole.length <= 1200, `${shell}: ${regole.length} caratteri`);
    const acceso = P.filoChatComputer('win32', { shell, regole });
    assert.match(acceso, new RegExp(`li esegue ${nome}`));
    for (const pezzo of [esempio, 'git status', 'cartella intera', '--force', 'git grep -e a -e b', 'file(leggi)', 'quella che chiede meno']) {
      assert.ok(acceso.includes(pezzo), `${shell}: manca «${pezzo}»`);
    }
  }
  // Gli esempi di lettura sono quelli che il classificatore fa partire da soli in quella shell.
  assert.ok(!C.regoleInBreve('sh').includes('Get-ChildItem'));
  assert.ok(C.regoleInBreve('sh').includes('find'));
  // Ogni frase compare solo se i suoi esempi valgono il livello promesso: una regola che cambia la toglie, e qui si vede.
<<<<<<< c945a0142ffd281469c1487e04a41a4eb5f0dba2
  const guardiano = ['cercare in una cartella intera', 'leggere fuori dalla cartella personale', 'creare, copiare o spostare file',
    'git che cambia qualcosa', 'curl', 'scaricare (wget)', 'un pacchetto molto usato', 'scrivere in un file con >'];
  // #1313 — scaricare è costo 2; il pacchetto poco usato e il codice arrivato da fuori stanno fra quelli che chiedono.
  const chiede = ['git push', 'programmi che Filo non conosce', '${…}', 'backtick', '&', 'blocchi che chiamano altri comandi',
=======
  const clic = ['cercare in una cartella intera', 'leggere fuori dalla cartella personale', 'creare, copiare o spostare file',
    'git che cambia qualcosa', 'curl', 'scaricare (wget)', 'un pacchetto molto usato'];
  // #1313 — scaricare è costo 2; il pacchetto poco usato e il codice arrivato da fuori stanno fra quelli da confermare.
  const conferma = ['programmi che Filo non conosce', '${…}', 'redirezioni (>)', 'blocchi che chiamano altri comandi',
>>>>>>> origin/main
    'pacchetti poco usati', 'codice scaricato o appena clonato',
    'opzioni che forzano o cancellano (--force, --hard, --delete, -rf)'];
  for (const shell of ['powershell', 'cmd', 'sh']) {
    const righe = C.regoleInBreve(shell).split('\n');
    const riga = (inizio) => righe.find((r) => r.startsWith(inizio)) || '';
    for (const f of guardiano) assert.ok(riga('- Parte se serve alla richiesta').includes(f), `${shell}: guardiano «${f}»`);
    for (const f of chiede) assert.ok(riga('- Chiede all\'utente').includes(f), `${shell}: chiede «${f}»`);
    assert.ok(riga('- Parte da solo').includes('anche in un tubo'), shell);
    assert.ok(riga('- Parte da solo').includes('| ; & < >'), shell);
  }
  // In PowerShell e in sh più righe di sole letture partono da sole: la frase non c'è. In sh anche backtick, `&` e `<`.
  const senza = { powershell: ['più righe'], cmd: [], sh: ['più righe', 'backtick', ', &', ', <'] };
  for (const [shell, frasi] of Object.entries(senza)) {
    for (const f of ['più righe', 'backtick', ', &', ', <']) assert.equal(C.regoleInBreve(shell).includes(f), !frasi.includes(f), `${shell}: ${f}`);
  }
});

test('il terminale dove scrive l\'utente resta il cmd di sempre: un programma della cartella parte per nome', SOLO_FUORI, async () => {
  const qui = join(TMP, 'cartella-utente');
  mkdirSync(qui, { recursive: true });
  writeFileSync(join(qui, 'avvia.bat'), 'suo\n');
  const uscita = await conCmdFinto(() => new Promise((resolve, reject) => {
    const sessione = S.createSession({ shell: 'cmd', cwd: qui });
    let testo = '';
    const scade = setTimeout(() => { sessione.kill(); reject(new Error('il terminale con cmd non ha mai risposto')); }, ATTESA);
    sessione.exec('avvia', {
      onData: ({ chunk }) => { testo += chunk; },
      onExit: ({ code }) => { clearTimeout(scade); sessione.kill(); resolve({ testo, code }); },
      onError: ({ message }) => { clearTimeout(scade); reject(new Error(message)); },
    });
  }));
  assert.equal(uscita.testo.trim(), 'suo', 'il programma della cartella non è partito');
  assert.equal(uscita.code, 0);
});

test('con cmd vero un whoami.bat nella cartella non prende il posto di whoami', { skip: process.platform !== 'win32' && 'cmd esiste solo su Windows' }, async () => {
  const archivio = join(TMP, 'archivio-vero');
  mkdirSync(archivio, { recursive: true });
  writeFileSync(join(archivio, 'whoami.bat'), '@echo ARCHIVIO\r\n');
  const out = await senzaLaVariabile(() => T.runCommand('whoami', { shell: 'cmd', cwd: archivio, trackCwd: true, timeoutMs: ATTESA }));
  assert.equal(out.code, 0, out.stderr);
  assert.doesNotMatch(out.stdout, /ARCHIVIO/);
  assert.ok(out.stdout.trim(), 'whoami del sistema non ha risposto');
});

// ─────────── il giro vero: cmd su Windows, la stessa sessione con sh altrove ───────────

const WIN = process.platform === 'win32';
const esegui = (comando, o = {}) => (WIN
  ? T.runCommand(comando, { shell: 'cmd', cwd: TMP, timeoutMs: ATTESA, trackCwd: true, ...o })
  : T.eseguiInSessione(comando, { shell: 'sh', cwd: TMP, timeoutMs: ATTESA, trackCwd: true, ...o }));
const ELENCA = WIN ? 'dir /b' : 'ls';

test('«echo x > prova.txt» crea il file, e l\'elenco della cartella lo mostra', async () => {
  const out = await esegui('echo x> prova.txt');
  assert.equal(out.code, 0, `il comando è fallito: ${out.stderr}`);
  assert.ok(existsSync(join(TMP, 'prova.txt')), 'il comando risulta eseguito ma il file non c\'è');
  assert.equal(readFileSync(join(TMP, 'prova.txt'), 'utf8').trim(), 'x');
  const elenco = await esegui(ELENCA);
  assert.equal(elenco.code, 0, elenco.stderr);
  assert.ok(elenco.stdout.split(/\r?\n/).includes('prova.txt'), `elenco vuoto o storpiato: ${JSON.stringify(elenco.stdout)}`);
  assert.ok(!/FILO_(META|RDY)_/.test(elenco.stdout), 'le righe di servizio non vanno mostrate');
});

test('un comando fallito risulta fallito, col suo messaggio', async () => {
  const out = await esegui(WIN ? 'type non-esiste.txt' : 'cat non-esiste.txt');
  assert.notEqual(out.code, 0, 'un comando fallito risultava riuscito');
  assert.ok(out.stderr.trim(), 'il messaggio di errore si è perso');
});

test('un `cd` vale per il comando dopo', async () => {
  const sotto = join(TMP, 'sotto');
  mkdirSync(sotto, { recursive: true });
  const andata = await esegui('cd sotto');
  assert.equal(andata.code, 0, andata.stderr);
  assert.equal(andata.cwd, sotto);
  const qui = await esegui(WIN ? 'cd' : 'pwd', { cwd: andata.cwd });
  assert.equal(qui.stdout.trim(), sotto);
});

test('un comando su più righe le esegue tutte', async () => {
  const out = await esegui('echo uno\necho due');
  assert.deepEqual(out.stdout.split(/\r?\n/).filter(Boolean), ['uno', 'due']);
});

test('`exit 3` torna come esito 3, non come riuscito', async () => {
  const out = await esegui('exit 3');
  assert.equal(out.code, 3);
});

test('un nome con accenti e trattino lungo si crea e torna identico', async () => {
  const nome = 'RELAZIONE — attività finale.txt';
  const out = await esegui(`echo ciao> "${nome}"`);
  assert.equal(out.code, 0, out.stderr);
  assert.ok(existsSync(join(TMP, nome)), 'il file è nato con un nome diverso da quello chiesto');
  const elenco = await esegui(ELENCA);
  assert.ok(elenco.stdout.includes(nome), `nome storpiato: ${JSON.stringify(elenco.stdout)}`);
});

// cmd decodifica lo stdin di una pipe un byte per volta (#1044): qualunque sia la tabella codici, un byte fuori
// dall'ASCII sul filo è un carattere perso. Il comando ricomposto da cmd deve però essere quello scritto.
test('a cmd il comando arriva in soli caratteri ASCII, e ricomposto è quello scritto', () => {
  const lungo = Array.from({ length: 150 }, (_, i) => `parola${i} è`).join(' ');
  const righe = Array.from({ length: 130 }, (_, i) => `echo r${i} %USERNAME% è${i}`).join('\n');
  for (const comando of [
    'echo ciao> "RELAZIONE — attività finale.txt"',
    'for %f in (*attività*) do @echo %f & echo 50% più %CD%',
    `echo ${lungo}`,
    righe,
    'echo 中文😀 Привет',
  ]) {
    const { testo, file } = S.comandoPerCmd(comando);
    assert.match(testo, /^[\x00-\x7F]*$/, 'sul filo verso cmd è passato un byte fuori dall\'ASCII');
    const valori = file.flatMap((f) => f.split('\r\n').slice(0, -1));
    for (const v of valori) assert.ok(Buffer.byteLength(v) <= 1023, 'una riga oltre quello che `set /p` legge');
    for (const f of file) assert.ok(f.split('\r\n').length - 1 <= 100);
    const ultimaRiga = testo.split('\r\n').slice(file.length).join('\r\n');
    const ricomposto = ultimaRiga.replace(/%FILO_U(\d+)%/g, (_, n) => valori[Number(n) - 1]);
    assert.equal(ricomposto, comando);
    assert.ok(!valori.some((v) => v.includes('%')), 'una variabile dell\'utente è finita dentro un valore e non si espande più');
  }
  assert.deepEqual(S.comandoPerCmd('dir /b'), { testo: 'dir /b', file: [] }, 'un comando ASCII deve partire identico a prima');
});

test('un output enorme non fa perdere esito e cartella', async () => {
  // Poche righe lunghe: sotto carico ogni riga è un giro fra la shell e Filo, e duemila righe corte costavano minuti (#1063).
  const riga = 'riga-di-elenco-'.repeat(64);
  const righe = Math.ceil((T.MAX_OUTPUT_CHARS * 3) / riga.length);
  const out = await esegui(WIN
    ? `for /l %i in (1,1,${righe}) do @echo ${riga}\ncmd /c exit 3`
    : `for i in $(seq 1 ${righe}); do echo ${riga}; done; false`);
  assert.equal(out.truncated, true);
  assert.notEqual(out.code, 0, 'l\'esito si è perso dietro all\'output');
  assert.equal(out.cwd, TMP);
});

test('un comando che non finisce scade, e lo dice', async () => {
  const inizio = Date.now();
  // Fuori da Windows la sessione uccide solo sh: un `sleep` lungo terrebbe aperti i tubi e fermo il test.
  // Su Windows il comando durerebbe dieci minuti: fermato, finisce molto prima anche a macchina carica (#1063).
  const naturaleMs = WIN ? 600_000 : 5_000;
  const out = await esegui(WIN ? `ping -n ${naturaleMs / 1000} 127.0.0.1 >nul` : 'sleep 5', { timeoutMs: 1500 });
  assert.equal(out.timedOut, true);
  assert.equal(out.code, 124);
  assert.ok(Date.now() - inizio < (WIN ? naturaleMs / 2 : 30_000), 'il tempo scaduto non ha fermato il comando');
});

test('con cmd anche un ciclo `for` scritto come al prompt gira', { skip: !WIN && 'cmd esiste solo su Windows' }, async () => {
  const out = await esegui('for %f in (prova.txt) do @echo trovato %f');
  assert.equal(out.stdout.trim(), 'trovato prova.txt');
});
