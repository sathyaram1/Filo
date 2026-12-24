// Parte di cmdClassify.js (#3599): di un'opzione di curl e wget, il valore è un testo o nomina un file? E quel file esce dal
// computer? La risposta sta solo qui: la usano il conto dei file che escono (cmdCosto.js) e il confine della cartella dati
// (cmdTestiRete.js). Prove: tests/unit/datiFiloDownload.test.mjs.
(function (global) {
  'use strict';
  const P = global.SN_CMD_PARTI;
  const { OPZIONI_CON_VALORE } = P;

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

  Object.assign(P, { valoreDiRete, opzioneDiRete, opzioniDiRete });
})(typeof globalThis !== 'undefined' ? globalThis : self);
