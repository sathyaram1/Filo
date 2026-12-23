// Parte di cmdClassify.js (#1908): a chi va quello che un comando manda, letto come lo legge il programma che lo spedisce.
// Un nome si dice solo quando è uno e non c'è dubbio: un'opzione che questo file non conosce vale come un dubbio.
(function (global) {
  'use strict';
  const P = global.SN_CMD_PARTI;
  const {
    argomenti, contesto, mascheraSeparatori, rimettiSeparatori, famigliaDi, senzaCommenti, dietroChiLancia, CONFINE_COMANDI,
    REDIREZIONE_USCITA, nomeDelProgramma, SPOSTAMENTI, LEVEL1, LEVEL1_ESEGUE, PS_READ,
  } = P;

  // Leggono o trasformano e basta: davanti a chi spedisce, nello stesso comando, non cambiano chi riceve.
  const FERMI = new Set([...LEVEL1, ...PS_READ, 'base64', 'xxd', 'gzip', 'gunzip', 'tar', 'zip', 'sort', 'tr', 'jq', 'printf', 'mkdir',
    'cp', 'sleep', 'true']);
  // Le opzioni con cui tar e zip lanciano un altro programma, che può mandare anche lui.
  const ARCHIVIO_LANCIA = /^(?:-[A-Za-z]*I|-TT|--(?:to|check|use|info|new|rsh|rmt|unzip)\S*)/;
  const parole = (s) => new Set(s.split(/\s+/));

  // Il sito scritto in un indirizzo, anche senza `https://`; null quando il nome vero non si vede.
  function sitoDi(testo) {
    const s = String(testo || '').trim();
    const autorita = s.replace(/^[a-z][a-z0-9+.-]*:\/\//i, '').split(/[/?#]/)[0];
    const pezzi = autorita.split('@');
    if (!autorita || pezzi.length > 2) return null;
    const host = pezzi[pezzi.length - 1].replace(/:\d+$/, '').replace(/\.$/, '');
    return /^[a-z0-9_](?:[a-z0-9._-]*[a-z0-9_])?$/i.test(host) ? host.toLowerCase() : null;
  }
  // `utente@computer:percorso`; '' se è un percorso di qui (`C:\…` compreso).
  function remotoDi(testo) {
    const s = String(testo || '');
    if (/^(?:scp|sftp|rsync|ssh):\/\//i.test(s)) return sitoDi(s);
    const m = /^((?:[^@:/\\\s]+@)?[^:/\\\s@]+):/.exec(s);
    return m && !/^[A-Za-z]$/.test(m[1]) ? sitoDi(m[1]) : '';
  }

  // Le opzioni di ogni programma: `corte`/`lunghe` prendono la parola dopo, `nude` non prendono niente, `dubbie` possono
  // cambiare chi riceve (un proxy, un file di opzioni, un altro programma di trasporto).
  const PROGRAMMI = {
    curl: {
      corte: 'AbcCdDeEFhHmoPQrtTuUwXyYz', dubbieCorte: 'xK',
      lunghe: parole('data data-ascii data-binary data-raw data-urlencode json form form-string header user-agent referer user output request '
        + 'upload-file cookie cookie-jar max-time connect-timeout retry retry-delay retry-max-time write-out range cacert cert key limit-rate '
        + 'output-dir dump-header url-query max-redirs oauth2-bearer aws-sigv4 pass cert-type key-type'),
      nude: parole('silent show-error fail fail-with-body location insecure verbose get include head compressed globoff remote-name '
        + 'remote-header-name create-dirs http1.0 http1.1 http2 http3 ipv4 ipv6 progress-bar no-progress-meter no-buffer next parallel '
        + 'tlsv1.2 tlsv1.3 tcp-nodelay anyauth basic digest ssl-reqd'),
      lungheDestinatario: parole('url'), operandi: 'indirizzi',
    },
    wget: {
      corte: 'aDIlOPQRtTUwAX', dubbieCorte: 'eiB',
      lunghe: parole('post-file post-data body-file body-data method header user password output-document directory-prefix user-agent referer '
        + 'timeout tries output-file append-output wait'),
      nude: parole('quiet no-verbose verbose no-check-certificate continue server-response content-on-error no-clobber timestamping'),
      operandi: 'indirizzi',
    },
    scp: { corte: 'cDilPX', dubbieCorte: 'FJoS', lunghe: new Set(), nude: new Set(), operandi: 'ultimo' },
    rsync: {
      corte: 'BTMf', dubbieCorte: 'e',
      lunghe: parole('exclude include filter exclude-from include-from bwlimit port password-file log-file timeout backup-dir compare-dest '
        + 'copy-dest link-dest partial-dir temp-dir chmod chown max-size min-size out-format suffix info'),
      nude: parole('archive verbose recursive compress partial progress human-readable stats dry-run update checksum delete delete-after '
        + 'delete-before delete-during delete-excluded force inplace links perms times quiet relative ignore-existing remove-source-files'),
      operandi: 'ultimo',
    },
    sftp: { corte: 'BbcDilPRsX', dubbieCorte: 'FJoS', lunghe: new Set(), nude: new Set(), operandi: 'primo' },
    ssh: { corte: 'BbcEeIilmpQRLD', dubbieCorte: 'FJoOSWw', lunghe: new Set(), nude: new Set(), operandi: 'primo' },
  };
  const PS_WEB = /^(?:invoke-webrequest|iwr|invoke-restmethod|irm)$/;
  const PS_VALORE = ['method', 'body', 'infile', 'outfile', 'headers', 'contenttype', 'useragent', 'timeoutsec', 'credential', 'form', 'websession', 'sessionvariable'];
  const PS_NUDE = ['usebasicparsing', 'passthru', 'skipcertificatecheck'];

  function diPowerShell(tok) {
    const siti = [];
    let dubbio = false;
    for (let i = 0; i < tok.length; i++) {
      const m = /^-([a-z]+)(?::([\s\S]*))?$/i.exec(tok[i].testo);
      if (!m) { siti.push(tok[i].variabile ? null : sitoDi(tok[i].testo)); continue; }
      const nome = m[1].toLowerCase();
      const uno = (l) => l.filter((n) => n.startsWith(nome)).length === 1;
      if (nome === 'uri') { const v = m[2] != null ? { testo: m[2] } : tok[++i]; siti.push(v && !v.variabile ? sitoDi(v.testo) : null); continue; }
      if (uno(PS_NUDE)) continue;
      if (uno(PS_VALORE)) { if (m[2] == null) i += 1; continue; }
      dubbio = true;
    }
    return { siti, dubbio };
  }

  // git: chi riceve si sa solo dall'indirizzo scritto nel comando; «origin» sta nella cartella, e un'opzione può rimandarlo altrove.
  const GIT_MANDA = new Set(['clone', 'push', 'fetch', 'pull', 'ls-remote']);
  const GIT_VALORE = new Set(['-b', '--branch', '--depth', '-o', '--origin']);
  const GIT_NUDE = /^(?:-[qvf]+|--(?:quiet|verbose|force|bare|mirror|single-branch|tags|no-tags|all|prune|progress|heads|(?:branch|depth|origin)=.*))$/;
  function diGit(tok) {
    const testi = tok.map((t) => t.testo);
    if (!GIT_MANDA.has(testi[0])) return { siti: [], dubbio: true };
    for (let i = 1; i < tok.length; i++) {
      if (GIT_VALORE.has(testi[i])) { i += 1; continue; }
      if (testi[i].startsWith('-')) { if (GIT_NUDE.test(testi[i])) continue; return { siti: [], dubbio: true }; }
      const sito = tok[i].variabile ? null : /^(?:https?|ssh|git):\/\//i.test(testi[i]) ? sitoDi(testi[i]) : remotoDi(testi[i]);
      // Le opzioni valgono anche dopo l'indirizzo: una sconosciuta lì pesa come prima.
      const dopo = testi.slice(i + 1).some((t) => t.startsWith('-') && !GIT_NUDE.test(t) && !GIT_VALORE.has(t));
      return { siti: [sito || null], dubbio: dopo };
    }
    return { siti: [], dubbio: true };
  }

  function diUnProgramma(p, tok) {
    const operandi = [];
    const nominati = [];
    let dubbio = false;
    let fine = false;
    for (let i = 0; i < tok.length; i++) {
      const t = tok[i].testo;
      if (fine || !t.startsWith('-') || t === '-') { operandi.push(tok[i]); if (p === PROGRAMMI.ssh) break; continue; }
      if (t === '--') { fine = true; continue; }
      if (t.startsWith('--')) {
        const [nome, ...v] = t.slice(2).split('=');
        const ciSta = v.length > 0;
        if (p.lungheDestinatario && p.lungheDestinatario.has(nome)) { nominati.push(ciSta ? { testo: v.join('=') } : tok[++i] || { testo: '' }); continue; }
        if (p.nude.has(nome)) continue;
        if (p.lunghe.has(nome)) { if (!ciSta) i += 1; } else dubbio = true;
        // Un'intestazione Host scritta a mano può far arrivare tutto a un altro sito dietro lo stesso server.
        if (nome === 'header' && /^\s*host\s*:/i.test(ciSta ? v.join('=') : (tok[i] && tok[i].testo) || '')) dubbio = true;
        continue;
      }
      for (let k = 1; k < t.length; k++) {
        if (p.dubbieCorte.includes(t[k])) { dubbio = true; if (k === t.length - 1) i += 1; break; }
        if (!p.corte.includes(t[k])) continue;
        const valore = t.slice(k + 1) || (tok[++i] ? tok[i].testo : '');
        if (t[k] === 'H' && /^\s*host\s*:/i.test(valore)) dubbio = true;
        break;
      }
    }
    const sito = (x) => (x.variabile || x.ignoto ? null : sitoDi(x.testo));
    if (p.operandi === 'indirizzi') return { siti: [...nominati, ...operandi].map(sito), dubbio };
    if (p.operandi === 'primo') return { siti: operandi.length ? [operandi[0].variabile ? null : remotoDi(operandi[0].testo) || sitoDi(operandi[0].testo)] : [], dubbio };
    const meta = operandi.length > 1 ? operandi[operandi.length - 1] : null;
    const verso = meta && !meta.variabile ? remotoDi(meta.testo) : meta ? null : '';
    // Fra due computer lontani si passa anche per il primo; se la meta è qui, il comando prende e non manda.
    const daLontano = operandi.slice(0, -1).some((x) => remotoDi(x.testo) !== '');
    return { siti: verso === '' ? [] : [verso], dubbio: dubbio || (daLontano && verso !== '') };
  }

  // { sito, certo }: `sito` è '' quando nessuno o più d'uno riceve; `certo` è false se può riceverlo anche qualcun altro.
  function destinatarioDelComando(cmd, ctx) {
    const siti = new Set();
    let dubbio = false;
    const c = contesto(ctx);
    const scorri = (testo, profondita) => {
      const pulito = senzaCommenti(testo, famigliaDi(c));
      if (pulito === null || profondita > 3 || /\/dev\/(?:tcp|udp)\//.test(testo)) { dubbio = true; return; }
      // Una sostituzione riempie un argomento: chi riceve lo dicono i programmi di dentro e quello di fuori, a parte.
      const dentro = [];
      const fuori = pulito.replace(/\$\(([^()]*)\)|`([^`]*)`/g, (_, a, b) => { dentro.push(a ?? b); return 'x{}'; });
      if (/\$\(|`|<\(|>\(/.test(fuori)) dubbio = true;
      for (const d of dentro) scorri(d, profondita + 1);
      for (const pezzo of mascheraSeparatori(fuori, famigliaDi(c)).split(CONFINE_COMANDI)) {
        const raw = rimettiSeparatori(pezzo).replace(REDIREZIONE_USCITA, ' ').replace(/<\s*(?:"[^"]*"|'[^']*'|[^\s;&|<>()]+)/g, ' ').trim();
        if (!raw) continue;
        const tok = argomenti(raw, c);
        const r = dietroChiLancia(tok);
        if (r.dentro != null) { if (r.dentro) scorri(r.dentro, profondita + 1); else dubbio = true; continue; }
        if (r.assegnate.some((a) => /^(?:\w*proxy|curl_\w*|wgetrc|rsync_\w*|ssh\w*|git_\w*|home)=/i.test(a))) dubbio = true;
        const prog = tok[r.i] ? nomeDelProgramma(tok[r.i].testo) : '';
        const resto = tok.slice(r.i + 1);
        const lancia = LEVEL1_ESEGUE[prog] || (/^(?:tar|zip)$/.test(prog) && resto.some((t) => ARCHIVIO_LANCIA.test(t.testo)));
        if (!prog || SPOSTAMENTI.has(prog) || (FERMI.has(prog) && !lancia)) continue;
        if (prog !== 'git' && !Object.prototype.hasOwnProperty.call(PROGRAMMI, prog) && !PS_WEB.test(prog)) { dubbio = true; continue; }
        const e = prog === 'git' ? diGit(resto) : PS_WEB.test(prog) ? diPowerShell(resto) : diUnProgramma(PROGRAMMI[prog], resto);
        if (e.dubbio) dubbio = true;
        for (const s of e.siti) if (s) siti.add(s); else dubbio = true;
      }
    };
    try { scorri(String(cmd || ''), 0); } catch (_) { dubbio = true; }
    const certo = !dubbio && siti.size === 1;
    return { sito: certo ? [...siti][0] : '', certo };
  }

  Object.assign(P, { destinatarioDelComando, sitoDi });
})(typeof globalThis !== 'undefined' ? globalThis : self);
