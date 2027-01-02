// Sessione di shell PERSISTENTE per la modalità terminale della dashboard.
//
// A differenza del modello "uno spawn per comando", qui ogni scheda ha UN
// processo shell di lunga durata, pilotato via stdin. Così variabili d'ambiente,
// `$env:`, alias e directory persistono tra un comando e l'altro — un vero
// terminale. La sessione:
//   - chiusa la scheda, muore quando ha finito il suo ultimo comando (#4313): comandiAMano.js;
//   - NON è persistita su disco: alla riapertura di Filo si parte da una shell
//     pulita (comportamento atteso da chi usa un terminale; persistere sarebbe
//     complessità inutile e un rischio di sicurezza in più).
//
// PROTOCOLLO marcatori (powershell/cmd/sh):
//   - FILO_RDY_<sid>            riga di "pronto" (e prompt da rimuovere, con cmd);
//   - FILO_META_<sid>:<code>:<cwd>  fine comando, con exit code e directory;
//   - FILO_EFINE_<sid>:<n>      su stderr, fine dello stderr del comando n (solo sh/bash).
// I comandi vengono serializzati in coda: ne parte uno alla volta e l'output
// in arrivo è instradato alle callback del comando corrente fino al suo META.
//
// SICUREZZA: esegue comandi arbitrari sulla macchina. Via ipc.js è raggiungibile
// SOLO dalle pagine interne filo://, con la modalità terminale attiva e con
// comandi digitati a mano dall'utente. L'altro chiamante è il comando one-shot
// dell'assistente con cmd (terminal.js), che arriva già passato dal gate dei livelli.

const { spawn } = require('node:child_process');
const { programmaIntero } = require('./programmaIntero');
const os = require('node:os');
const fs = require('node:fs');
const path = require('node:path');
// Quale shell gira davvero, dato quella chiesta e il sistema: la regola è una
// sola e sta in terminal.js. Erano due: i comandi dell'assistente onoravano
// "bash" fuori da Windows, questa sessione ricadeva sempre su /bin/sh — cioè
// su Linux e Mac la voce "Bash" delle Preferenze non faceva niente.
// I preludi che mettono la shell di Windows in UTF-8 (#551) stanno in un posto
// solo, accanto ai comandi one-shot dell'assistente: due copie divergono.
const { resolveShell, PRELUDI_CODIFICA, righePowerShell, invocaCodificato, PREPARA_STDIN_POWERSHELL, ambienteComandi } = require('./terminal');
const { fermaAlbero } = require('./alberoProcessi');
const Rimasti = require('./processiRimasti');

function defaultCwd() {
  return os.homedir();
}

// ── Il comando dell'UTENTE viaggia verso PowerShell per lo stdin ─────────────
//
// #551, l'altro verso. Il preludio mette la shell in UTF-8 quando SCRIVE, e i
// nomi che escono tornano interi. Quando LEGGE, no: Windows PowerShell
// decodifica lo stdin con la tabella di codici della console (quella OEM),
// mentre Node gli scrive UTF-8. Un comando che contiene «attività» arriva alla
// shell con un nome diverso da quello digitato, e lei risponde che il file non
// esiste. È il guasto della segnalazione, dalla parte opposta. Con cmd succede
// lo stesso, per un'altra via: vedi comandoPerCmd.
//
// Toccare `[Console]::InputEncoding` sarebbe peggio del male. Il setter di .NET
// butta via il lettore dello stdin, e con lui tutto quello che aveva già letto
// in avanti: la riga di «pronto» parte nello stesso pezzo del preludio, quindi
// andrebbe persa e la sessione resterebbe muta per sempre.
//
// La cura è non far viaggiare caratteri non ASCII sul filo: il comando parte con i caratteri speciali scritti come
// numeri e lo rimette insieme PowerShell, senza passare da nessuna tabella. Sempre, non solo per gli accenti, perché
// il testo serve anche come dato a chi conta gli esiti dei programmi (#718, terminal.js); gira nello scope di chi
// chiama, quindi variabili, cartella ed `exit` restano quelli di un terminale vero.
const SOLO_ASCII = /^[\x00-\x7F]*$/;

function comandoPerPowerShell(command, coda = '') {
  return invocaCodificato(String(command == null ? '' : command), coda);
}

// cmd legge lo stdin di una pipe un byte per volta e decodifica ogni byte da solo con la tabella attiva: con 65001
// i byte di «à» o «—» diventano rombi, con una tabella a un byte passa solo ciò che quella tabella contiene (#1044).
// Sul filo vanno quindi solo caratteri ASCII: i tratti con caratteri non ASCII stanno in file UTF-8 che `set /p`
// legge a righe intere, e il comando li richiama come %variabili%, espanse prima che cmd guardi virgolette e
// redirezioni. Un tratto non contiene `%`, così le variabili e i `%f` del `for` scritti dall'utente restano suoi.
// Tetti: `set /p` legge 1023 byte per riga (200 caratteri da 4 byte ci stanno) e una riga di cmd ne tiene 8191
// (100 letture per riga e per file).
const PEZZO_CMD = 200;
const LETTURE_PER_FILE = 100;
const VALORI_CMD = 'FILO_VALORI_CMD';

function comandoPerCmd(command) {
  const cmd = String(command == null ? '' : command);
  if (SOLO_ASCII.test(cmd)) return { testo: cmd, file: [] };
  const valori = [];
  const nomi = new Map();
  const richiama = (pezzo) => {
    if (!nomi.has(pezzo)) { valori.push(pezzo); nomi.set(pezzo, `FILO_U${valori.length}`); }
    return `%${nomi.get(pezzo)}%`;
  };
  const testo = cmd.replace(/[^\x00-\x7F](?:[^%\r\n]*[^\x00-\x7F])?/g, (tratto) => {
    const caratteri = Array.from(tratto);
    let s = '';
    for (let i = 0; i < caratteri.length; i += PEZZO_CMD) s += richiama(caratteri.slice(i, i + PEZZO_CMD).join(''));
    return s;
  });
  const file = [];
  const letture = [];
  for (let i = 0; i < valori.length; i += LETTURE_PER_FILE) {
    const gruppo = valori.slice(i, i + LETTURE_PER_FILE);
    file.push(`${gruppo.join('\r\n')}\r\n`);
    const set = gruppo.map((_, j) => `set /p "FILO_U${i + j + 1}="`).join(' & ');
    letture.push(`(${set})<"%${VALORI_CMD}%-${file.length}.txt"`);
  }
  return { testo: `${letture.join('\r\n')}\r\n${testo}`, file };
}

// Quella cartella c'è ancora, ed è una cartella? La domanda si fa qui per
// tutti, perché la risposta sia la stessa nei tre punti che la fanno: la shell
// persistente quando nasce, il comando one-shot dell'assistente quando parte, e
// il popup che dice all'utente in quale cartella quel comando scriverà.
function cartellaViva(p) {
  if (!p) return false;
  try { return fs.statSync(p).isDirectory(); } catch (_) { return false; }
}

// PowerShell riporta una cartella di rete col nome del suo fornitore davanti
// (`Microsoft.PowerShell.Core\FileSystem::\\host\x`): per il disco è `\\host\x` (#1072.2).
function cartellaDelDisco(p) {
  return String(p || '').replace(/^(?:Microsoft\.PowerShell\.Core\\)?FileSystem::/i, '');
}

// Le lettere d'unità viste puntare a un altro computer: `pushd \\host\x` di cmd ne crea una, e da lì un `dir`
// manda nomi a quel computer come col percorso scritto per intero (#1072). Fuori da Windows non ci sono lettere.
// Quelle che l'utente ha collegato da sé non contano (#1072.3): chi le ha collegate lo sa unitaDiRete.js.
const _unita = new Map();
function unitaDiRete(cwd, {
  win = process.platform === 'win32',
  realpath = (p) => fs.realpathSync.native(p),
  diUtente = (u) => require('./unitaDiRete').diUtente(u),
} = {}) {
  if (!win) return [];
  const m = /^([A-Za-z]):/.exec(String(cwd || ''));
  const u = m && `${m[1].toLowerCase()}:`;
  if (u && !_unita.has(u)) {
    // Windows risolve un'unità di rete nel suo percorso `\\host\cartella`; un errore non si ricorda, si riprova.
    try { _unita.set(u, /^(?:[\\/]{2}[^\\/?.]|\\\\\?\\UNC\\)/i.test(realpath(`${u}\\`))); } catch (_) {}
  }
  return [..._unita].filter(([l, rete]) => rete && !diUtente(l)).map(([l]) => l);
}

// La cartella iniziale può arrivare da uno stato persistito (#259: "riparti da
// dove eri"): se nel frattempo è stata cancellata/rinominata, spawnare con una
// cwd inesistente farebbe morire la shell. Ripieghiamo sulla home. I path in
// stile Linux passati a WSL (bash su Windows) non sono verificabili con `fs`
// dell'host Windows: li lasciamo passare (li validerà WSL).
function usableCwd(chiesta) {
  const cwd = cartellaDelDisco(chiesta);
  if (!cwd) return defaultCwd();
  if (process.platform === 'win32' && /^\//.test(cwd)) return cwd;
  return cartellaViva(cwd) ? cwd : defaultCwd();
}

// La cartella in cui far girare DAVVERO un comando, più la notizia che quella
// chiesta non c'è più.
//
// #551, quarto giro di verifica. La cartella in cui Filo sta guardando può
// sparire sotto i piedi: l'utente la rinomina mentre riordina, stacca la
// chiavetta, o la cancella Filo stesso perché gliel'ha chiesto. Avviare una
// shell lì dentro non fa fallire il COMANDO: fa fallire la shell prima ancora
// di leggerlo, con un motivo che parla del programma («spawn … ENOENT») e non
// della cartella. E siccome la cartella resta appuntata, da quello stato non si
// esce più nemmeno chiedendo di andare altrove: in quella scheda il terminale
// dell'assistente è finito finché l'utente non la chiude. Il terminale che
// l'utente digita a mano questo controllo ce l'ha da sempre (qui sopra), e
// infatti riparte dalla home e continua a funzionare: erano due strade
// equivalenti con esiti diversi.
//
// Il ripiego è la home, la stessa da cui il terminale parte. Se non esiste
// nemmeno quella (profilo su un disco di rete staccato) si lascia decidere al
// sistema invece di insistere su un percorso che non c'è.
function cartellaPerComando(cwd) {
  const chiesta = cartellaDelDisco(cwd);
  if (chiesta && cartellaViva(chiesta)) return { cwd: chiesta, persa: false };
  const casa = defaultCwd();
  return { cwd: cartellaViva(casa) ? casa : undefined, persa: !!chiesta };
}

// Identificativo di sessione, improbabile in output reale. Entra nei marcatori.
function randSid() {
  return 'F' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-5);
}

// #892.4 — nudo sullo stdin, un comando che non si chiude (un apostrofo, un `if` senza `fi`) si prende come testo la
// riga del marcatore e i comandi dopo: la sessione resta «in corso» per sempre. Fra apici il testo è sempre chiuso, e
// l'errore di sintassi lo dà `eval`; `command` davanti tiene viva dash, che a un errore di `eval` uscirebbe.
function comandoPerPosix(command) {
  return `command eval '${String(command == null ? '' : command).replace(/'/g, "'\\''")}'`;
}

// stdout e stderr sono due tubi: l'errore di un comando poteva arrivare dopo il suo marcatore e finire sotto il comando
// dopo. Il segno su stderr chiude anche quel tubo; chi ha chiuso lo stderr della shell lo aspetta al più ATTESA_ERR_MS.
// Una riga sola: bash legge lo stdin a byte, e un comando che chiede (`cp -i`) si prendeva i marcatori come risposta.
// #892.3 — il testo mandato al comando che lui non ha letto la shell lo eseguirebbe come comando suo: finito il comando
// la shell legge e scarta tutto fino al segno FINEIN, che la sessione scrive quando vede DRENA, e conta le righe scartate.
function righePosix(command, sid, n) {
  return `${comandoPerPosix(command)}; __filo_s=$?; printf 'FILO_DRENA_${sid}:${n}\\n'; __filo_d=0; `
    + `while IFS= read -r __filo_l; do [ "$__filo_l" = 'FILO_FINEIN_${sid}:${n}' ] && break; `
    + `[ -n "$__filo_l" ] && __filo_d=$((__filo_d + 1)); done; `
    + `[ "$__filo_d" -gt 0 ] && printf 'FILO_AVANZI_${sid}:%s\\n' "$__filo_d"; `
    + `printf 'FILO_EFINE_${sid}:${n}\\n' >&2; printf 'FILO_META_${sid}:%s:%s\\n' "$__filo_s" "$PWD"\n`;
}
const ATTESA_ERR_MS = 800;

// Config per shell: come avviare il processo persistente, la riga di "pronto"
// da inviare all'avvio, e come "incartare" un comando utente perché stampi il
// marcatore di fine (exit code + cwd) su una riga propria.
function shellConfig(shell, sid, startCwd, { env, autoRun = true } = {}) {
  const ambiente = { env: ambienteComandi(env || process.env) };
  // Fuori da Windows (Linux, macOS): shell POSIX persistente, letta da pipe →
  // non-interattiva, nessun prompt da ripulire. `bash` se l'utente l'ha scelto
  // nelle Preferenze, altrimenti la shell di sistema. I marcatori sono gli
  // stessi: `printf`, `$?` e `$PWD` valgono in entrambe.
  if (process.platform !== 'win32') {
    return {
      file: shell === 'bash' ? 'bash' : '/bin/sh',
      args: [],
      options: { cwd: startCwd || undefined, ...ambiente },
      ready: `printf 'FILO_RDY_${sid}\\n'\n`,
      wrap: (command, n) => righePosix(command, sid, n),
      fineErr: true,
      drena: true,
    };
  }
  if (shell === 'cmd') {
    // /q = niente echo dei comandi; /k = resta aperto leggendo da stdin.
    // Con l'eco spento cmd non mostra nemmeno il prompt: la riga di pronto la stampa un `echo`, se no non
    // arriva mai e la sessione resta muta (#719). Il prompt diventa comunque RDY, per chi riaccende l'eco.
    // Davanti a tutto il preludio che porta la tabella codici a UTF-8 (#551,
    // gemello di quello in terminal.js): senza, i nomi con accenti e trattini
    // lunghi arrivano storpiati anche qui, nel terminale che l'utente guarda.
    // Il percorso del file dei pezzi non ASCII arriva per variabile d'ambiente: la cartella temporanea può avere
    // accenti nel nome utente, e scritta sullo stdin si storpierebbe come il resto (comandoPerCmd).
    const fileValori = path.join(os.tmpdir(), `filo-cmd-${sid}`);
    let scritti = 0;
    return {
      file: process.env.ComSpec || 'cmd.exe',
      // /d salta l'AutoRun del registro: un suo `cd` porterebbe il comando dell'assistente fuori dalla sua cartella.
      args: autoRun ? ['/q', '/k'] : ['/d', '/q', '/k'],
      options: { cwd: startCwd || undefined, env: { ...ambiente.env, [VALORI_CMD]: fileValori } },
      ready: `${PRELUDI_CODIFICA.cmd}prompt FILO_RDY_${sid}$_\r\necho FILO_RDY_${sid}\r\n`,
      wrap: (command) => {
        let { testo, file } = comandoPerCmd(command);
        try {
          file.forEach((contenuto, i) => fs.writeFileSync(`${fileValori}-${i + 1}.txt`, contenuto, 'utf8'));
          scritti = Math.max(scritti, file.length);
        } catch (_) { testo = String(command); }
        return `${testo}\r\necho FILO_META_${sid}:%errorlevel%:%cd%\r\n`;
      },
      pulisci: () => {
        for (let i = 1; i <= scritti; i++) { try { fs.rmSync(`${fileValori}-${i}.txt`, { force: true }); } catch (_) {} }
      },
    };
  }
  if (shell === 'bash') {
    // `--cd` accetta path Windows e Linux; letto da pipe, niente prompt da ripulire.
    const args = ['--cd', startCwd || defaultCwd(), '--', 'bash'];
    return {
      file: 'wsl.exe',
      args,
      options: { ...ambiente },
      ready: `printf 'FILO_RDY_${sid}\\n'\n`,
      wrap: (command, n) => righePosix(command, sid, n),
      fineErr: true,
      drena: true,
    };
  }
  // PowerShell (default). `-Command -` legge ed esegue da stdin in modo
  // incrementale, senza prompt. Le righe attorno al comando sono le stesse dei
  // comandi dell'assistente (righePowerShell), che leggono da stdin anche loro.
  // La prima cosa che scriviamo è il preludio UTF-8 (#551): la console di
  // Windows scrive di suo nella tabella OEM, dove il trattino lungo diventa
  // «-» e la «à» un byte che qui arriva come «<27>». Gemello del preludio in
  // terminal.js, che fa lo stesso per i comandi one-shot dell'assistente.
  return {
    file: 'powershell.exe',
    args: ['-NoLogo', '-NoProfile', '-Command', '-'],
    options: { cwd: startCwd || undefined, ...ambiente },
    ready: `${PREPARA_STDIN_POWERSHELL}${PRELUDI_CODIFICA.powershell}"FILO_RDY_${sid}"\n`,
    wrap: (command) => righePowerShell(command, `FILO_META_${sid}`, comandoPerPowerShell),
  };
}

// Crea una sessione persistente. Ritorna un oggetto con:
//   exec(command, { onStart, onData, onExit, onError })  accoda ed esegue un comando; ritorna la sua voce
//   write(text, voce)                           invia testo grezzo allo stdin, solo se quel comando è in corso
//   togli(voce)                                 toglie dalla coda un comando non ancora partito
//   chiudi()                                    chiude lo stdin: la shell esce da sola, i programmi avviati restano
//   kill()                                      termina l'albero di processi
//   shell, cwd, dead                            stato osservabile
//
// Le callback sono PER COMANDO: onData({chunk, stream}), onExit({code, cwd}),
// onError({message}). Se la shell si chiude prima del marcatore (un `exit 3`),
// onExit porta anche { chiusa: true, uscita: <codice del processo> }.
function createSession({ shell, cwd, env, autoRun } = {}) {
  const sid = randSid();
  const wantShell = resolveShell(shell);
  const startCwd = usableCwd(cwd);
  const cfg = shellConfig(wantShell, sid, startCwd, { env, autoRun });

  const session = {
    // La shell VERA, non quella chiesta: chi confronta per decidere se
    // ricreare la sessione (ipc.js) deve vedere lo stesso valore che ha
    // calcolato lui, altrimenti la sessione si ricrea a ogni comando.
    shell: wantShell,
    sid,
    cwd: startCwd,
    dead: false,
    // La casella «Invio testo al comando…» c'è solo dove il testo non letto si scarta (write).
    testoAlComando: cfg.drena === true,
    ready: false,
    proc: null,
    queue: [],        // comandi in attesa: { command, cb }
    current: null,    // comando in esecuzione: { cb }
    _buf: '',
    _pendingBlank: 0, // righe vuote in attesa (separatori prompt/marcatore)
    exec, write, togli, chiudi, kill,
  };

  const META_PREFIX = `FILO_META_${sid}:`;
  const DRENA_PREFIX = `FILO_DRENA_${sid}:`;
  const AVANZI_PREFIX = `FILO_AVANZI_${sid}:`;
  const RDY_LINE = `FILO_RDY_${sid}`;
  const ERR_PREFIX = `FILO_EFINE_${sid}:`;
  const ERR_RE = new RegExp(`${ERR_PREFIX}(\\d+)\\n`);
  let numero = 0;
  let errBuf = '';
  // Il marcatore è arrivato, lo stderr del comando non ancora: { code, cwd, timer }.
  let inAttesa = null;

  let proc;
  try {
    const programma = programmaIntero(cfg.file);
    if (!programma) throw new Error(`${cfg.file} non è nel PATH`);
    // In un gruppo suo: fermarla ferma anche il programma che sta eseguendo.
    proc = spawn(programma, cfg.args, { ...cfg.options, windowsHide: true, ...Rimasti.PROPRIO_GRUPPO });
    Rimasti.segui(proc, { sessione: true });
  } catch (err) {
    session.dead = true;
    session._spawnError = err.message || String(err);
    return session;
  }
  session.proc = proc;
  proc.stdout && proc.stdout.setEncoding('utf8');
  proc.stderr && proc.stderr.setEncoding('utf8');

  proc.stdout && proc.stdout.on('data', onStdout);
  proc.stderr && proc.stderr.on('data', (chunk) => {
    // stderr non passa dal protocollo a righe: si inoltra grezzo al comando corrente,
    // normalizzando solo i fine riga.
    const testo = String(chunk).replace(/\r\n/g, '\n');
    if (!cfg.fineErr) { emitErr(testo); return; }
    errBuf += testo;
    let m;
    while ((m = ERR_RE.exec(errBuf))) {
      emitErr(errBuf.slice(0, m.index));
      errBuf = errBuf.slice(m.index + m[0].length);
      stderrFinito(Number(m[1]));
    }
    const tieni = segnoAMeta(errBuf);
    emitErr(errBuf.slice(0, errBuf.length - tieni));
    errBuf = errBuf.slice(errBuf.length - tieni);
  });
  proc.on('error', (err) => fatal(err.message || String(err)));
  proc.on('close', (uscita) => {
    session.dead = true;
    if (cfg.pulisci) cfg.pulisci();
    const attesa = inAttesa;
    if (attesa) { clearTimeout(attesa.timer); inAttesa = null; }
    const cur = session.current;
    session.current = null;
    if (cur && cur.cb.onExit) cur.cb.onExit(attesa ? { code: attesa.code, cwd: attesa.cwd } : { code: 0, cwd: session.cwd, chiusa: true, uscita });
    drainQueueErr('shell terminata');
  });

  function emitErr(text) {
    if (text && session.current && session.current.cb.onData) session.current.cb.onData({ chunk: text, stream: 'stderr' });
  }

  // Quanto della coda di stderr può essere l'inizio del segno: si trattiene finché non arriva il resto.
  function segnoAMeta(buf) {
    for (let k = Math.max(0, buf.length - ERR_PREFIX.length - 16); k < buf.length; k++) {
      const t = buf.slice(k);
      if (ERR_PREFIX.startsWith(t) || (t.startsWith(ERR_PREFIX) && /^\d*$/.test(t.slice(ERR_PREFIX.length)))) return buf.length - k;
    }
    return 0;
  }

  function stderrFinito(n) {
    const cur = session.current;
    if (!cur || cur.n !== n) return;
    cur.errFinito = true;
    if (inAttesa) chiudiComando();
  }

  function chiudiComando() {
    const attesa = inAttesa;
    if (!attesa) return;
    clearTimeout(attesa.timer);
    inAttesa = null;
    const cur = session.current;
    session.current = null;
    if (cur && cur.cb.onExit) cur.cb.onExit({ code: attesa.code, cwd: attesa.cwd, ...(cur.avanzi ? { avanzi: cur.avanzi } : {}) });
    pump();
  }

  // Quando la riga di "pronto" torna in output la sessione è operativa e si svuota la coda.
  try { proc.stdin.write(cfg.ready); } catch (_) {}

  function onStdout(chunk) {
    session._buf += chunk;
    let nl;
    while ((nl = session._buf.indexOf('\n')) !== -1) {
      let line = session._buf.slice(0, nl);
      session._buf = session._buf.slice(nl + 1);
      if (line.endsWith('\r')) line = line.slice(0, -1);
      processLine(line);
    }
    // Una coda senza newline si mostra subito solo se non contiene l'inizio di un marcatore:
    // restare reattivi non deve costare un marcatore spezzato a metà.
    if (session._buf && session._buf.indexOf(META_PREFIX) === -1 && session._buf !== RDY_LINE) {
    }
  }

  function emitOut(text) {
    if (session.current && session.current.cb.onData) {
      session.current.cb.onData({ chunk: text, stream: 'stdout' });
    }
  }

  function flushBlanks() {
    while (session._pendingBlank > 0) { session._pendingBlank--; emitOut('\n'); }
  }

  function processLine(line) {
    // Riga di "pronto"/prompt: segnale di sessione operativa, e da rimuovere.
    if (line === RDY_LINE) {
      session._pendingBlank = 0; // la riga vuota che la precede era un separatore
      if (!session.ready) { session.ready = true; pump(); }
      return;
    }
    if (!session.ready) return; // rumore pre-pronto (es. prompt iniziale di cmd)

    const iDrena = line.indexOf(DRENA_PREFIX);
    if (iDrena !== -1) {
      const before = line.slice(0, iDrena);
      if (before) { flushBlanks(); emitOut(before); }
      session._pendingBlank = 0;
      if (session.current) session.current.drenando = true;
      // L'a capo davanti chiude un testo mandato senza: il segno deve stare su una riga sua.
      try { proc.stdin.write(`\nFILO_FINEIN_${sid}:${line.slice(iDrena + DRENA_PREFIX.length)}\n`); } catch (_) {}
      return;
    }
    if (line.startsWith(AVANZI_PREFIX)) {
      if (session.current) session.current.avanzi = parseInt(line.slice(AVANZI_PREFIX.length), 10) || 0;
      return;
    }

    // Marcatore di fine comando: può arrivare "incollato" a output senza newline.
    const idx = line.indexOf(META_PREFIX);
    if (idx !== -1) {
      const before = line.slice(0, idx);
      if (before) { flushBlanks(); emitOut(before); }
      session._pendingBlank = 0;
      const rest = line.slice(idx + META_PREFIX.length);
      const sep = rest.indexOf(':');
      const codeStr = sep === -1 ? '' : rest.slice(0, sep);
      const cwdStr = sep === -1 ? rest : rest.slice(sep + 1);
      const code = codeStr === '' ? 0 : (parseInt(codeStr, 10) || 0);
      if (cwdStr) session.cwd = cartellaDelDisco(cwdStr);
      const cur = session.current;
      inAttesa = { code, cwd: session.cwd, timer: null };
      if (cfg.fineErr && cur && !cur.errFinito) inAttesa.timer = setTimeout(chiudiComando, ATTESA_ERR_MS);
      else chiudiComando();
      return;
    }

    // Riga vuota differita: dopo un prompt o un marcatore è un separatore e si scarta,
    // altrimenti si emette quando arriva la prossima riga vera.
    if (line === '') { session._pendingBlank++; return; }

    flushBlanks();
    emitOut(line + '\n');
  }

  function pump() {
    if (session.dead || session.current || !session.ready) return;
    const next = session.queue.shift();
    if (!next) return;
    session.current = next;
    session._pendingBlank = 0;
    next.n = ++numero;
    try { proc.stdin.write(cfg.wrap(next.command, next.n)); }
    catch (err) {
      session.current = null;
      next.cb.onError && next.cb.onError({ message: err.message || String(err) });
      return;
    }
    try { next.cb.onStart && next.cb.onStart(); } catch (_) {}
  }

  // Ritorna la voce del comando: è la chiave con cui `write` e `togli` sanno a quale comando parlano.
  function exec(command, cb = {}) {
    if (session.dead) {
      cb.onError && cb.onError({ message: session._spawnError || 'shell non disponibile' });
      return null;
    }
    const voce = { command: String(command == null ? '' : command), cb };
    session.queue.push(voce);
    pump();
    return voce;
  }

  // Il testo va solo al comando a cui è destinato, e solo mentre gira: senza comando, col comando già finito, o su una
  // shell che non scarta le righe non lette (PowerShell, cmd), lo leggerebbe lei come comando suo, fuori dai livelli
  // (#892.3); a un altro comando arriverebbe testo scritto sotto un comando ancora in coda (#892.6).
  function write(text, voce) {
    const cur = session.current;
    if (session.dead || !cfg.drena || !cur || cur !== voce || cur.drenando) return false;
    try { proc.stdin.write(String(text == null ? '' : text)); return true; } catch (_) { return false; }
  }

  // Un comando ancora in coda si toglie senza fermare quello che gira (#892.6). Vero se era in coda.
  function togli(voce) {
    const i = session.queue.indexOf(voce);
    if (i === -1) return false;
    session.queue.splice(i, 1);
    return true;
  }

  function chiudi() {
    try { proc.stdin && proc.stdin.end(); } catch (_) {}
  }

  function kill() {
    session.dead = true;
    if (inAttesa) { clearTimeout(inAttesa.timer); inAttesa = null; }
    // Anche i figli (npm, build…), che kill() su Windows lascerebbe orfani.
    fermaAlbero(proc, { gruppo: true, segnale: 'SIGKILL' });
  }

  function fatal(message) {
    session.dead = true;
    if (inAttesa) { clearTimeout(inAttesa.timer); inAttesa = null; }
    const cur = session.current;
    session.current = null;
    if (cur && cur.cb.onError) cur.cb.onError({ message });
    drainQueueErr(message);
  }

  function drainQueueErr(message) {
    while (session.queue.length) {
      const q = session.queue.shift();
      q.cb.onError && q.cb.onError({ message });
    }
  }

  return session;
}

// SICUREZZA: il nome del comando non finisce mai su una riga di shell (il perché sta in
// existenceProbes). Sotto: i builtin di cmd che `where` non vede.
const CMD_BUILTINS = new Set(['cd', 'dir', 'echo', 'cls', 'copy', 'del', 'move',
  'type', 'set', 'md', 'mkdir', 'rd', 'rmdir', 'ren', 'rename', 'exit',
  'pushd', 'popd', 'title', 'ver', 'vol', 'path', 'start', 'call', 'color']);

// In ordine: si passa al probe successivo SOLO se il precedente non conferma. Ogni probe è
// { file, args }, e l'esistenza è l'exit code 0.
function existenceProbes({ shell, cmd }) {
  if (process.platform !== 'win32') {
    // `command -v` copre builtin, funzioni ed eseguibili nel PATH.
    return [{ file: '/bin/sh', args: ['-c', 'command -v "$1" >/dev/null 2>&1', '_', cmd] }];
  }
  if (shell === 'cmd') {
    // cmd.exe: i builtin sono già coperti a monte, `where` trova gli eseguibili nel PATH.
    return [{ file: 'where.exe', args: [cmd] }];
  }
  if (shell === 'bash') {
    return [{ file: 'wsl.exe', args: ['--', 'bash', '-c', 'command -v "$1" >/dev/null 2>&1', '_', cmd] }];
  }
  // `where.exe` per primo: regge gli shim .ps1/.cmd di npm in ~100ms, dove Get-Command deve
  // leggere lo script e può sforare il timeout, colorando di rosso un comando valido.
  return [
    { file: 'where.exe', args: [cmd] },
    {
      file: 'powershell.exe',
      // Il nome entra come env, che PowerShell tratta come dato: sulla riga `-Command` in 5.1
      // verrebbe ESEGUITO invece che passato in $args.
      args: ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command',
        'if (Get-Command -Name $env:FILO_WHICH_CMD -ErrorAction SilentlyContinue) { exit 0 } else { exit 1 }'],
      env: { FILO_WHICH_CMD: cmd },
    },
  ];
}

// Largo perché il danno vero è un falso negativo, un comando valido colorato di rosso. Le prove passano la loro
// attesa: con la macchina carica anche `where.exe` supera i dieci secondi (#1063).
const ATTESA_PROBE_MS = 10000;

// Un probe risponde 'si' (uscito 0), 'no' (uscito con un altro codice) o 'incerto': scaduto, non partito, ucciso
// da un segnale. Un incerto non è un «non esiste»: con la macchina carica colorava di rosso comandi validi (#1176).
function runProbe({ file, args, env: probeEnv }, cwd, attesaMs = ATTESA_PROBE_MS) {
  return new Promise((resolve) => {
    let done = false;
    let proc;
    const finish = (val) => { if (done) return; done = true; try { proc.kill(); } catch (_) {} resolve(val); };
    try {
      // L'env dei probe: vedi existenceProbes.
      const env = ambienteComandi({ ...process.env, ...(probeEnv || {}) });
      const programma = programmaIntero(file);
      if (!programma) { resolve('incerto'); return; }
      proc = spawn(programma, args, { cwd: cwd || undefined, env, windowsHide: true, stdio: 'ignore' });
    } catch (_) { resolve('incerto'); return; }
    const timer = setTimeout(() => finish('incerto'), attesaMs);
    proc.on('error', () => { clearTimeout(timer); finish('incerto'); });
    proc.on('exit', (code) => {
      clearTimeout(timer);
      finish(code === 0 ? 'si' : (typeof code === 'number' ? 'no' : 'incerto'));
    });
  });
}

// true se un probe conferma, false solo se TUTTI dicono no, null altrimenti: dopo un `where.exe` scaduto il «no» di
// Get-Command non basta, perché sbaglia proprio sugli shim npm che `where` avrebbe visto.
async function esitoDeiProbe(probes, cwd, attesaMs = ATTESA_PROBE_MS) {
  let incerto = false;
  for (const probe of probes) {
    const esito = await runProbe(probe, cwd, attesaMs);
    if (esito === 'si') return true;
    if (esito === 'incerto') incerto = true;
  }
  return incerto ? null : false;
}

// Su NTFS, exFAT e /mnt di WSL ogni documento ha il permesso d'esecuzione: un programma lo dicono i primi byte (`#!`,
// ELF, Mach-O, il PE che WSL lancia). Un file che non si lascia leggere resta quello che diceva il permesso.
const SEGNI_ESEGUIBILE = [[0x23, 0x21], [0x7f, 0x45, 0x4c, 0x46], [0xfe, 0xed, 0xfa, 0xce], [0xfe, 0xed, 0xfa, 0xcf],
  [0xce, 0xfa, 0xed, 0xfe], [0xcf, 0xfa, 0xed, 0xfe], [0xca, 0xfe, 0xba, 0xbe]].map((s) => Buffer.from(s));
const SEGNO_PE = Buffer.from('MZ');
function contenutoEseguibile(p, { pe = false } = {}) {
  let fd = null;
  try {
    fd = fs.openSync(p, 'r');
    const testa = Buffer.alloc(4);
    const letti = fs.readSync(fd, testa, 0, 4, 0);
    const segni = pe ? [...SEGNI_ESEGUIBILE, SEGNO_PE] : SEGNI_ESEGUIBILE;
    return segni.some((s) => letti >= s.length && testa.subarray(0, s.length).equals(s));
  } catch (_) {
    return true;
  } finally {
    if (fd != null) { try { fs.closeSync(fd); } catch (_) {} }
  }
}

// PATHEXT più gli script di PowerShell e gli installatori; in WSL il bit d'esecuzione non si vede da qui: decide il contenuto.
function programmaWindowsAlPercorso(p, shell) {
  const file = (f) => { try { return fs.statSync(f).isFile(); } catch (_) { return false; } };
  if (shell === 'bash') return file(p) && contenutoEseguibile(p, { pe: true });
  const est = new Set(String(process.env.PATHEXT || '.COM;.EXE;.BAT;.CMD;.VBS;.VBE;.JS;.JSE;.WSF;.WSH;.MSC')
    .toLowerCase().split(';').filter(Boolean).concat(['.ps1', '.msi']));
  if (est.has(path.extname(p).toLowerCase())) return file(p);
  return [...est].some((e) => file(p + e));
}

// #892.5 — dash (il /bin/sh di Debian e Ubuntu) risponde sì a `command -v` per qualunque percorso che c'è, documento o
// cartella: la regola la tiene Node, uguale per ogni shell POSIX. Il `~` lo espande la shell anche davanti a un programma.
function programmaPosixAlPercorso(cmd, cwd) {
  const p = /^~(?=\/|$)/.test(cmd) ? path.join(os.homedir(), cmd.slice(1)) : path.resolve(cwd || defaultCwd(), cmd);
  try {
    if (!fs.statSync(p).isFile()) return false;
    fs.accessSync(p, fs.constants.X_OK);
  } catch (_) { return false; }
  return contenutoEseguibile(p);
}

// true esiste, false non esiste di certo, null non si è potuto sapere (la dashboard lo lascia senza colore).
async function commandExists({ shell, cwd, command, attesaMs = ATTESA_PROBE_MS } = {}) {
  const cmd = String(command == null ? '' : command).trim();
  // Niente da controllare, o token che non è un nome di comando (newline/null): "non esiste".
  if (!cmd || /[\n\r\0]/.test(cmd)) return false;
  // Builtin cmd.exe: sì senza spawnare nulla.
  if (process.platform === 'win32' && shell === 'cmd' && CMD_BUILTINS.has(cmd.toLowerCase())) {
    return true;
  }
  // Un programma dato col percorso (anche fra virgolette, #968): `where.exe` rifiuta i percorsi e cmd resterebbe
  // rosso. Lì un documento esistente non è un programma (#892.1): conta solo un'estensione che si esegue, scritta o
  // sottintesa. Fuori da Windows decide il bit d'esecuzione (programmaPosixAlPercorso).
  if (process.platform === 'win32' && /[\\/]/.test(cmd)) return programmaWindowsAlPercorso(path.resolve(cwd || defaultCwd(), cmd), shell);
  if (process.platform !== 'win32' && cmd.includes('/')) return programmaPosixAlPercorso(cmd, cwd);
  return esitoDeiProbe(existenceProbes({ shell, cmd }), cwd, attesaMs);
}

// `existenceProbes` è esportata SOLO per il guard di regressione nei test
// ("firebase rosso"): l'ordine dei probe — `where.exe` prima di Get-Command —
// è ciò che tiene veloci gli shim npm, e un assert sul cronometro era rumore
// su una macchina carica.
module.exports = {
  createSession, defaultCwd, commandExists, existenceProbes,
  // per la guardia di #1176: un probe scaduto o non partito non diventa un «non esiste».
  esitoDeiProbe,
  // La cartella di lavoro, controllata in un posto solo (#551, quarto giro):
  // la usano il comando one-shot dell'assistente e il popup di conferma.
  cartellaViva, cartellaPerComando, usableCwd, unitaDiRete, cartellaDelDisco,
  // esportata per la guardia di regressione di #551: il comando che l'utente
  // digita non deve mai arrivare a PowerShell con byte fuori dall'ASCII.
  comandoPerPowerShell,
  // e a cmd non arrivano byte fuori dall'ASCII nemmeno lui (#1044).
  comandoPerCmd,
};
