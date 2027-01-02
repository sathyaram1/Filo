// Esecuzione di comandi shell (#146.6): shell dalle preferenze, timeout che uccide il
// processo, di stdout/stderr enormi restano inizio e fine perché la chat non esploda.
// La classificazione di sicurezza la fa prima il gate dei livelli, non questo file.

const { spawn, execFileSync } = require('node:child_process');

const { fermaAlbero } = require('./alberoProcessi');
const { raccogli } = require('./raccoltaUscita');
const Rimasti = require('./processiRimasti');

// I comandi che girano adesso: quando Filo esce si fermano con lui, o resterebbero senza un posto da cui fermarli.
const vivi = new Set();
const fermaDelTutto = (child, subito = false) => fermaAlbero(child, { segnale: 'SIGKILL', gruppo: true, subito });
function fermaTutti() { for (const child of vivi) fermaDelTutto(child, true); }

// Per gli script di Filo, che hanno una durata nota. Un comando chiesto dall'utente passa 0: nessuna scadenza.
const DEFAULT_TIMEOUT_MS = 60_000;
// Circa dodicimila righe per tubo: passa per la pagina, che la tiene in un riquadro solo. Evita che un comando
// impazzito riempia la memoria.
const MAX_OUTPUT_CHARS = 1_000_000;
// Oltre, un processo che non muore (bloccato dal sistema) si dichiara ancora vivo invece di far aspettare per sempre.
const ATTESA_MORTE_MS = 5000;
// La shell è uscita ma un programma avviato tiene aperti i tubi: l'esito non lo aspetta.
const ATTESA_TUBI_MS = 1000;
const FERMATO = 130;

// Le variabili segrete di Filo (chiave dei feedback, chiavi di fabbrica) non arrivano ai comandi: un `env` le
// stamperebbe davanti al modello (#1507). Restano quelle che i comandi di sistema leggono (FILO_SIS_*) e quelle dell'utente.
const VARIABILE_SEGRETA = /^FILO_(?!SIS_)\w*(?:KEY|SECRET|TOKEN|PASSWORD)/i;
function ambienteComandi(base = process.env) {
  const out = {};
  for (const [k, v] of Object.entries(base || {})) if (!VARIABILE_SEGRETA.test(k)) out[k] = v;
  return out;
}

// La cartella di lavoro fuori dalla ricerca dei programmi, per tutto l'albero dei processi (#2312): fuori da Windows
// non c'è già. È il caso di partenza; la rimette solo un comando che l'utente ha confermato (runCommand).
function ambienteDelModello(base) {
  const env = ambienteComandi(base || undefined);
  return process.platform === 'win32' ? require('./programmiCmd').senzaCartella(env) : env;
}

// Oltre questi sottomoduli la sonda non li guarda uno per uno: risponde 'ignoto', e il comando chiede.
const GIT_SOTTOMODULI_MAX = 200;

// Gli hook che git fa partire a una LETTURA, non a una scrittura: post-index-change lo lanciano git status e
// git diff a ogni rinfresco dell'indice. Gli hook di scrittura (pre-commit, pre-push…) non partono a una lettura,
// e sono comuni nei repository dell'utente: chiedere per loro sarebbe solo attrito (#2292).
const HOOK_DI_LETTURA = ['post-index-change'];
// I file che git prova per un hook: git per Windows, se manca il nome nudo, prova il nome con .exe.
function fileDiHook(dirHooks, nome) {
  const path = require('node:path');
  const p = path.join(dirHooks, nome);
  return process.platform === 'win32' ? [p, `${p}.exe`] : [p];
}
// 'si' se nella cartella degli hook c'è un programma d'avvio che una lettura farebbe partire. Su Windows git
// esegue l'hook se il file c'è; su POSIX serve il bit d'esecuzione.
function hookDiLetturaAttivo(dirHooks) {
  for (const nome of HOOK_DI_LETTURA) {
    for (const p of fileDiHook(dirHooks, nome)) {
      if (hookParte(p)) return true;
    }
  }
  return false;
}
function hookParte(p) {
  try {
    const st = require('node:fs').statSync(p);
    return st.isFile() && (process.platform === 'win32' || !!(st.mode & 0o111));
  } catch (_) { return false; }
}

// Come gitLanciaIn, per un comando che SCRIVE: git fa partire anche gli altri hook, e qui contano tutti (#3782). Lo
// chiede solo il costo di una scrittura in un progetto arrivato da fuori.
function gitLanciaScrivendoIn(dir) {
  const letto = gitLanciaIn(dir);
  if (letto) return letto;
  const programma = require('./programmaIntero').programmaIntero('git');
  if (!programma) return '';
  const path = require('node:path');
  let hooks = '';
  try {
    hooks = execFileSync(programma, ['rev-parse', '--git-path', 'hooks'], {
      cwd: dir, env: ambienteComandi(), encoding: 'utf8', timeout: 5000, windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'],
    }).replace(/\r?\n$/, '');
  } catch (e) {
    // 128: fuori da un repository, dove non c'è un hook da far partire.
    return e && e.status === 128 ? '' : 'ignoto';
  }
  let nomi = [];
  try { nomi = require('node:fs').readdirSync(path.resolve(dir, hooks)); } catch (e) { return e && e.code === 'ENOENT' ? '' : 'ignoto'; }
  // I nomi degli hook di git sono lettere e trattini: gli esempi (`.sample`) e un README non partono.
  return nomi.some((n) => /^[a-z0-9-]+(?:\.exe)?$/i.test(n) && hookParte(path.resolve(dir, hooks, n))) ? 'si' : '';
}

// Un esito '' resta buono finché nessuno dei file da cui dipende cambia: la sonda lancia git più volte per ogni
// sottomodulo, a processo fermo, e rifarla a ogni comando bloccava Filo per secondi nei repository grandi.
const GIT_RICORDATI_MAX = 500;
const gitRicordati = new Map();
// Di un `.git` conta solo che ci sia e quale sia: la sua data cambia a ogni lettura (il lucchetto dell'indice).
function firmaFile(p) {
  try {
    const s = require('node:fs').statSync(p);
    if (s.isDirectory() && require('node:path').basename(p) === '.git') return `d:${s.ino}`;
    return `${s.mtimeMs}:${s.size}:${s.mode}:${s.ino}`;
  } catch (_) { return '-'; }
}
function ricordoValido(dir) {
  const r = gitRicordati.get(dir);
  return !!r && r.firme.every(([p, f]) => firmaFile(p) === f);
}

// 'si' se il repository di `dir`, o un suo sottomodulo, ha impostazioni che avviano programmi (#2292), '' se no,
// 'ignoto' se git non risponde. Le impostazioni di un sottomodulo si guardano prima di lanciarci dentro altro.
function gitLanciaIn(dir, visti) {
  if (visti) return sondaGit(dir, visti);
  if (ricordoValido(dir)) return '';
  const nuovi = { n: 0, file: [] };
  const esito = sondaGit(dir, nuovi);
  gitRicordati.delete(dir);
  if (esito === '' && nuovi.dentro) {
    if (gitRicordati.size >= GIT_RICORDATI_MAX) gitRicordati.delete(gitRicordati.keys().next().value);
    gitRicordati.set(dir, { firme: nuovi.file.map((p) => [p, firmaFile(p)]) });
  }
  return esito;
}

function sondaGit(dir, visti) {
  const fs = require('node:fs');
  const path = require('node:path');
  // Una cartella che qui non c'è vuol dire che la shell entra altrove (`cd Downloads/*/`, gli spazi di cmd): non si sa.
  let cartella = false;
  try { cartella = fs.statSync(dir).isDirectory(); } catch (_) {}
  if (!cartella) return 'ignoto';
  // Senza git nel PATH non lo trova nemmeno la shell dei comandi.
  const programma = require('./programmaIntero').programmaIntero('git');
  if (!programma) return '';
  const git = (args, cwd) => execFileSync(programma, args, {
    cwd, env: ambienteComandi(), encoding: 'utf8', timeout: 5000, windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'],
    maxBuffer: 256 * 1024 * 1024,
  });
  let out = '';
  try {
    out = git(['config', '--list', '--show-scope', '--includes', '-z'], dir);
  } catch (e) {
    // Senza git installato il comando git non parte nemmeno: non c'è niente da avviare.
    return e && e.code === 'ENOENT' ? '' : 'ignoto';
  }
  const C = globalThis.SN_CMD_CLASSIFY;
  if (!C || typeof C.gitConfigLancia !== 'function') return 'ignoto';
  if (C.gitConfigLancia(out)) return 'si';
  // git status e git diff entrano in ogni sottomodulo presente con le sue impostazioni, anche senza .gitmodules.
  // Oltre alle impostazioni, git fa partire a una lettura anche un programma d'avvio (hook) che il repository
  // si porta dietro: lo cerca nella cartella degli hook EFFETTIVA (--git-path la sposta con core.hooksPath).
  let righe = [];
  try {
    righe = git(['rev-parse', '--show-toplevel', '--git-path', 'hooks', '--git-path', 'index', '--git-dir', '--git-common-dir'], dir)
      .split(/\r?\n/).map((r) => r.trim());
  } catch (e) {
    // 128: fuori da un repository o senza cartella di lavoro, dove nessuna lettura entra in un sottomodulo.
    return e && e.status === 128 ? '' : 'ignoto';
  }
  const [radice, hooksRel, indice, gitDir, comune] = righe;
  if (!radice) return '';
  const hooks = hooksRel ? path.resolve(dir, hooksRel) : '';
  if (hooks && hookDiLetturaAttivo(hooks)) return 'si';
  // Da cosa dipende l'esito: impostazioni, hook, indice, e ogni .git fra la cartella e la radice (uno nuovo la sposta).
  visti.dentro = true;
  for (let a = path.resolve(dir); ; a = path.dirname(a)) {
    visti.file.push(path.join(a, '.git'));
    if (a === path.resolve(radice) || path.dirname(a) === a) break;
  }
  for (const d of [gitDir, comune].filter(Boolean).map((x) => path.resolve(dir, x))) {
    visti.file.push(path.join(d, 'config'), path.join(d, 'config.worktree'));
  }
  if (hooks) visti.file.push(hooks, ...HOOK_DI_LETTURA.flatMap((n) => fileDiHook(hooks, n)));
  if (indice) visti.file.push(path.resolve(dir, indice));
  let voci = '';
  try { voci = git(['ls-files', '--stage', '-z'], radice); } catch (_) { return 'ignoto'; }
  for (const voce of voci.split('\u0000')) {
    if (!voce.startsWith('160000 ')) continue;
    const sotto = path.join(radice, voce.slice(voce.indexOf('\t') + 1));
    // Un sottomodulo popolato dopo (senza toccare l'indice di sopra) cambia l'esito: anche la sua assenza conta.
    visti.file.push(path.join(sotto, '.git'));
    if (!fs.existsSync(path.join(sotto, '.git'))) continue;
    visti.n += 1;
    if (visti.n > GIT_SOTTOMODULI_MAX) return 'ignoto';
    const r = gitLanciaIn(sotto, visti);
    if (r) return r;
  }
  return '';
}

// Shell di default per piattaforma quando la preferenza non è impostata.
//
// Fuori da Windows è la shell di SISTEMA, non bash: dev'essere lo stesso
// ripiego di resolveShell() qui sotto, che è quello su cui cade la sessione
// persistente della modalità terminale. Quando erano diversi, i comandi
// dell'assistente partivano da bash e il terminale da /bin/sh: due strade
// equivalenti che rispondevano con due shell diverse, e lo stesso comando
// poteva comportarsi in modo diverso a seconda di dove lo scrivevi.
function defaultShell() {
  return process.platform === 'win32' ? 'powershell' : 'sh';
}

// Fuori da Windows 'powershell'/'cmd' non esistono: si ricade su /bin/sh, o i comandi
// dell'assistente fallirebbero con ENOENT. 'bash' resta bash se preferito apposta.
function resolveShell(shell) {
  const s = String(shell || '').toLowerCase();
  if (process.platform === 'win32') {
    if (s === 'cmd') return 'cmd';
    if (s === 'bash') return 'bash';
    return 'powershell';
  }
  return s === 'bash' ? 'bash' : 'sh';
}

// cmd non si lancia con `/c`: lì gira solo la PRIMA riga della stringa, e il preludio UTF-8 prendeva il posto
// del comando, che risultava riuscito senza essere partito (#719). Va per righe sullo stdin, come il terminale.
function viaSessione(shell) {
  return resolveShell(shell) === 'cmd';
}

// (programma, argv) per lanciare la shell EFFETTIVA con un'unica stringa di
// comando. `shell` qui è già risolto da resolveShell().
function shellInvocation(shell, command) {
  switch (resolveShell(shell)) {
    case 'cmd':
      throw new Error('cmd non parte con /c: passa da eseguiInSessione');
    case 'bash':
      return { file: 'bash', args: ['-c', command] };
    case 'sh':
      return { file: '/bin/sh', args: ['-c', command] };
    case 'powershell':
    default:
      return { file: 'powershell.exe', args: ['-NoProfile', '-NonInteractive', '-Command', command] };
  }
}

// Con la cartella tracciata PowerShell legge da stdin, come la dashboard: con `-Command <testo>` un throw
// salterebbe la sonda, a meno di un try che però cambia gli errori (righePowerShell). Il resto va in argv.
// `preludio: false` solo per chi scrive già tutto in ASCII (gli script di comandiSistema.js): chcp costa un secondo.
function invocazione(shell, command, { trackCwd = false, mark = '', preludio = true } = {}) {
  if (trackCwd && resolveShell(shell) === 'powershell') {
    return {
      file: 'powershell.exe',
      args: ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command', '-'],
      stdin: PREPARA_STDIN_POWERSHELL + PRELUDI_CODIFICA.powershell + withCwdProbe(shell, command, mark),
    };
  }
  const testo = (preludio || trackCwd ? encodingPrelude(shell) : '') + (trackCwd ? withCwdProbe(shell, command, mark) : command);
  return { ...shellInvocation(shell, testo), stdin: null };
}

// ── La shell deve PARLARE UTF-8 ───────────────────────────────────────────────
//
// #551. Su Windows la console non scrive in UTF-8: scrive nella tabella OEM del
// sistema (cp850 dalle nostre parti). Lì dentro il trattino lungo «—» non
// esiste e diventa «-», e la «à» diventa un byte che in UTF-8 non vuol dire
// niente e arriva qui come «<27>». Noi leggiamo lo stdout come UTF-8 — ed è
// giusto così — quindi il modello vedeva nomi di file SBAGLIATI, li ricopiava
// nel comando dopo (o nel percorso da leggere), e ogni passo successivo
// falliva in modo onesto su un nome che non è mai esistito. Visto dal vivo:
// «SPECIFICHE SEO E METADATI — singolarita.txt» elencato come «… - singolarita»
// e poi non più ritrovato. Riguarda qualunque nome con accenti o segni
// tipografici, cioè moltissimi file di un utente italiano.
//
// La cura sta a monte: si chiede alla shell di scrivere in UTF-8 prima ancora
// che il comando dell'utente parta. Non è cosmetico e non è filtrabile a valle:
// una volta che «à» è diventata un byte invalido, l'informazione è persa.
//
// Il preludio è SEMPRE anteposto (non solo con la sonda della cartella): un
// comando senza sonda ha lo stesso identico problema.
// I preludi, per shell EFFETTIVA. Vivono qui e basta: la shell persistente
// della modalità terminale (shell.js) li prende da qui invece di tenerne una
// copia, così non possono divergere — e ognuno finisce già con l'a-capo,
// perché va anteposto sia a una riga di comando sia a uno stdin.
const PRELUDI_CODIFICA = {
  // 65001 = UTF-8. `>nul` perché `chcp` stampa una riga ("Tabella codici
  // attiva: 65001") che finirebbe in testa all'output del comando. Il percorso
  // intero perché un `chcp.bat` nella cartella di lavoro partirebbe lui (#2312.1).
  cmd: '%SystemRoot%\\System32\\chcp.com 65001>nul\r\n',
  // `chcp` PRIMA delle due righe .NET, e per due motivi distinti:
  //   • cambia la tabella della CONSOLE, quella che i programmi esterni usano
  //     sia per scrivere sia per LEGGERE. Senza, dire a PowerShell «i programmi
  //     esterni parlano UTF-8» (la riga dopo) è una bugia quando il programma
  //     scrive ancora in OEM;
  //   • è anche l'unica cura per il verso opposto: quello che l'utente digita
  //     nella casella di risposta a un programma in corso arriva a quel
  //     programma come byte grezzi, e con la tabella vecchia una parola
  //     accentata gli arrivava diversa (#551, terzo giro di verifica). Con
  //     `cmd` questo non succedeva perché lì `chcp` c'era già.
  // In try/catch e con l'uscita buttata via: se non c'è una console vera
  // attaccata `chcp` fallisce, e deve fallire in silenzio senza fermare niente.
  // Due codifiche, due lavori diversi, servono entrambe:
  //   [Console]::OutputEncoding → con cosa la console scrive su stdout (è
  //     questa che rovinava i nomi);
  //   $OutputEncoding           → con cosa PowerShell scrive quando passa
  //     testo in pipe a un programma esterno.
  // UTF8Encoding($false) = senza BOM: il BOM comparirebbe come «ï»¿» in testa
  // alla prima riga. Tutte e due in try/catch: il setter di [Console] può
  // rifiutare quando non c'è una console vera attaccata, e `New-Object` è
  // vietato dove PowerShell gira in modalità ristretta. In quei casi il
  // comando dell'utente deve girare lo stesso — con i nomi storpiati, come
  // prima — non morire sul preludio né sporcare stderr con un errore suo.
  powershell: 'try { chcp 65001 > $null } catch {}\n'
    + 'try { [Console]::OutputEncoding = New-Object System.Text.UTF8Encoding $false } catch {}\n'
    + 'try { $OutputEncoding = New-Object System.Text.UTF8Encoding $false } catch {}\n',
  // bash / sh: nessun preludio. Su Linux e macOS lo stdout è già UTF-8 e
  // forzare una locale che sulla macchina può non esistere farebbe solo danno.
  bash: '',
  sh: '',
};

function encodingPrelude(shell) {
  return PRELUDI_CODIFICA[resolveShell(shell)] || '';
}

// ── La riga di servizio non si fa scrivere da fuori ───────────────────────────
//
// Marcatore con cui un comando one-shot riporta l'exit code e la cwd
// RISULTANTE. Serve a far PERSISTERE la cwd tra i comandi dell'assistente: ogni
// comando parte da una shell nuova, quindi senza questo un `cd` non avrebbe
// effetto sul comando successivo. La cwd catturata viene ripassata come `cwd`
// al comando seguente (vedi handlers.js).
//
// #551, ottavo giro di verifica. Quella riga la scrive Filo, ma arriva
// MESCOLATA a quello che il comando ha stampato — e quello che un comando
// stampa lo scrive chi ha scritto il file letto, la pagina scaricata, la
// risposta del servizio. Finché il segno che la distingue era una costante
// scritta nel programma, uguale a ogni avvio e su ogni macchina, chiunque
// poteva scriversela: bastava che il file letto la contenesse e che l'uscita
// del comando fosse abbastanza lunga da far cadere quella vera. Da lì in poi
// Filo credeva di essere in una cartella scelta da un estraneo, ci faceva
// girare il comando dopo, e la annunciava nel popup di conferma come se fosse
// la sua; e un comando fallito risultava riuscito.
//
// Adesso il marcatore porta dentro un numero a caso, diverso a OGNI comando:
// è la stessa difesa che la shell persistente del terminale della dashboard ha
// da sempre (shell.js, `randSid`), e che infatti non ha mai avuto questo
// guasto. Il prefisso resta fisso perché le guardie che controllano che il
// marcatore non finisca sotto gli occhi dell'utente lo cercano per nome.
const CWD_MARK_PREFIX = '__FILO_ONESHOT_CWD_';

function nuovoMarcatore() {
  return CWD_MARK_PREFIX
    + Math.random().toString(36).slice(2, 10)
    + Date.now().toString(36).slice(-5);
}

// L'esito di un comando PowerShell (#718, scelta dell'owner): un programma esterno uscito con errore in un punto
// qualunque lo fa fallito col suo codice ($__filo_x), anche se dopo c'è un comando riuscito. Altrimenti decide il
// $? dell'ultimo ($__filo_ok): $LASTEXITCODE lo scrivono solo i programmi, un cmdlet fallito lo lascia a 0 (#714).
const ESITO_POWERSHELL = 'if ($__filo_x) { $__filo_x } elseif ($__filo_ok) { 0 } elseif ($LASTEXITCODE) { $LASTEXITCODE } '
  // $__filo_ok ancora $null = il comando è uscito prima della riga che lo scrive. A dire come basta il $? della riga
  // che lo ha eseguito ($__filo_riga): falso dopo un errore che ferma, vero dopo un return o un break, anche se prima
  // un errore era stato zittito o gestito (in $Error ci finiscono pure quelli, quindi da lì non si può dedurre).
  + 'elseif ($null -eq $__filo_ok) { if ($__filo_riga) { 0 } else { 1 } } '
  + 'elseif (-not ($Error.Count -and -not [object]::ReferenceEquals($Error[0], $__filo_e))) { 1 } '
  // Con lo stderr rediretto (2>&1, 2>$null) ogni riga di un programma riuscito diventa un errore e spegne $?:
  // se l'ultimo errore nuovo viene da lì, decide il codice del programma.
  + "elseif ($Error[0].FullyQualifiedErrorId -like 'NativeCommandError*') { 0 } else { 1 }";
// Da mettere prima del comando: l'errore più recente che c'era già, perché uno vecchio non decida l'esito.
const ERRORE_DI_PRIMA_POWERSHELL = '$__filo_e=if ($Error.Count) { $Error[0] } else { $null }';

// PSReadLine su una pipe non può leggere e lascia un errore in $Error a ogni riga, che falserebbe l'esito.
const PREPARA_STDIN_POWERSHELL = 'Remove-Module PSReadLine -ErrorAction Ignore\n';

// Il testo come espressione PowerShell di sole stringhe fra apici e [char]: sul filo solo ASCII (lo stdin lo
// decodifica nella tabella OEM, #551), su una riga sola, e senza chiamate a metodi, vietate in modalità ristretta.
function testoPowerShell(testo) {
  const s = String(testo);
  const pezzi = [];
  let tratto = '';
  for (let i = 0; i < s.length; i++) {
    const n = s.charCodeAt(i);
    if (n >= 0x20 && n < 0x7f) { tratto += n === 0x27 ? "''" : s[i]; continue; }
    if (tratto) pezzi.push(`'${tratto}'`);
    tratto = '';
    pezzi.push(`[char]${n}`);
  }
  if (tratto || !pezzi.length) pezzi.push(`'${tratto}'`);
  return `(-join @(${pezzi.join(',')}))`;
}

// Dopo ogni istruzione di primo livello: il primo codice d'errore di un programma resta in $__filo_x, perché quello
// riuscito dopo lo azzera. Poi $? torna com'era (Write-Error ignorato lo spegne senza lasciare traccia).
const SONDA_ISTRUZIONE_POWERSHELL = '$__filo_p=$?;if($global:LASTEXITCODE -and -not $__filo_x)'
  + '{$__filo_x=$global:LASTEXITCODE};if(-not $__filo_p){Write-Error -Message x -ErrorAction Ignore}';

// Le sonde entrano nell'albero del comando, non nel testo: così un errore mostra la riga e il testo che l'utente ha
// scritto. Il costruttore a cinque argomenti (using, param, istruzioni) c'è anche nella 5.1, e con la lista degli using
// tipizzata non ha gemelli con cui confondere $null (#718.1). Gli using si ricostruiscono a mano: il loro Copy() riusa
// il nome, già figlio dell'originale, e lancia «AstIsReused». Con begin, process o dynamicparam la sonda va in fondo.
const AST_POWERSHELL = 'Management.Automation.Language';
function bloccoConSonde(conCoda, coda) {
  const istruzioni = (testo) => `[${AST_POWERSHELL}.Parser]::ParseInput('${testo}', [ref]$null, [ref]$null).EndBlock.Statements`;
  const copia = (da, verso) => `foreach ($__filo_z in @(${da})) { if ($__filo_z) { ${verso}.Add($__filo_z.Copy()) } }; `;
  return '$__filo_b=$null; if ($__filo_a -and $__filo_a.EndBlock -and -not ($__filo_a.BeginBlock '
    + '-or $__filo_a.ProcessBlock -or $__filo_a.DynamicParamBlock)) { try { '
    + `$__filo_q=@(${istruzioni(SONDA_ISTRUZIONE_POWERSHELL)}); `
    + `$__filo_l=[Collections.Generic.List[${AST_POWERSHELL}.StatementAst]]::new(); `
    + 'foreach ($__filo_s in $__filo_a.EndBlock.Statements) { $__filo_l.Add($__filo_s.Copy()); '
    + 'foreach ($__filo_z in $__filo_q) { $__filo_l.Add($__filo_z.Copy()) } }; '
    + (coda ? copia(istruzioni(coda), '$__filo_l') : '')
    + `$__filo_r=[Collections.Generic.List[${AST_POWERSHELL}.TrapStatementAst]]::new(); `
    + copia('$__filo_a.EndBlock.Traps', '$__filo_r')
    + `$__filo_u=[Collections.Generic.List[${AST_POWERSHELL}.UsingStatementAst]]::new(); `
    + 'foreach ($__filo_z in @($__filo_a.UsingStatements)) { if ($__filo_z.Alias) { throw "alias" }; '
    + `$__filo_u.Add($(if ($__filo_z.ModuleSpecification) { [${AST_POWERSHELL}.UsingStatementAst]::new($__filo_z.Extent, `
    + '$__filo_z.ModuleSpecification.Copy()) } else { '
    + `[${AST_POWERSHELL}.UsingStatementAst]::new($__filo_z.Extent, $__filo_z.UsingStatementKind, $__filo_z.Name.Copy()) })) }; `
    + '$__filo_pb=$null; if ($__filo_a.ParamBlock) { $__filo_pb=$__filo_a.ParamBlock.Copy() }; '
    + `$__filo_b=[${AST_POWERSHELL}.ScriptBlockAst]::new($__filo_a.Extent, $__filo_u, $__filo_pb, `
    + `[${AST_POWERSHELL}.StatementBlockAst]::new($__filo_a.EndBlock.Extent, $__filo_l, $__filo_r), $false).GetScriptBlock() `
    + '} catch { $__filo_b=$null } }; '
    + `if (-not $__filo_b) { $__filo_b=[ScriptBlock]::Create($__filo_t + [char]10 + '${SONDA_ISTRUZIONE_POWERSHELL}'${conCoda}) }; `;
}

// Si esegue con `. scriptblock`, nello scope di chi chiama: con Invoke-Expression gli errori che fermano (e quelli
// di sintassi) mostravano questa riga invece del comando. La sintassi si controlla prima, sul solo testo; `coda`
// gira dopo ma resta fuori. In modalità ristretta (PC aziendali bloccati) quei metodi sono vietati: resta
// Invoke-Expression, l'unica strada che lì il comando lo esegue, senza le sonde (#718): lì decide l'ultimo comando.
function invocaCodificato(testo, coda = '') {
  const conCoda = coda ? ` + [char]10 + '${coda}'` : '';
  return `$__filo_t=${testoPowerShell(testo)}; $__filo_pe=$null; `
    + `if ($ExecutionContext.SessionState.LanguageMode -ne 'FullLanguage') { Invoke-Expression ($__filo_t${conCoda}) } else { `
    + 'try { $__filo_a=[Management.Automation.Language.Parser]::ParseInput($__filo_t, [ref]$null, [ref]$__filo_pe) } catch { $__filo_a=$null }; '
    + 'if ($__filo_pe) { [Console]::Error.WriteLine((New-Object Management.Automation.ParseException (,$__filo_pe)).Message); $__filo_ok=$false } '
    + `else { ${bloccoConSonde(conCoda, coda)}. $__filo_b } }`;
}

const SEGNA_ESITO = '$__filo_ok=$?';

// Le righe che una PowerShell letta da stdin esegue per un comando, chiuse da `<segno>:<esito>:<cartella>`; le
// usano dashboard e assistente. Niente try attorno al comando: dentro un try un comando sconosciuto ferma tutto il
// resto (#722). La riga del segno è una pipeline a parte: gira anche dopo un throw, non dopo un `exit`.
function righePowerShell(command, segno, codifica = invocaCodificato) {
  return `$global:LASTEXITCODE=0\n$__filo_x=0\n$__filo_ok=$null\n${ERRORE_DI_PRIMA_POWERSHELL}\n`
    + `${codifica(command, SEGNA_ESITO)}\n$__filo_riga=$?\n`
    + `"${segno}:$(${ESITO_POWERSHELL}):$((Get-Location).Path)"\n`;
}

// Appende al comando una "sonda" che stampa <marcatore>:<exitcode>:<cwd>. La
// sonda gira SEMPRE (anche se il comando fallisce) e cattura l'exit code reale
// del comando, non quello della sonda. Specifica per shell.
function withCwdProbe(shell, command, mark = nuovoMarcatore()) {
  const sh = resolveShell(shell);
  if (sh === 'powershell') {
    // Si legge da stdin (vedi invocazione). Il comando codificato è UNA pipeline: un throw o un
    // -ErrorAction Stop fermano il resto del comando come in uno script, non solo la riga in cui stanno.
    return righePowerShell(command, mark);
  }
  // bash / sh (incluse le routine cloud Linux): cattura $? subito dopo il
  // comando, poi stampa il marcatore (sempre eseguito, su riga propria).
  return `${command}\n__filo_c=$?\nprintf '%s:%s:%s\\n' '${mark}' "$__filo_c" "$PWD"`;
}

// Estrae dal grezzo stdout il marcatore (se presente), ritornando l'output
// ripulito + { code, cwd } dal marcatore. Va chiamato PRIMA del troncamento,
// così non si perde il marcatore in coda quando l'output è enorme.
function extractCwdMark(rawStdout, mark) {
  const i = rawStdout.lastIndexOf(mark + ':');
  if (i === -1) return { stdout: rawStdout, trovato: false, code: null, cwd: undefined };
  const m = rawStdout.slice(i + mark.length + 1).match(/^(-?\d*):([^\r\n]*)/);
  let cut = i;
  if (rawStdout[cut - 1] === '\n') cut--;
  if (rawStdout[cut - 1] === '\r') cut--;
  return {
    stdout: rawStdout.slice(0, cut),
    trovato: !!m,
    // Un esito illeggibile non diventa un successo: resta quello del processo.
    code: m && m[1] !== '' ? (parseInt(m[1], 10) || 0) : null,
    cwd: m ? (require('./shell').cartellaDelDisco(m[2].trim()) || undefined) : undefined,
  };
}

// Non rigetta mai: gli errori di spawn finiscono in stderr/code, così il chiamante ha sempre un
// esito da mostrare. `tettoUscita`: chi legge l'uscita col codice (un elenco intero) non ha il tetto del modello.
// `confermato`: l'utente ha detto sì a questo comando, e i suoi script trovano i compagni nella cartella (#2312.1). Chi
// parte da solo no: il `tsc.cmd` del PATH chiama `node`, e prenderebbe quello di un archivio estratto.
// `timeoutMs: 0` = finché serve. `segnale` (AbortSignal) ferma il comando e ciò che ha avviato. `suUscita` riceve i pezzi.
function runCommand(command, { shell, cwd, timeoutMs = DEFAULT_TIMEOUT_MS, env: chiesto, trackCwd = false, tettoUscita = MAX_OUTPUT_CHARS, preludio = true, confermato = false, segnale = null, suUscita = null } = {}) {
  const cmd = String(command || '').trim();
  const env = confermato === true ? ambienteComandi(chiesto || undefined) : ambienteDelModello(chiesto);
  const startedAt = Date.now();
  const usedShell = shell || defaultShell();
  return new Promise((resolve) => {
    if (!cmd) {
      resolve({ command: cmd, stdout: '', stderr: 'Comando vuoto.', code: 1, signal: null, cwd: cwd || undefined, truncated: false, timedOut: false, durationMs: 0 });
      return;
    }
    if (segnale && segnale.aborted) {
      resolve({ command: cmd, stdout: '', stderr: '', code: FERMATO, signal: null, cwd: cwd || undefined, truncated: false, timedOut: false, fermato: true, durationMs: 0 });
      return;
    }
    // La cartella può non esistere più: rinominata, cancellata, su una
    // chiavetta staccata (#551, quarto giro). Lì dentro non fallisce il
    // comando, fallisce la shell prima di leggerlo, e la cartella appuntata
    // resta quella morta: ogni comando dopo cade allo stesso modo, compreso
    // quello per andarsene. Si ripiega sulla home e lo si DICE, perché il
    // modello possa riferirlo invece di raccontare che manca PowerShell.
    // Il controllo vive in shell.js, accanto a quello che la shell persistente
    // del terminale usa da sempre: una copia qui divergerebbe.
    let cartella = cwd || undefined;
    let cartellaPersa = false;
    if (cwd) {
      try {
        const scelta = require('./shell').cartellaPerComando(cwd);
        cartella = scelta.cwd;
        cartellaPersa = scelta.persa;
      } catch (_) {}
    }
    if (viaSessione(usedShell)) {
      // cmd cerca un programma prima nella cartella di lavoro: dopo un `cd` in un archivio estratto, il `whoami` del
      // modello avvierebbe quello dell'archivio (#2312), anche confermato. PowerShell la cartella non la guarda.
      const parte = confermato === true ? require('./programmiCmd').perCmd(cmd, env) : { comando: cmd, env };
      eseguiInSessione(parte.comando, { shell: usedShell, cwd: cartella, env: parte.env, timeoutMs, trackCwd, tettoUscita, segnale, suUscita }).then((r) => resolve({
        command: cmd, ...r, cwdPersa: cartellaPersa || undefined, durationMs: Date.now() - startedAt,
      }));
      return;
    }
    // Con trackCwd appendiamo la sonda che riporta exit code + cwd risultante,
    // così un `cd` persiste tra i comandi dell'assistente. Davanti a tutto il
    // preludio che mette la shell in UTF-8 (#551), altrimenti i nomi con
    // accenti e trattini lunghi tornano storpiati.
    const mark = trackCwd ? nuovoMarcatore() : '';
    const { file, args, stdin } = invocazione(usedShell, cmd, { trackCwd, mark, preludio });
    const stdout = raccogli(tettoUscita);
    const stderr = raccogli(MAX_OUTPUT_CHARS);
    let child;
    try {
      const programma = require('./programmaIntero').programmaIntero(file);
      if (!programma) throw new Error(`${file} non è nel PATH`);
      child = spawn(programma, args, {
        cwd: cartella,
        env,
        windowsHide: true,
        shell: false,
        ...Rimasti.PROPRIO_GRUPPO,
      });
      Rimasti.segui(child);
    } catch (e) {
      resolve({ command: cmd, stdout: '', stderr: `Impossibile avviare la shell: ${e && e.message ? e.message : e}`, code: 127, signal: null, truncated: false, timedOut: false, durationMs: Date.now() - startedAt });
      return;
    }
    vivi.add(child);
    if (child.stdin) {
      // Se la shell muore prima di leggere, la scrittura fallisce: l'esito lo racconta già 'close'.
      child.stdin.on('error', () => {});
      // Chiuso sempre: un comando che chiede qualcosa riceve «nessuna risposta» e finisce, invece di restare appeso.
      child.stdin.end(stdin == null ? undefined : stdin);
    }
    let finito = false;
    const guardia = sorveglia({ timeoutMs, segnale, uccidi: () => fermaDelTutto(child), perso: () => chiudi(null, null, true) });

    // L'output NON arriva in un pezzo solo: arriva man mano, e ogni pezzo
    // finisce dove capita. Una «à» occupa due byte, un'emoji quattro: se la
    // lettura cade in mezzo e si trasforma in testo un pezzo per volta, quei
    // byte non vogliono dire niente né di qua né di là e diventano rombi. Il
    // nome torna storpiato come prima del preludio UTF-8, su Windows come su
    // Linux, perché qui la shell non c'entra: c'entra dove cade la lettura
    // (#551, secondo giro di verifica). `setEncoding` mette davanti allo
    // stream il decodificatore che tiene da parte i byte di un carattere
    // ancora incompleto e li riattacca al pezzo dopo. È lo stesso che fa la
    // shell persistente del terminale della dashboard, che infatti non ha mai
    // avuto questo guasto: le due strade adesso leggono allo stesso modo.
    if (child.stdout) child.stdout.setEncoding('utf8');
    if (child.stderr) child.stderr.setEncoding('utf8');
    const ascolta = (tubo, dove, quale) => {
      if (tubo) tubo.on('data', (c) => { if (finito) return; dove.aggiungi(c); if (suUscita) suUscita(c, quale); });
    };
    ascolta(child.stdout, stdout, 'stdout');
    ascolta(child.stderr, stderr, 'stderr');

    child.on('error', (e) => stderr.aggiungi(`\n${e && e.message ? e.message : String(e)}`));
    child.on('exit', (code, signal) => setTimeout(() => chiudi(code, signal), ATTESA_TUBI_MS).unref());
    child.on('close', (code, signal) => chiudi(code, signal));
    function chiudi(code, signal, ancoraVivo = false) {
      if (finito) return;
      finito = true;
      if (!ancoraVivo) vivi.delete(child);
      guardia.basta();
      const timedOut = guardia.motivo === 'tempo';
      const fermato = guardia.motivo === 'fermato';
      let realCode = typeof code === 'number' ? code : (timedOut ? 124 : 1);
      let resultCwd = trackCwd ? (cartella || undefined) : undefined;
      let togli = 0;
      if (trackCwd) {
        // La sonda è l'ULTIMO comando eseguito: l'exit code del processo è il
        // suo (0), non quello del comando. Cartella ed esito si leggono solo in
        // fondo: un'altra riga uguale dentro l'uscita non deve vincere (#551).
        // Il marcatore più un percorso lungo stanno in poche centinaia di caratteri.
        const inFondo = stdout.ultimi(8192);
        const letto = extractCwdMark(inFondo, mark);
        togli = inFondo.length - letto.stdout.length;
        if (letto.code !== null) realCode = letto.code;
        if (letto.cwd) resultCwd = letto.cwd;
      }
      if (fermato) realCode = FERMATO;
      const out = stdout.testo(togli);
      const err = stderr.testo();
      resolve({
        command: cmd,
        stdout: out.text,
        stderr: err.text,
        code: realCode,
        signal: signal || null,
        cwd: resultCwd,
        // La cartella chiesta non c'era più e il comando è girato nella home.
        // Chi formatta l'esito per il modello lo riporta, così l'utente sente
        // la causa vera invece di un guasto inventato (#551, quarto giro).
        cwdPersa: cartellaPersa || undefined,
        truncated: out.truncated || err.truncated,
        timedOut,
        ...(fermato ? { fermato: true } : {}),
        ...(ancoraVivo ? { ancoraVivo: true } : {}),
        durationMs: Date.now() - startedAt,
      });
    }
  });
}

// Il tempo e lo stop di un comando: chi arriva prima lo uccide e resta il motivo. `perso`: non è morto nemmeno così.
function sorveglia({ timeoutMs, segnale, uccidi, perso }) {
  let motivo = '';
  let attesa = null;
  const ferma = (perche) => {
    if (motivo) return;
    motivo = perche;
    uccidi();
    attesa = setTimeout(perso, ATTESA_MORTE_MS);
  };
  const suStop = () => ferma('fermato');
  const timer = timeoutMs > 0 ? setTimeout(() => ferma('tempo'), Math.max(1000, timeoutMs)) : null;
  if (segnale) segnale.addEventListener('abort', suStop, { once: true });
  return {
    get motivo() { return motivo; },
    basta() {
      clearTimeout(timer);
      clearTimeout(attesa);
      if (segnale) segnale.removeEventListener('abort', suStop);
    },
  };
}

// Un comando nella sessione del terminale (shell.js), che porta già preludio UTF-8, marcatore a caso, esito e
// cartella: stessa forma di runCommand. Dopo il marcatore la shell esce chiudendo lo stdin, senza uccidere
// l'albero: un `start notepad` deve sopravvivere al comando che l'ha aperto.
function eseguiInSessione(cmd, { shell, cwd, env, timeoutMs = DEFAULT_TIMEOUT_MS, trackCwd = false, tettoUscita = MAX_OUTPUT_CHARS, segnale = null, suUscita = null } = {}) {
  return new Promise((resolve) => {
    const stdout = raccogli(tettoUscita);
    const stderr = raccogli(MAX_OUTPUT_CHARS);
    let finito = false;
    let guardia = null;
    const fine = (code, cwdFinale, ancoraVivo = false) => {
      if (finito) return;
      finito = true;
      if (guardia) guardia.basta();
      const motivo = guardia ? guardia.motivo : '';
      const out = stdout.testo();
      const err = stderr.testo();
      resolve({
        stdout: out.text,
        stderr: err.text,
        code: { tempo: 124, fermato: FERMATO }[motivo] || code,
        signal: null,
        cwd: trackCwd ? (cwdFinale || cwd || undefined) : undefined,
        truncated: out.truncated || err.truncated,
        timedOut: motivo === 'tempo',
        ...(motivo === 'fermato' ? { fermato: true } : {}),
        ...(ancoraVivo ? { ancoraVivo: true } : {}),
      });
    };
    const arriva = (dove, testo, quale) => {
      if (finito) return;
      dove.aggiungi(testo);
      if (suUscita) suUscita(testo, quale);
    };
    const aggiungiErr = (testo) => arriva(stderr, String(testo).replace(/\r\n/g, '\n'), 'stderr');
    let sessione;
    try {
      sessione = require('./shell').createSession({ shell, cwd, env, autoRun: false });
    } catch (e) {
      aggiungiErr(`Impossibile avviare la shell: ${e && e.message ? e.message : e}`);
      fine(127);
      return;
    }
    // Lo stderr si legge dal processo e non dalla sessione: quella lo gira solo fino al marcatore, e un messaggio
    // d'errore che arriva un attimo dopo (due tubi, nessun ordine fra loro) andava perso.
    const proc = sessione.proc;
    if (proc && proc.stderr) proc.stderr.on('data', aggiungiErr);
    if (proc) { vivi.add(proc); proc.once('exit', () => vivi.delete(proc)); }
    guardia = sorveglia({ timeoutMs, segnale, uccidi: () => { try { sessione.kill(); } catch (_) {} }, perso: () => fine(1, undefined, true) });
    sessione.exec(cmd, {
      // Con cmd il comando e il suo segno sono già nel tubo: chiuderlo adesso fa finire un `pause` o un `set /p` invece
      // di lasciarli appesi. Una shell POSIX invece deve ancora ricevere il segno che chiude il comando.
      onStart: () => { if (viaSessione(shell)) sessione.chiudi(); },
      onData: ({ chunk, stream }) => { if (stream !== 'stderr') arriva(stdout, chunk, 'stdout'); },
      onExit: ({ code, cwd: dove, chiusa, uscita }) => {
        // Chiusa senza marcatore (un `exit 3`): dove sia finita non si sa, l'esito lo dà il processo.
        if (chiusa) { fine(typeof uscita === 'number' ? uscita : 1); return; }
        try { sessione.chiudi(); } catch (_) {}
        // Si aspetta la chiusura per gli ultimi byte di stderr; un programma avviato che tiene aperti i tubi
        // non deve però tenere fermo l'esito.
        if (!proc || sessione.dead) { fine(code, dove); return; }
        const attesa = setTimeout(() => fine(code, dove), ATTESA_TUBI_MS);
        proc.once('close', () => { clearTimeout(attesa); fine(code, dove); });
      },
      onError: ({ message }) => {
        aggiungiErr(`Impossibile avviare la shell: ${message}`);
        fine(127);
      },
    });
  });
}

module.exports = {
  runCommand, fermaTutti, shellInvocation, resolveShell, defaultShell, MAX_OUTPUT_CHARS, DEFAULT_TIMEOUT_MS, ambienteComandi, ambienteDelModello,
  gitLanciaIn,
  gitLanciaScrivendoIn,
  // esportati per gli unit test (il preludio UTF-8 e la sonda sono la parte
  // che si può verificare senza avviare una shell su ogni piattaforma).
  encodingPrelude, withCwdProbe, invocazione, PRELUDI_CODIFICA,
  // le righe PowerShell da stdin: le usa anche il terminale della dashboard (shell.js), così non divergono.
  righePowerShell, invocaCodificato, PREPARA_STDIN_POWERSHELL,
  // la strada di cmd (#719): su Linux la sessione gira con sh, e la si prova da lì.
  viaSessione, eseguiInSessione,
  // il marcatore della sonda: il prefisso è fisso, il resto è a caso a ogni
  // comando, ed è quello che impedisce all'uscita di scriverselo (#551, ottavo
  // giro di verifica).
  CWD_MARK_PREFIX, nuovoMarcatore, extractCwdMark,
};
