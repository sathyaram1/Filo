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
  // `senza`: le opzioni che non ne prendono. I due elenchi servono interi: un nome accorciato vale solo se è di una sola
  // (cmdRete.js), e uno che non è né qui né lì lascia il dubbio su cosa sia la parola dopo.
  const nomi = (s) => new Set(s.split(/\s+/));
  const per = (classe, n) => n.split(' ').map((x) => [x, classe]);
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
      0: 'http1.0', 1: 'tlsv1', 2: 'sslv2', 3: 'sslv3', 4: 'ipv4', 6: 'ipv6', a: 'append', B: 'use-ascii', f: 'fail', g: 'globoff', G: 'get',
      i: 'include', I: 'head', j: 'junk-session-cookies', k: 'insecure', l: 'list-only', L: 'location', M: 'manual', n: 'netrc', N: 'no-buffer',
      p: 'proxytunnel', q: 'disable', R: 'remote-time', s: 'silent', S: 'show-error', v: 'verbose', V: 'version', Z: 'parallel',
      '#': 'progress-bar', ':': 'next',
    },
    senza: nomi(`anyauth append basic ca-native cert-status compressed compressed-ssh create-dirs crlf digest disable
      disable-eprt disable-epsv disallow-username-in-url doh-cert-status doh-insecure fail fail-early fail-with-body
      false-start form-escape ftp-create-dirs ftp-pasv ftp-pret ftp-skip-pasv-ip ftp-ssl-ccc ftp-ssl-control get globoff
      haproxy-protocol head http0.9 http1.0 http1.1 http2 http2-prior-knowledge http3 http3-only
      ignore-content-length include insecure ipv4 ipv6 junk-session-cookies list-only location location-trusted
      mail-rcpt-allowfails manual metalink negotiate netrc netrc-optional next no-alpn no-buffer no-clobber no-keepalive
      no-npn no-progress-meter no-sessionid ntlm ntlm-wb parallel parallel-immediate path-as-is post301 post302 post303
      progress-bar proxy-anyauth proxy-basic proxy-ca-native proxy-digest proxy-http2 proxy-insecure proxy-negotiate
      proxy-ntlm proxy-ssl-allow-beast proxy-ssl-auto-client-cert proxy-tlsv1 proxytunnel raw remote-header-name
      remote-name remote-name-all remote-time remove-on-error retry-all-errors retry-connrefused sasl-ir show-error silent
      show-headers skip-existing socks5-basic socks5-gssapi socks5-gssapi-nec ssl ssl-allow-beast ssl-auto-client-cert
      ssl-no-revoke ssl-reqd ssl-revoke-best-effort sslv2 sslv3 styled-output suppress-connect-headers tcp-fastopen
      tcp-nodelay tftp-no-options tlsv1 tlsv1.0 tlsv1.1 tlsv1.2 tlsv1.3 tr-encoding trace-ids trace-time use-ascii verbose
      version xattr`),
  };
  const WGET = {
    lunghe: new Map([
      ...per('file', 'output-document output-file append-output input-file directory-prefix config rejected-log load-cookies save-cookies '
        + 'certificate private-key ca-certificate ca-directory crl-file random-file egd-file warc-file warc-dedup warc-tempdir hsts-file input-metalink'),
      ...per('sito', 'base dns-servers'),
      ...per('nome', 'bind-address bind-dns-address'),
      ...per('comando', 'use-askpass'),
      ...per('testo', 'header user-agent referer user password http-user http-password http-passwd ftp-user ftp-password proxy-user proxy-password '
        + 'post-data post-file body-data body-file method execute'),
      ...per('altro', 'tries timeout dns-timeout connect-timeout read-timeout wait waitretry quota limit-rate '
        + 'prefer-family local-encoding remote-encoding cut-dirs default-page compression '
        + 'secure-protocol certificate-type private-key-type pinnedpubkey ciphers warc-header warc-max-size level accept reject '
        + 'accept-regex reject-regex regex-type domains exclude-domains follow-tags ignore-tags include-directories '
        + 'exclude-directories retry-on-http-error start-pos progress max-redirect metalink-index preferred-location'),
    ]),
    corte: {
      O: 'output-document', o: 'output-file', a: 'append-output', i: 'input-file', P: 'directory-prefix', B: 'base', U: 'user-agent',
      e: 'execute', t: 'tries', T: 'timeout', w: 'wait', Q: 'quota', l: 'level', A: 'accept', R: 'reject', D: 'domains',
      I: 'include-directories', X: 'exclude-directories', N: 'timestamping',
      4: 'inet4-only', 6: 'inet6-only', b: 'background', c: 'continue', d: 'debug', E: 'adjust-extension', F: 'force-html', H: 'span-hosts',
      h: 'help', K: 'backup-converted', k: 'convert-links', L: 'relative', m: 'mirror', p: 'page-requisites', q: 'quiet', r: 'recursive',
      S: 'server-response', V: 'version', v: 'verbose', x: 'force-directories',
    },
    // Le prime tre hanno un valore solo con `=`: la parola dopo resta un indirizzo.
    senza: nomi(`backups restrict-file-names report-speed
      version help background debug quiet verbose force-html retry-connrefused retry-on-host-error clobber no-config
      netrc continue show-progress timestamping if-modified-since use-server-timestamps server-response spider random-wait
      proxy dns-cache ignore-case inet4-only inet6-only ask-password iri unlink xattr directories force-directories
      host-directories protocol-directories cache adjust-extension html-extension ignore-length save-headers
      http-keep-alive cookies keep-session-cookies content-disposition content-on-error auth-no-challenge https-only
      check-certificate hsts remove-listing glob passive-ftp preserve-permissions retr-symlinks ftps-implicit
      ftps-resume-ssl ftps-clear-data-connection ftps-fallback-to-ftp warc-cdx warc-compression warc-digests
      warc-keep-log recursive delete-after convert-links convert-file-only backup-converted mirror page-requisites
      strict-comments follow-ftp span-hosts relative trust-server-names parent metalink-over-http keep-badhash`),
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

  // Curl non guarda le maiuscole, e `--expand-X` fa quello che fa `--X`, con le variabili `{{nome}}` dentro il valore.
  CURL.espande = true;
  for (const T of [CURL, WGET]) T.valore = new Set(T.lunghe.keys());
  // Il nome intero di un'opzione lunga scritta com'è, accorciata o negata (`--no-…`): null se non è di una sola. `tab` dice
  // quali prendono un `valore` e quali `senza`. L'unico posto che scioglie i nomi, per chiunque legga queste opzioni.
  function nomeIntero(tab, scritto) {
    if (tab.espande) {
      const minuscolo = scritto.toLowerCase();
      if (!minuscolo.startsWith('expand-')) scritto = minuscolo;
      else {
        const r = nomeIntero(tab, minuscolo.slice('expand-'.length));
        return r && tab.valore.has(r.nome) ? { ...r, espande: true } : null;
      }
    }
    const tutti = tab.tutti || (tab.tutti = [...tab.valore, ...tab.senza]);
    const cerca = (n) => {
      if (tab.valore.has(n) || tab.senza.has(n)) return n;
      const trovati = tutti.filter((x) => x.startsWith(n));
      return trovati.length === 1 ? trovati[0] : null;
    };
    const diretto = cerca(scritto);
    if (diretto) return { nome: diretto, no: false };
    const base = /^no-/.test(scritto) ? cerca(scritto.slice(3)) : null;
    return base && tab.senza.has(base) ? { nome: base, no: true } : null;
  }

  // Un nome accorciato che può essere di più opzioni: vale quella che esce dal computer, e il valore di un'opzione che non
  // si conosce può essere un computer.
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
        const scritto = t.slice(2, k < 0 ? undefined : k);
        // `espansa`: il valore ha dentro delle `{{variabili}}` di curl, e cosa ci sarà non si sa.
        const intero = T.valore ? nomeIntero(T, scritto) : null;
        const nome = intero ? intero.nome : prog === 'curl' ? scritto.replace(/^expand-/, '') : scritto;
        const classe = T.lunghe.get(nome);
        const conValore = (valore) => out.push({ nome, classe: classe || accorciata(T, nome), valore, i, espansa: /^expand-/i.test(scritto) && valore.includes('{{') });
        if (k >= 0) conValore(t.slice(k + 1));
        else if (classe && i + 1 < testi.length) { i += 1; conValore(String(testi[i])); } else out.push({ nome });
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
  const OPZIONI_RETE = { curl: CURL, wget: WGET };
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
      // `-b` è un testo quando ha un `=`, se no è il file dei cookie: `manda`, ne escono solo quelli del sito.
      '-b': { file: (v) => (v.includes('=') ? [] : [v]), esce: false, manda: true },
      '--etag-compare': carica, '--variable': conNome,
      '--data-raw': mai, '--form-string': mai, '--data-urlencode': conNome, '--url-query': conNome,
      '--connect-timeout': mai, '--retry': mai, '--retry-delay': mai, '--retry-max-time': mai, '--limit-rate': mai, '-r': mai,
      '--noproxy': mai, '-x': mai, '--proxy-user': mai, '--resolve': mai, '--connect-to': mai, '--oauth2-bearer': mai,
    },
    wget: {
      '-T': mai, '-t': mai, '-U': mai, '--header': mai, '--user-agent': mai, '--referer': mai, '--user': mai, '--password': mai, '--method': mai,
      '--tries': mai, '--timeout': mai, '--post-data': mai, '--body-data': mai, '--post-file': carica, '--body-file': carica,
      '--load-cookies': carica,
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
    return { file, esce: r.esce, manda: r.esce || !!r.manda };
  }

  // Le opzioni che si sa per certo non prendere un valore, anche negate (`--no-…`). Una che non è qui né fra quelle con valore
  // (nuova, abbreviata, o `--`) lascia il dubbio su cosa sia la parola dopo: presa per un testo, potrebbe essere un indirizzo
  // `file:` che curl apre.
  const senzaValore = (T) => ({
    corte: Object.keys(T.corte).filter((l) => !T.lunghe.has(T.corte[l])).join(''),
    lunghe: new Set([...T.senza].flatMap((n) => [n, `no-${n}`])),
  });
  const SENZA_VALORE = {
    curl: senzaValore(CURL),
    wget: senzaValore(WGET),
  };

  // Quale opzione porta una parola di un comando, com'è scritta nella riga, e con quanto di lei comincia il valore: `-sSd@x` è
  // `-d` col valore dopo 4. `attende`: il valore è la parola dopo. `certa`: si sa se la parola dopo è sua. null: un operando.
  function opzioneDiRete(prog, parola) {
    if (!/^["'\\^]*-/.test(parola)) return null;
    const conValore = OPZIONI_CON_VALORE[prog];
    const senza = SENZA_VALORE[prog];
    const lunga = /^(--[A-Za-z][\w.-]*)(=)?/.exec(parola);
    if (lunga) {
      // Con `--expand-` il valore non è quello scritto: resta un'opzione che non si sa leggere.
      const intero = nomeIntero(OPZIONI_RETE[prog], lunga[1].slice(2));
      const nome = intero && !intero.espande && !intero.no ? `--${intero.nome}` : lunga[1];
      const prende = conValore.lunghe.test(nome) || !!valoreDiRete(prog, nome, '');
      const certa = (!!lunga[2] || lunga[0] === parola) && (prende || senza.lunghe.has(nome.slice(2)));
      return { nome, da: lunga[2] ? lunga[0].length : -1, attende: !lunga[2] && prende, certa };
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

  // I proxy scritti in una variabile, in tutto il comando: `https_proxy=sito curl …`, `set`, `export`, `$env:`.
  const proxyNellAmbiente = (comando) => [...String(comando || '').replace(/[\\^`"']/g, '').matchAll(/(?:https?|all|ftp)[_.]proxy\s*=\s*([^\s;&|)]+)/gi)].map((m) => m[1]);

  Object.assign(P, {
    proxyNellAmbiente, NOMI_RETE, GIT_RETE, PROGRAMMI_RETE, FILE_NEGLI_ALTRI, OPZIONI_RETE: { curl: CURL, wget: WGET }, nomeIntero, rigaDiWget, argomentiDiRete,
    OPZIONI_CON_VALORE, valoreDiRete, opzioneDiRete, opzioniDiRete,
  });
})(typeof globalThis !== 'undefined' ? globalThis : self);
