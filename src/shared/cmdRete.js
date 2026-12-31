// Parte di cmdClassify.js (#3782): le opzioni di curl e wget lette come le leggono loro (accorciate, in gruppo, attaccate),
// e le letture che contattano un altro computer. Non decide costi: dice cosa parte, cosa arriva e quali opzioni sono innocue.
// Le tabelle stanno in cmdOpzioniRete.js. Si registra su SN_CMD_PARTI dopo cmdDestinazioni.js, da cui prende al caricamento.
(function (global) {
  'use strict';
  const P = global.SN_CMD_PARTI;
  const { PS_READ, parametro, valoreDuePunti, programOf, unisci, valoreDiRete, rigaDiWget, nomeIntero, classeDiRete, OPZIONI_RETE } = P;
  const lista = (s) => s.split(/\s+/).filter(Boolean);

  // `valore` e `senza` sono tutti i nomi lunghi del programma. Uno che manca non si sa leggere, e lo sconto del costo non c'è.
  const daTabella = (T, altro) => ({ corte: new Map(Object.entries(T.corte)), valore: T.valore, senza: T.senza, espande: T.espande, ...altro });
  const CURL = daTabella(OPZIONI_RETE.curl, {
    // Dicono dove finisce il file, come si mostra, quando si riprova e quali connessioni si rifiutano: niente parte,
    // niente si lancia.
    innocue: new Set(lista(`output output-dir remote-name remote-name-all remote-header-name create-dirs remote-time
      remove-on-error no-clobber skip-existing fail fail-early fail-with-body silent show-error show-headers verbose
      progress-bar progress-meter no-progress-meter styled-output no-buffer buffer include head location compressed
      tr-encoding globoff path-as-is ipv4 ipv6 http1.0 http1.1 http2 http2-prior-knowledge http3 http3-only tlsv1 tlsv1.0
      tlsv1.1 tlsv1.2 tlsv1.3 tls-max ssl ssl-reqd disable get user-agent referer range continue-at time-cond max-time
      connect-timeout speed-limit speed-time limit-rate retry retry-delay retry-max-time retry-all-errors
      retry-connrefused max-redirs max-filesize url parallel parallel-immediate parallel-max keepalive-time no-keepalive
      keepalive tcp-nodelay tcp-fastopen ignore-content-length header cookie write-out request proto proto-redir
      proto-default cert-status disallow-username-in-url`)),
  });
  const WGET = daTabella(OPZIONI_RETE.wget, {
    // `-n` nega la lettera dopo: `-nv`, `-nc`, anche insieme (`-ncv`).
    negate: new Map([['v', 'verbose'], ['c', 'clobber'], ['d', 'directories'], ['H', 'host-directories'], ['p', 'parent']]),
    innocue: new Set(lista(`output-document directory-prefix continue timestamping quiet verbose server-response show-progress
      progress report-speed tries timeout dns-timeout connect-timeout read-timeout wait waitretry random-wait
      retry-connrefused retry-on-host-error retry-on-http-error quota limit-rate inet4-only inet6-only prefer-family
      user-agent referer header max-redirect https-only content-disposition content-on-error compression cache clobber
      directories host-directories parent if-modified-since use-server-timestamps http-keep-alive dns-cache
      restrict-file-names start-pos iri cookies hsts netrc spider secure-protocol`)),
  });
  // Di git si dichiarano solo le opzioni con un valore: senza le altre un nome accorciato non si scioglie (`--t` è `--tags`).
  const soloIntere = (T) => daTabella({ ...T, valore: new Set(T.lunghe.keys()), senza: new Set() }, { tutti: [] });
  const DI = { curl: CURL, wget: WGET, git: soloIntere(OPZIONI_RETE.git), 'git clone': soloIntere(OPZIONI_RETE['git clone']) };

  // { opzioni: [{ nome, valore, no }], operandi, ignota, ignote, tutte }: `ignota` se una parola non si sa leggere, `ignote`
  // le lunghe che non sono di una sola, `tutte` ogni voce nell'ordine, `i` la parola dove sta il valore. La lettura vale per
  // ogni programma con getopt_long: chi ne ha bisogno passa la sua tabella (cmdElenchi.js).
  function opzioniRete(prog, testi) {
    const r = leggiOpzioni(DI[prog], testi);
    // `wget -e nome=valore` vale l'opzione che nomina.
    return { ...r, opzioni: r.opzioni.map((o) => (o.nome === 'execute' ? rigaDiWget(o) : o)) };
  }
  function leggiOpzioni(tab, testi) {
    const out = { opzioni: [], operandi: [], ignota: false, ignote: [], tutte: [] };
    let fine = false;
    for (let i = 0; i < testi.length; i++) {
      const t = String(testi[i]);
      const opzione = (nome, no, valore) => { const o = { nome, no, valore, i, scritta: t }; out.opzioni.push(o); out.tutte.push(o); };
      if (fine || !t.startsWith('-') || t === '-') { out.operandi.push(t); out.tutte.push({ arg: t, i }); continue; }
      if (t === '--') { fine = true; continue; }
      if (t.startsWith('--')) {
        const k = t.indexOf('=');
        const scritto = t.slice(2, k < 0 ? undefined : k);
        const r = nomeIntero(tab, scritto);
        if (!r) { out.ignota = true; out.ignote.push(scritto.toLowerCase()); out.tutte.push({ nome: scritto.toLowerCase(), valore: null, i, scritta: t, ignota: true }); continue; }
        const valore = !tab.valore.has(r.nome) ? null : k >= 0 ? t.slice(k + 1) : String(testi[++i] ?? '');
        // Una `{{variabile}}` di curl vale come una della shell: cosa contiene non si sa.
        opzione(r.nome, r.no, r.espande ? valore.replace(/\{\{[^{}]*\}\}/g, '$ignota') : valore);
        continue;
      }
      for (let k = 1; k < t.length; k++) {
        if (tab.negate && t[k] === 'n' && k + 1 < t.length) {
          for (const x of t.slice(k + 1)) {
            if (tab.negate.has(x)) opzione(tab.negate.get(x), true, null); else out.ignota = true;
          }
          break;
        }
        const nome = tab.corte.get(t[k]);
        if (!nome) { out.ignota = true; continue; }
        if (tab.attaccate && tab.attaccate.has(t[k])) { opzione(nome, false, t.slice(k + 1) || null); break; }
        if (!tab.valore.has(nome)) { opzione(nome, false, null); continue; }
        const attaccato = t.slice(k + 1);
        opzione(nome, false, attaccato || String(testi[++i] ?? ''));
        break;
      }
    }
    return out;
  }

  // La stessa lettura per chi cerca i siti e i testi che escono (indirizziDelComando.js): { nome, classe, valore, i } per
  // un'opzione (classe e valore solo se ne ha uno), { arg, i } per un indirizzo. null per gli altri programmi. Di
  // un'opzione che non si conosce il valore dopo `=` si guarda lo stesso.
  function argomentiDiRete(prog, testi) {
    if (!DI[prog]) return null;
    return leggiOpzioni(DI[prog], testi).tutte.map((o) => {
      if (o.arg != null) return o;
      const [, uguale] = /^--[^=]*=(.*)$/s.exec(o.scritta) || [];
      const valore = o.valore != null ? o.valore : uguale;
      if (valore == null || o.i >= testi.length) return { nome: o.nome };
      const nome = o.nome.replace(/^expand-/, '');
      const letta = { nome, classe: classeDiRete(prog, nome), valore, i: o.i, espansa: /^--expand-/i.test(o.scritta) && /\{\{|\$ignota/.test(valore) };
      return nome === 'execute' ? rigaDiWget(letta) : letta;
    });
  }

  // ── cosa parte ────────────────────────────────────────────────────────────
  // Un nome accorciato che può essere più d'uno vale come ognuno di loro: una versione più vecchia ne conosce uno solo.
  const puoVolerDire = (nomi, n) => [...nomi].filter((m) => m.startsWith(n.replace(/^expand-/, '')));
  // `curl -T "{a,b}"` e `-T "x[1-3]"` caricano ogni file del gruppo. Oltre GRUPPO_MAX non si sa quali, e nel dubbio si chiede.
  const GRUPPO_MAX = 200;
  function gruppiDiCurl(valore) {
    const m = /^((?:\\.|[^\\{[])*)(?:\{([^{}]*)\}|\[(?:(\d+)-(\d+)|([A-Za-z])-([A-Za-z]))(?::(\d+))?\])(.*)$/s.exec(valore);
    if (!m) return [valore];
    const [, davanti, elenco, da, a, daLettera, aLettera, passo, resto] = m;
    let voci = elenco == null ? [] : elenco.split(',');
    if (elenco == null) {
      const numeri = da != null;
      const [x, y] = numeri ? [Number(da), Number(a)] : [daLettera.charCodeAt(0), aLettera.charCodeAt(0)];
      const p = Number(passo) || 1;
      if ((y - x) / p >= GRUPPO_MAX) return ['$ignoto'];
      for (let n = x; n <= y; n += p) voci.push(numeri ? String(n).padStart(da.startsWith('0') ? da.length : 0, '0') : String.fromCharCode(n));
    }
    const code = gruppiDiCurl(resto);
    if (voci.length * code.length > GRUPPO_MAX || code.includes('$ignoto')) return ['$ignoto'];
    voci = voci.flatMap((v) => code.map((k) => davanti + v + k));
    return voci.length ? voci : [valore];
  }
  function fileMandati(prog, testi) {
    const { opzioni, tutte } = opzioniRete(prog, testi);
    const dubbie = tutte.filter((o) => o.ignota).flatMap((o) => {
      const valore = o.scritta.includes('=') ? o.scritta.slice(o.scritta.indexOf('=') + 1) : String(testi[o.i + 1] ?? '');
      return puoVolerDire(DI[prog].valore, o.nome).map((nome) => ({ nome, valore }));
    });
    const apreGruppi = !opzioni.some((o) => o.nome === 'globoff' && !o.no);
    return opzioni.concat(dubbie).flatMap(({ nome, valore }) => {
      // wget chiede alla rete ogni riga dell'elenco, anche quelle che non sono indirizzi.
      if (nome === 'input-file') return SCHEMA.test(valore) ? [] : [valore];
      if (nome === 'upload-file' && apreGruppi) return gruppiDiCurl(valore);
      const r = valore ? valoreDiRete(prog, `--${nome}`, valore) : null;
      return r && r.manda ? r.file : [];
    });
  }

  // Lo sconto al costo dello scaricamento vale solo se ogni opzione è dell'elenco, col valore che non apre un file.
  function soloInnocue(prog, testi) {
    const { opzioni, ignota } = opzioniRete(prog, testi);
    return !ignota && opzioni.every(({ nome, valore }) => {
      if (aSchermo(prog, { nome, valore })) return true;
      if (!DI[prog].innocue.has(nome)) return false;
      if (nome === 'request') return /^(?:get|head)$/i.test(valore);
      // Un protocollo che non è web (`file`, `scp`) apre una strada in più invece di chiuderne.
      if (/^proto(?:-|$)/.test(nome)) return valore.split(',').every((p) => /^(?:-\w+|[=+]?https?)$/i.test(p.trim()));
      const r = valore ? valoreDiRete(prog, `--${nome}`, valore) : null;
      return !r || !r.file.length;
    });
  }

  // ── cosa arriva ───────────────────────────────────────────────────────────
  // I file accessori che il programma riscrive da capo. L'archivio dei cookie che lo stesso comando legge no: si aggiorna,
  // e spostarlo prima farebbe perdere i cookie da mandare. Le memorie di hsts e alt-svc sì: di un file che non è una di
  // loro tengono solo due righe di commento, e una vera si rifà da sé.
  const ACCESSORI = {
    curl: new Set(['dump-header', 'cookie-jar', 'etag-save', 'trace', 'trace-ascii', 'stderr', 'libcurl', 'hsts', 'alt-svc']),
    wget: new Set(['output-file', 'save-cookies', 'rejected-log', 'warc-file', 'hsts-file']),
  };
  // Un file accessorio può essere lo schermo: `-` (e `%`, lo standard error, per le tracce di curl). Delle memorie e degli
  // archivi di wget no: `-` lì è un file con quel nome.
  const SCHERMO = /^(?:-|\/dev\/(?:stdout|stderr|null|fd\/[12]))$/;
  const SOLO_FILE = new Set(['hsts', 'alt-svc', 'save-cookies', 'rejected-log', 'warc-file', 'hsts-file']);
  const aSchermo = (prog, { nome, valore }) => ACCESSORI[prog].has(nome)
    && ((SCHERMO.test(valore) && (valore !== '-' || !SOLO_FILE.has(nome))) || (valore === '%' && /^trace/.test(nome)));
  const LETTI_E_RISCRITTI = new Set(['cookie', 'load-cookies', 'etag-compare']);
  // Le opzioni che fanno atterrare qualcosa sul disco, o lo possono fare da un file di configurazione.
  const SALVANO = new Set([...ACCESSORI.curl, 'output', 'remote-name', 'remote-name-all', 'remote-header-name', 'metalink', 'config']);
  // `%output{file}` nel formato di stampa scrive un file, e può arrivarci da una variabile di curl: si cerca in ogni parola.
  const curlSalva = (testi) => testi.some((t) => /%output\{/i.test(t)) || opzioniRete('curl', testi).opzioni.some((o) => SALVANO.has(o.nome) && !aSchermo('curl', o));

  // curl che MANDA qualcosa al server (dati, un file, una mail, comandi FTP) o gli chiede di cambiare (un metodo diverso da
  // GET/HEAD) non si disfa: un file uscito dal computer non torna indietro (#530).
  const MANDANO = new Set(['data', 'data-ascii', 'data-binary', 'data-raw', 'data-urlencode', 'json', 'form', 'form-string', 'upload-file', 'quote', 'mail-from', 'mail-rcpt']);
  const LEGGE = /^(?:get|head)$/i;
  function curlCambiaIlServer(testi, c) {
    const { opzioni, ignote } = opzioniRete('curl', testi);
    if (opzioni.some(({ nome, valore }) => MANDANO.has(nome) || (nome === 'request' && !LEGGE.test(valore)))) return true;
    if (ignote.some((n) => puoVolerDire([...MANDANO, 'request'], n).length)) return true;
    if (!P.forsePowerShell(c)) return false;
    // In PowerShell `curl` può essere Invoke-WebRequest, coi suoi parametri.
    const { opz } = P.valoriPs(conLeTabelle(testi), PS_WEB.valore);
    return ['body', 'infile', 'form', 'custommethod'].some((n) => opz[n] != null) || (opz.method != null && !LEGGE.test(opz.method));
  }

  const SCHEMA = /^[a-z][a-z0-9+.-]*:\/\//i;
  // curl accetta anche una barra sola (`https:/sito`, `file:/percorso`): senza rimetterla l'autore sarebbe «https» per tutti.
  const conSchema = (u) => (SCHEMA.test(u) ? u : /^(?:https?|s?ftps?|scp|file):\//i.test(u) ? u.replace(':/', /^file:/i.test(u) ? ':///' : '://') : `http://${u}`);
  const nomeDaIndirizzo = (u) => String(u || '').replace(/[?#].*$/, '').split('/').slice(3).filter(Boolean).pop() || '';
  const NOMI_ALTRUI = new Set(['content-disposition', 'trust-server-names', 'input-file', 'input-metalink', 'no-host-directories', 'no-directories']);
  const ASSOLUTO =/^[\\/~]|^[A-Za-z]:/;

  // Dove scrivono curl e wget, letto in un posto solo per il cestino, per ciò che arriva da fuori (#1313) e per le porte
  // (#3461): { url, scaricati: [{ url, file, sostituisce }], accessori: [file], posti }. `sostituisce`: scrive sopra un file
  // che c'è col suo nome. `posti`: dove può nascere un file, con la cartella intera se il nome lo sceglie un altro.
  // Con più indirizzi ogni `-o` e ogni `-O` di curl prende il suo, nell'ordine; wget con `-O` li mette insieme. `urls`: tutti.
  function doveScarica(prog, testi) {
    const curl = prog === 'curl';
    const { opzioni, operandi } = opzioniRete(prog, testi);
    const di = (...nomi) => opzioni.filter((o) => nomi.includes(o.nome) && !o.no);
    const urls = operandi.concat(di('url').map((o) => o.valore)).filter((u) => u && u !== '-').map(conSchema);
    const letti = new Set(opzioni.filter((o) => LETTI_E_RISCRITTI.has(o.nome)).map((o) => o.valore));
    const accessori = opzioni.filter((o) => ACCESSORI[prog].has(o.nome) && o.valore && !aSchermo(prog, o) && !letti.has(o.valore))
      .map((o) => (o.nome === 'warc-file' ? `${o.valore}.warc.gz` : o.valore));
    // Il file scritto dal formato di stampa di curl; con `>>` si allunga e non perde niente.
    const stampati = curl ? testi.flatMap((t) => [...t.matchAll(/%output\{(>>)?([^}]*)\}/gi)]) : [];
    accessori.push(...stampati.filter((m) => !m[1] && m[2]).map((m) => m[2]));
    const cartella = (di(curl ? 'output-dir' : 'directory-prefix').pop() || {}).valore || '';
    const scaricati = [];
    const inCartella = (nome, dato) => (cartella && !(dato && ASSOLUTO.test(nome)) ? unisci(cartella, nome) : nome);
    const metti = (nome, url, dato, sostituisce) => {
      if (nome && nome !== '-') scaricati.push({ url, file: inCartella(nome, dato), sostituisce });
    };
    // wget decodifica il nome (`%2ezshenv` è `.zshenv`), curl lo tiene com'è scritto.
    const nomeDi = (u) => {
      const n = nomeDaIndirizzo(u);
      try { return (curl ? n : decodeURIComponent(n)) || 'index.html'; } catch (_) { return n; }
    };
    const scelti = di(curl ? 'output' : 'output-document').map((o) => o.valore).filter((f) => f && f !== '-');
    // Dove si scrive in coda: niente si perde, ma è un posto anche quello.
    const inCoda = [...stampati.filter((m) => m[1] && m[2]).map((m) => m[2]), ...di('append-output').map((o) => o.valore)];
    const posti = [...scelti.map((f) => inCartella(f, true)), ...accessori, ...inCoda];
    if (curl ? di('remote-name', 'remote-name-all').length : !di('output-document').length) {
      const nomi = urls.map(nomeDi);
      // Il nome lo sceglie il server, un elenco, il sito percorso, o curl aprendo `{a,b}` e `[1-3]`: vale qualunque nome.
      const altrui = curl ? di('remote-header-name').length || nomi.some((n) => /[{[]/.test(n))
        : opzioni.some((o) => NOMI_ALTRUI.has(o.no ? `no-${o.nome}` : o.nome));
      if (altrui) posti.push(cartella || '.');
      posti.push(...nomi.map((n) => inCartella(n, false)));
    }
    // Gli indirizzi possono stare tutti nel file di un'opzione: quali siano non si legge, il file che nasce sì.
    const indirizzi = urls.length || !di(...ALTRI_INDIRIZZI).length ? urls : [''];
    if (!indirizzi.length) return { urls, scaricati, accessori, posti };
    if (curl) {
      const uscite = di('output', 'remote-name');
      const tutti = di('remote-name-all').length > 0;
      // `-J` sceglie il nome dalla risposta: non si sa quale, e curl non scrive sopra un file che c'è.
      const dalServer = di('remote-header-name').length > 0;
      for (let i = 0; i < Math.max(indirizzi.length, uscite.length); i++) {
        const o = uscite[i];
        const url = indirizzi[Math.min(i, indirizzi.length - 1)];
        if (o && o.nome === 'output') metti(o.valore, url, true, true);
        else if (url && (o || tutti) && !dalServer) metti(nomeDi(url), url, false, true);
      }
    } else {
      const doc = di('output-document').pop();
      // wget senza -O, -N non sostituisce: un nome che c'è diventa `nome.1`.
      for (const url of doc ? indirizzi : urls) if (doc) metti(doc.valore, url, true, true); else metti(nomeDi(url), url, false, di('timestamping').length > 0);
    }
    return { urls, scaricati, accessori, posti };
  }

  // Gli scaricamenti di Windows con certutil e bitsadmin: [{ url, file }]. Il file è la parola dopo l'indirizzo, e un
  // indirizzo seguito da un altro è il nome dato al lavoro (`bitsadmin /transfer <nome> <indirizzo> <file>`).
  function scaricoDiWindows(prog, testi) {
    if (!(prog === 'certutil' ? testi.some((t) => /^[-/]urlcache$/i.test(t)) : prog === 'bitsadmin' && testi.some((t) => /^\/(?:transfer|addfile)$/i.test(t)))) return [];
    const ops = testi.filter((t) => !/^[-/][A-Za-z]/.test(t) || SCHEMA.test(t));
    return ops.flatMap((url, k) => {
      if (!SCHEMA.test(url) || SCHEMA.test(ops[k + 1] || '')) return [];
      const file = ops[k + 1] || (prog === 'certutil' ? nomeDaIndirizzo(url) : '');
      return file ? [{ url, file }] : [];
    });
  }

  // ── di chi è ciò che arriva (#1908.2) ─────────────────────────────────────
  // I parametri dei programmi di PowerShell che scaricano. Con uno che non è qui non si sa quale parola sia l'indirizzo.
  const PS_WEB = {
    file: 'outfile', da: 'uri',
    valore: lista(`uri method custommethod body form infile outfile headers contenttype useragent proxy proxycredential credential
      timeoutsec connectiontimeoutseconds operationtimeoutseconds maximumredirection maximumretrycount retryintervalsec websession
      sessionvariable certificate certificatethumbprint sslprotocol authentication token transferencoding httpversion unixsocket
      statuscodevariable responseheadersvariable maximumfollowrellink`),
    senza: lista(`usebasicparsing usedefaultcredentials disablekeepalive passthru resume skipcertificatecheck skipheadervalidation
      skiphttperrorcheck allowinsecureredirect allowunencryptedauthentication preserveauthorizationonredirect
      preservehttpmethodonredirect noproxy proxyusedefaultcredentials followrellink verbose debug`),
  };
  const PS_BITS = {
    file: 'destination', da: 'source',
    valore: lista(`source destination displayname description priority transfertype transferpolicy credential customheaders
      proxyusage proxylist proxybypass proxycredential proxyauthentication authentication retryinterval retrytimeout
      maxdownloadtime notifycmdline notifyflags aclflags`),
    senza: lista('asynchronous suspended dynamic verbose debug whatif confirm'),
  };
  // Una tabella scritta con gli spazi (`@{ Referer = '…' }`) è una parola sola.
  function conLeTabelle(testi) {
    const out = [];
    let aperte = 0;
    for (const t of testi) {
      if (aperte > 0) out[out.length - 1] += ` ${t}`; else out.push(t);
      if (aperte > 0 || /(?:^|:)@\{/.test(t)) aperte = Math.max(0, aperte + (t.match(/\{/g) || []).length - (t.match(/\}/g) || []).length);
    }
    return out;
  }
  // L'indirizzo com'è scritto, '' se non dice di chi è: un nome senza un punto, una variabile, un elenco.
  const SITO = /^(?:[\w-]+(?:\.[\w-]+)+|localhost|\[[0-9a-f:.]+\])(?=[:/?#]|$)/i;
  function indirizzoScritto(u) {
    const t = String(u || '');
    if (/,$|,\s*[a-z][a-z0-9+.-]*:\/\//i.test(t)) return '';
    if (SITO.test(t.replace(/^http:\/\//i, ''))) return conSchema(t);
    return SCHEMA.test(t) && !/^[a-z][a-z0-9+.-]*:\/\/[^/?#]*[$%{}]/i.test(t) ? t : '';
  }
  // Invoke-WebRequest, Invoke-RestMethod e Start-BitsTransfer: { url, file }. L'indirizzo è quello del suo parametro, o la
  // prima parola che non è il valore di un altro.
  function scaricaPs(prog, testi) {
    const T = prog === 'start-bitstransfer' ? PS_BITS : PS_WEB;
    const { posizionali, opz } = P.valoriPs(conLeTabelle(testi), T.valore);
    const certo = Object.keys(opz).every((n) => T.valore.includes(n) || T.senza.some((s) => n.length >= 2 && s.startsWith(n)) || P.comunePs(`-${n}`));
    const resto = opz[T.da] == null ? posizionali.slice(1) : posizionali;
    const da = String((opz[T.da] == null ? posizionali[0] : opz[T.da]) || '');
    const file = opz[T.file] || (T === PS_BITS ? resto[0] || nomeDaIndirizzo(da) : '');
    return { url: certo ? indirizzoScritto(da) : '', file: typeof file === 'string' ? file : '', proxy: [opz.proxy, opz.proxylist].filter(Boolean) };
  }
  // Da dove il programma prende altri indirizzi, che nel comando non si leggono.
  const ALTRI_INDIRIZZI = new Set(['config', 'input-file', 'metalink', 'input-metalink']);
  // Chi risponde al posto del sito scritto nell'indirizzo: un proxy, chi scioglie il nome, il computer a cui ci si collega,
  // un file con altri indirizzi e opzioni. Quello che arriva lo può scegliere lui, quindi serve il sì anche per lui. ''
  // se non si legge.
  const AL_POSTO = new Set(['proxy', 'preproxy', 'proxy1.0', 'socks4', 'socks4a', 'socks5', 'socks5-hostname', 'doh-url']);
  const numerico = (a) => (/^[0-9a-f]*:[0-9a-f:.]*:[0-9a-f:.]*$/i.test(a) ? `[${a}]` : a);
  const nellAmbiente = (c) => (c && c.note && c.note.risponde) || [];
  function rispondono(prog, testi, c) {
    const scritti = prog !== 'curl' && prog !== 'wget' ? scaricaPs(prog, testi).proxy : opzioniRete(prog, testi).opzioni.flatMap(({ nome, valore }) => {
      if (ALTRI_INDIRIZZI.has(nome)) return [''];
      if (!valore) return [];
      if (AL_POSTO.has(nome)) return [valore];
      if (nome === 'dns-servers') return valore.split(',').map(numerico);
      if (/unix-socket$/.test(nome)) return [''];
      if (nome === 'connect-to') {
        const m = /^(?:\[[^\]]*\]|[^:]*):[^:]*:(\[[^\]]*\]|[^:]*):/.exec(valore);
        return m ? [m[1]].filter(Boolean) : [''];
      }
      if (nome !== 'resolve' || valore.startsWith('-')) return [];
      const m = /^\+?(?:\[[^\]]*\]|[^:]*):[^:]*:(.+)$/.exec(valore);
      return m ? m[1].split(',').map(numerico) : [''];
    });
    return scritti.concat(nellAmbiente(c)).map((v) => (v ? indirizzoScritto(conSchema(String(v))) : ''));
  }

  // Quante righe fra virgolette si aprono, una dentro l'altra.
  const RIGHE_DENTRO_MAX = 3;
  const SCARICATORI = /^(?:curl|wget|iwr|irm|invoke-webrequest|invoke-restmethod)$/;
  // Tutti gli indirizzi da cui un pezzo di comando scarica, letti dai programmi e non cercati nel testo: un indirizzo può
  // essere il valore di un'opzione. '' per ognuno che non si sa leggere, che nessun sì già dato copre.
  function indirizziScaricati(comando, c) {
    const out = new Set();
    const cerca = (testoIntero, c0, prof) => {
      for (const { c: cc, pezzi } of P.pezziDelComando(testoIntero, c0)) {
        for (const { testo, aperta, dubbio } of pezzi) {
          const parole = P.argomenti(testo, cc).map((a) => a.testo);
          // Una riga intera fra virgolette (`powershell -c "irm …"`) comincia con un programma ma non lo è: si apre sotto.
          const i = parole.findIndex((p) => SCARICATORI.test(programOf(p)) && !/^\s*[\w.-]+\s/.test(p));
          if (i < 0) { if (prof < RIGHE_DENTRO_MAX) for (const p of parole) if (/\s/.test(p.trim())) cerca(p, cc, prof + 1); continue; }
          const prog = programOf(parole[i]);
          const testi = P.testiDi(prog, P.argomenti(testo, cc).slice(i + 1), cc);
          if (aperta || dubbio || parole.slice(0, i).some((p) => programOf(p) === 'xargs')) out.add('');
          for (const u of rispondono(prog, testi)) out.add(u);
          if (prog !== 'curl' && prog !== 'wget') { out.add(scaricaPs(prog, testi).url); continue; }
          const { urls } = doveScarica(prog, testi);
          for (const u of urls) out.add(indirizzoScritto(u));
          if (!urls.length) out.add('');
        }
      }
      // Il WebClient di .NET non è un programma: l'indirizzo è quello che riceve il suo metodo.
      for (const m of testoIntero.matchAll(/\.(?:download(?:string|data)|openread)(?:async|taskasync)?\s*\(\s*(?:"([^"]*)"|'([^']*)')?/gi)) out.add(indirizzoScritto(m[1] || m[2]));
    };
    cerca(String(comando || ''), c, 0);
    for (const v of nellAmbiente(c)) out.add(indirizzoScritto(conSchema(v)));
    return out.size ? [...out] : [''];
  }

  // ── le letture che contattano un altro computer (#3782) ───────────────────
  const HOST_IGNOTO = '*';
  const PS_ALTRO_COMPUTER = new Set(['get-service', 'gsv', 'get-process', 'gps', 'get-module', 'gmo']);
  // Quello che resta al posto di un comando dentro l'altro (`$(…)`): cosa ci sarà non si sa, nemmeno se è un'opzione.
  const CALCOLATA = /\$_(?:SOTTO|\uE000)/;
  // `.` per PowerShell è questo computer; le altre grafie le conosce urlNav.js, che si carica dopo.
  const altrove = (h) => !!h && h !== '.' && !(global.SN_URL_NAV && global.SN_URL_NAV.questoComputer(h));
  // Gli altri computer che una lettura contatta: `lsof -i @host`, `Get-Service -ComputerName host`. `testi` sono le parole
  // dopo il programma; PowerShell accetta i parametri accorciati, e un elenco di nomi con le virgole.
  function hostDiLettura(prog, testi) {
    const out = [];
    if (prog === 'lsof') {
      if (testi.some((t) => CALCOLATA.test(t))) return [HOST_IGNOTO];
      if (!testi.some((t) => /^[-+][A-Za-z0-9]*i/.test(t))) return out;
      for (const t of testi) {
        const m = /@(\[[^\]]*\]|[^:\s]+)/.exec(t);
        if (m) out.push(m[1]);
      }
      return out.filter(altrove);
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
    return out.filter(altrove);
  }
  // Lo stesso su un comando intero, per chi controlla l'uscita: diviso nei pezzi e nelle parole come lo legge la shell di
  // `perimetro`. Il programma si cerca in ogni parola (`sudo lsof …`) e in una riga intera fra virgolette (`sh -c "…"`).
  function hostNelleLetture(comando, perimetro) {
    const out = new Set();
    const cerca = (testoIntero, c0, prof) => {
      for (const { c, pezzi } of P.pezziDelComando(testoIntero, c0)) {
        for (const { testo } of pezzi) {
          const parole = P.argomenti(testo, c).map((a) => a.testo);
          parole.forEach((p, i) => {
            const prog = programOf(p);
            if (prog === 'lsof' || PS_ALTRO_COMPUTER.has(prog) || PS_READ.has(prog)) for (const h of hostDiLettura(prog, parole.slice(i + 1))) out.add(h);
            if (prof < RIGHE_DENTRO_MAX && /\s/.test(p.trim())) cerca(p, c, prof + 1);
          });
        }
      }
    };
    cerca(String(comando || ''), P.contesto(perimetro), 0);
    return [...out];
  }

  Object.assign(P, { leggiOpzioni, argomentiDiRete, doveScarica, scaricaPs, rispondono, indirizziScaricati, fileMandati, soloInnocue, curlSalva, curlCambiaIlServer, scaricoDiWindows, hostDiLettura, hostNelleLetture, nomeDaIndirizzo });
})(typeof globalThis !== 'undefined' ? globalThis : self);
