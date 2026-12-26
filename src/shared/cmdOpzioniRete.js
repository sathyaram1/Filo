// Parte di cmdClassify.js (#2493): i programmi di rete e le opzioni di curl e wget (#2293.1), l'unico elenco per chi cerca il file
// scritto (cmdSovrascritture.js), il sito e il testo che escono (indirizziDelComando.js), i file che escono (cmdCosto.js) e il
// confine della cartella dati (cmdTestiRete.js, #3599). Prove: tests/unit/comandoVersoLaRete.test.mjs, datiFiloDownload.test.mjs.
(function (global) {
  'use strict';
  const P = global.SN_CMD_PARTI;

  // Solo al posto di un programma: gli stessi nomi sono anche file e parole cercate (`cat ping`, `grep host`).
  const NOMI_RETE = new Set(['curl', 'wget', 'iwr', 'irm', 'invoke-webrequest', 'invoke-restmethod', 'aria2c', 'lynx', 'w3m', 'links',
    'nc', 'ncat', 'netcat', 'telnet', 'ssh', 'scp', 'sftp', 'ftp', 'rsync', 'http', 'https', 'xh', 'ping', 'nslookup', 'dig', 'host',
    'resolve-dnsname', 'test-netconnection', 'start-bitstransfer', 'certutil', 'bitsadmin', 'tracert', 'traceroute', 'whois', 'socat',
    'smbclient']);
  const GIT_RETE = new Set(['clone', 'fetch', 'pull', 'push', 'ls-remote', 'archive', 'submodule']);
  // Per chi ha solo il testo del comando e non lo può leggere come la shell.
  const PROGRAMMI_RETE = new RegExp(`\\b(?:${[...NOMI_RETE].join('|')}|git\\s+(?:${[...GIT_RETE].join('|')}))\\b`, 'i');

  // Le opzioni che prendono un valore, per quello che il valore è: `file` del computer, `sito` contattato, `testo` che il
  // server riceve, `nome` che il programma cerca in rete se è di un computer (o una scheda di rete, o un IP di qui), `altro`
  // (numeri, formati, scelte: né cercati né spediti). Un'opzione che qui manca non si prende la parola dopo: quella si legge
  // come un indirizzo, e nel dubbio si chiede.
  const per = (classe, nomi) => nomi.split(' ').map((n) => [n, classe]);
  const CURL = {
    lunghe: new Map([
      ...per('file', 'output output-dir cookie-jar dump-header trace trace-ascii stderr libcurl cacert capath cert key crlfile pubkey config '
        + 'netrc-file etag-save hsts alt-svc random-file egd-file unix-socket abstract-unix-socket proxy-cacert proxy-capath '
        + 'proxy-cert proxy-key proxy-crlfile knownhosts'),
      ...per('sito', 'url proxy preproxy proxy1.0 socks4 socks4a socks5 socks5-hostname doh-url dns-servers resolve connect-to ipfs-gateway'),
      // `--etag-compare` manda il contenuto del file, e il metodo parte così com'è scritto (`-X "GET parole"`).
      ...per('testo', 'request etag-compare header user-agent referer cookie user data data-ascii data-binary data-raw data-urlencode json form form-string '
        + 'url-query request-target range continue-at time-cond quote telnet-option upload-file oauth2-bearer aws-sigv4 login-options sasl-authzid '
        + 'service-name proxy-header proxy-user proxy-service-name socks5-gssapi-service tlsuser tlspassword proxy-tlsuser '
        + 'proxy-tlspassword mail-from mail-rcpt mail-auth ftp-account ftp-alternative-to-user haproxy-clientip variable ech'),
      ...per('nome', 'interface ftp-port'),
      ...per('altro', 'max-time connect-timeout retry retry-delay retry-max-time limit-rate rate max-filesize max-redirs '
        + 'speed-limit speed-time write-out local-port noproxy keepalive-time keepalive-cnt parallel-max '
        + 'parallel-max-host happy-eyeballs-timeout-ms expect100-timeout cert-type key-type ciphers curves tls13-ciphers tls-max '
        + 'signature-algorithms sigalgs tlsauthtype proxy-tlsauthtype proxy-cert-type proxy-key-type proxy-ciphers proxy-tls13-ciphers pass proxy-pass '
        + 'pinnedpubkey proxy-pinnedpubkey hostpubmd5 hostpubsha256 proto proto-default proto-redir delegation krb engine '
        + 'dns-interface dns-ipv4-addr dns-ipv6-addr ftp-method ftp-ssl-ccc-mode create-file-mode tftp-blksize '
        + 'trace-config ip-tos vlan-priority upload-flags help'),
    ]),
    corte: {
      o: 'output', c: 'cookie-jar', D: 'dump-header', E: 'cert', K: 'config', x: 'proxy', H: 'header', A: 'user-agent', e: 'referer',
      b: 'cookie', u: 'user', d: 'data', F: 'form', r: 'range', z: 'time-cond', Q: 'quote', t: 'telnet-option', T: 'upload-file',
      U: 'proxy-user', X: 'request', m: 'max-time', C: 'continue-at', Y: 'speed-limit', y: 'speed-time', w: 'write-out', P: 'ftp-port',
      h: 'help', O: 'remote-name', J: 'remote-header-name',
    },
  };
  const WGET = {
    lunghe: new Map([
      ...per('file', 'output-document output-file append-output input-file directory-prefix config rejected-log load-cookies save-cookies '
        + 'certificate private-key ca-certificate ca-directory crl-file random-file warc-file warc-dedup warc-tempdir hsts-file'),
      ...per('sito', 'base dns-servers'),
      ...per('nome', 'bind-address bind-dns-address'),
      ...per('comando', 'use-askpass'),
      ...per('testo', 'header user-agent referer user password http-user http-password ftp-user ftp-password proxy-user proxy-password '
        + 'post-data post-file body-data body-file method execute'),
      ...per('altro', 'tries timeout dns-timeout connect-timeout read-timeout wait waitretry quota limit-rate '
        + 'restrict-file-names prefer-family local-encoding remote-encoding cut-dirs default-page compression '
        + 'secure-protocol certificate-type private-key-type pinnedpubkey ciphers warc-header warc-max-size level accept reject '
        + 'accept-regex reject-regex regex-type domains exclude-domains follow-tags ignore-tags include-directories '
        + 'exclude-directories report-speed retry-on-http-error start-pos progress max-redirect'),
    ]),
    corte: {
      O: 'output-document', o: 'output-file', a: 'append-output', i: 'input-file', P: 'directory-prefix', B: 'base', U: 'user-agent',
      e: 'execute', t: 'tries', T: 'timeout', w: 'wait', Q: 'quota', l: 'level', A: 'accept', R: 'reject', D: 'domains',
      I: 'include-directories', X: 'exclude-directories', N: 'timestamping',
    },
  };
  // Le opzioni dei sotto-comandi di git che parlano con un altro computer (dopo il nome del sotto-comando).
  const GIT = {
    lunghe: new Map([
      ...per('file', 'output template separate-git-dir reference reference-if-able'),
      ...per('sito', 'remote repo'),
      ...per('testo', 'push-option server-option upload-pack receive-pack exec config branch bundle-uri shallow-since shallow-exclude filter '
        + 'format prefix'),
      ...per('altro', 'depth deepen jobs origin refmap negotiation-tip '
        + 'strategy strategy-option name'),
    ]),
    corte: { o: 'push-option', b: 'branch', j: 'jobs', s: 'strategy', X: 'strategy-option' },
  };
  const GIT_CLONE = { lunghe: GIT.lunghe, corte: { o: 'origin', u: 'upload-pack', c: 'config', b: 'branch', j: 'jobs' } };
  // I file del computer negli altri programmi: il loro nome non è un sito. Gli altri valori si guardano come indirizzi.
  const FILE_NEGLI_ALTRI = {
    ssh: /^-[iFES]$/, scp: /^-[iFS]$/, sftp: /^-[iFSb]$/, aria2c: /^(?:-[odil]|--(?:out|dir|input-file|log|save-session|load-cookies|ca-certificate))$/,
    rsync: /^(?:-[fT]|--(?:exclude-from|include-from|files-from|log-file|password-file|temp-dir|partial-dir|backup-dir|filter))$/,
    http: /^(?:-o|--output|--session|--cert|--cert-key)$/, https: /^(?:-o|--output|--session|--cert|--cert-key)$/,
    xh: /^(?:-o|--output|--session|--cert|--cert-key)$/, dig: /^-[kf]$/, socat: /^-lf$/, smbclient: /^-[AlT]$/,
    iwr: /^-(?:outfile|infile)$/i, 'start-bitstransfer': /^-(?:destination|displayname|description)$/i,
  };
  for (const n of ['irm', 'invoke-webrequest', 'invoke-restmethod']) FILE_NEGLI_ALTRI[n] = FILE_NEGLI_ALTRI.iwr;
  const TABELLE = { curl: CURL, wget: WGET, git: GIT, 'git clone': GIT_CLONE };

  // `--user-ag=x`: questi programmi accettano un nome accorciato. Fra più nomi possibili vale quello che esce dal computer,
  // e il valore di un'opzione che non si conosce può essere un computer.
  const accorciata = (T, nome) => {
    const classi = [...T.lunghe].filter(([n]) => n.startsWith(nome)).map(([, c]) => c);
    return classi.find((c) => c === 'testo' || c === 'sito') || classi.find((c) => c === 'nome') || classi[0] || 'nome';
  };

  // `wget -e nome=valore` è una riga di .wgetrc: vale l'opzione che nomina (`user_agent`), e un nome ignoto resta un testo
  // che può uscire. wget non guarda maiuscole, `-` e `_`.
  const senzaTrattini = (nome) => nome.replace(/[-_\s]/g, '').toLowerCase();
  const RIGA_WGET = new Map([...WGET.lunghe].map(([nome, classe]) => [senzaTrattini(nome), { nome, classe }]));
  for (const p of ['httpproxy', 'httpsproxy', 'ftpproxy']) RIGA_WGET.set(p, { nome: 'proxy', classe: 'sito' });
  for (const p of ['robots', 'useproxy', 'checkcertificate', 'recursive', 'reclevel', 'quiet', 'verbose', 'continue', 'timestamping', 'noclobber', 'pagerequisites', 'convertlinks', 'noparent', 'spanhosts', 'contentdisposition']) {
    RIGA_WGET.set(p, { nome: p, classe: 'altro' });
  }
  function rigaDiWget(o) {
    const k = o.valore.indexOf('=');
    const voce = k > 0 && RIGA_WGET.get(senzaTrattini(o.valore.slice(0, k)));
    return voce && voce.nome !== 'execute' ? { ...o, ...voce, valore: o.valore.slice(k + 1).trim() } : o;
  }

  // Gli argomenti di curl, wget o git come li divide il programma: { nome, classe, valore } per un'opzione (classe e valore
  // solo se ne prende uno, `i` = la parola dove sta il valore), { arg } per un indirizzo. null per gli altri programmi. Le
  // corte si attaccano (`-fsSLo f`, `-qO f`): quella che prende un valore chiude il gruppo.
  function argomentiDiRete(prog, testi) {
    const T = TABELLE[prog];
    if (!T) return null;
    const out = [];
    let fine = false;
    for (let i = 0; i < testi.length; i++) {
      const t = String(testi[i]);
      if (fine || t === '-' || !t.startsWith('-')) { out.push({ arg: t, i }); continue; }
      if (t === '--') { fine = true; continue; }
      if (t.startsWith('--')) {
        const k = t.indexOf('=');
        const nome = t.slice(2, k < 0 ? undefined : k);
        const classe = T.lunghe.get(nome);
        if (k >= 0) out.push({ nome, classe: classe || accorciata(T, nome), valore: t.slice(k + 1), i });
        else if (classe && i + 1 < testi.length) { i += 1; out.push({ nome, classe, valore: String(testi[i]), i }); } else out.push({ nome });
        continue;
      }
      // wget ha opzioni di due lettere che cominciano con n (`-nc`, `-nv`, `-nd`): nessuna prende un valore.
      if (prog === 'wget' && /^-n[a-zA-Z]$/.test(t)) continue;
      for (let k = 1; k < t.length; k++) {
        const nome = T.corte[t[k]];
        const classe = nome && T.lunghe.get(nome);
        if (!classe) { if (nome) out.push({ nome }); continue; }
        const attaccato = t.slice(k + 1);
        const dopo = !attaccato && i + 1 < testi.length;
        if (dopo) i += 1;
        out.push({ nome, classe, valore: dopo ? String(testi[i]) : attaccato, i });
        break;
      }
    }
    return prog === 'wget' ? out.map((o) => (o.nome && 'execute'.startsWith(o.nome) && o.valore != null ? rigaDiWget(o) : o)) : out;
  }

  // Le opzioni di curl e wget che prendono la parola dopo, dalle stesse tabelle.
  const conValore = (T) => ({
    corte: Object.keys(T.corte).filter((l) => T.lunghe.has(T.corte[l])).join(''),
    lunghe: new RegExp(`^--(?:${[...T.lunghe.keys()].join('|').replace(/\./g, '\\.')})$`),
  });
  const OPZIONI_CON_VALORE = { curl: conValore(CURL), wget: conValore(WGET) };

  // Di un'opzione di curl e wget, il valore è un testo o nomina un file? E quel file esce dal computer? (#3599)
  const dopoChiocciola = (v) => (/^@(.+)$/s.exec(v) || []).slice(1);
  // `campo=@file`, `campo=<file`, anche più d'uno, e le intestazioni di una parte prese da un file (`;headers=@x`).
  const delModulo = (v) => {
    const out = [];
    for (const m of v.matchAll(/(?:^[^=]*|;\s*headers)=\s*[@<]([^;]+)/gi)) out.push(...m[1].split(',').map((f) => f.replace(/^"|"$/g, '').trim()));
    return out;
  };
  const nessuno = () => [];
  const mai = { file: nessuno, esce: false };
  const corpo = { file: dopoChiocciola, esce: true };
  const conNome = { file: (v) => (/^[^=@]*@(.+)$/s.exec(v) || []).slice(1), esce: true };
  const carica = { file: (v) => [v], esce: true };
  // Un'opzione che non è qui prende un valore che si misura come un percorso (`-o`, `-K`, `--cacert`…).
  const REGOLE = {
    curl: {
      '-A': mai, '-e': mai, '-u': mai, '-X': mai, '-m': mai,
      '-H': corpo, '-d': corpo, '-F': { file: delModulo, esce: true }, '-T': carica,
      '-w': { file: (v) => dopoChiocciola(v).concat([...v.matchAll(/%output\{([^}]*)\}/gi)].map((m) => m[1])), esce: false },
      // `-b` è un testo quando ha un `=`, se no è il file dei cookie.
      '-b': { file: (v) => (v.includes('=') ? [] : [v]), esce: false },
      '--data-raw': mai, '--form-string': mai, '--data-urlencode': conNome, '--url-query': conNome,
      '--connect-timeout': mai, '--retry': mai, '--retry-delay': mai, '--retry-max-time': mai, '--limit-rate': mai, '-r': mai,
      '--noproxy': mai, '-x': mai, '--proxy-user': mai, '--resolve': mai, '--connect-to': mai, '--oauth2-bearer': mai,
    },
    wget: {
      '-T': mai, '-t': mai, '-U': mai, '--header': mai, '--user-agent': mai, '--referer': mai, '--user': mai, '--password': mai, '--method': mai,
      '--tries': mai, '--timeout': mai, '--post-data': mai, '--body-data': mai, '--post-file': carica, '--body-file': carica,
    },
  };
  const LUNGHE = {
    '--user-agent': '-A', '--referer': '-e', '--user': '-u', '--request': '-X', '--max-time': '-m', '--header': '-H', '--proxy-header': '-H',
    '--data': '-d', '--data-ascii': '-d', '--data-binary': '-d', '--json': '-d', '--form': '-F', '--upload-file': '-T',
    '--write-out': '-w', '--cookie': '-b', '--range': '-r', '--proxy': '-x',
  };

  // null se il valore dell'opzione non è un testo; altrimenti i file che nomina, e se il loro contenuto esce dal computer.
  function valoreDiRete(prog, nome, valore) {
    const r = REGOLE[prog] && REGOLE[prog][prog === 'curl' && LUNGHE[nome] ? LUNGHE[nome] : nome];
    if (!r) return null;
    const file = r.file(String(valore == null ? '' : valore).trim());
    return { file, esce: r.esce };
  }

  // Le opzioni che si sa per certo non prendere un valore. Una che non è qui né fra quelle con valore (nuova, abbreviata, o
  // `--`) lascia il dubbio su cosa sia la parola dopo: presa per un testo, potrebbe essere un indirizzo `file:` che curl apre.
  const SENZA_VALORE = {
    curl: {
      corte: ':#012346aBfGgIijJkLlMNnOpqRSsVvZ',
      lunghe: new Set(('anyauth append basic ca-native cert-status compressed compressed-ssh create-dirs crlf digest disable disable-eprt disable-epsv '
        + 'disallow-username-in-url fail fail-early fail-with-body ftp-pasv get globoff head http0.9 http1.0 http1.1 http2 http2-prior-knowledge http3 '
        + 'http3-only include insecure ipv4 ipv6 junk-session-cookies list-only location location-trusted negotiate netrc netrc-optional next no-alpn '
        + 'no-buffer no-clobber no-keepalive no-progress-meter no-sessionid ntlm parallel parallel-immediate path-as-is post301 post302 post303 '
        + 'progress-bar proxy-insecure proxytunnel raw remote-header-name remote-name remote-name-all remote-time remove-on-error retry-all-errors '
        + 'retry-connrefused show-error silent ssl ssl-no-revoke ssl-reqd ssl-revoke-best-effort styled-output tcp-fastopen tcp-nodelay tlsv1 tlsv1.0 '
        + 'tlsv1.1 tlsv1.2 tlsv1.3 tr-encoding trace-ids trace-time use-ascii verbose version xattr').split(' ')),
    },
    wget: {
      corte: '46bcdEFHhKkLmNpqrSVvx',
      lunghe: new Set(('background debug quiet verbose no-verbose force-html no-config retry-connrefused retry-on-host-error no-clobber no-netrc continue '
        + 'show-progress timestamping no-if-modified-since no-use-server-timestamps server-response spider random-wait no-proxy no-dns-cache inet4-only '
        + 'inet6-only no-directories force-directories no-host-directories no-cache adjust-extension ignore-length save-headers no-http-keep-alive '
        + 'no-cookies keep-session-cookies content-disposition content-on-error https-only no-check-certificate no-hsts recursive delete-after '
        + 'convert-links backup-converted mirror page-requisites span-hosts relative no-parent').split(' ')),
    },
  };

  // Quale opzione porta una parola di un comando, com'è scritta nella riga, e con quanto di lei comincia il valore: `-sSd@x` è
  // `-d` col valore dopo 4. `attende`: il valore è la parola dopo. `certa`: si sa se la parola dopo è sua. null: un operando.
  function opzioneDiRete(prog, parola) {
    if (!/^["'\\^]*-/.test(parola)) return null;
    const conValore = OPZIONI_CON_VALORE[prog];
    const senza = SENZA_VALORE[prog];
    const lunga = /^(--[A-Za-z][\w.-]*)(=)?/.exec(parola);
    if (lunga) {
      const prende = conValore.lunghe.test(lunga[1]) || !!valoreDiRete(prog, lunga[1], '');
      const certa = (!!lunga[2] || lunga[0] === parola) && (prende || senza.lunghe.has(lunga[1].slice(2)));
      return { nome: lunga[1], da: lunga[2] ? lunga[0].length : -1, attende: !lunga[2] && prende, certa };
    }
    // Le opzioni di wget che cominciano con n (`-nc`, `-nv`) non prendono valori.
    if (prog === 'wget' && /^-n[a-zA-Z]+$/.test(parola)) return { nome: parola, da: -1, attende: false, certa: true };
    const lettere = (/^-([A-Za-z0-9#:]+)/.exec(parola) || ['', ''])[1];
    const k = [...lettere].findIndex((x) => conValore.corte.includes(x));
    const note = (x) => [...x].every((l) => senza.corte.includes(l));
    if (k < 0) return { nome: parola, da: -1, attende: false, certa: !!lettere && lettere.length === parola.length - 1 && note(lettere) };
    const attende = parola.length === k + 2;
    return { nome: `-${lettere[k]}`, da: attende ? -1 : k + 2, attende, certa: note(lettere.slice(0, k)) };
  }

  // Le parole di un curl o wget (senza il programma) lette da lui: ogni opzione col suo valore, e gli operandi con nome ''.
  // `certo` è falso da quando un'opzione prima lascia il dubbio.
  function opzioniDiRete(prog, parole) {
    const out = [];
    let certo = true;
    for (let i = 0; i < parole.length; i++) {
      const o = opzioneDiRete(prog, parole[i]);
      certo = certo && (!o || o.certa);
      if (!o) out.push({ nome: '', valore: parole[i], certo });
      else out.push({ nome: o.nome, valore: o.attende ? parole[++i] : o.da < 0 ? (o.nome === parole[i] ? parole[i] : '') : parole[i].slice(o.da), certo });
    }
    return out;
  }

  Object.assign(P, {
    NOMI_RETE, GIT_RETE, PROGRAMMI_RETE, FILE_NEGLI_ALTRI, argomentiDiRete, OPZIONI_CON_VALORE, valoreDiRete, opzioneDiRete, opzioniDiRete,
  });
})(typeof globalThis !== 'undefined' ? globalThis : self);
