// Parte di cmdClassify.js (#2493): le sovrascritture (#892.2), il livello di un comando letto come lo riceve il programma, il `cd`.
// Non pubblica niente per conto suo: si registra su SN_CMD_PARTI, e la compone cmdClassify.js, dove stanno le regole.
// Si carica dopo cmdBase.js, cmdGit.js e cmdPerimetro.js, da cui prende al caricamento.
(function (global) {
  'use strict';
  const P = global.SN_CMD_PARTI;
  const {
    dove, assolutoDi, pezzi, JOLLY, shellPosix, opzioneLunga, valoreDuePunti, parametro, programOf, dequote, argomenti,
    uniqUscita, treeUscita, gitUscita, forsePowerShell, graffe, gitScriveFile, perimetroDi, cartellaDa, nomeNorm, nomeCorto, peggiore,
    GIT_GLOBALI_INNOCUE, TRE,
  } = P;
  // Da una parte caricata dopo: si cerca alla chiamata, perché classifyOne e segmentIsRead si chiamano a vicenda.
  const classifyOneDettaglio = (raw, shell, c) => P.classifyOneDettaglio(raw, shell, c);
  // Lo stato di un percorso sul disco per chi lo misura altrove (rg: un file o una cartella intera).
  P.statoDi = (p, c) => statoDi(p, c);

  // ── Sovrascritture (#892.2) ───────────────────────────────────────────────
  // Una copia, uno spostamento o un archivio scritti su un file che c'è già lo sostituiscono o lo svuotano, e quello
  // di prima non torna: costo 3, per l'utente come per Filo. Se ci sia lo dice il disco, `c.esiste` del main, che qui
  // si chiede solo per percorsi locali; senza sonda il livello resta quello del programma.
  const SOVRASCRIVE = "sovrascrive un file che c'è già, e quello di prima si perde";
  const PUO_SOVRASCRIVERE = "può sovrascrivere dei file che ci sono già, e quello di prima si perde";

  // `/dev/null`, `NUL` e lo schermo sono dispositivi: scriverci non sostituisce un file, e nel cestino non ci vanno (#3599).
  P.eDispositivo = (p, c) => /^\/dev\/(?:null|stdout|stderr|tty)$/.test(p) || (!!c.win && /^(?:nul:?|\$null)$/i.test(p));

  function statoDi(p, c) {
    if (P.eDispositivo(String(p || ''), c)) return null;
    const r = dove(String(p || ''), c);
    if (!r || typeof r !== 'object') return 'ignoto';
    let s = null;
    try { s = c.esiste(assolutoDi(r, c)); } catch (_) { s = 'ignoto'; }
    return s === 'file' || s === 'cartella' || s === null ? s : 'ignoto';
  }
  const nomeDi = (p) => pezzi(p).pop() || '';
  const unisci = (cartella, nome) => `${String(cartella).replace(/[\\/]+$/, '')}/${nome}`;

  // `sorgenti` vanno in `dest`: dentro, se è una cartella (o `inCartella`), altrimenti al suo posto.
  // I file che la copia sostituirebbe finiscono in `c.note.sostituiti`: il costo li manda prima nel cestino (#1313).
  // Con le sorgenti che devono esserci: se una manca la copia fallisce, e il file non va nel cestino per niente (#1313).
  function sostituito(p, c, sorgenti = []) {
    const r = dove(String(p || ''), c);
    if (c.note && r && typeof r === 'object') {
      const assoluto = assolutoDi(r, c);
      c.note.sostituiti.push(assoluto);
      const servono = sorgenti.filter((s) => s && !JOLLY.test(s) && s !== '$ignoto').map((s) => dove(String(s), c)).filter((x) => x && typeof x === 'object').map((x) => assolutoDi(x, c));
      if (servono.length && c.note.servono) c.note.servono.set(assoluto, servono);
    }
    return SOVRASCRIVE;
  }
  function copiaSovrascrive(sorgenti, dest, c, { inCartella = false, maiDentro = false } = {}) {
    const sd = statoDi(dest, c);
    if (sd === 'ignoto') return PUO_SOVRASCRIVERE;
    // Una cartella al posto di cui si scrive non va nel cestino da sola: non si sa cosa ci finisce sopra.
    if (!inCartella && (sd !== 'cartella' || maiDentro)) return sd === 'file' ? sostituito(dest, c, sorgenti) : sd ? PUO_SOVRASCRIVERE : '';
    if (sd !== 'cartella') return '';
    let motivo = '';
    for (const s of sorgenti) {
      const nome = nomeDi(s);
      if (!nome || JOLLY.test(s) || nome === '.' || nome === '..') return PUO_SOVRASCRIVERE;
      const st = statoDi(unisci(dest, nome), c);
      if (st === 'file') motivo = sostituito(unisci(dest, nome), c, [s]);
      // Una cartella che c'è già si fonde: i file con lo stesso nome dentro si sostituiscono.
      else if (st) return PUO_SOVRASCRIVERE;
    }
    return motivo;
  }

  // Lo stile della riga: PowerShell (cp e mv sono Copy-Item e Move-Item), cmd (opzioni con la barra) o POSIX.
  function stileDi(c) {
    if (!c.win || shellPosix(c)) return 'posix';
    return c.shell === 'cmd' ? 'cmd' : 'powershell';
  }

  function copiaPosix(testi, c, { forza = null } = {}) {
    let target = null;
    let noClobber = false;
    let maiDentro = false;
    let forzato = false;
    const ops = [];
    let fine = false;
    for (let i = 0; i < testi.length; i++) {
      const t = testi[i];
      if (fine || !t.startsWith('-') || t === '-') { ops.push(t); continue; }
      if (t === '--') { fine = true; continue; }
      if (t.startsWith('--')) {
        const [nome, ...v] = t.split('=');
        if (nome === '--target-directory') target = v.length ? v.join('=') : testi[++i];
        else if (nome === '--no-clobber' || (nome === '--update' && /^none/.test(v.join('=')))) noClobber = true;
        else if (nome === '--no-target-directory') maiDentro = true;
        else if (opzioneLunga(nome, 'force', 2) != null) forzato = true;
        else if (nome === '--suffix' && !v.length) i += 1;
        continue;
      }
      for (let k = 1; k < t.length; k++) {
        const ch = t[k];
        if (ch === 'n') noClobber = true;
        else if (ch === 'T') maiDentro = true;
        else if (ch === 'f') forzato = true;
        else if (ch === 't' || ch === 'S') {
          const valore = t.slice(k + 1) || testi[++i];
          if (ch === 't') target = valore;
          break;
        }
      }
    }
    if (forza && !forzato) return '';
    if (noClobber && !forza) return '';
    if (target != null) return ops.length ? copiaSovrascrive(ops, target, c, { inCartella: true }) : '';
    if (ops.length < 2) return '';
    return copiaSovrascrive(ops.slice(0, -1), ops[ops.length - 1], c, { maiDentro });
  }

  function copiaCmd(prog, testi, c) {
    const ops = testi.filter((t) => !/^\/[-A-Za-z0-9:]+$/.test(t));
    if (!ops.length) return '';
    // Con un operando solo la copia arriva nella cartella di lavoro, col suo nome.
    if (ops.length === 1) return prog === 'move' ? '' : copiaSovrascrive(ops, '.', c, { inCartella: true });
    const sorgenti = ops.slice(0, -1).flatMap((s) => s.split('+')).filter(Boolean);
    // xcopy legge un `*` in coda alla meta come «è un file», senza chiedere: il file è quello senza l'asterisco.
    const dest = prog === 'xcopy' ? ops[ops.length - 1].replace(/\*$/, '') : ops[ops.length - 1];
    // cmd copia il CONTENUTO di una cartella dentro l'altra: quali nomi, non si sa.
    if (sorgenti.some((s) => statoDi(s, c) === 'cartella') && statoDi(dest, c) === 'cartella') return PUO_SOVRASCRIVERE;
    return copiaSovrascrive(sorgenti, dest, c);
  }

  // `-Path` e `-LiteralPath` le sorgenti, `-Destination` la meta; il resto con un valore cambia quali file: non si sa.
  const PS_INTERRUTTORI = ['force', 'recurse', 'container', 'passthru', 'confirm', 'verbose', 'debug'];
  function copiaPowerShell(testi, c) {
    const sorgenti = [];
    let dest = null;
    const posizionali = [];
    for (let i = 0; i < testi.length; i++) {
      const t = testi[i];
      if (!/^-[A-Za-z]/.test(t)) { posizionali.push(t); continue; }
      const legato = valoreDuePunti(t);
      const valore = () => (legato != null ? legato : testi[++i]);
      if (parametro(t, 'destination', 1)) dest = valore();
      else if (parametro(t, 'literalpath', 1) || parametro(t, 'path', 1)) sorgenti.push(...String(valore() || '').split(','));
      else if (parametro(t, 'whatif', 1)) return '';
      else if (!PS_INTERRUTTORI.some((n) => parametro(t, n, 2))) return PUO_SOVRASCRIVERE;
    }
    for (const p of posizionali) {
      if (!sorgenti.length) sorgenti.push(...p.split(','));
      else if (dest == null) dest = p;
      else return PUO_SOVRASCRIVERE;
    }
    if (!sorgenti.length) return '';
    return copiaSovrascrive(sorgenti, dest == null ? '.' : dest, c, { inCartella: dest == null });
  }

  // tar: crea l'archivio dato con f (sovrascrivendolo), estrae sopra i file che trova se non gli si dice di tenerli.
  function tarSovrascrive(testi, c) {
    let modo = '';
    let archivio = null;
    let tiene = false;
    let cartella = null;
    const daLeggere = [];
    const lettere = (s, attaccato) => {
      for (let k = 0; k < s.length; k++) {
        const ch = s[k];
        if ('cxtruAd'.includes(ch) && !modo) modo = ch;
        else if (ch === 'k' || ch === 'O') tiene = true;
        else if (ch === 'f' || ch === 'C' || ch === 'T' || ch === 'X' || ch === 'b' || ch === 'L' || ch === 'H') {
          const resto = attaccato ? s.slice(k + 1) : '';
          if (resto) { if (ch === 'f') archivio = resto; if (ch === 'C') cartella = resto; return; }
          daLeggere.push(ch);
          if (attaccato) return;
        }
      }
    };
    for (let i = 0; i < testi.length; i++) {
      const t = testi[i];
      if (daLeggere.length) { const ch = daLeggere.shift(); if (ch === 'f') archivio = t; if (ch === 'C') cartella = t; continue; }
      if (t.startsWith('--')) {
        const [nome, ...v] = t.split('=');
        const valore = () => (v.length ? v.join('=') : testi[++i]);
        if (nome === '--create') modo = modo || 'c';
        else if (nome === '--extract' || nome === '--get') modo = modo || 'x';
        else if (nome === '--file') archivio = valore();
        else if (nome === '--directory') cartella = valore();
        else if (/^--(keep-old-files|skip-old-files|to-stdout|keep-newer-files)$/.test(nome)) tiene = true;
        else if (/^--(files-from|exclude-from|blocking-factor|tape-length|use-compress-program)$/.test(nome) && !v.length) i += 1;
        continue;
      }
      if (t.startsWith('-') && t.length > 1) { lettere(t.slice(1), true); continue; }
      if (i === 0 && /^[A-Za-z]+$/.test(t)) { lettere(t, false); continue; }
    }
    if (modo === 'c') return archivio && archivio !== '-' ? copiaSovrascrive([], archivio, c, { maiDentro: true }) : '';
    if (modo === 'x') return tiene ? '' : estraeDove(cartella, c);
    return '';
  }

  // Estrarre in una cartella che non c'è ancora (o che nasce nello stesso comando) non sostituisce niente (#1313).
  function estraeDove(cartella, c) {
    return cartella != null && cartella !== '$ignoto' && statoDi(cartella, c) === null ? '' : PUO_SOVRASCRIVERE;
  }

  function sovrascrive(raw, c) {
    if (!c.esiste) return '';
    const prog = programOf(dequote(raw));
    const testi = argomenti(raw, c).slice(1).map((a) => (a.variabile || a.ignoto ? '$ignoto' : a.testo));
    const opzione = (re) => testi.some((t) => re.test(t));
    const stile = stileDi(c);
    switch (prog) {
      case 'cp': case 'mv': case 'copy': case 'move': case 'xcopy':
        if (stile === 'powershell') return copiaPowerShell(testi, c);
        if (stile === 'cmd') return copiaCmd(prog, testi, c);
        return copiaPosix(testi, c);
      case 'ln':
        return copiaPosix(testi, c, { forza: true });
      case 'uniq': case 'tree': case 'git': {
        const dest = { uniq: uniqUscita, tree: treeUscita, git: gitUscita }[prog](testi);
        if (dest == null) return '';
        return dest ? copiaSovrascrive([], dest, c, { maiDentro: true }) : PUO_SOVRASCRIVERE;
      }
      case 'robocopy': {
        const ops = testi.filter((t) => !t.startsWith('/'));
        return ops.length >= 2 && statoDi(ops[1], c) !== null ? PUO_SOVRASCRIVERE : '';
      }
      case 'tar':
        return tarSovrascrive(testi, c);
      case 'zip': {
        const ops = [];
        for (let i = 0; i < testi.length; i++) {
          if (/^-(b|n|t|tt|P|O|x|i)$/.test(testi[i])) i += 1;
          else if (!testi[i].startsWith('-')) ops.push(testi[i]);
        }
        // `zip - file` scrive l'archivio sullo standard output: nessun file.
        if (ops[0] === '-') return '';
        return ops.length ? copiaSovrascrive([], /\.[^\\/]+$/.test(ops[0]) ? ops[0] : `${ops[0]}.zip`, c, { maiDentro: true }) : '';
      }
      case 'unzip': {
        const d = testi.indexOf('-d');
        return opzione(/^-[A-Za-z]*o/) ? estraeDove(d >= 0 ? testi[d + 1] : null, c) : '';
      }
      case 'file': {
        let magia = 'magic';
        // Come la legge file: `--mag=x`, `-Cm x`, `-Cmx`; dopo `-e`, `-f`, `-F` o `-P` il resto del gruppo è il loro valore.
        testi.forEach((t, i) => {
          const lunga = opzioneLunga(t, 'magic-file', 2);
          if (lunga != null) { magia = lunga || testi[i + 1] || ''; return; }
          if (!/^-[^-]/.test(t)) return;
          for (let k = 1; k < t.length; k++) {
            if (t[k] === 'm') { magia = t.slice(k + 1) || testi[i + 1] || ''; return; }
            if ('efFP'.includes(t[k])) return;
          }
        });
        return magia && !magia.includes(':') ? copiaSovrascrive([], `${nomeDi(magia)}.mgc`, c, { maiDentro: true }) : PUO_SOVRASCRIVERE;
      }
      case 'gzip': case 'gunzip':
        return opzione(/^-[A-Za-z]*f/) || testi.some((t) => opzioneLunga(t, 'force', 2) != null) ? PUO_SOVRASCRIVERE : '';
      case 'rename':
        // Il `rename` di Linux sostituisce un file che c'è già; `ren` di Windows no, e lì `rename` è lui.
        return stile === 'posix' && !opzione(/^-[A-Za-z]*[no]|^--(no-act|no-overwrite)$/) ? PUO_SOVRASCRIVERE : '';
      default:
        return '';
    }
  }

  // Chi scrive sopra un file senza essere una copia (#1313): scaricare con un nome, tee, dd, sort -o, le cmdlet di
  // PowerShell che scrivono o estraggono. Il livello resta 3; il costo manda nel cestino il file che c'è già.
  const nomeDaIndirizzo = (u) => String(u || '').replace(/[?#].*$/, '').split('/').slice(3).filter(Boolean).pop() || '';
  function valoriPs(testi, conValore) {
    const posizionali = [];
    const opz = {};
    for (let i = 0; i < testi.length; i++) {
      const t = testi[i];
      if (!/^-[A-Za-z]/.test(t)) { posizionali.push(t); continue; }
      const nome = t.slice(1).replace(/:.*$/, '').toLowerCase();
      const legato = valoreDuePunti(t);
      const chiave = conValore.find((n) => n === nome || (nome.length >= 2 && n.startsWith(nome))) || nome;
      if (conValore.includes(chiave)) opz[chiave] = legato != null ? legato : testi[++i];
      else opz[chiave] = true;
    }
    return { posizionali, opz };
  }
  // Dove scrivono curl e wget, letto in un posto solo per il cestino e per ciò che arriva da fuori (#1313):
  // { url, file (null se nessuno: curl stampa a schermo), sostituisce (scrive sopra un file che c'è col suo nome) }.
  // Le opzioni corte si possono attaccare (`-fsSLo f`, `-qO f`): quella che prende un valore chiude il gruppo.
  // Un'opzione messa qui per sbaglio sposta la lettura di tutte le parole dopo: si copia da `curl --help all` e `wget --help`.
  const CURL_CON_VALORE = 'AbCcDdEeFHKmoPQrTtUuwXxYyz';
  const WGET_CON_VALORE = 'aABDeIiloOPQRtTUwX';
  const lunghe = (nomi) => new RegExp(`^--(?:${nomi.replace(/\./g, '\\.').replace(/ /g, '|')})$`);
  const CURL_LUNGHE_CON_VALORE = lunghe('abstract-unix-socket alt-svc aws-sigv4 cacert capath cert cert-type ciphers config connect-timeout connect-to '
    + 'continue-at cookie cookie-jar create-file-mode crlfile curves data data-ascii data-binary data-raw data-urlencode delegation dns-interface '
    + 'dns-ipv4-addr dns-ipv6-addr dns-servers doh-url dump-header egd-file engine etag-compare etag-save expect100-timeout form form-string ftp-account '
    + 'ftp-alternative-to-user ftp-method ftp-port ftp-ssl-ccc-mode happy-eyeballs-timeout-ms header hostpubmd5 hostpubsha256 hsts interface ipfs-gateway '
    + 'json keepalive-time key key-type krb libcurl limit-rate local-port login-options mail-auth mail-from mail-rcpt max-filesize max-redirs max-time '
    + 'netrc-file noproxy oauth2-bearer output output-dir parallel-max pass pinnedpubkey preproxy proto proto-default proto-redir proxy proxy-cacert '
    + 'proxy-capath proxy-cert proxy-cert-type proxy-ciphers proxy-crlfile proxy-header proxy-key proxy-key-type proxy-pass proxy-pinnedpubkey '
    + 'proxy-service-name proxy-tls13-ciphers proxy-tlsauthtype proxy-tlspassword proxy-tlsuser proxy-user proxy1.0 pubkey quote random-file range rate '
    + 'referer request request-target resolve retry retry-delay retry-max-time sasl-authzid service-name socks4 socks4a socks5 socks5-gssapi-service '
    + 'socks5-hostname speed-limit speed-time stderr telnet-option tftp-blksize time-cond tls-max tls13-ciphers tlsauthtype tlspassword tlsuser trace '
    + 'trace-ascii trace-config unix-socket upload-file url url-query user user-agent variable write-out');
  const WGET_LUNGHE_CON_VALORE = lunghe('output-document directory-prefix output-file append-output input-file tries timeout dns-timeout connect-timeout '
    + 'read-timeout wait waitretry quota limit-rate bind-address user password http-user http-password ftp-user ftp-password proxy-user proxy-password header '
    + 'user-agent referer post-data post-file body-data body-file method load-cookies save-cookies execute level accept reject domains exclude-domains '
    + 'include-directories exclude-directories base ca-certificate ca-directory certificate private-key max-redirect');
  function doveScarica(prog, testi) {
    const curl = prog === 'curl';
    const corte = curl ? CURL_CON_VALORE : WGET_CON_VALORE;
    let file = null;
    let cartella = '';
    let remoto = false;
    let dalServer = false;
    let url = '';
    for (let i = 0; i < testi.length; i++) {
      const t = String(testi[i]);
      if (/^--/.test(t)) {
        const [n, ...v] = t.split('=');
        const valore = () => (v.length ? v.join('=') : testi[++i]);
        if (curl && n === '--output') file = valore();
        else if (curl && n === '--output-dir') cartella = valore();
        else if (curl && n === '--url') url = url || valore();
        else if (curl && (n === '--remote-name' || n === '--remote-name-all')) remoto = true;
        else if (curl && n === '--remote-header-name') dalServer = true;
        else if (!curl && n === '--output-document') file = valore();
        else if (!curl && n === '--directory-prefix') cartella = valore();
        else if (!curl && n === '--timestamping') remoto = true;
        else if (!v.length && (curl ? CURL_LUNGHE_CON_VALORE : WGET_LUNGHE_CON_VALORE).test(n)) i += 1;
        continue;
      }
      if (/^-[^-]/.test(t)) {
        // wget ha opzioni di due lettere che cominciano con n (`-nc`, `-nv`, `-nd`): nessuna prende un valore.
        if (!curl && /^-n[a-zA-Z]$/.test(t)) continue;
        for (let k = 1; k < t.length; k++) {
          const ch = t[k];
          if (ch === 'O' && curl) { remoto = true; continue; }
          if (ch === 'J' && curl) { dalServer = true; continue; }
          if (ch === 'N' && !curl) { remoto = true; continue; }
          if (!corte.includes(ch)) continue;
          const valore = t.slice(k + 1) || testi[++i];
          if (ch === 'o' && curl) file = valore;
          else if (ch === 'O' && !curl) file = valore;
          else if (ch === 'P' && !curl) cartella = valore;
          break;
        }
        continue;
      }
      if (!url) url = /^[a-z][a-z0-9+.-]*:\/\//i.test(t) ? t : `http://${t}`;
    }
    if (!url) return { url: '', file: null, sostituisce: false };
    // `-J` sceglie il nome dalla risposta: non si sa quale, e curl non scrive sopra un file che c'è.
    if (curl && dalServer && file == null) return { url, file: null, sostituisce: false };
    const nome = file != null ? file : (remoto || !curl) ? (nomeDaIndirizzo(url) || 'index.html') : '';
    if (!nome || nome === '-') return { url, file: null, sostituisce: false };
    const dentroCartella = cartella && (file == null || !/^[\\/~]|^[A-Za-z]:/.test(nome));
    // wget senza -O, -N non sostituisce: un nome che c'è diventa `nome.1`.
    return { url, file: dentroCartella ? unisci(cartella, nome) : nome, sostituisce: file != null || remoto };
  }
  P.doveScarica = (prog, testi) => doveScarica(prog, testi);
  // Le opzioni che prendono la parola dopo, per chi deve sapere cosa sia quella parola (cmdDatiFilo.js).
  P.OPZIONI_CON_VALORE = {
    curl: { corte: CURL_CON_VALORE, lunghe: CURL_LUNGHE_CON_VALORE }, wget: { corte: WGET_CON_VALORE, lunghe: WGET_LUNGHE_CON_VALORE },
  };

  function scriveSopra(raw, c) {
    if (!c.esiste) return '';
    const prog = programOf(dequote(raw));
    const testi = argomenti(raw, c).slice(1).map((a) => (a.variabile || a.ignoto ? '$ignoto' : a.testo));
    const meta = (p) => (p ? copiaSovrascrive([], p, c, { maiDentro: true }) : '');
    const stile = stileDi(c);
    if (prog === 'curl' || prog === 'wget') {
      const d = doveScarica(prog, testi);
      return d.sostituisce ? meta(d.file) : '';
    }
    if (prog === 'tee') {
      if (testi.some((t) => t === '-a' || t === '--append')) return '';
      let motivo = '';
      for (const t of testi.filter((x) => !x.startsWith('-'))) { const m = meta(t); if (m === PUO_SOVRASCRIVERE) return m; motivo = m || motivo; }
      return motivo;
    }
    if (prog === 'dd') {
      const of = testi.find((t) => t.startsWith('of='));
      return of && !testi.some((t) => /^conv=.*notrunc/.test(t)) ? meta(of.slice(3)) : '';
    }
    if (prog === 'sort') {
      for (let i = 0; i < testi.length; i++) {
        const t = testi[i];
        if (t === '-o' || t === '--output') return meta(testi[i + 1]);
        if (t.startsWith('--output=')) return meta(t.slice(9));
        if (/^-[A-Za-z]*o./.test(t)) return meta(t.slice(t.indexOf('o') + 1));
      }
      return '';
    }
    if (prog === '7z' || prog === '7za' || prog === '7zz') {
      const o = testi.find((t) => /^-o./.test(t));
      return /^[xe]$/i.test(testi[0] || '') && testi.some((t) => /^-(?:y|aoa)$/i.test(t)) ? estraeDove(o ? o.slice(2) : null, c) : '';
    }
    // Svuotare un file (`truncate -s 0 f`): il contenuto di prima si perde come sovrascrivendolo.
    if (prog === 'truncate') {
      const files = [];
      for (let i = 0; i < testi.length; i++) {
        if (/^-[sr]$|^--(?:size|reference)$/.test(testi[i])) i += 1;
        else if (!testi[i].startsWith('-')) files.push(testi[i]);
      }
      let motivo = '';
      for (const f of files) { const m = meta(f); if (m === PUO_SOVRASCRIVERE) return m; motivo = m || motivo; }
      return motivo;
    }
    // install e rsync fra due posti del disco copiano come cp; rsync verso un altro computer non tocca file di qui.
    if (prog === 'install' || prog === 'rsync') {
      const ops = [];
      for (let i = 0; i < testi.length; i++) {
        const t = testi[i];
        if (prog === 'install' && /^-[mogSt]$/.test(t)) { if (t === '-t') return ops.length ? '' : PUO_SOVRASCRIVERE; i += 1; continue; }
        if (prog === 'install' && t === '-d') return '';
        if (prog === 'rsync' && /^-[ef]$|^--(?:rsh|filter|exclude|include|exclude-from|include-from|files-from|backup-dir|suffix|partial-dir|temp-dir|chmod|chown|password-file|port|rsync-path|log-file)$/.test(t)) { i += 1; continue; }
        if (!t.startsWith('-')) ops.push(t);
      }
      if (ops.length < 2 || ops.some((t) => /^(?:[\w.-]+@)?[\w.-]+:/.test(t) && !/^[A-Za-z]:(?:[\\/]|$)/.test(t))) return '';
      if (prog === 'rsync' && testi.some((t) => /^--(?:ignore-existing|backup)$|^-[A-Za-z]*b/.test(t))) return '';
      return copiaSovrascrive(ops.slice(0, -1), ops[ops.length - 1], c);
    }
    // Gli scaricamenti di Windows su un file col suo nome: certutil con -f, bitsadmin.
    if (prog === 'certutil' && testi.some((t) => /^[-/]urlcache$/i.test(t))) {
      if (!testi.some((t) => /^[-/]f$/i.test(t))) return '';
      const ops = testi.filter((t) => !/^[-/][A-Za-z]+$/.test(t));
      const u = ops.findIndex((t) => /^[a-z][a-z0-9+.-]*:\/\//i.test(t));
      return u >= 0 ? meta(ops[u + 1] || nomeDaIndirizzo(ops[u])) : '';
    }
    if (prog === 'bitsadmin' && testi.some((t) => /^\/(?:transfer|addfile)$/i.test(t))) {
      const u = testi.findIndex((t) => /^[a-z][a-z0-9+.-]*:\/\//i.test(t));
      return u >= 0 && testi[u + 1] ? meta(testi[u + 1]) : '';
    }
    if (stile !== 'powershell') return '';
    switch (prog) {
      case 'clear-content': case 'clc': {
        const { posizionali, opz } = valoriPs(testi, ['path', 'literalpath', 'filter', 'include', 'exclude', 'stream', 'credential']);
        return meta(opz.path || opz.literalpath || posizionali[0]);
      }
      case 'start-bitstransfer': {
        const { posizionali, opz } = valoriPs(testi, ['source', 'destination', 'displayname', 'description', 'priority', 'transfertype', 'credential', 'proxyusage', 'proxylist', 'authentication']);
        const sorgente = opz.source || posizionali[0];
        return meta(opz.destination || (opz.source ? posizionali[0] : posizionali[1]) || nomeDaIndirizzo(sorgente));
      }
      case 'set-content': {
        const { posizionali, opz } = valoriPs(testi, ['path', 'literalpath', 'value', 'encoding', 'filter', 'include', 'exclude', 'stream', 'credential']);
        return meta(opz.path || opz.literalpath || posizionali[0]);
      }
      case 'out-file': {
        const { posizionali, opz } = valoriPs(testi, ['filepath', 'literalpath', 'path', 'encoding', 'width', 'inputobject']);
        if (opz.append || opz.noclobber) return '';
        return meta(opz.filepath || opz.literalpath || opz.path || posizionali[0]);
      }
      case 'new-item': case 'ni': {
        const { posizionali, opz } = valoriPs(testi, ['path', 'name', 'itemtype', 'type', 'value', 'target', 'credential']);
        if (!opz.force || /^(?:directory|dir)$/i.test(String(opz.itemtype || opz.type || ''))) return '';
        const p = opz.path || posizionali[0] || '.';
        return meta(opz.name ? unisci(p, opz.name) : p);
      }
      case 'invoke-webrequest': case 'iwr': case 'invoke-restmethod': case 'irm': {
        const { opz } = valoriPs(testi, ['outfile', 'uri', 'method', 'body', 'infile', 'headers', 'contenttype', 'useragent', 'proxy', 'credential', 'timeoutsec', 'maximumredirection', 'websession', 'sessionvariable']);
        return typeof opz.outfile === 'string' ? meta(opz.outfile) : '';
      }
      case 'expand-archive': {
        if (!testi.some((t) => /^-force$/i.test(t))) return '';
        const { posizionali, opz } = valoriPs(testi, ['path', 'literalpath', 'destinationpath']);
        const archivio = opz.path || opz.literalpath || posizionali[0];
        // Senza destinazione Expand-Archive estrae in una cartella col nome dell'archivio.
        const dest = opz.destinationpath || (opz.path || opz.literalpath ? posizionali[0] : posizionali[1])
          || (archivio && archivio !== '$ignoto' ? nomeDi(archivio).replace(/\.zip$/i, '') : null);
        return estraeDove(dest || null, c);
      }
      case 'compress-archive': {
        const { posizionali, opz } = valoriPs(testi, ['path', 'literalpath', 'destinationpath', 'compressionlevel']);
        if (!opz.force || opz.update) return '';
        const dest = opz.destinationpath || (opz.path || opz.literalpath ? posizionali[0] : posizionali[1]);
        return meta(dest && !/\.zip$/i.test(dest) ? `${dest}.zip` : dest);
      }
      default:
        return '';
    }
  }

  // ── Impostazioni e hook di git (#2619.5) ──────────────────────────────────
  // Scelgono i programmi che partono al prossimo comando git: chi scrive lì vale 3, come la redirezione sullo stesso
  // file. Si guarda ogni parola, sorgenti comprese: le destinazioni sottintese le copre la cartella di lavoro.
  const CUORE_GIT = 'cambia le impostazioni o gli hook di git, che scelgono quali programmi avviare';

  // Come la shell confronta un nome: maiuscole, nome corto 8.3 (`GIT~1`), flusso alternativo (`config:$DATA`), jolly;
  // un jolly in testa non prende un nome col punto, come in bash (`cp * altrove` resta 2).
  function puoEssere(seg, nome) {
    const s = String(seg).replace(/:.*$/, '');
    if (/~\d/.test(s)) return nomeCorto(s, nome);
    if (!JOLLY.test(s)) return nomeNorm(s) === nome;
    if (nome.startsWith('.') && !s.startsWith('.')) return false;
    let re = '';
    for (let i = 0; i < s.length; i++) {
      const ch = s[i];
      const chiusa = ch === '[' ? s.indexOf(']', i + 2) : -1;
      if (ch === '*') re += '.*';
      else if (ch === '?' || ch === '�') re += '.';
      else if (chiusa > 0) { re += `[${s.slice(i + 1, chiusa).replace(/^!/, '^').replace(/\\/g, '\\\\')}]`; i = chiusa; }
      else re += ch.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    }
    try { return new RegExp(`^${re}$`, 'i').test(nome); } catch (_) { return true; }
  }

  // Dentro una cartella `.git` (o il file `.git` di un worktree), gli hook e la configurazione di un repository nudo,
  // la configurazione dell'utente (`~/.gitconfig`, `~/.config/git/config`) e quella di sistema (`etc/gitconfig`).
  function nelCuoreDiGit(segs) {
    return segs.some((s, i) => {
      if (puoEssere(s, '.git') || puoEssere(s, '.gitconfig')) return true;
      const dopo = segs[i + 1];
      if (dopo == null) return false;
      if (/\.git$/.test(nomeNorm(s)) && (puoEssere(dopo, 'config') || puoEssere(dopo, 'hooks'))) return true;
      return (puoEssere(s, 'git') && puoEssere(dopo, 'config')) || (puoEssere(s, 'etc') && puoEssere(dopo, 'gitconfig'));
    });
  }

  function toccaIlCuoreDiGit(raw, c) {
    const parole = new Set(['.', ...dequote(raw).split(/\s+/)]);
    const elenchi = forsePowerShell(c);
    // Senza sistema la shell può anche essere bash, che decodifica `$'\x2egit'` e `.g\it`.
    const shell = c.sistemaIgnoto ? [c, { ...c, sistemaIgnoto: false, win: false, shell: 'sh' }] : [c];
    for (const cs of shell) {
      for (const vuote of [false, true]) {
        const lette = argomenti(raw, { ...cs, vuote, elenchi }).map((a) => a.testo);
        for (const p of lette.concat((shellPosix(cs) || cs.sistemaIgnoto ? graffe(lette) : null) || [])) parole.add(p);
      }
    }
    for (const p of parole) {
      // Il valore di un'opzione: `--target-directory=x`, `-Destination:x`, `/LOG:x`.
      const valore = /^[-/][^=:\\/]*[=:](.+)$/.exec(p);
      for (const t of valore ? [p, valore[1]] : [p]) {
        if (nelCuoreDiGit(pezzi(t))) return true;
        const r = dove(t, c);
        if (r && typeof r === 'object' && nelCuoreDiGit(r.segs)) return true;
      }
    }
    return false;
  }

  // Il programma riceve il comando dopo la shell: escape tolti, `$'…'` e `$"…"` decodificati, le espansioni che possono
  // valere niente tolte (`--out$1put=x` è `--output=x`), le graffe di bash aperte, gli elenchi di PowerShell spezzati.
  // Le opzioni si cercano anche lì, e vale la lettura peggiore (#1994). Ciò che non si sa riprodurre (una variabile di
  // cmd tagliata) è ignoto e chiede (`nomiVariabili`). cmd toglie i suoi `^` prima, in `comeLaShell`.
  // Ricomposta, una parola col separatore dentro (`a|b`, il modello di Select-String) torna fra virgolette: è un dato
  // per il programma, e la forma della riga l'ha già misurata il primo passaggio (#2986.1).
  const comeArgomento = (p) => (!/[|;&<>]/.test(p) ? p : !p.includes('"') ? `"${p}"` : !p.includes("'") ? `'${p}'` : p);
  function classifyOneLetto(raw, c) {
    const base = classifyOneDettaglio(raw, c.shell, c);
    if (base.level === 3 || c.shell === 'cmd' || !/[\\${,]/.test(raw)) return base;
    const elenchi = forsePowerShell(c);
    let det = base;
    for (const vuote of [false, true]) {
      const parole = argomenti(raw, { ...c, vuote, elenchi }).map((a) => a.testo);
      const aperte = shellPosix(c) || c.sistemaIgnoto ? graffe(parole) : parole;
      if (!aperte) return TRE;
      det = peggiore(det, classifyOneDettaglio(aperte.map(comeArgomento).join(' '), c.shell, c));
    }
    return det;
  }

  // `git -C <cartella> …` lavora come dopo un `cd <cartella>` che dura il solo comando: si misurano il `cd` e il comando
  // senza `-C` nella cartella nuova, dove guarda anche la sonda delle impostazioni (#1994.1). Solo su parole che la
  // shell passa com'è scritte: `~` lo espandono sh e bash per tutti e due, PowerShell solo per `cd`.
  function gitAltrove(raw, c) {
    if (programOf(dequote(raw)) !== 'git') return null;
    const t = String(raw).trim().split(/\s+/);
    const posix = shellPosix(c);
    const semplice = posix ? /^[\w./:+=~-]+$/ : c.win && !c.sistemaIgnoto ? /^[\w./:+=\\-]*[\w./:+=-]$/ : /^[\w./:+=-]+$/;
    const tenute = [t[0]];
    const cartelle = [];
    let i = 1;
    for (; i < t.length && t[i].startsWith('-'); i++) {
      if (t[i] !== '-C') {
        if (!GIT_GLOBALI_INNOCUE.has(t[i])) return null;
        tenute.push(t[i]);
        continue;
      }
      const d = t[i + 1];
      if (!d || d.startsWith('-') || !semplice.test(d)) return null;
      cartelle.push(d);
      i += 1;
    }
    if (!cartelle.length || i >= t.length) return null;
    const resto = String(raw).trim().slice(new RegExp(String.raw`^(?:\S+\s+){${i}}`).exec(String(raw).trim())[0].length);
    return { cartelle, raw: `${tenute.join(' ')} ${resto}` };
  }

  function classifyOneDet(raw, c) {
    const altrove = gitAltrove(raw, c);
    if (altrove) {
      let det = { level: 1, motivo: '' };
      let cc = c;
      for (const d of altrove.cartelle) {
        det = peggiore(det, classifyOneDet(`cd ${d}`, cc));
        cc = spostati(`cd ${d}`, cc);
      }
      return peggiore(det, classifyOneDet(altrove.raw, cc));
    }
    const det = classifyOneLetto(raw, c);
    const base = det.level;
    // git cambia le sue impostazioni con `git config`, che misura la chiave.
    if (base === 2 && programOf(dequote(raw)) !== 'git' && toccaIlCuoreDiGit(raw, c)) return { level: 3, motivo: CUORE_GIT };
    // Git con `--output` vale 3 comunque (#1994); sopra un file che c'è già si dice anche perché (#2292).
    const gitOutput = base === 3 && programOf(dequote(raw)) === 'git' && gitScriveFile(dequote(raw));
    // Anche forzata (`cp -f`, `Copy-Item -Force`): una copia che sostituisce un file lo dice, e il costo lo manda nel cestino (#1313).
    if (base === 2 || gitOutput || det.motivo === P.MOTIVI.forza) {
      const motivo = sovrascrive(raw, c);
      if (motivo) return { level: 3, motivo };
    } else if (base === 3) {
      const motivo = scriveSopra(raw, c);
      if (motivo) return { level: 3, motivo, restaTre: true, motivoPrima: det.motivo };
    }
    return base === 1 ? perimetroDi(raw, c) : det;
  }

  // Dopo un `cd` la cartella è quella nuova, o la vecchia se il `cd` fallisce. Dove la shell la risolve in un modo
  // che qui non si ripete (`cd -P` oltre un collegamento, `cd a b` di zsh) la cartella diventa ignota (#2292).
  function spostati(raw, c) {
    const prog = programOf(dequote(raw));
    const args = argomenti(raw, c).slice(1);
    if (prog === 'popd' || args.some((a) => a.variabile || a.ignoto)) return { ...c, cwd: null };
    const cmd = stileDi(c) === 'cmd';
    const posix = shellPosix(c);
    let dest = null;
    for (let i = 0; i < args.length; i++) {
      const t = args[i].testo;
      if (!posix && /^-(literalpath|path|lp)$/i.test(t)) { dest = args[i + 1] ? args[i + 1].testo : null; break; }
      if (t === '-' || t === '') break;
      if (/^\/[A-Za-z]$/.test(t) && !posix) continue;
      if (t.startsWith('-') && !cmd) {
        if (posix && /^-[A-Za-z@]*P/.test(t)) return { ...c, cwd: null };
        continue;
      }
      // cmd prende tutto il resto della riga come nome, spazi compresi; altrove un secondo operando non si segue.
      const resto = args.slice(i + 1).map((a) => a.testo).filter(Boolean);
      if (!cmd && resto.some((a) => !a.startsWith('-'))) return { ...c, cwd: null };
      if (!cmd) { dest = t; break; }
      if (resto.length && prog !== 'cd' && prog !== 'chdir') return { ...c, cwd: null };
      dest = [t, ...resto].join(' ');
      break;
    }
    if (dest === null) return { ...c, cwd: null };
    return { ...c, cwd: cartellaDa(dove(dest, c)) };
  }

  function chiaveCwd(c) {
    if (!c.cwd) return '?';
    if (c.cwd.provider) return 'P';
    return c.cwd.rete ? 'R' : `${c.cwd.radice}/${c.cwd.segs.join('/')}`;
  }

  Object.assign(P, { classifyOneLetto, classifyOneDet, spostati, chiaveCwd, SOVRASCRIVE, PUO_SOVRASCRIVERE });
})(typeof globalThis !== 'undefined' ? globalThis : self);
