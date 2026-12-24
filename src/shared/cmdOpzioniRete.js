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

  // Quale opzione porta una parola di un comando, e con quanto di lei comincia il valore: `-sSd@x` è `-d` col valore dopo 4.
  // `attende`: il valore è la parola dopo.
  function opzioneDiRete(prog, parola) {
    const lunga = /^(--[A-Za-z][\w-]*)(=)?/.exec(parola);
    const conValore = OPZIONI_CON_VALORE[prog];
    if (lunga) return { nome: lunga[1], da: lunga[2] ? lunga[0].length : -1, attende: !lunga[2] && (conValore.lunghe.test(lunga[1]) || !!valoreDiRete(prog, lunga[1], '')) };
    const corte = /^-([A-Za-z0-9#]+)/.exec(parola);
    if (!corte || (prog === 'wget' && /^-n[a-zA-Z]$/.test(parola))) return null;
    const k = [...corte[1]].findIndex((x) => conValore.corte.includes(x));
    if (k < 0) return null;
    const attende = parola.length === k + 2;
    return { nome: `-${corte[1][k]}`, da: attende ? -1 : k + 2, attende };
  }

  // Le parole di un curl o wget (senza il programma) lette da lui: ogni opzione col suo valore, e gli operandi con nome ''.
  function opzioniDiRete(prog, parole) {
    const out = [];
    for (let i = 0; i < parole.length; i++) {
      const o = opzioneDiRete(prog, parole[i]);
      if (!o) out.push({ nome: /^-./.test(parole[i]) ? parole[i] : '', valore: parole[i] });
      else out.push({ nome: o.nome, valore: o.attende ? parole[++i] : o.da < 0 ? '' : parole[i].slice(o.da) });
    }
    return out;
  }

  Object.assign(P, { valoreDiRete, opzioneDiRete, opzioniDiRete });
})(typeof globalThis !== 'undefined' ? globalThis : self);
