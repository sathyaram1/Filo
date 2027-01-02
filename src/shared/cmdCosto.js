// Parte di cmdClassify.js (#1313): il costo 0–4 di ogni pezzo di un comando, accanto al livello che resta per perimetro e uscita.
// Non pubblica niente per conto suo: si registra su SN_CMD_PARTI, e costoDettaglio in cmdClassify.js lo compone.
// La mappa è la decisione dell'owner del 30/09 (#538): prove in tests/unit/terminaleCosti.test.mjs.
(function (global) {
  'use strict';
  const P = global.SN_CMD_PARTI;
  const { dove, dentroCasa, nomeNorm, argomenti, programOf, dequote, assolutoDi, MOTIVI, ESEGUONO, peggiore, costoDi } = P;

  const M = Object.freeze({
    filo: 'copia sul computer il codice di Filo',
    scarica: 'scarica un file da internet',
    scaricaOpzioni: 'scarica un file con delle opzioni che possono avviare programmi, mandare dati o scrivere altri file',
    clona: 'copia sul computer un progetto da internet, senza lanciarlo',
    noto: 'installa un pacchetto molto usato del suo catalogo, che può lanciare i suoi programmi di installazione',
    ignoto: 'installa un pacchetto che non è fra i più usati del suo catalogo: controlla che sia quello giusto',
    progetto: 'installa le dipendenze del progetto, che possono lanciare i loro programmi',
    opzioni: 'installa con delle opzioni che possono scegliere cosa parte durante l\'installazione',
    fiducia: 'lancia per la prima volta il codice di un autore a cui non hai ancora dato fiducia',
    fidato: 'lancia il codice di un autore a cui hai dato fiducia',
    admin: 'chiede i permessi di amministratore',
    storia: 'riscrive la storia di git: i salvataggi tolti, qui o sul server, possono non tornare',
    pubblica: 'pubblica i tuoi salvataggi di git su un altro computer',
    ingresso: 'scrive dove si decide chi entra nel computer o cosa parte all\'avvio: chiavi, avvio automatico, profili della shell',
    metaIgnota: 'scrive in un posto che non si sa prima di lanciarlo: può essere fra le chiavi, nell\'avvio automatico o nei profili della shell',
    delicato: 'legge una cartella delicata: chiavi, password o profili del browser',
    spedisce: 'spedisce un file a un altro computer',
    spedisceDelicato: 'spedisce un file delicato o che contiene un segreto',
    sovrascriveIgnoto: 'può sostituire dei file che ci sono già, e quelli di prima non tornano',
    cestino: 'sostituisce un file che c\'è già: prima lo sposto nel cestino del sistema',
    senzaAutore: 'lancia un programma di cui non riesco a leggere la provenienza: te lo chiedo ogni volta',
    nelCestino: 'sposta dei file nel cestino del sistema, da dove si rimettono al loro posto',
    perdeModifiche: 'butta via per sempre delle modifiche o dei salvataggi di git che non hai salvato altrove',
    registro: 'cambia da dove arrivano i pacchetti: quelli installati dopo vengono da quell\'indirizzo',
  });
  const SCARICANO = new Set([M.scarica, M.scaricaOpzioni]);
  const simile = (k) => `installa un pacchetto dal nome simile a «${k}», molto più usato: controlla di averlo scritto giusto`;

  const metti = (det, costo, motivo) => ({ ...det, costo, motivoCosto: motivo, noto: undefined, ignoto: undefined });
  const almeno = (det, costo, motivo) => (costoDi(det) >= costo ? det : metti(det, costo, motivo));

  // ── posti delicati e porte d'ingresso, dalla cartella personale o dalla radice ─────────────────────────────
  // Le cartelle dei profili di PowerShell, dentro Documenti: quella col nome di serie e quella vera (profiloPs).
  const PROFILI_PS = ['powershell', 'windowspowershell'];
  const INGRESSO_IN_CASA = [
    ['.ssh'], ['.bashrc'], ['.bash_profile'], ['.bash_login'], ['.bash_logout'], ['.profile'], ['.zshrc'], ['.zprofile'],
    ['.zshenv'], ['.zlogin'], ['.zlogout'], ['.bash_aliases'], ['.xprofile'], ['.xinitrc'], ['.xsession'], ['.xsessionrc'], ['.local', 'share', 'systemd', 'user'], ['.pam_environment'], ['.config', 'fish'],
    ['.config', 'autostart'], ['.config', 'autostart-scripts'], ['.config', 'plasma-workspace', 'env'], ['.config', 'plasma-workspace', 'shutdown'],
    ['.config', 'systemd', 'user'], ['.config', 'environment.d'], ['library', 'launchagents'],
    ...PROFILI_PS.map((p) => ['documents', p]),
    ['appdata', 'roaming', 'microsoft', 'windows', 'start menu', 'programs', 'startup'],
  ];
  // Le cartelle personali dei programmi: chi ci scrive sceglie cosa parte al prossimo comando con quel nome.
  const PROGRAMMI_IN_CASA = [['.local', 'bin'], ['bin']];
  const PROFILO_PS = /^(?:microsoft\.[\w.]+_)?profile\.ps1$/;
  const INGRESSO_DI_SISTEMA = [
    ['etc', 'profile'], ['etc', 'profile.d'], ['etc', 'ssh'], ['etc', 'sudoers'], ['etc', 'sudoers.d'], ['etc', 'crontab'],
    ['etc', 'cron.d'], ['etc', 'cron.hourly'], ['etc', 'cron.daily'], ['etc', 'cron.weekly'], ['etc', 'cron.monthly'],
    ['etc', 'cron.yearly'], ['etc', 'anacrontab'], ['var', 'spool', 'cron'], ['var', 'cron'], ['var', 'at'], ['usr', 'lib', 'cron'],
    ['etc', 'systemd'], ['etc', 'init.d'], ['etc', 'xdg', 'autostart'], ['etc', 'bash.bashrc'],
    ['etc', 'zshrc'], ['etc', 'environment'], ['library', 'launchagents'], ['library', 'launchdaemons'],
    ['library', 'startupitems'], ['programdata', 'microsoft', 'windows', 'start menu', 'programs', 'startup'],
    // Sul Mac /etc e /var sono collegamenti a /private/etc e /private/var.
  ].flatMap((p) => (p[0] === 'etc' || p[0] === 'var' ? [p, ['private', ...p]] : [p]));
  const DELICATI_IN_CASA = [
    ['.ssh'], ['.gnupg'], ['.aws'], ['.azure'], ['.kube'], ['.docker'], ['.password-store'], ['.mozilla'],
    ['.config', 'google-chrome'], ['.config', 'chromium'], ['.config', 'bravesoftware'], ['.config', 'microsoft-edge'],
    ['.config', 'gh'], ['.config', 'gcloud'], ['library', 'keychains'], ['library', 'cookies'],
    ['library', 'application support', 'google', 'chrome'], ['library', 'application support', 'firefox'],
    ['library', 'application support', 'microsoft edge'], ['appdata', 'local', 'google', 'chrome', 'user data'],
    ['appdata', 'roaming', 'mozilla'], ['appdata', 'local', 'microsoft', 'edge', 'user data'],
    ['appdata', 'roaming', 'microsoft', 'credentials'], ['appdata', 'local', 'microsoft', 'credentials'],
    ['appdata', 'roaming', 'microsoft', 'protect'],
  ];
  const NOME_DELICATO = /^(?:\.env(?:\..+)?|id_(?:rsa|dsa|ecdsa|ed25519)|.+\.(?:pem|key|p12|pfx|kdbx|keychain-db)|credentials(?:\.json)?|\.htpasswd|\.netrc|_netrc|\.pgpass|\.git-credentials|\.npmrc|\.pypirc|key[34]\.db|logins\.json)$/;
  // Un ciclo e non `every`: si chiede un centinaio di volte per ogni percorso nominato.
  const inizia = (segs, pre) => { for (let i = 0; i < pre.length; i++) if (segs[i] !== pre[i]) return false; return true; };

  // I profili di PowerShell stanno nella cartella Documenti vera, che il sistema può tenere altrove (OneDrive, un nome
  // tradotto): la dice il main. Il file si riconosce anche dal nome, ovunque stia.
  function profiloPs(r, segs, c) {
    if (PROFILO_PS.test(segs[segs.length - 1] || '')) return true;
    const doc = c.documenti;
    if (!doc || doc.radice !== r.radice) return false;
    const base = doc.segs.map(nomeNorm);
    return inizia(segs, base) && PROFILI_PS.includes(segs[base.length]);
  }

  // Il posto di un percorso: { assoluto, ingresso, delicato, programmi }, null se non si sa dove porta.
  function posto(testo, c) {
    const t = String(testo || '').replace(/^@/, '').replace(/^[^=\s]*=@?/, (m) => (/^[\w.-]+=@?$/.test(m) ? '' : m));
    // Il profilo di PowerShell parte a ogni apertura della shell: dove stia lo sa solo PowerShell, che cosa sia sì.
    if (/^["']?\$profile(?:\.(?:alluserscurrenthost|allusersallhosts|currentusercurrenthost|currentuserallhosts))?["']?$/i.test(t)) {
      return { assoluto: '$PROFILE', ingresso: true, delicato: false };
    }
    const r = t ? dove(t, c) : null;
    if (!r || typeof r !== 'object') return null;
    const segs = r.segs.map(nomeNorm);
    // Fuori dalla cartella personale (o senza saperla) valgono le cartelle col punto di qualunque cartella personale.
    const sotto = dentroCasa(r, c) ? segs.slice(c.home.segs.length) : null;
    const inUnaCasa = (elenco) => (sotto ? elenco.some((p) => inizia(sotto, p))
      : elenco.some((p) => p[0].startsWith('.') && segs.some((_, i) => inizia(segs.slice(i), p))));
    // Una chiave privata o un file di credenziali lì dentro si legge per spedirlo, non decide chi entra: è delicato.
    const nomeDelicato = NOME_DELICATO.test(segs[segs.length - 1] || '');
    const programmi = !!inUnaCasa(PROGRAMMI_IN_CASA);
    const ingresso = !nomeDelicato && (programmi || inUnaCasa(INGRESSO_IN_CASA) || profiloPs(r, segs, c) || INGRESSO_DI_SISTEMA.some((p) => inizia(segs, p)));
    const delicato = inUnaCasa(DELICATI_IN_CASA) || nomeDelicato;
    return { assoluto: assolutoDi(r, c), ingresso: !!ingresso, delicato: !!delicato, programmi };
  }
  const chiave = (p, c) => { const s = String(p).replace(/\\/g, '/').replace(/\/+$/, ''); return c.maiuscole ? s.toLowerCase() : s; };
  const dentro = (figlio, padre, c) => { const f = chiave(figlio, c); const p = chiave(padre, c); return !!p && (f === p || f.startsWith(`${p}/`)); };
  const cartellaDiLavoro = (c) => (c.cwd && c.cwd.segs ? assolutoDi(c.cwd, c) : '');

  // Le letture del perimetro e chi non scrive sul disco: il resto scrive, nella cartella o dove dicono gli argomenti.
  const NON_SCRIVONO = new Set([MOTIVI.fuori, MOTIVI.nascosto, MOTIVI.ignoto, MOTIVI.ricorsivo, MOTIVI.variabili,
    MOTIVI.sistema, MOTIVI.processi, MOTIVI.rete, MOTIVI.git, MOTIVI.internet, MOTIVI.manda, '']);
  const scrive = (det) => det.level >= 2 && !NON_SCRIVONO.has(det.motivo);

  // ── fiducia per autore: i progetti e i file arrivati da fuori, e gli autori a cui l'utente ha detto sì ───────
  function arrivato(percorso, c) {
    // Il codice di questo pezzo l'ha già guardato chi lo legge (#4503): conta il suo giudizio, non di chi è.
    if (c.letto) return null;
    const f = c.fiducia;
    const trovati = f.arrivati.concat(c.note ? c.note.arrivati : [])
      .filter((a) => a && a.percorso && (a.cartella ? dentro(percorso, a.percorso, c) : chiave(percorso, c) === chiave(a.percorso, c)))
      // Un arrivo ricordato prima di #3782 può avere l'autore di tutti: vale il posto da cui viene.
      .map((a) => (senzaNome(a.autore) ? { ...a, autore: `file:${chiave(a.percorso, c)}` } : a));
    // Un file può avere più autori (due indirizzi nello stesso scaricamento): il sì dato a uno non copre gli altri.
    if (trovati.length) return trovati.find((a) => !fidato(a.autore, c)) || trovati[0];
    if (f.scaricati && dentro(percorso, f.scaricati, c)) return { percorso, autore: `file:${chiave(percorso, c)}`, scaricato: true };
    return null;
  }
  // Un autore che non dice chi è (o che dipende da una variabile) è lo stesso per tutti gli sconosciuti: un sì dato a uno
  // varrebbe per ogni altro, quindi non si ricorda e non è mai fidato (#1908.2).
  const IGNOTO = P.AUTORE_IGNOTO;
  const conVariabile = (a) => /[$`{}]|%[^%\s]+%/.test(a);
  // `file:` davanti a un percorso risolto è un file preciso anche con un `$` nel nome.
  const senzaNome = (a) => !a || a === IGNOTO || (!/^file:/.test(a) && conVariabile(a));
  // Chi tiene un indirizzo; se l'indirizzo non lo dice, il file in cui atterra o l'indirizzo stesso. Un `file:` scritto nel
  // comando non è un percorso risolto: con una variabile può essere ogni volta un altro.
  function autoreDa(url, file = '') {
    const chi = P.autoreDi(url);
    if (!senzaNome(chi)) return chi;
    if (file) return `file:${file}`;
    const u = String(url || '').trim();
    return chi === IGNOTO || !u || conVariabile(u) ? IGNOTO : u;
  }
  // Maiuscole comprese: `bit.ly/Abc` e `bit.ly/abc` sono di due persone. Dove non contano le ha già tolte `autoreDi`.
  // Il codice di un altro chiede a ogni livello, anche fidato: la nota lo dice a chi decide la conferma (#4501).
  const fidato = (autore, c) => {
    const si = !senzaNome(autore) && c.fiducia.fidati.includes(autore);
    if (si && c.note) c.note.altrui = true;
    return si;
  };
  const segnaFiducia = (autore, c, cosa) => { if (c.note && !senzaNome(autore)) c.note.fiducia.set(autore, cosa); };
  function conFiducia(det, autore, c, cosa) {
    if (fidato(autore, c)) return almeno(det, 3, M.fidato);
    segnaFiducia(autore, c, cosa);
    return metti(det, 4, senzaNome(autore) ? M.senzaAutore : M.fiducia);
  }

  const ADMIN = new Set(['sudo', 'su', 'doas', 'pkexec', 'runas', 'gsudo', 'run0', 'sudo-rs']);
  // Programmi che lanciano quello scritto dopo di loro (`env sudo …`, `nice sudo …`): conta quello lanciato.
  const LANCIATORI = new Set(['env', 'nice', 'time', 'command', 'nohup', 'exec', 'ionice', 'stdbuf', 'chrt', 'taskset', 'timeout', 'builtin']);
  // Anche chi lo lancia da amministratore, o una volta per ogni cosa che trova.
  const LANCIANO_ALTRI = new Set([...LANCIATORI, ...ADMIN, 'xargs', 'find', 'fd', 'parallel', '%', 'foreach-object']);
  // La shell che una parola nomina, '' se non è una di quelle di cui si sa leggere la riga.
  const shellDi = (x) => { const nome = P.nomeProgramma(x); return P.shellInterna(nome) ? nome : ''; };
  const diSh = (nome) => /^(?:sh|bash)$/.test(P.shellInterna(nome));
  // Le opzioni di sh, bash e zsh da una parola in poi: dove finiscono, se danno una riga (`-c`), e se ciò che arriva si esegue anche
  // con delle parole dopo (`-s`).
  function opzioniDiSh(testi, da) {
    const o = { fine: da, data: false, ingresso: false };
    for (; /^[-+]/.test(testi[o.fine] || ''); o.fine += 1) {
      const t = testi[o.fine];
      if (/^-[a-z]*c[a-z]*$/i.test(t)) o.data = true;
      if (/^-[a-z]*s[a-z]*$/.test(t)) o.ingresso = true;
      if (/^(?:[-+][a-z]*o|--(?:rc|init-)file)$/i.test(t)) o.fine += 1;
    }
    return o;
  }
  // Lo stesso per PowerShell: se dopo viene una riga (`-Command`), un file (`-File`) o un testo in codice, che non si legge.
  function opzioniDiPs(testi, da) {
    const o = { fine: da, data: false, file: false, codice: false };
    for (; !o.data && !o.file && !o.codice && /^(?:-.|\/[a-z]+$)/i.test(testi[o.fine] || ''); o.fine += 1) {
      const t = testi[o.fine].replace(/^(?:--?|\/)/, '');
      o.data = /^c(?:o(?:m(?:m(?:a(?:n(?:d)?)?)?)?)?)?$/i.test(t);
      o.file = /^f/i.test(t);
      o.codice = /^(?:ec?$|en)/i.test(t);
      if (/^(?:ex|ep|v|o|i(?!nte)|w|ps|conf|cus|se)/i.test(t)) o.fine += 1;
    }
    return o;
  }
  const diPs = (nome) => P.shellInterna(nome) === 'powershell';
  const opzioniDellaShell = (nome, testi, da) => (diPs(nome) ? opzioniDiPs : opzioniDiSh)(testi, da);
  // Quale parola è lo script che la shell lancia (`bash -eo pipefail i.sh`, `pwsh -ep Bypass -File i.ps1`), -1 se nessuna.
  function fileDellaShell(testi) {
    const nome = shellDi(testi[0]);
    if (!diSh(nome) && !diPs(nome)) return -1;
    const o = opzioniDellaShell(nome, testi, 1);
    return o.data || o.ingresso || o.codice || o.fine >= testi.length ? -1 : o.fine;
  }
  // A quale shell un comando dà una riga (`bash -euo pipefail -c "…"`, `cmd /c …`, `powershell -NoProfile -c …`, `eval …`): { shell,
  // da, resto }. `shell` vuota: la stessa di qui. `da`: la parola in cui la riga comincia, -1 se la legge dall'ingresso. `resto`: ne
  // fanno parte anche le parole dopo. null se non ce n'è una. `testi`: le parole, null dove si sanno solo eseguendo.
  function shellLanciata(testi) {
    if (/^(?:eval|iex|invoke-expression)$/i.test(testi[0] || '')) return testi.length > 1 ? { shell: '', da: 1, resto: true } : null;
    const i = LANCIANO_ALTRI.has(programOf(testi[0] || '')) ? testi.findIndex(shellDi) : 0;
    const nome = shellDi(testi[i]);
    if (!nome) return null;
    if (nome === 'cmd') {
      const k = testi.findIndex((x, j) => j > i && /^\/[ck]$/i.test(x || ''));
      return k < 0 || k + 1 >= testi.length ? null : { shell: 'cmd', da: k + 1, resto: true };
    }
    const shell = P.shellInterna(nome);
    const o = opzioniDellaShell(nome, testi, i + 1);
    if (diPs(nome)) {
      const manca = o.fine >= testi.length;
      if (o.codice || (manca && (o.data || o.file))) return null;
      if (manca || /^(?:-|\/dev\/stdin)$/.test(testi[o.fine])) return { shell, da: -1, resto: false };
      // Una riga senza opzione la esegue solo Windows PowerShell: per pwsh è il nome di un file.
      return o.data || (nome === 'powershell' && !o.file) ? { shell, da: o.fine, resto: true } : null;
    }
    if (o.data) return o.fine < testi.length ? { shell, da: o.fine, resto: false } : null;
    return o.ingresso || o.fine >= testi.length || /^\/dev\/(?:stdin|fd\/0)$/.test(testi[o.fine]) ? { shell, da: -1, resto: false } : null;
  }
  // In PowerShell e cmd la riga si trova qui, in ogni pezzo che si misura; in sh, bash e zsh la trova l'albero (cmdAlbero.js).
  function segnaRigaData(raw, c) {
    const args = argomenti(String(raw).replace(/^\s*(?:\[[\w.]+\]\s*)?\$[\w:]+\s*=\s*/, ''), c);
    const s = shellLanciata(args.map((a) => a.testo));
    if (!s || s.da < 0) return;
    const scritta = args.slice(s.da, s.resto ? undefined : s.da + 1).map((a) => a.scritta).join(' ').trim();
    // cmd toglie la prima virgoletta e l'ultima, qualunque cosa ci sia in mezzo.
    const intera = args.length === s.da + 1 || !s.resto || s.shell === 'cmd' || scritta.includes('\\"') ? /^(["'])([\s\S]*)\1$/.exec(scritta) : null;
    const riga = (intera ? intera[2] : scritta).replace(/\\"/g, '"');
    // Un blocco intero vale i comandi che contiene.
    const blocco = s.shell === 'powershell' ? /^\s*&?\s*\{([\s\S]*)\}\s*$/.exec(riga) : null;
    c.note.interne.push({ comando: blocco ? blocco[1] : riga, shell: s.shell || c.shell, cwd: cartellaDiLavoro(c) });
  }
  function dietroAiLanciatori(parole) {
    const nome = (t) => String(t || '').replace(/^.*[\\/]/, '').toLowerCase();
    if (!LANCIATORI.has(nome(parole[0]))) return '';
    for (let i = 1; i < parole.length; i++) {
      const t = nome(parole[i]);
      if (LANCIATORI.has(t) || t.startsWith('-') || /^\w+=/.test(t) || /^\d+(?:\.\d+)?[smhd]?$/.test(t)) continue;
      return t;
    }
    return '';
  }
  const CESTINO_DEL_SISTEMA = new Set(['trash-put', 'trash', 'gtrash', 'kioclient5-trash', 'recycle-bin']);
  function cloneDiGh(det, resto, c) {
    const ops = resto.filter((t) => !t.startsWith('-'));
    if (!ops[0]) return det;
    // `gh repo clone proprietario/progetto` è su GitHub: l'autore è il proprietario, come per un clone da lì.
    const autore = /^[\w.-]+\/[\w.-]+$/.test(ops[0]) ? `github.com/${ops[0].split('/')[0].toLowerCase()}` : P.autoreDi(ops[0]);
    const nome = String(ops[0]).replace(/[\\/]+$/, '').split(/[\\/:]/).pop().replace(/\.git$/i, '');
    const meta = posto(ops[1] || nome, c);
    if (P.puoAprire(ops[1] || nome, c) === 'ingresso') return metti(det, 4, M.ingresso);
    if (meta && autore && c.note) c.note.arrivati.push({ percorso: meta.assoluto, autore, cartella: true });
    if (diFilo(autore, nome)) return metti(det, 1, M.filo);
    return autore ? metti(det, 2, M.clona) : det;
  }
  const PS_COPIA = Object.freeze({ 'copy-item': 'cp', cpi: 'cp', 'move-item': 'mv', mi: 'mv' });
  // Il repo di Filo è quello che la chat dà a chi lo chiede (SN_CONST.CODICE_DI_FILO): senza le costanti resta un clone come gli altri.
  function diFilo(autore, nome) {
    const codice = global.SN_CONST && global.SN_CONST.CODICE_DI_FILO;
    if (!codice || !autore) return false;
    const suo = String(codice).replace(/[\\/]+$/, '').split('/').pop().toLowerCase();
    return autore === P.autoreDi(codice) && String(nome).toLowerCase() === suo;
  }

  // `git` con le opzioni globali tolte: { sub, resto, cartelle, progetti }. `-C` sposta dove lavora; `--git-dir` e
  // `--work-tree` nominano un altro progetto da lì, il primo con la sua cartella `.git`.
  function gitParti(parole) {
    let i = 1;
    const cartelle = [];
    const progetti = [];
    while (i < parole.length && parole[i].startsWith('-')) {
      const altro = /^--(?:git-dir|work-tree)(?:=(.*))?$/.exec(parole[i]);
      if (altro) progetti.push(String((altro[1] != null ? altro[1] : parole[i + 1]) || '').replace(/(^|[\\/])\.git[\\/]*$/i, (m, s) => s || '.'));
      if (parole[i] === '-C') cartelle.push(parole[i + 1]);
      i += P.GIT_GLOBALI_COL_VALORE.has(parole[i]) ? 2 : 1;
    }
    return { sub: String(parole[i] || '').toLowerCase(), resto: parole.slice(i + 1), cartelle, progetti };
  }
  const CLONE_VALORE = new Set(['-b', '--branch', '-o', '--origin', '-c', '--config', '--depth', '--reference',
    '--reference-if-able', '--template', '-u', '--upload-pack', '-j', '--jobs', '--filter', '--separate-git-dir',
    '--shallow-since', '--shallow-exclude', '--server-option', '--bundle-uri', '--revision']);

  function doveLavoraGit(cartelle, progetti, c) {
    const spostato = (x, da) => { const r = dove(x, da); return { ...c, cwd: r && typeof r === 'object' ? r : null }; };
    const qui = cartelle.reduce((da, x) => spostato(x, da), c);
    return [qui, ...progetti.map((x) => spostato(x, qui))];
  }

  // Una scrittura in un progetto arrivato da fuori fa partire i programmi che il progetto si porta dietro (gli hook di
  // commit, checkout, push): è il codice di quell'autore. Se ce ne sono lo dice la sonda del main (#3782).
  function costoGit(det, parole, c) {
    const d = costoGitDaSolo(det, parole, c);
    if (typeof c.gitLanciaScrivendo !== 'function' || !scrive(det) || costoDi(d) >= 4) return d;
    const { sub, resto, cartelle, progetti } = gitParti(parole);
    if (sub === 'clone' || P.gitSenzaHook(sub, resto)) return d;
    let costo = d;
    for (const cartella of new Set(doveLavoraGit(cartelle, progetti, c).map(cartellaDiLavoro))) {
      const da = cartella && arrivato(cartella, c);
      if (!da) continue;
      let lancia = IGNOTO;
      try { lancia = c.gitLanciaScrivendo(cartella); } catch (_) { lancia = IGNOTO; }
      if (lancia) costo = peggiore(costo, conFiducia(det, da.autore, c, da.scaricato ? 'file' : 'progetto'));
    }
    return costo;
  }
  function costoGitDaSolo(det, parole, c) {
    const { sub, resto, cartelle, progetti } = gitParti(parole);
    const flag = (re) => resto.some((t) => re.test(t));
    if (sub === 'apply' || sub === 'am') {
      const m = P.costoDellaModifica(resto, doveLavoraGit(cartelle, progetti, c), c);
      return m && m.costo > costoDi(det) ? metti(det, m.costo, m.motivo) : det;
    }
    if (sub === 'push' && (flag(/^(?:-f|--force(?:-with-lease(?:=.*)?|-if-includes)?|--mirror|--delete|-d|--prune)$/) || resto.some((t) => /^\+|^:/.test(t)))) return metti(det, 4, M.storia);
    if (sub === 'push') return almeno(det, 3, M.pubblica);
    if (sub === 'rebase' && !flag(/^--(?:abort|quit|show-current-patch)$/)) return metti(det, 4, M.storia);
    if (sub === 'reset' && flag(/^--(?:hard|merge|keep)$/)) return metti(det, 4, M.storia);
    if (sub === 'filter-branch' || sub === 'filter-repo') return metti(det, 4, M.storia);
    if (sub === 'reflog' && /^(?:expire|delete)$/.test(String(resto[0]))) return metti(det, 4, M.storia);
    if (sub === 'commit' && flag(/^--amend$/)) return metti(det, 4, M.storia);
    // Buttare via il lavoro non salvato o un ramo non fuso: non torna, come `reset --hard`.
    // Il livello sa già quando checkout butta via file modificati (`README.md`, `./`, `"."`): lì il costo è 4.
    if (sub === 'checkout' && (det.level >= 3 || resto.includes('--') || resto.includes('.') || flag(/^(?:-f|--force)$/))) return metti(det, 4, M.perdeModifiche);
    if (sub === 'restore' && (!flag(/^(?:-S|--staged)$/) || flag(/^(?:-W|--worktree)$/))) return metti(det, 4, M.perdeModifiche);
    if (sub === 'switch' && flag(/^(?:-f|--force|--discard-changes)$/)) return metti(det, 4, M.perdeModifiche);
    if (sub === 'stash' && /^(?:drop|clear)$/.test(String(resto[0]))) return metti(det, 4, M.perdeModifiche);
    if (sub === 'branch' && (flag(/^(?:-D|--delete=?.*)$/) || flag(/^-d$/)) && (flag(/^-D$/) || flag(/^(?:-f|--force)$/))) return metti(det, 4, M.perdeModifiche);
    if (sub === 'clone' && det.level <= 2) {
      const ops = [];
      for (let i = 0; i < resto.length; i++) {
        const t = resto[i];
        if (t === '--') continue;
        if (t.startsWith('-')) { if (CLONE_VALORE.has(t)) i += 1; continue; }
        ops.push(t);
      }
      const autore = P.autoreDi(ops[0]);
      const nome = String(ops[0] || '').replace(/[\\/]+$/, '').split(/[\\/:]/).pop().replace(/\.git$/i, '');
      const base = cartelle.length ? { ...c, cwd: (() => { const r = dove(cartelle[cartelle.length - 1], c); return r && typeof r === 'object' ? r : null; })() } : c;
      const meta = posto(ops[1] || nome, base);
      // La meta vista da dove lavora git (`git -C ~ clone … .ssh`): una porta d'ingresso vale 4 anche lì.
      if (P.puoAprire(ops[1] || nome, base) === 'ingresso') return metti(det, 4, M.ingresso);
      if (meta && autore && c.note) c.note.arrivati.push({ percorso: meta.assoluto, autore, cartella: true });
      if (diFilo(autore, nome)) return metti(det, 1, M.filo);
      return autore ? metti(det, 2, M.clona) : det;
    }
    return det;
  }

  // Il costo di un'installazione è quello della sua parte peggiore; può stare sotto il livello (un pacchetto noto con yarn).
  function costoInstallazione(det, inst, c) {
    const voci = [];
    const autore = (a, cosa) => (fidato(a, c) ? [3, M.fidato] : (segnaFiducia(a, c, cosa), [4, senzaNome(a) ? M.senzaAutore : M.fiducia]));
    for (const a of inst.registro ? inst.indirizzi.concat(inst.registro) : inst.indirizzi) voci.push(autore(a, 'pacchetto'));
    if (inst.progetto) {
      const locali = inst.locali.concat(inst.cartella ? [inst.cartella] : []).map((l) => posto(senzaFile(l), c)).filter(Boolean).map((p) => p.assoluto);
      const da = [...locali, cartellaDiLavoro(c)].map((p) => p && arrivato(p, c)).find(Boolean);
      voci.push(da ? autore(da.autore, da.scaricato ? 'file' : 'progetto') : [3, M.progetto]);
    }
    for (const n of inst.nomi) {
      const k = P.noto(inst.catalogo, n) ? '' : P.somigliaA(inst.catalogo, n);
      if (!P.noto(inst.catalogo, n)) voci.push([3, k ? simile(k) : M.ignoto]);
      else voci.push(inst.opzioniIgnote ? [3, M.opzioni] : [2, M.noto]);
    }
    // In fondo: a pari costo resta il motivo che dice di più (un nome sconosciuto, un autore).
    if (inst.lancio) voci.push([3, MOTIVI.codice]);
    // Senza niente di riconosciuto (un sotto-comando strano) resta il costo del livello.
    if (!voci.length) return det;
    const [costo, motivo] = voci.reduce((a, b) => (b[0] > a[0] ? b : a));
    // Un pacchetto lanciato fa ciò che vuole lui, qualunque sia il motivo che si mostra.
    return inst.lancio ? { ...metti(det, costo, motivo), ignoto: motivo, noto: costo } : metti(det, costo, motivo);
  }

  // ── lanciare quello che sta scritto dopo (`npx tsx f.ts`, `yarn exec …`, `npx -c "…"`), #3782 ───────────────
  // Fra i pacchetti noti ci sono esecutori di script e di comandi: file e comandi negli argomenti si misurano come
  // lanciati da soli. Quale parola sia un comando lo sa solo il pacchetto: si prova da ognuna, e vale la peggiore.
  // Chi dopo il nome non vuole un file ma un sotto-comando o un obiettivo: il codice che lancia può stare in ogni parola
  // (`npm run dev x.js`, `make help -C progetto`), non solo nella prima.
  const OGNI_PAROLA = new Set(['npm', 'yarn', 'pnpm', 'bun', 'make', 'gmake', 'cmake', 'ninja', 'mvn', 'gradle', 'just', 'rake', 'cargo', 'go', 'dotnet', 'composer']);
  const LANCIO_PAROLE_MAX = 200;
  const LANCIO_DENTRO_MAX = 3;
  function fraVirgolette(t, c) {
    if (/^[\w./:=@%+,~\\-]+$/.test(t)) return t;
    const q = (c.shell === 'cmd' || t.includes("'")) && !t.includes('"') ? '"' : "'";
    return q + t.split(q).join(' ') + q;
  }
  const conValori = (parole) => parole.flatMap((t) => [t, ...(/^-[^=]*=(.+)$/.exec(t) || []).slice(1)]);
  // Un pacchetto preso da una cartella si scrive anche `file:<cartella>`, col nome davanti (`nome@file:…`).
  const senzaFile = (t) => String(t).replace(/^(?:@?[\w./-]+@)?file:(?:\/\/(?=\/))?/i, '');
  // Il codice arrivato da fuori che un lancio nomina, in ogni parola del comando: il file, la cartella in cui il lanciatore
  // lavora e il valore delle sue opzioni (`--script-shell`). I nomi relativi si cercano anche in quella cartella.
  function conCodiceDaFuori(d0, det, parole, c) {
    let d = d0;
    const cartella = P.cartellaDelGestore(parole);
    const r = cartella ? dove(cartella, c) : null;
    const basi = r && typeof r === 'object' ? [c, { ...c, cwd: r }] : [c];
    // Il valore di un'opzione corta può essere attaccato (`make -Cprogetto`).
    const attaccati = parole.slice(1).flatMap((t) => (/^-[A-Za-z]([^=].*)$/.exec(t) || []).slice(1));
    const nomi = conValori(parole.slice(1)).concat(attaccati).flatMap((t) => (/\s/.test(t) ? t.split(/\s+/) : [t])).map(senzaFile);
    const posti = basi.flatMap((b) => [...nomi.map((t) => posto(t, b)), { assoluto: cartellaDiLavoro(b) }]);
    for (const a of new Set(posti.filter((p) => p && p.assoluto).map((p) => p.assoluto))) {
      const da = arrivato(a, c);
      if (da) d = peggiore(d, conFiducia(det, da.autore, c, da.scaricato ? 'file' : 'progetto'));
    }
    return d;
  }
  function costoLancio(det, { argomenti: parole, comandi }, tutte, c) {
    const livello = c.nelLancio || 0;
    if (parole.length > LANCIO_PAROLE_MAX || livello > LANCIO_DENTRO_MAX) return metti(det, 4, MOTIVI.codice);
    let d = conCodiceDaFuori(almeno(det, 3, MOTIVI.codice), det, tutte, c);
    // Le code di un lancio dentro un altro sono già fra quelle di fuori.
    if (c.nellaCoda) return d;
    const misura = (pezzi, altro) => {
      const note = { ...noteVuote(), arrivati: c.note ? c.note.arrivati.slice() : [], risponde: c.note ? c.note.risponde : [] };
      const cc = { ...c, note, ...altro };
      const s = costoDeiPezzi(pezzi, cc, { level: 1, motivo: '' });
      const r = altro.nellaCoda ? { costo: 0 } : redirezioni(pezzi.join(' ; '), cc, note);
      const costo = Math.max(costoDi(s), r.costo);
      if (costo > costoDi(d)) d = metti(d, costo, r.costo === costo ? r.motivo : s.motivoCosto || s.motivo);
      // Non si sa se quella parola sia davvero il comando: il file che sostituirebbe si dice, non si sposta.
      if (note.cestino.size) d = almeno(d, 4, M.sovrascriveIgnoto);
      if (!c.note) return;
      if (note.altrui) c.note.altrui = true;
      for (const f of note.esce) c.note.esce.add(f);
      for (const [a, cosa] of note.fiducia) c.note.fiducia.set(a, cosa);
      c.note.arrivati.push(...note.arrivati.filter((a) => !c.note.arrivati.includes(a)));
      // Una riga intera scritta fra virgolette lancia i suoi file; di una parola sola non si sa se è lei il comando.
      if (!altro.nellaCoda) for (const [f, tipo] of note.lanciati) c.note.lanciati.set(f, tipo);
    };
    const scritte = parole.map((t) => fraVirgolette(t, c));
    parole.forEach((t, i) => { if (t && !t.startsWith('-')) misura([scritte.slice(i).join(' ')], { nellaCoda: true }); });
    // Un argomento con degli spazi può essere una riga intera (`concurrently "npm run a" "npm run b"`).
    for (const t of comandi.concat(conValori(parole).filter((x) => /\s/.test(x.trim())))) misura(t.split(/&&|\|\||[;&|\r\n]/), { nelLancio: livello + 1 });
    return d;
  }

  // Il file che wget o curl fanno atterrare, con l'autore del suo indirizzo: lanciarlo dopo è codice di quell'autore.
  // Ogni programma che scarica su un file, non solo curl e wget: le cmdlet di PowerShell, certutil, bitsadmin, il
  // WebClient. Un file arrivato così e lanciato dopo è la prima esecuzione di un autore sconosciuto (#1313).
  const SCARICANO_ALTRI = /^(?:invoke-webrequest|iwr|invoke-restmethod|irm|start-bitstransfer|certutil|bitsadmin)$/;
  // Un indirizzo che non si legge ('') non toglie il file da quelli arrivati: il suo autore è lui stesso.
  function arrivo(file, url, c) {
    const p = file ? posto(file, c) : null;
    return p ? [{ percorso: p.assoluto, autore: autoreDa(url, chiave(p.assoluto, c)), cartella: false }] : [];
  }
  function scaricatoDa(prog, parole, c) {
    // Il file è anche di chi risponde al posto del sito (un proxy nelle opzioni o in una variabile).
    const daTutti = (file, url) => [url, ...P.rispondono(prog, parole.slice(1), c)].flatMap((u) => arrivo(file, u, c));
    if (prog === 'curl' || prog === 'wget') return P.doveScarica(prog, parole.slice(1)).scaricati.flatMap((x) => daTutti(x.file, x.url));
    if (!SCARICANO_ALTRI.test(prog)) return [];
    if (prog === 'certutil' || prog === 'bitsadmin') return P.scaricoDiWindows(prog, parole.slice(1)).flatMap((x) => arrivo(x.file, x.url, c));
    const { url, file } = P.scaricaPs(prog, parole.slice(1));
    return daTutti(file, url);
  }

  // Un archivio arrivato da fuori, estratto: quello che ne esce è dello stesso autore. Senza una cartella di
  // destinazione la cartella col nome dell'archivio, quella che quasi ogni archivio porta dentro.
  function estrattoDa(prog, parole, c) {
    return P.leggiEstrazioni(prog, parole.slice(1), c).flatMap(({ archivio, dest }) => {
      const pa = archivio ? posto(archivio, c) : null;
      const da = pa && arrivato(pa.assoluto, c);
      if (!da) return [];
      const nome = String(pa.assoluto).split(/[\\/]/).pop().replace(/\.(?:tar\.(?:gz|bz2|xz|zst)|t[gbx]z|tar|zip|7z|rar)$/i, '');
      const pd = posto(dest || nome, c);
      return pd ? [{ percorso: pd.assoluto, autore: da.autore, cartella: true }] : [];
    });
  }

  // I file che un comando spedisce: curl, wget, scp, rsync, Invoke-WebRequest.
  function fileCheEscono(prog, parole) {
    const out = prog === 'curl' || prog === 'wget' ? P.fileMandati(prog, parole.slice(1)) : [];
    if (/^(?:invoke-webrequest|iwr|invoke-restmethod|irm)$/.test(prog)) parole.forEach((t, i) => { if (/^-infile$/i.test(t)) out.push(parole[i + 1]); });
    // Le copie verso un servizio di archiviazione: il file locale sta prima della destinazione remota.
    const servizio = (prog === 'aws' && /^s3$/i.test(parole[1] || '') && /^(?:cp|mv|sync)$/i.test(parole[2] || '')) ? parole.slice(3)
      : (prog === 'gsutil' && /^(?:cp|mv|rsync)$/i.test(parole[1] || '')) ? parole.slice(2)
        : (prog === 'rclone' && /^(?:copy|copyto|move|moveto|sync)$/i.test(parole[1] || '')) ? parole.slice(2) : null;
    if (servizio) {
      const ops = servizio.filter((t) => !t.startsWith('-'));
      const remoto = (t) => /^(?:s3|gs):\/\//i.test(t) || (prog === 'rclone' && /^[\w.-]+:/.test(t) && !/^[A-Za-z]:(?:[\\/]|$)/.test(t));
      if (ops.length > 1 && remoto(ops[ops.length - 1])) out.push(...ops.slice(0, -1).filter((t) => !remoto(t)));
    }
    if (prog === 'scp' || prog === 'rsync' || prog === 'sftp') {
      const ops = parole.slice(1).filter((t) => !t.startsWith('-'));
      const remoto = (t) => /^(?:[\w.-]+@)?[\w.-]+:/.test(t) && !/^[A-Za-z]:(?:[\\/]|$)/.test(t);
      if (ops.length > 1 && remoto(ops[ops.length - 1])) out.push(...ops.slice(0, -1).filter((t) => !remoto(t)));
    }
    // Lo standard input non è un file: quale ci entra lo dice `speditiDalTesto`.
    return out.filter((f) => f && f !== '-' && f !== '@-' && !new RegExp(`^@?(?:${CANALE})$`).test(f));
  }

  const URL_RE = /^[a-z][a-z0-9+.-]*:\/\//i;
  const LANCIANO_UN_INDIRIZZO = new Set(['mshta', 'msiexec', 'regsvr32', 'rundll32']);
  function codiceDaIndirizzo(prog, parole) {
    const sub = String(parole[1] || '').toLowerCase();
    if (prog === 'deno' && /^(?:run|install|compile|x)$/.test(sub)) return parole.slice(2).find((t) => URL_RE.test(t)) || null;
    if (prog === 'go' && sub === 'run') {
      const m = parole.slice(2).find((t) => !t.startsWith('-') && /^[\w.-]+\.[a-z]{2,}\/\S+/i.test(t));
      return m ? `https://${m.split('@')[0]}` : null;
    }
    return null;
  }

  // ── Scaricare e lanciare al volo (`curl … | sh`, `bash <(curl …)`, `iex (iwr …)`) ─────────────────────────────
  // Il testo intero, perché tubi e sostituzioni stanno fra i pezzi: chi scarica passa il codice dritto a un interprete.
  const SCARICA = /(?:^|[\s"'(`|;&])(?:curl|wget|iwr|irm|invoke-webrequest|invoke-restmethod|new-object\s+[\w.]*webclient)(?=[\s"')]|$)|\.downloadstring\s*\(/i;
  const ESEGUE_IL_TESTO = new Set(['iex', 'invoke-expression', 'eval', 'source', '.', '&']);
  // Le parole della shell contano dove la grammatica non legge la riga.
  const DAVANTI = new Set([...LANCIATORI, ...ADMIN, ...P.PRIMA_DI_UN_COMANDO]);
  // Una redirezione può stare anche davanti (`< dati curl …`): non è lei il programma.
  const RIMANDO_DAVANTI = /^([\s({]*(?:\w+=\S*\s+)*)(?:\d*|&)(?:<(?![<(])|>>?\|?)\s*(?:"[^"]*"|'[^']*'|[^\s;&|<>()]+)/;
  const prima = (s) => {
    let testo = String(s);
    while (RIMANDO_DAVANTI.test(testo)) testo = testo.replace(RIMANDO_DAVANTI, '$1 ');
    const o = testo.trim().replace(/^[("'`{\s]+/, '').split(/\s+/).map((x) => x.replace(/^["'(]+|["')]+$/g, ''));
    const t = o.map((x) => x.toLowerCase());
    const nome = (x) => String(x || '').replace(/\.exe$/, '').replace(/^.*[\\/]/, '');
    let i = 0;
    while (i < t.length - 1 && (DAVANTI.has(nome(t[i])) || (i > 0 && /^(?:-|\d+(?:\.\d+)?[smhd]?$)/.test(t[i])) || /^\w+=/.test(t[i]))) i += 1;
    // Il valore di un'opzione di chi lancia (`timeout -s KILL 60 bash`, `sudo -u altro bash`) non è il programma.
    if (i > 0 && t[i - 1].startsWith('-') && !P.eInterprete(nome(t[i]))) { const k = t.findIndex((x, j) => j > i && P.eInterprete(nome(x))); if (k > 0) i = k; }
    return { prog: nome(t[i]), resto: t.slice(i + 1), originali: o.slice(i + 1) };
  };
  // L'interprete legge il programma dallo standard input: senza un file da lanciare né un codice scritto lì.
  function leggeLoStdin({ prog, resto, originali }) {
    if (ESEGUE_IL_TESTO.has(prog)) return prog !== 'source' && prog !== '.' ? true : resto.includes('/dev/stdin');
    if (!P.eInterprete(prog)) return false;
    if (diSh(prog) || diPs(prog)) {
      // Dove la grammatica non legge la riga le redirezioni sono ancora qui: le parole del programma finiscono lì.
      const fine = originali.findIndex((x) => /^[\d*]?[<>](?!\()/.test(x));
      const s = shellLanciata([prog, ...(fine < 0 ? originali : originali.slice(0, fine))]);
      return !!s && s.da < 0;
    }
    // awk ha il suo programma fra le parole: dall'ingresso lo legge solo con `-f -`.
    if (prog.endsWith('awk')) return /(?:^| )(?:-f|--file)[ =]?(?:-|\/dev\/stdin)(?: |$)/.test(resto.join(' '));
    for (let i = /^(?:deno|bun)$/.test(prog) && resto[0] === 'run' ? 1 : 0; i < resto.length; i++) {
      const t = resto[i];
      if (t === '-' || t === '-s'|| t === '--') return true;
      if (/^-(?:c|command|e|-eval|m|p|-print|r|f|file)$/.test(t)) return /^-(?:c|command)$/.test(t) && resto[i + 1] === '-';
      if (!t.startsWith('-') && !t.startsWith('/')) return false;
    }
    return true;
  }
  // Il `;` dentro una tabella di PowerShell (`-Headers @{a='b';c='d'}`) separa le sue voci, non due comandi; ma una voce
  // può essere un comando (`@{a=irm u|iex}`), e si legge anche da sola. Per le altre shell `@{` non è niente, e se la
  // shell non si sa valgono tutte e due le letture.
  const TABELLA = /@\{([^{}]*)\}/g;
  const dividi = (testo) => testo.split(/&&|\|\||[;\n\r]|&(?!>)/);
  function righeDi(cmd, c) {
    const testo = String(cmd || '');
    if (!P.forsePowerShell(c)) return dividi(testo);
    const unite = dividi(testo.replace(TABELLA, (t) => t.replace(/[;\n\r]/g, ' ')));
    const voci = [...testo.matchAll(TABELLA)].flatMap((m) => dividi(m[1])).map((v) => v.replace(/^\s*["']?[\w-]+["']?\s*=\s*/, ''));
    return [...new Set([...(c.shell === 'powershell' ? [] : dividi(testo)), ...unite, ...voci])];
  }
  const SOSTITUZIONE = /(?:<\(|\$\(|`|\(\s*\(?)\s*(?:sudo\s+)?(?:curl|wget|iwr|irm|invoke-webrequest|invoke-restmethod|new-object\b)/i;
  // Lo scaricato stampato a schermo e mandato in un file (`curl … > i.sh`, `| tee i.sh`, `| Out-File i.ps1`): arriva
  // da fuori come con `-o`. Si cerca prima dei pezzi, così il lancio che segue nello stesso comando lo trova.
  const SCRIVE_LO_STDIN = new Set(['tee', 'tee-object', 'out-file', 'set-content', 'add-content']);
  const RIMANDO = /(?:^|[^<>&\d])1?>>?\|?\s*("[^"]*"|'[^']*'|[^\s;&|<>()]+)/g;
  function scaricatiNelTubo(cmd, c) {
    const out = [];
    for (const riga of righeDi(cmd, c)) {
      const tappe = riga.split(/\|(?!\|)/);
      const i0 = tappe.findIndex((t) => SCARICA.test(t));
      if (i0 < 0) continue;
      const file = [];
      tappe.slice(i0).forEach((t, k) => {
        for (const m of t.matchAll(RIMANDO)) file.push(m[1].replace(/^["']|["']$/g, ''));
        const p = prima(t);
        if (k > 0 && SCRIVE_LO_STDIN.has(p.prog)) file.push(...p.originali.filter((a) => a && !a.startsWith('-') && !/^[|<>]/.test(a)));
      });
      if (file.length) for (const url of P.indirizziScaricati(tappe[i0], c)) out.push(...file.flatMap((f) => arrivo(f, url, c)));
    }
    // Il WebClient di .NET in una riga di PowerShell, che a pezzi non si legge.
    for (const m of String(cmd || '').matchAll(/\.downloadfile(?:async)?\s*\(\s*["']([^"']+)["']\s*,\s*["']([^"']+)["']/gi)) out.push(...arrivo(m[2], m[1], c));
    return out;
  }
  function scaricaELancia(cmd, c) {
    const out = [];
    for (const riga of righeDi(cmd, c)) {
      const tappe = riga.split(/\|(?!\|)/);
      tappe.forEach((t, i) => {
        if (!SCARICA.test(t)) return;
        if (tappe.slice(i + 1).some((dopo) => leggeLoStdin(prima(dopo)))) out.push(...P.indirizziScaricati(t, c));
      });
      // Una sostituzione col codice scaricato al posto del programma: `bash <(curl …)`, `sh -c "$(curl …)"`, `iex (iwr …)`.
      for (const t of tappe) {
        const p = prima(t);
        const daQui = String(t).toLowerCase();
        const dopo = daQui.slice(daQui.indexOf(p.prog) + p.prog.length);
        const parole = dopo.trim().split(/\s+/);
        const dopoIlProgramma = diSh(p.prog) || diPs(p.prog) ? parole.slice(opzioniDellaShell(p.prog, parole, 0).fine).join(' ') : dopo;
        const interprete = P.eInterprete(p.prog) || ESEGUE_IL_TESTO.has(p.prog);
        const posto = new RegExp(`^(?:\\s+-[\\w-]+)*\\s*["']?${SOSTITUZIONE.source}`, 'i');
        if ((interprete && posto.test(dopoIlProgramma)) || (/\[scriptblock\]::create\s*\(/i.test(t) && SCARICA.test(t))) out.push(...P.indirizziScaricati(t, c));
      }
    }
    return [...new Set(out)];
  }
  // Il registro dei pacchetti cambiato fuori dal comando che installa: una variabile davanti, o la configurazione.
  const REGISTRO_IN_VARIABILE = /(?:^|[\s;&|(])(?:export\s+|set\s+|\$env:)?(?:npm_config_(?:@[\w.-]+:)?registry|yarn_registry|yarn_npm_registry_server|bun_config_registry|pip_index_url|pip_extra_index_url|pip_find_links|uv_index_url|uv_extra_index_url|uv_default_index|uv_index)\s*=\s*["']?([^\s"';&|]+)/gi;
  const REGISTRO_IN_CONFIGURAZIONE = [
    /\b(?:npm|yarn|pnpm|bun)\s+(?:config\s+)?set\s+(?:@[\w.-]+:)?(?:registry|npmregistryserver)(?:\s+|=)["']?([^\s"';&|]+)/gi,
    /\bpip3?\s+config\s+set\s+[\w.-]*(?:index-url|find-links)(?:\s+|=)["']?([^\s"';&|]+)/gi,
    /\b(?:conda|mamba)\s+config\s+(?:--add|--prepend|--append)\s+channels\s+["']?([^\s"';&|]+)/gi,
  ];
  function registriDaFuori(cmd) {
    const out = [];
    for (const re of [REGISTRO_IN_VARIABILE, ...REGISTRO_IN_CONFIGURAZIONE]) for (const m of String(cmd || '').matchAll(re)) out.push(m[1]);
    return out;
  }

  // Il costo dei lanci al volo e dei registri cambiati: 4 la prima volta per autore, 3 dopo il sì.
  function costoScaricaELancia(cmd, c) {
    let costo = 0;
    let motivo = '';
    const voci = scaricaELancia(cmd, c).map((u) => [u, M.fiducia]).concat(registriDaFuori(cmd).map((u) => [u, M.registro]));
    for (const [url, perche] of voci) {
      const canale = perche === M.registro && url && !URL_RE.test(url) && !P.autoreDi(url);
      const autore = canale ? `anaconda.org/${url.toLowerCase()}` : autoreDa(url);
      if (perche === M.registro && /^(?:defaults|conda-forge|bioconda|pytorch|nvidia)$/i.test(url)) continue;
      const [k, m] = c && c.fiducia && fidato(autore, c) ? [3, M.fidato] : (segnaFiducia(autore, c || {}, 'file'), [4, perche === M.fiducia && senzaNome(autore) ? M.senzaAutore : perche]);
      if (k > costo) { costo = k; motivo = m; }
    }
    return { costo, motivo };
  }

  // I file che escono senza essere nominati dal programma che spedisce: da un tubo (`cat k | curl -d @- …`), da un
  // `<` o da una sostituzione (`curl -d "$(cat k)" …`). Il riquadro deve dire anche questi.
  const SPEDISCE = new Set(['curl', 'wget', 'nc', 'ncat', 'netcat', 'socat', 'telnet', 'ssh', 'http', 'https', 'xh',
    'invoke-webrequest', 'iwr', 'invoke-restmethod', 'irm', 'gh', 'mail', 'mailx', 'sendmail', 'mutt']);
  const GH_DA_STDIN = /--body-file(?:\s+|=)["']?(?:-|\/dev\/stdin)(?=[\s"']|$)|-F\s*["']?[^=\s]+=@-/;
  // Il file mandato da curl e wget può essere lo standard input: `-`, `/dev/stdin`, un canale aperto dalla shell
  // (`/dev/fd/3`), e `.` per `curl -T`.
  const CANALE = String.raw`\/dev\/(?:stdin|fd\/\d+)|\/proc\/(?:self|thread-self|\d+)\/fd\/\d+`;
  function mandaLoStdin(prog, testo, c) {
    if (prog !== 'curl' && prog !== 'wget') return false;
    const parole = argomenti(testo, c).map((a) => a.testo);
    const testi = parole.slice(parole.findIndex((p) => programOf(p) === prog) + 1);
    return P.fileMandati(prog, testi).some((f) => new RegExp(`^(?:-|\\.|${CANALE})(?=[<>)]|$)`).test(f));
  }
  // Il file di una redirezione fuori dalle virgolette, ovunque sia nella riga (`{ curl … ; } < dati`).
  const INGRESSO = /\\.|"(?:[^"\\]|\\.)*"|'[^']*'|(?<!<)<(?![<(&])\s*("[^"]*"|'[^']*'|[^\s"'<>|;&()]+)/g;
  const LETTURE_IN_SOSTITUZIONE = /(?:\$\(|`|\()\s*(?:cat|type|get-content|gc|base64|xxd|head|tail)\s+((?:-\S+\s+)*)["']?([^\s"'`)|;&]+)|\$\(\s*<\s*["']?([^\s"'`)|;&]+)/gi;
  // I file che un pezzo legge per passarli al tubo: senza le opzioni coi loro valori, le lettere di tar (`czf`) e
  // l'archivio scritto sullo standard output (`-`).
  function operandiLetti({ prog, originali }) {
    const out = [];
    for (let i = 0; i < originali.length; i++) {
      const a = originali[i];
      if (!a || /^[|<>]/.test(a)) continue;
      if (prog === 'tar') {
        if (i === 0 && /^[A-Za-z]+$/.test(a)) { if (/[fC]/.test(a)) i += 1; continue; }
        if (/^-[A-Za-z]*[fC]$/.test(a) || /^--(?:file|directory|exclude)$/.test(a)) { i += 1; continue; }
      }
      if (/^(?:get-content|gc|type|cat)$/.test(prog) && /^-(?:path|literalpath)$/i.test(a)) continue;
      if (a.startsWith('-')) continue;
      out.push(a);
    }
    return out;
  }
  function speditiDalTesto(cmd, c) {
    const out = [];
    let ingresso = false;
    for (const riga of righeDi(cmd, c)) {
      const tappe = riga.split(/\|(?!\|)/);
      tappe.forEach((t, i) => {
        const { prog, resto, originali } = prima(t);
        if (!SPEDISCE.has(prog)) return;
        // In PowerShell quello che arriva dal tubo a Invoke-WebRequest e Invoke-RestMethod è il corpo che parte.
        const tuttoStdin = /^(?:nc|ncat|netcat|socat|telnet|ssh|http|https|xh|mail|mailx|sendmail|mutt|invoke-webrequest|iwr|invoke-restmethod|irm)$/.test(prog)
          || (prog === 'gh' && resto[0] === 'gist' && resto[1] === 'create' && (resto.slice(2).every((x) => x.startsWith('-')) || resto.includes('-')))
          || (prog === 'gh' && GH_DA_STDIN.test(t)) || mandaLoStdin(prog, t, c);
        if (tuttoStdin && i > 0) {
          for (const prec of tappe.slice(0, i)) out.push(...operandiLetti(prima(prec)));
        }
        if (tuttoStdin) {
          ingresso = true;
          for (const m of t.replace(/<\(/g, '').matchAll(/(?<!<)<\s*["']?([^\s"'<>|;&()]+)/g)) out.push(m[1]);
        }
        for (const m of t.matchAll(LETTURE_IN_SOSTITUZIONE)) out.push(m[2] || m[3]);
        if (prog === 'gh' && resto[0] === 'gist' && resto[1] === 'create') out.push(...originali.slice(2).filter((x) => !x.startsWith('-')));
        if (/^(?:http|https|xh)$/.test(prog)) for (const a of originali) { const m = /^(?:[^\s=@]*)@(.+)$/.exec(a); if (m && !a.includes('://')) out.push(m[1]); }
      });
    }
    if (ingresso) for (const m of String(cmd || '').matchAll(INGRESSO)) if (m[1]) out.push(m[1].replace(/^["']|["']$/g, ''));
    // Una variabile resta se porta in un posto noto (`$HOME\.ssh\id_rsa`): le altre il posto non le trova.
    return [...new Set(out.filter((f) => f && f !== '-' && f !== '@-' && !/^[a-z][a-z0-9+.-]*:\/\//i.test(f) && !/^\$[\w:]+$/.test(f)))];
  }
  function costoSpedizioniDalTesto(cmd, c) {
    let costo = 0;
    let motivo = '';
    for (const f of speditiDalTesto(cmd, c)) {
      const p = posto(f, c);
      if (!p) continue;
      if (c.note) c.note.esce.add(p.assoluto);
      const segreto = typeof c.segretoIn === 'function' && c.segretoIn(p.assoluto);
      const [k, m] = p.delicato || segreto ? [4, M.spedisceDelicato] : [3, M.spedisce];
      if (k > costo) { costo = k; motivo = m; }
    }
    return { costo, motivo };
  }

  // Il costo di un pezzo solo, dato il suo livello: `c.note` raccoglie i file che escono, il cestino e la fiducia.
  function costoPezzo(raw, c, det) {
    if (!c || !c.fiducia) return det;
    if (c.note && !P.shellPosix(c)) segnaRigaData(raw, c);
    const parole = argomenti(raw, c).map((a) => a.testo);
    const prog = programOf(dequote(raw));
    let d = det;
    if (ADMIN.has(prog) || ADMIN.has(dietroAiLanciatori(parole))) return metti(det, 4, M.admin);
    if (/^(?:start-process|saps|start)$/.test(prog) && parole.some((t, i) => /^-verb$/i.test(t) && /^runas$/i.test(parole[i + 1] || ''))) return metti(det, 4, M.admin);
    const grave = P.graveDi(prog, parole);
    if (grave) return metti(det, 4, grave);
    // L'avvio automatico scritto con un comando: crontab con un file o `-e`, un compito pianificato, la chiave Run.
    if ((prog === 'crontab' && !parole.slice(1).every((t) => t === '-l' || /^-u/.test(t)))
      || (prog === 'schtasks' && parole.some((t) => /^\/create$/i.test(t)))
      || (prog === 'reg' && /^add$/i.test(parole[1] || '') && parole.some((t) => /\\(?:run|runonce)$/i.test(t)))
      || (prog === 'systemctl' && parole.slice(1).some((t) => /^(?:enable|link|add-wants|add-requires)$/i.test(t)))
      || (/^(?:register-scheduledtask|new-scheduledtask|set-scheduledtask)$/.test(prog))
      || (/^(?:set-itemproperty|sp|new-itemproperty|new-item|ni|copy-itemproperty)$/.test(prog) && parole.some((t) => /\\currentversion\\(?:run|runonce)(?:\\|$|['"])/i.test(t)))) return metti(det, 4, M.ingresso);
    // Spostare nel cestino del sistema: si rimette da lì, è una modifica come le altre.
    if (CESTINO_DEL_SISTEMA.has(prog) || (prog === 'gio' && /^trash$/i.test(parole[1] || '') && !parole.includes('--empty'))) d = metti(det, 2, M.nelCestino);
    // `gh repo clone`: un clone come quello di git, che si ricorda per la prima volta che il suo codice parte.
    if (prog === 'gh' && /^repo$/i.test(parole[1] || '') && /^clone$/i.test(parole[2] || '')) d = cloneDiGh(d, parole.slice(3), c);
    // Copy-Item e Move-Item fanno quello che fanno `cp` e `mv` in PowerShell: lo stesso costo, cestino compreso.
    if (PS_COPIA[prog] && det.motivo === MOTIVI.programma && c.win && c.shell !== 'cmd') {
      const come = P.classifyOneDet(String(raw).trim().replace(/^\S+/, PS_COPIA[prog]), c);
      d = metti(det, costoDi(come), come.motivoCosto || come.motivo);
    }
    // `npx --version` chiede solo la versione: non lancia niente. Yarn invece lancia il programma che il progetto indica
    // (`yarn-path`), anche per dire la versione.
    const domanda = det.level === 1 && P.isVersionQuery(dequote(raw), c);
    const inst = domanda ? null : P.installazione(parole, P.incerteDi(raw, c));
    const lancio = domanda ? (prog === 'yarn' ? { argomenti: [], comandi: [] } : null) : inst ? (inst.lancio ? inst : null) : LANCIATORI.has(prog) ? { argomenti: parole.slice(1), comandi: [] } : P.lanciaDaQui(parole);
    // Scritto col percorso può essere un altro programma con quel nome (`./npm`): vale per quello che lancia, mai di meno.
    const colPercorso = det.motivo === MOTIVI.percorso;
    if (inst) d = colPercorso ? peggiore(d, costoInstallazione(d, inst, c)) : costoInstallazione(d, inst, c);
    else if (prog === 'git') d = costoGit(d, parole, c);
    else if ((prog === 'wget' || prog === 'curl') && (d.motivo === MOTIVI.salva || det.motivoPrima === MOTIVI.salva)) {
      d = P.soloInnocue(prog, parole.slice(1)) ? metti(d, 2, M.scarica) : metti(d, 3, M.scaricaOpzioni);
    }
    if (lancio) d = costoLancio(d, lancio, parole, c);
    // `yarn tsx f.ts` è `yarn exec tsx f.ts`: il nome dopo può essere un programma del progetto, uno script o un
    // sotto-comando, e non si misura come lanciato da solo (`yarn format`); i file che riceve sì. Un'installazione con
    // delle opzioni che non si conoscono può lanciare il programma che nominano (`--script-shell`).
    else if (inst ? inst.opzioniIgnote : ESEGUONO.has(det.motivo) && OGNI_PAROLA.has(prog)) d = conCodiceDaFuori(d, det, parole, c);
    else if (!inst && ESEGUONO.has(det.motivo) && P.cartellaDelGestore(parole)) d = conCodiceDaFuori(d, det, [parole[0], P.cartellaDelGestore(parole)], c);
    if (c.note) {
      const testi = [parole[0], ...P.testiDi(prog, argomenti(raw, c).slice(1), c)];
      c.note.arrivati.push(...scaricatoDa(prog, testi, c), ...estrattoDa(prog, testi, c));
    }
    // Codice preso dalla rete e lanciato da un programma di Windows che lo esegue (mshta, msiexec, regsvr32).
    if (LANCIANO_UN_INDIRIZZO.has(prog)) {
      const u = parole.slice(1).map((t) => t.replace(/^\/i:/i, '')).find((t) => URL_RE.test(t));
      if (u) d = peggiore(d, conFiducia(det, autoreDa(u), c, 'file'));
    }

    // Spedire un file: 3, 4 se il file è delicato o contiene un segreto. Il riquadro dice quali.
    const escono = fileCheEscono(prog, parole).map((f) => ({ f, p: posto(f, c) }));
    for (const { f, p } of escono) {
      const percorso = p ? p.assoluto : f;
      if (c.note) c.note.esce.add(percorso);
      const segreto = p && typeof c.segretoIn === 'function' && c.segretoIn(p.assoluto);
      d = (p && p.delicato) || segreto || !p ? almeno(d, 4, M.spedisceDelicato) : almeno(d, 3, M.spedisce);
    }

    // Codice lanciato dritto da un indirizzo (`deno run https://…`, `go run modulo@versione`): come installarlo da lì.
    const remoto = inst ? null : codiceDaIndirizzo(prog, parole);
    if (remoto) d = peggiore(d, conFiducia(det, autoreDa(remoto), c, 'pacchetto'));

    // Codice da fuori: un file scaricato, un progetto appena clonato. La prima volta per autore costa 4.
    let lanciato = null;
    if ((!inst || colPercorso) && ESEGUONO.has(det.motivo) && d.motivoCosto !== M.nelCestino && d.motivoCosto !== M.clona) {
      // Le opzioni di Windows con la barra (`msiexec /i x.msi`) non sono il file lanciato.
      const opzione = (t) => t.startsWith('-') || (c.win && /^\/[a-z?]+(?::.*)?$/i.test(t) && !/[\\.]/.test(t.slice(1)));
      const file = colPercorso ? parole[0] : parole[fileDellaShell(parole)] || parole.slice(1).find((t, i, a) => !opzione(t) && !/^-[mc]$/.test(a[i - 1] || ''));
      lanciato = file ? posto(file, c) : null;
      const candidati = [lanciato, { assoluto: cartellaDiLavoro(c) }].filter((x) => x && x.assoluto);
      const da = candidati.map((x) => arrivato(x.assoluto, c)).find(Boolean);
      if (da) d = peggiore(d, conFiducia(det, da.autore, c, da.scaricato ? 'file' : 'progetto'));
    }

    // Il cestino prima di sostituire; quando non si sa quali file, come cancellare per sempre.
    if (det.motivo === P.SOVRASCRIVE && c.note && c.note.sostituiti.length) {
      for (const f of c.note.sostituiti.splice(0)) c.note.cestino.add(f);
      // Una copia o uno spostamento torna al 2 delle modifiche; chi era già 3 per conto suo (tee, Set-Content) resta lì.
      if (costoDi(d) === 3 && !det.restaTre) d = metti(d, 2, M.cestino);
      else if (costoDi(d) < 4 && !SCARICANO.has(d.motivoCosto)) d = metti(d, costoDi(d), M.cestino);
    } else if (det.motivo === P.PUO_SOVRASCRIVERE) d = almeno(d, 4, M.sovrascriveIgnoto);

    // Dove scrive e cosa legge: le porte d'ingresso valgono 4 a chi scrive, i posti delicati 3 a chi li legge.
    const scrivente = scrive(det) || (inst && costoDi(d) >= 2) || prog === 'wget' || prog === 'curl' && SCARICANO.has(d.motivoCosto);
    if (scrivente && c.note) c.note.scrive = true;
    // Lanciare un programma dalla cartella dei propri programmi, o stando lì, non ci scrive: né il suo file né i suoi
    // argomenti (`mio.py uno`) sono scritti. Di un programma che non si conosce il nome che riceve può esserlo.
    const qui = c.cwd && c.cwd.segs ? posto(cartellaDiLavoro(c), c) : null;
    // Un comando scritto per intero (`sh -c "cp a ls"`) può scriverci, e nessun altro lo misura da questa cartella.
    const inRiga = det.motivo === MOTIVI.shell && parole.some((t) => /^(?:-[a-z]*c|-command|\/c)$/i.test(t));
    const lancia = !inRiga && (inst ? !!inst.lancio : ESEGUONO.has(det.motivo));
    const suoi = P.daiProgrammi(prog, parole, det, inst);
    const quiNo = !!qui && qui.programmi && (lancia || !suoi.qui);
    const eDelLancio = (t, p) => lancia && (!!lancio || det.motivo !== MOTIVI.programma) && p.programmi
      && ((lanciato && p.assoluto === lanciato.assoluto) || (quiNo && !/^(?:[~/\\$%]|[A-Za-z]:)/.test(t) && dentro(p.assoluto, qui.assoluto, c)));
    const nominati = parole.slice(1).flatMap((t) => [t, ...(/^[-/][^=:]*[=:](.+)$/.exec(t) || []).slice(1)]).map((t) => [t, posto(t, c)])
      .filter(([t, p]) => p && !eDelLancio(t, p));
    const posti = nominati.map(([, p]) => p);
    // Chi copia o archivia scrive solo nella meta: le chiavi da cui legge restano una lettura delicata, non un ingresso.
    const meta = scrittoSolo(prog, parole);
    const scritti = meta ? meta.map((t) => posto(t, c)).filter(Boolean)
      : nominati.filter(([t, p]) => !p.programmi || suoi.nomi(t)).map(([, p]) => p);
    if (meta && c.note) for (const p of posti) if (!scritti.some((s) => s.assoluto === p.assoluto)) c.note.soloLetti.add(p.assoluto);
    if (scrivente && (meta || prog === 'tee') && scritti.some((p) => P.eDisco(p.assoluto))) return metti(d, 4, P.MOTIVO_DISCO);
    // Dove il `cd` di prima avrebbe dovuto fallire non scrive nessuno: conta la cartella in cui il comando parte.
    if (scrivente && !c.cdFallito && (scritti.some((p) => p.ingresso) || (qui && qui.ingresso && !quiNo))) d = almeno(d, 4, M.ingresso);
    // Spostarsi in una cartella delicata non legge niente: conta quello che si fa dopo, lì dentro.
    else if ((!P.SPOSTAMENTI.has(prog) && posti.some((p) => p.delicato)) || (qui && qui.delicato && parole.length === 1 && P.ELENCHI.has(prog))) d = almeno(d, 3, M.delicato);
    return d;
  }

  // Pezzi che il livello non separa (tubi con un pezzo che non legge, redirezioni, `&`): il livello resta, il costo sale.
  function costoDeiPezzi(pezzi, c, base) {
    let d = base;
    for (const p of pezzi) {
      const t = String(p).replace(/\d?>>?\s*(?:"[^"]*"|'[^']*'|[^\s;&|<>()]+)/g, ' ').replace(/<\s*(?:"[^"]*"|'[^']*'|[^\s;&|<>()]+)/g, ' ').trim();
      if (!t || /[`]|\$\(|\$\{/.test(t)) continue;
      try { d = peggiore(d, P.classifyOneDet(t, c)); } catch (_) { /* il livello del pezzo resta quello della base */ }
    }
    return d;
  }

  const noteVuote = () => ({ esce: new Set(), cestino: new Set(), sostituiti: [], servono: new Map(), fiducia: new Map(), arrivati: [], risponde: [], interne: [], scrive: false, altrui: false, soloLetti: new Set(), lanciati: new Map(), cambiati: new Set(), cambia: false, lancioIgnoto: false });

  // Dove scrive un programma che legge da una parte e scrive dall'altra: null se non si sa (allora conta ogni parola).
  function scrittoSolo(prog, parole) {
    const a = parole.slice(1);
    if (prog === 'tar') {
      const crea = a.some((t, i) => (i === 0 && /^[A-Za-z]*c[A-Za-z]*$/.test(t)) || /^-[A-Za-z]*c/.test(t) || t === '--create');
      if (!crea) return null;
      for (let i = 0; i < a.length; i++) {
        if (/^--file=/.test(a[i])) return [a[i].slice(7)];
        if ((i === 0 && /^[A-Za-z]*f$/.test(a[i])) || /^-[A-Za-z]*f$/.test(a[i]) || a[i] === '--file') return a[i + 1] && a[i + 1] !== '-' ? [a[i + 1]] : [];
      }
      return [];
    }
    if (/^(?:zip|7z|7za|7zz)$/.test(prog)) {
      const ops = a.filter((t) => t === '-' || !t.startsWith('-'));
      const archivio = prog === 'zip' ? ops[0] : /^a$/i.test(ops[0] || '') ? ops[1] : null;
      return archivio == null ? null : archivio === '-' ? [] : [archivio];
    }
    if (/^(?:base64|xxd)$/.test(prog)) return a.some((t) => /^-[A-Za-z]*o|^--output/.test(t)) ? null : [];
    if (/^(?:cp|install|scp|copy|copy-item|cpi)$/.test(prog)) {
      if (a.some((t) => /^-[A-Za-z]*t|^--target-directory|^-destination/i.test(t))) return null;
      const ops = a.filter((t) => !t.startsWith('-'));
      return ops.length >= 2 ? [ops[ops.length - 1]] : null;
    }
    return null;
  }

  // Le redirezioni scrivono dove dice il testo dopo `>`: una porta d'ingresso vale 4, un file che c'è già va nel cestino.
  const REDIREZIONE = /(?:^|[^<>&\d])(?:\d|&)?(>>?)\|?\s*("[^"]*"|'[^']*'|[^\s;&|<>()]+)/g;
  // Di una scrittura su file si sa il posto prima di lanciarla?
  const metaNota = (t, c) => !!t && !t.startsWith('&') && !/[$`%*?{]/.test(t) && (P.eDispositivo(t, c) || !!posto(t, c));
  // Il comando senza le sue scritture su file, quando di ognuna si sa il posto (#4501): scrivere un file costa 2, e il
  // resto si misura da solo. '' se non ce ne sono, se una meta non si legge o se è git a leggerla (impostazioni, hook).
  // In sh, bash e zsh lo fa l'albero (misuraRimandi in cmdAlbero.js).
  function senzaScritture(cmd, c) {
    let tutte = !P.toccaIlCuoreDiGit(cmd, c);
    const resto = String(cmd).replace(REDIREZIONE, (m, segno, meta) => {
      if (!metaNota(meta.replace(/^["']|["']$/g, ''), c)) tutte = false;
      return /^[^<>&\d]/.test(m) ? m[0] : ' ';
    }).trim();
    return tutte && resto !== String(cmd).trim() ? resto : '';
  }
  function redirezioni(cmd, c, note) {
    let costo = 0;
    let motivo = '';
    for (const m of String(cmd).matchAll(REDIREZIONE)) {
      const t = m[2].replace(/^["']|["']$/g, '');
      if (!t || t.startsWith('&') || P.eDispositivo(t, c)) continue;
      const p = posto(t, c);
      if (!p) continue;
      if (p.ingresso || P.eDisco(p.assoluto)) { costo = 4; motivo = p.ingresso ? M.ingresso : P.MOTIVO_DISCO; }
      let stato = null;
      try { stato = m[1] === '>' && c.esiste ? c.esiste(p.assoluto) : null; } catch (_) { stato = null; }
      if (stato === 'file') note.cestino.add(p.assoluto);
    }
    return { costo, motivo };
  }

  // .NET in una riga di PowerShell (`[IO.File]::WriteAllText("f", …)`, `[IO.File]::Copy(a, "f", $true)`): la forma
  // non si legge a pezzi, ma il file che sostituisce sì. Uno che c'è va nel cestino; uno che non si sa dove sia vale 4.
  const NET_SCRIVE = /\[(?:system\.)?io\.file\]::(writeall(?:text|lines|bytes)|create|copy|move|replace)\s*\(\s*(?:["']([^"']*)["']|[^,)]*)(?:\s*,\s*(?:["']([^"']*)["']|[^,)]*))?/gi;
  function scrittureNet(cmd, c, note) {
    let costo = 0;
    let motivo = '';
    if (!c.win || c.shell === 'cmd') return { costo, motivo };
    for (const m of String(cmd).matchAll(NET_SCRIVE)) {
      const f = /^(?:copy|move|replace)$/i.test(m[1]) ? m[3] : m[2];
      const p = f ? posto(f, c) : null;
      let stato = 'ignoto';
      try { stato = p && c.esiste ? c.esiste(p.assoluto) : 'ignoto'; } catch (_) { stato = 'ignoto'; }
      if (p && p.ingresso) { costo = 4; motivo = M.ingresso; } else if (stato === 'file') { note.cestino.add(p.assoluto); if (costo < 3) { costo = 3; motivo = M.cestino; } } else if (stato !== null) { costo = 4; motivo = M.sovrascriveIgnoto; }
    }
    return { costo, motivo };
  }

  // Il costo si aggiunge al livello in cmdScript.js, che sa quali file il pezzo lancia.
  Object.assign(P, { detSenzaCosto: P.classifyOneDet, scaricaELancia, righeDi, prima, operandiLetti, fileDellaShell, SCARICA, PORTE: { inCasa: INGRESSO_IN_CASA.concat(PROGRAMMI_IN_CASA), diSistema: INGRESSO_DI_SISTEMA, profiliPs: PROFILI_PS }, LANCIANO_ALTRI, shellLanciata, leggeLoStdin, SCARICANO_ALTRI, gitParti, scaricatoDa, costoPezzo, costoDeiPezzi, scaricatiNelTubo, scrittureNet, postoDelComando: posto, MOTIVI_COSTO: M, noteVuote, redirezioni, senzaScritture, metaNota, scriveIlDet: scrive, costoScaricaELancia, costoSpedizioniDalTesto });
})(typeof globalThis !== 'undefined' ? globalThis : self);
