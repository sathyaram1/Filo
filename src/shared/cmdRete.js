// Parte di cmdClassify.js (#3782): le opzioni di curl e wget lette come le leggono loro (accorciate, in gruppo, attaccate),
// e le letture che contattano un altro computer. Non decide costi: dice cosa parte, cosa arriva e quali opzioni sono innocue.
// Si registra su SN_CMD_PARTI dopo cmdPerimetro.js, da cui prende al caricamento.
(function (global) {
  'use strict';
  const P = global.SN_CMD_PARTI;
  const { PS_READ, parametro, valoreDuePunti, tokens, unquote, programOf } = P;
  const lista = (s) => s.split(/\s+/).filter(Boolean);
  const coppie = (s) => new Map(lista(s).map((x) => [x[0], x.slice(2)]));

  // `valore` e `senza` sono tutti i nomi lunghi del programma: servono interi, perché un nome accorciato vale solo se è
  // di uno solo. Un nome che manca non si sa leggere, e lo sconto del costo non c'è.
  const CURL = {
    corte: coppie(`0=http1.0 1=tlsv1 2=sslv2 3=sslv3 4=ipv4 6=ipv6 a=append A=user-agent b=cookie B=use-ascii c=cookie-jar
      C=continue-at d=data D=dump-header e=referer E=cert f=fail F=form g=globoff G=get H=header i=include I=head
      j=junk-session-cookies J=remote-header-name k=insecure K=config l=list-only L=location m=max-time M=manual n=netrc
      N=no-buffer o=output O=remote-name p=proxytunnel P=ftp-port q=disable Q=quote r=range R=remote-time s=silent
      S=show-error t=telnet-option T=upload-file u=user U=proxy-user v=verbose V=version w=write-out x=proxy X=request
      y=speed-time Y=speed-limit z=time-cond Z=parallel #=progress-bar :=next h=help`),
    valore: new Set(lista(`abstract-unix-socket alt-svc aws-sigv4 cacert capath cert cert-type ciphers config connect-timeout
      connect-to continue-at cookie cookie-jar create-file-mode crlfile curves data data-ascii data-binary data-raw
      data-urlencode delegation dns-interface dns-ipv4-addr dns-ipv6-addr dns-servers doh-url dump-header ech egd-file
      engine etag-compare etag-save expect100-timeout form form-string ftp-account ftp-alternative-to-user ftp-method
      ftp-port ftp-ssl-ccc-mode happy-eyeballs-timeout-ms haproxy-clientip header hostpubmd5 hostpubsha256 hsts interface
      ip-tos ipfs-gateway json keepalive-cnt keepalive-time key key-type krb libcurl limit-rate local-port login-options
      mail-auth mail-from mail-rcpt max-filesize max-redirs max-time netrc-file noproxy oauth2-bearer output output-dir
      parallel-max pass pinnedpubkey preproxy proto proto-default proto-redir proxy proxy-cacert proxy-capath proxy-cert
      proxy-cert-type proxy-ciphers proxy-crlfile proxy-header proxy-key proxy-key-type proxy-pass proxy-pinnedpubkey
      proxy-service-name proxy-tls13-ciphers proxy-tlsauthtype proxy-tlspassword proxy-tlsuser proxy-user proxy1.0 pubkey
      quote random-file range rate referer request request-target resolve retry retry-delay retry-max-time sasl-authzid
      service-name socks4 socks4a socks5 socks5-gssapi-service socks5-hostname speed-limit speed-time stderr
      telnet-option tftp-blksize time-cond tls-max tls13-ciphers tlsauthtype tlspassword tlsuser trace trace-ascii
      trace-config unix-socket upload-file url url-query user user-agent variable vlan-priority write-out`)),
    senza: new Set(lista(`anyauth append basic ca-native cert-status compressed compressed-ssh create-dirs crlf digest disable
      disable-eprt disable-epsv disallow-username-in-url doh-cert-status doh-insecure fail fail-early fail-with-body
      false-start form-escape ftp-create-dirs ftp-pasv ftp-pret ftp-skip-pasv-ip ftp-ssl-ccc ftp-ssl-control get globoff
      haproxy-protocol head help http0.9 http1.0 http1.1 http2 http2-prior-knowledge http3 http3-only
      ignore-content-length include insecure ipv4 ipv6 junk-session-cookies list-only location location-trusted
      mail-rcpt-allowfails manual metalink negotiate netrc netrc-optional next no-alpn no-buffer no-clobber no-keepalive
      no-npn no-progress-meter no-sessionid ntlm ntlm-wb parallel parallel-immediate path-as-is post301 post302 post303
      progress-bar proxy-anyauth proxy-basic proxy-ca-native proxy-digest proxy-http2 proxy-insecure proxy-negotiate
      proxy-ntlm proxy-ssl-allow-beast proxy-ssl-auto-client-cert proxy-tlsv1 proxytunnel raw remote-header-name
      remote-name remote-name-all remote-time remove-on-error retry-all-errors retry-connrefused sasl-ir show-error silent
      show-headers skip-existing socks5-basic socks5-gssapi socks5-gssapi-nec ssl ssl-allow-beast ssl-auto-client-cert
      ssl-no-revoke ssl-reqd ssl-revoke-best-effort sslv2 sslv3 styled-output suppress-connect-headers tcp-fastopen
      tcp-nodelay tftp-no-options tlsv1 tlsv1.0 tlsv1.1 tlsv1.2 tlsv1.3 tr-encoding trace-ids trace-time use-ascii verbose
      version xattr`)),
    // Dicono dove finisce il file, come si mostra e quando si riprova: niente parte, niente si lancia.
    innocue: new Set(lista(`output output-dir remote-name remote-name-all remote-header-name create-dirs remote-time
      remove-on-error no-clobber skip-existing fail fail-early fail-with-body silent show-error show-headers verbose
      progress-bar progress-meter no-progress-meter styled-output no-buffer buffer include head location compressed
      tr-encoding globoff path-as-is ipv4 ipv6 http1.0 http1.1 http2 http2-prior-knowledge http3 http3-only tlsv1 tlsv1.0
      tlsv1.1 tlsv1.2 tlsv1.3 tls-max ssl ssl-reqd disable get user-agent referer range continue-at time-cond max-time
      connect-timeout speed-limit speed-time limit-rate retry retry-delay retry-max-time retry-all-errors
      retry-connrefused max-redirs max-filesize url parallel parallel-immediate parallel-max keepalive-time no-keepalive
      keepalive tcp-nodelay tcp-fastopen ignore-content-length header cookie write-out request`)),
  };
  const WGET = {
    corte: coppie(`V=version h=help b=background e=execute o=output-file a=append-output d=debug q=quiet v=verbose
      i=input-file F=force-html B=base t=tries O=output-document c=continue N=timestamping S=server-response T=timeout
      w=wait Q=quota 4=inet4-only 6=inet6-only x=force-directories P=directory-prefix E=adjust-extension U=user-agent
      r=recursive l=level k=convert-links K=backup-converted m=mirror p=page-requisites A=accept R=reject D=domains
      H=span-hosts L=relative I=include-directories X=exclude-directories`),
    // `-n` nega la lettera dopo: `-nv`, `-nc`, anche insieme (`-ncv`).
    negate: coppie('v=verbose c=clobber d=directories H=host-directories p=parent'),
    valore: new Set(lista(`execute output-file append-output report-speed input-file base config rejected-log tries
      retry-on-http-error output-document start-pos progress timeout dns-timeout connect-timeout read-timeout wait
      waitretry quota bind-address limit-rate restrict-file-names prefer-family user password use-askpass local-encoding
      remote-encoding directory-prefix cut-dirs http-user http-password http-passwd default-page header compression
      max-redirect proxy-user proxy-password referer user-agent load-cookies save-cookies post-data post-file method
      body-data body-file secure-protocol certificate certificate-type private-key private-key-type ca-certificate
      ca-directory crl-file pinnedpubkey random-file egd-file ciphers hsts-file ftp-user ftp-password warc-file
      warc-header warc-max-size warc-dedup warc-tempdir level backups accept reject accept-regex reject-regex regex-type
      domains exclude-domains follow-tags ignore-tags include-directories exclude-directories input-metalink
      metalink-index preferred-location bind-dns-address dns-servers`)),
    senza: new Set(lista(`version help background debug quiet verbose force-html retry-connrefused retry-on-host-error clobber
      netrc continue show-progress timestamping if-modified-since use-server-timestamps server-response spider random-wait
      proxy dns-cache ignore-case inet4-only inet6-only ask-password iri unlink xattr directories force-directories
      host-directories protocol-directories cache adjust-extension html-extension ignore-length save-headers
      http-keep-alive cookies keep-session-cookies content-disposition content-on-error auth-no-challenge https-only
      check-certificate hsts remove-listing glob passive-ftp preserve-permissions retr-symlinks ftps-implicit
      ftps-resume-ssl ftps-clear-data-connection ftps-fallback-to-ftp warc-cdx warc-compression warc-digests
      warc-keep-log recursive delete-after convert-links convert-file-only backup-converted mirror page-requisites
      strict-comments follow-ftp span-hosts relative trust-server-names parent metalink-over-http keep-badhash`)),
    innocue: new Set(lista(`output-document directory-prefix continue timestamping quiet verbose server-response show-progress
      progress report-speed tries timeout dns-timeout connect-timeout read-timeout wait waitretry random-wait
      retry-connrefused retry-on-host-error retry-on-http-error quota limit-rate inet4-only inet6-only prefer-family
      user-agent referer header max-redirect https-only content-disposition content-on-error compression cache clobber
      directories host-directories parent if-modified-since use-server-timestamps http-keep-alive dns-cache
      restrict-file-names start-pos iri cookies hsts netrc spider`)),
  };
  const DI = { curl: CURL, wget: WGET };

  // Il nome intero di un'opzione lunga scritta com'è, accorciata o negata (`--no-…`): null se non è di una sola.
  function nomeIntero(tab, scritto) {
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

  // { opzioni: [{ nome, valore, no }], operandi, ignota }: `ignota` se una parola non si sa leggere. La lettura vale per
  // ogni programma con getopt_long: chi ne ha bisogno passa la sua tabella (cmdElenchi.js).
  const opzioniRete = (prog, testi) => leggiOpzioni(DI[prog], testi);
  function leggiOpzioni(tab, testi) {
    const out = { opzioni: [], operandi: [], ignota: false };
    let fine = false;
    for (let i = 0; i < testi.length; i++) {
      const t = String(testi[i]);
      if (fine || !t.startsWith('-') || t === '-') { out.operandi.push(t); continue; }
      if (t === '--') { fine = true; continue; }
      if (t.startsWith('--')) {
        const k = t.indexOf('=');
        const r = nomeIntero(tab, t.slice(2, k < 0 ? undefined : k));
        if (!r) { out.ignota = true; continue; }
        const valore = !tab.valore.has(r.nome) ? null : k >= 0 ? t.slice(k + 1) : String(testi[++i] ?? '');
        out.opzioni.push({ ...r, valore });
        continue;
      }
      for (let k = 1; k < t.length; k++) {
        if (tab.negate && t[k] === 'n' && k + 1 < t.length) {
          for (const x of t.slice(k + 1)) {
            if (tab.negate.has(x)) out.opzioni.push({ nome: tab.negate.get(x), no: true, valore: null }); else out.ignota = true;
          }
          break;
        }
        const nome = tab.corte.get(t[k]);
        if (!nome) { out.ignota = true; continue; }
        if (!tab.valore.has(nome)) { out.opzioni.push({ nome, no: false, valore: null }); continue; }
        out.opzioni.push({ nome, no: false, valore: t.slice(k + 1) || String(testi[++i] ?? '') });
        break;
      }
    }
    return out;
  }

  // ── cosa parte ────────────────────────────────────────────────────────────
  // Il file dentro il valore di un'opzione che manda qualcosa, '' se il valore è scritto lì.
  const CHIOCCIOLA = (v) => (/^@(.+)$/.exec(v) || [])[1] || '';
  const DATI = (v) => { const m = /^(?:[^@=]*=)?@(.+)$|^[^=@]*@(.+)$/.exec(v); return m ? m[1] || m[2] : ''; };
  const intero = (v) => v;
  const MANDANO_UN_FILE = {
    curl: {
      'upload-file': intero, data: DATI, 'data-ascii': DATI, 'data-binary': DATI, 'data-urlencode': DATI, json: DATI,
      'url-query': DATI, form: (v) => (/^[^=]*=[@<]([^;]+)/.exec(v) || [])[1] || '', header: CHIOCCIOLA,
      'proxy-header': CHIOCCIOLA, cookie: (v) => (v.includes('=') ? '' : v), 'etag-compare': intero,
      variable: (v) => (/^%?[^=@]*@(.+)$/.exec(v) || [])[1] || '',
    },
    wget: { 'post-file': intero, 'body-file': intero, 'load-cookies': intero },
  };
  function fileMandati(prog, testi) {
    return opzioniRete(prog, testi).opzioni.map(({ nome, valore }) => {
      const f = MANDANO_UN_FILE[prog][nome];
      return f && valore ? f(valore) : '';
    }).filter(Boolean);
  }

  // Lo sconto al costo dello scaricamento vale solo se ogni opzione è dell'elenco, col valore che non apre un file.
  function soloInnocue(prog, testi) {
    const { opzioni, ignota } = opzioniRete(prog, testi);
    return !ignota && opzioni.every(({ nome, valore }) => {
      if (!DI[prog].innocue.has(nome)) return false;
      if (nome === 'request') return /^(?:get|head)$/i.test(valore);
      if (nome === 'write-out') return !/^@|%output\{/i.test(valore);
      return !(valore && MANDANO_UN_FILE[prog][nome] && MANDANO_UN_FILE[prog][nome](valore));
    });
  }

  // ── cosa arriva ───────────────────────────────────────────────────────────
  // I file accessori che il programma riscrive da capo. L'archivio dei cookie che lo stesso comando legge no: si aggiorna,
  // e spostarlo prima farebbe perdere i cookie da mandare; così le memorie di hsts e alt-svc, sempre lette e riscritte.
  const ACCESSORI = {
    curl: new Set(['dump-header', 'cookie-jar', 'etag-save', 'trace', 'trace-ascii', 'stderr', 'libcurl']),
    wget: new Set(['output-file', 'save-cookies', 'rejected-log', 'warc-file']),
  };
  const LETTI_E_RISCRITTI = new Set(['cookie', 'load-cookies', 'etag-compare']);
  // Le opzioni che fanno atterrare qualcosa sul disco, o lo possono fare da un file di configurazione.
  const SALVANO = new Set([...ACCESSORI.curl, 'output', 'remote-name', 'remote-name-all', 'remote-header-name', 'hsts', 'alt-svc', 'metalink', 'config']);
  const curlSalva = (testi) => opzioniRete('curl', testi).opzioni.some(({ nome }) => SALVANO.has(nome));

  const SCHEMA = /^[a-z][a-z0-9+.-]*:\/\//i;
  const nomeDaIndirizzo = (u) => String(u || '').replace(/[?#].*$/, '').split('/').slice(3).filter(Boolean).pop() || '';
  const unisci = (cartella, nome) => `${String(cartella).replace(/[\\/]+$/, '')}/${nome}`;
  const ASSOLUTO = /^[\\/~]|^[A-Za-z]:/;

  // Dove scrivono curl e wget, letto in un posto solo per il cestino e per ciò che arriva da fuori (#1313):
  // { url, scaricati: [{ url, file, sostituisce }], accessori: [file] }. `sostituisce`: scrive sopra un file che c'è col
  // suo nome. Con più indirizzi ogni `-o` e ogni `-O` di curl prende il suo, nell'ordine; wget con `-O` li mette insieme.
  function doveScarica(prog, testi) {
    const curl = prog === 'curl';
    const { opzioni, operandi } = opzioniRete(prog, testi);
    const di = (...nomi) => opzioni.filter((o) => nomi.includes(o.nome) && !o.no);
    const urls = operandi.concat(di('url').map((o) => o.valore)).filter((u) => u && u !== '-').map((u) => (SCHEMA.test(u) ? u : `http://${u}`));
    const letti = new Set(opzioni.filter((o) => LETTI_E_RISCRITTI.has(o.nome)).map((o) => o.valore));
    const accessori = opzioni.filter((o) => ACCESSORI[prog].has(o.nome) && o.valore && o.valore !== '-' && o.valore !== '%' && !letti.has(o.valore))
      .map((o) => (o.nome === 'warc-file' ? `${o.valore}.warc.gz` : o.valore));
    const cartella = (di(curl ? 'output-dir' : 'directory-prefix').pop() || {}).valore || '';
    const scaricati = [];
    const metti = (nome, url, dato, sostituisce) => {
      if (!nome || nome === '-') return;
      scaricati.push({ url, file: cartella && !(dato && ASSOLUTO.test(nome)) ? unisci(cartella, nome) : nome, sostituisce });
    };
    if (!urls.length) return { url: '', scaricati, accessori };
    if (curl) {
      const uscite = di('output', 'remote-name');
      const tutti = di('remote-name-all').length > 0;
      // `-J` sceglie il nome dalla risposta: non si sa quale, e curl non scrive sopra un file che c'è.
      const dalServer = di('remote-header-name').length > 0;
      for (let i = 0; i < Math.max(urls.length, uscite.length); i++) {
        const o = uscite[i];
        const url = urls[Math.min(i, urls.length - 1)];
        if (o && o.nome === 'output') metti(o.valore, url, true, true);
        else if ((o || tutti) && !dalServer) metti(nomeDaIndirizzo(url) || 'index.html', url, false, true);
      }
    } else {
      const doc = di('output-document').pop();
      // wget senza -O, -N non sostituisce: un nome che c'è diventa `nome.1`.
      if (doc) metti(doc.valore, urls[0], true, true);
      else for (const url of urls) metti(nomeDaIndirizzo(url) || 'index.html', url, false, di('timestamping').length > 0);
    }
    return { url: urls[0], scaricati, accessori };
  }

  // ── le letture che contattano un altro computer (#3782) ───────────────────
  const HOST_IGNOTO = '*';
  const PS_ALTRO_COMPUTER = new Set(['get-service', 'gsv', 'get-process', 'gps', 'get-module', 'gmo']);
  // Gli altri computer che una lettura contatta: `lsof -i @host`, `Get-Service -ComputerName host`. `testi` sono le parole
  // dopo il programma; PowerShell accetta i parametri accorciati, e un elenco di nomi con le virgole.
  function hostDiLettura(prog, testi) {
    const out = [];
    if (prog === 'lsof') {
      if (!testi.some((t) => /^[-+][A-Za-z0-9]*i/.test(t))) return out;
      for (const t of testi) {
        const m = /@(\[[^\]]*\]|[^:\s]+)/.exec(t);
        if (m) out.push(m[1]);
      }
      return out;
    }
    const suoi = PS_ALTRO_COMPUTER.has(prog);
    if (!suoi && !PS_READ.has(prog)) return out;
    testi.forEach((t, i) => {
      if (!(parametro(t, 'computername', suoi ? 1 : 4) || parametro(t, 'cimsession', suoi ? 1 : 4) || parametro(t, 'pssession', 3) || parametro(t, 'cn', 2))) return;
      const v = valoreDuePunti(t);
      // `srv1, srv2`: la virgola con lo spazio tiene insieme le parole dell'elenco.
      let k = i;
      let elenco = v != null ? v : testi[(k += 1)] || '';
      while (/,$/.test(elenco) && testi[k + 1]) elenco += testi[(k += 1)];
      // Un computer che nasce da un gruppo (`-ComputerName (gc elenco.txt)`) non si legge: resta «un altro», senza nome.
      out.push(...(elenco ? elenco.split(',').map((x) => x.trim()) : [HOST_IGNOTO]));
    });
    // `.` è questo computer.
    return out.filter((h) => h && h !== '.');
  }
  // Lo stesso su una riga intera, per chi controlla l'uscita: il programma si cerca in ogni pezzo.
  function hostNelleLetture(riga) {
    const out = [];
    for (const pezzo of String(riga || '').split(/[;&|(){}\r\n]+/)) {
      const parole = tokens(pezzo).map(unquote);
      parole.forEach((p, i) => {
        const prog = programOf(p);
        if (prog === 'lsof' || PS_ALTRO_COMPUTER.has(prog) || PS_READ.has(prog)) out.push(...hostDiLettura(prog, parole.slice(i + 1)));
      });
    }
    return [...new Set(out)];
  }

  Object.assign(P, { leggiOpzioni, doveScarica, fileMandati, soloInnocue, curlSalva, hostDiLettura, hostNelleLetture, nomeDaIndirizzo, unisci });
})(typeof globalThis !== 'undefined' ? globalThis : self);
