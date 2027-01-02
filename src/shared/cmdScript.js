// Parte di cmdClassify.js (#4503): quali file di codice lancia un comando, per chi li legge prima che partano
// (src/main/services/scriptLetti.js), e se esegue del codice che prima di lanciarlo non c'è ancora da leggere.
// Un file letto per intero non è più codice sconosciuto: costa come una modifica, e lo giudicano i guardiani.
(function (global) {
  'use strict';
  const P = global.SN_CMD_PARTI;
  const { argomenti, MOTIVI, ESEGUONO, nomeProgramma, eInterprete, shellInterna } = P;
  const posto = P.postoDelComando;

  const LETTO = 'lancia un file di codice, che Filo ha letto per intero';
  const CODICE = /\.(?:sh|bash|zsh|ksh|fish|command|py|pyw|js|mjs|cjs|jsx|ts|mts|cts|tsx|rb|pl|pm|php|ps1|psm1|bat|cmd|vbs|vbe|wsf|hta|lua|r|jl|applescript|scpt|awk|groovy|kts)$/i;
  // Quello che il sistema esegue quando lo si apre.
  const ESEGUIBILE = /\.(?:exe|com|msi|msix|appx|scr|cpl|dll|ocx|jar|lnk|app|appimage|run|bin|pkg|sh|command|bat|cmd|ps1|vbs|vbe|js|jse|wsf|hta|py|pyw|scpt|workflow)$/i;
  const APRONO = new Set(['start', 'start-process', 'saps', 'invoke-item', 'ii', 'open', 'xdg-open', 'explorer', 'wscript', 'cscript', 'mshta',
    'msiexec', 'rundll32', 'regsvr32', 'java', 'javaw', 'dotnet', 'mono', 'wine', 'wine64', 'installer', 'ts-node', 'tsx', 'rscript', 'lua', 'julia', 'groovy', 'kotlin']);
  // Chi lancia ciò che gli sta scritto dopo, oltre a `env`, `nohup` e agli altri di LANCIANO_ALTRI.
  const LANCIANO_DOPO = new Set(['npx', 'bunx', 'pnpx', 'uvx', 'pipx', 'uv', 'poetry', 'pipenv', 'conda', 'mamba', 'hatch', 'rye', 'npm', 'yarn', 'pnpm', 'nodemon', 'concurrently', 'cross-env', 'busybox']);
  const DEL_PROGETTO = /^(?:run|run-script|rum|urn|test|tst|t|start|stop|restart|exec|x)$/;
  const MAKEFILE = ['GNUmakefile', 'makefile', 'Makefile'];
  const incerta = (w) => /[$`*?]|%[^%\s]+%/.test(w);

  const stato = (p, c) => { try { return c.esiste ? c.esiste(p) : 'file'; } catch (_) { return 'ignoto'; } };
  const nellaCartella = (nome, c) => { const p = posto(nome, c); return p && stato(p.assoluto, c) === 'file' ? p.assoluto : ''; };

  // I file lanciati da un pezzo: { file: [{ percorso, tipo }], diretto, ignoto }. `tipo`: 'file', 'programma' (un interprete scritto
  // col percorso) o 'manifesto' (chi elenca i comandi del progetto). `diretto`: il pezzo lancia quelli e nient'altro. `ignoto`: il
  // nome si sa solo eseguendo.
  function lanciatiDi(parole0, c) {
    const out = { file: [], diretto: true, ignoto: false };
    const metti = (w, tipo = 'file') => {
      if (!w) return;
      const p = posto(w, c);
      if (!p || incerta(w)) { out.ignoto = true; return; }
      if (!out.file.some((x) => x.percorso === p.assoluto)) out.file.push({ percorso: p.assoluto, tipo });
    };
    const seCodice = (w) => { if (w && CODICE.test(w) && !incerta(w) && nellaCartella(w, c)) { metti(w); return true; } return false; };
    const nelTesto = (t) => { out.diretto = false; for (const m of String(t || '').matchAll(/[\w@.~\\/:-]+\.\w+/g)) seCodice(m[0]); };
    const cartella = (w) => {
      const p = posto(w, c);
      if (!p || stato(p.assoluto, c) !== 'cartella') return false;
      for (const n of ['__main__.py', 'index.js', 'index.mjs', 'index.cjs']) seCodice(`${w.replace(/[\\/]+$/, '')}/${n}`);
      const pk = nellaCartella(`${w.replace(/[\\/]+$/, '')}/package.json`, c);
      if (pk) metti(pk, 'manifesto');
      return true;
    };

    function interprete(nome, parole) {
      const awk = nome.endsWith('awk');
      const python = /^(?:python[\d.]*|py)$/.test(nome);
      const js = /^(?:node[\d.]*|nodejs|deno|bun)$/.test(nome);
      let i = 1;
      if (/^(?:deno|bun)$/.test(nome) && /^[a-z]+$/.test(parole[1] || '')) { if (parole[1] !== 'run') { out.diretto = false; progetto(nome, parole); } i = 2; }
      for (; i < parole.length; i++) {
        const t = String(parole[i] || '');
        const unito = /^--(?:require|import|loader|experimental-loader|preload)=(.+)$/.exec(t);
        if (js && (unito || /^(?:-r|--require|--import|--loader|--experimental-loader|--preload)$/.test(t))) {
          const f = unito ? unito[1] : parole[i += 1];
          if (/^[.~/\\]|^[A-Za-z]:/.test(f || '') && !/^node:/.test(f)) metti(f); else seCodice(f);
          continue;
        }
        if (awk) {
          if (t === '-f' || t === '--file') { metti(parole[i += 1]); continue; }
          if (t === '-v') { i += 1; continue; }
          if (t.startsWith('-')) continue;
          return;
        }
        if (nome.startsWith('php') && t === '-f') { metti(parole[i + 1]); return; }
        if (python && t === '-m') {
          const m = String(parole[i + 1] || '').replace(/\./g, '/');
          const suo = [`${m}.py`, `${m}/__main__.py`].filter((f) => nellaCartella(f, c));
          suo.forEach((f) => metti(f));
          out.diretto = false;
          return;
        }
        if ((python && /^-[A-Za-z]*c$/.test(t)) || (js && /^(?:-e|-p|-pe|--eval|--print)$/.test(t)) || (/^(?:perl|ruby)/.test(nome) && /^-[\w]*[eE]$/.test(t))
          || (nome.startsWith('php') && t === '-r') || (nome === 'osascript' && t === '-e')) { nelTesto(parole.slice(i + 1).join(' ')); return; }
        if ((python && /^-[WX]$/.test(t)) || (nome === 'osascript' && t === '-l') || (nome.startsWith('php') && /^-[Sdtc]$/.test(t)) || (/^(?:perl|ruby)/.test(nome) && t === '-I')) { i += 1; continue; }
        if (t === '-') return;
        if (t.startsWith('-')) continue;
        if (!cartella(t)) metti(js && !/\.\w+$/.test(t) && !nellaCartella(t, c) && nellaCartella(`${t}.js`, c) ? `${t}.js` : t);
        else out.diretto = false;
        return;
      }
    }

    function progetto(nome, parole) {
      const gestore = P.cartellaDelGestore(parole);
      const make = /^g?make$/.test(nome);
      let dir = gestore;
      let scelto = '';
      for (let i = 1; (make || nome === 'just') && i < parole.length; i++) {
        const t = String(parole[i] || '');
        const m = /^(?:-C|-f|--directory|--file|--makefile|--justfile|--working-directory)(?:=?(.+))?$/.exec(t);
        if (!m) continue;
        const v = m[1] || parole[i + 1] || '';
        if (/^(?:-C|--directory|--working)/.test(t)) dir = v; else scelto = v;
      }
      const qui = (n) => (dir ? `${dir.replace(/[\\/]+$/, '')}/${n}` : n);
      const nomi = scelto ? [scelto] : make ? MAKEFILE : nome === 'just' ? ['justfile', 'Justfile', '.justfile'] : nome === 'deno' ? ['deno.json', 'deno.jsonc'] : ['package.json'];
      const visto = nomi.map((n) => [n, qui(n)]).find(([, n]) => nellaCartella(n, c));
      if (visto) metti(visto[1], 'manifesto');
    }

    function leggi(parole, livello) {
      let p = parole.map((x) => String(x == null ? '$' : x));
      if (/^(?:&|\.|source)$/.test(p[0]) && p.length > 1) {
        if (p[0] !== '&') { metti(p[1]); return; }
        p = p.slice(1);
      }
      const nome = nomeProgramma(p[0]);
      const colPercorso = /[\\/]/.test(p[0] || '');
      if (!nome || livello > 4) return;
      if (eInterprete(nome)) {
        if (colPercorso) metti(p[0], 'programma');
        if (!shellInterna(nome)) { interprete(nome, p); return; }
        const k = nome === 'cmd' ? -1 : P.fileDellaShell(p);
        if (k > 0) metti(p[k]); else out.diretto = false;
        return;
      }
      if (P.LANCIANO_ALTRI.has(nome) || LANCIANO_DOPO.has(nome)) {
        out.diretto = false;
        if (/^(?:npm|yarn|pnpm)$/.test(nome) && p.slice(1).some((t) => DEL_PROGETTO.test(t) || (nome !== 'npm' && /^[a-z][\w:-]*$/.test(t) && !/^(?:add|install|i|remove|up|upgrade|init|create|config|why|info|list|ls|outdated|audit|dlx)$/.test(t)))) progetto(nome, p);
        let prima = true;
        for (let i = 1; i < p.length; i++) {
          const t = p[i];
          if (!t || t.startsWith('-') || /^\w+=/.test(t) || /^\d+(?:\.\d+)?[smhd]?$/.test(t)) continue;
          if (eInterprete(nomeProgramma(t)) || (prima && /[\\/]/.test(t) && nellaCartella(t, c))) { leggi(p.slice(i), livello + 1); return; }
          if (/\s/.test(t)) for (const m of t.split(/&&|\|\||[;|]/)) leggi(m.trim().split(/\s+/), livello + 1);
          else seCodice(t);
          prima = false;
        }
        return;
      }
      if (/^g?make$|^just$/.test(nome)) { out.diretto = false; progetto(nome, p); return; }
      if (APRONO.has(nome)) {
        const voci = p.slice(1).map((t) => t.replace(/^\/i:/i, '').replace(/^(.+\.(?:dll|ocx|cpl)),.*$/i, '$1'));
        for (const t of voci) if (ESEGUIBILE.test(t) && !/^[a-z][\w+.-]+:\/\//i.test(t) && !t.startsWith('-')) metti(t);
        return;
      }
      // Un programma del progetto, o un file col nome di uno: scritto col percorso, o da solo dove la cartella è nel cammino.
      if (colPercorso) metti(p[0]);
      else if (c.win && ESEGUIBILE.test(p[0]) && nellaCartella(p[0], c)) metti(p[0]);
    }
    leggi(parole0, 0);
    if (!out.file.length) out.diretto = false;
    return out;
  }

  // Cosa può cambiare un file che la stessa riga lancia dopo: chi scarica, copia, estrae, corregge, o git che porta una versione nuova.
  const CAMBIANO = new Set(['curl', 'wget', 'cp', 'mv', 'install', 'ln', 'tar', 'unzip', '7z', '7za', 'gunzip', 'dd', 'tee', 'sed', 'patch', 'rsync', 'scp', 'git', 'gh',
    'copy', 'move', 'xcopy', 'robocopy', 'copy-item', 'move-item', 'cpi', 'mi', 'rename-item', 'ren', 'set-content', 'add-content', 'out-file', 'expand-archive', 'certutil',
    'bitsadmin', 'start-bitstransfer', 'invoke-webrequest', 'iwr', 'invoke-restmethod', 'irm', 'aria2c']);

  P.classifyOneDet = (raw, c) => {
    const det = P.detSenzaCosto(raw, c);
    if (!c || !c.fiducia) return P.costoPezzo(raw, c, det);
    const parole = argomenti(String(raw).replace(/^\s*(?:\[[\w.]+\]\s*)?\$[\w:]+\s*=\s*/, ''), c).map((a) => a.testo);
    const sorgente = /^(?:\.|&|source)$/.test(parole[0] || '');
    const l = det.level > 1 || sorgente ? lanciatiDi(parole, c) : { file: [], diretto: false, ignoto: false };
    // Il pezzo si misura anche come se il `cd` di prima fosse fallito: dove il file non c'è non parte niente.
    const nonParte = !!c.cdFallito && l.diretto && !l.file.some((f) => stato(f.percorso, c) !== null);
    if (c.cdFallito) l.file = l.file.filter((f) => stato(f.percorso, c) !== null);
    if (nonParte) return P.costoPezzo(raw, { ...c, letto: true }, { ...det, costo: 2, motivoCosto: LETTO, noto: 2, ignoto: '' });
    if (c.note) {
      if (!l.file.length && CAMBIANO.has(nomeProgramma(parole[0])) && det.level > 1) c.note.cambia = true;
      if (l.ignoto) c.note.lancioIgnoto = true;
      for (const f of l.file) {
        // Il pezzo si misura anche come se il `cd` di prima fosse fallito: lì il file di solito non c'è.
        if (c.cdFallito && stato(f.percorso, c) !== 'file') continue;
        if (c.note.cambia) c.note.cambiati.add(f.percorso);
        if (!c.note.lanciati.has(f.percorso)) c.note.lanciati.set(f.percorso, f.tipo);
      }
    }
    const guardati = c.fiducia.esaminati;
    if (!l.file.length || l.ignoto || !l.file.every((f) => guardati.has(f.percorso))) return P.costoPezzo(raw, c, det);
    const letto = l.diretto && ESEGUONO.has(det.motivo) && l.file.every((f) => guardati.get(f.percorso) === true && f.tipo !== 'manifesto');
    return P.costoPezzo(raw, { ...c, letto: true }, letto ? { ...det, costo: 2, motivoCosto: LETTO, noto: 2, ignoto: '' } : det);
  };

  // ── Il codice che si esegue senza passare da un file ──────────────────────────────────────────────────────────
  const IEX = /(?:^|[\s;|&({"'])(?:iex|invoke-expression)(?![\w-])|\[scriptblock\]::create/i;
  const IN_RIGA = /\b(?:exec|eval)\s*\(/;
  const DALLA_RETE = /\burlopen\s*\(|\brequests\.get\s*\(|\bfetch\s*\(|\bhttps?\.get\s*\(/;
  const DECODIFICA = /\bbase64\b[^|]*\s(?:-d|-D|--decode)\b|\bopenssl\b[^|]*\s-d\b|\bxxd\b[^|]*\s-r|frombase64string/i;
  const LEGGONO = /^(?:cat|type|get-content|gc|head|tail|sed|tr|envsubst|bat)$/;
  const DENTRO = /(?:\$\(|`|<\(|\()\s*(?:cat|type|get-content|gc)\s+(?:-\w+\s+)*["']?([^\s"'`)|;&]+)|\$\(\s*<\s*["']?([^\s"'`)|;&]+)/gi;
  const DA_INGRESSO = /(?:^|[\s;|&({/])(?:sh|bash|zsh|dash|ksh|fish|python[\d.]*|node|perl|ruby|php)(?:\s+-[\w-]*)*\s*<(?![<(&])\s*["']?([^\s"'<>|;&()]+)/gi;
  const ESEGUE_SOSTITUITO =/(?:^|[\s;|&({])(?:eval|iex|invoke-expression|source|\.|(?:\S*\/)?(?:sh|bash|zsh|dash|ksh|python[\d.]*|node|perl|ruby|php|pwsh|powershell)(?:\.exe)?)\s[^|;]*?(?:\$\(|`|<\(|\(\s*(?:gc|get-content))/i;

  // `righe`: i comandi della riga, uno per riga. → { scarica, nascosto, file }: i file dati in pasto a un interprete.
  function alVoloIn(testo, righe, c) {
    const out = { scarica: false, nascosto: false, file: [] };
    try { out.scarica = P.scaricaELancia(righe, c).length > 0; } catch (_) { out.scarica = false; }
    if (P.SCARICA.test(testo) && IEX.test(testo)) out.scarica = true;
    if (IN_RIGA.test(testo) && DALLA_RETE.test(testo)) out.scarica = true;
    for (const riga of P.righeDi(righe, c)) {
      const tappe = riga.split(/\|(?!\|)/);
      tappe.forEach((t, i) => {
        const p = P.prima(t);
        if (!P.leggeLoStdin(p)) return;
        if (!i) return;
        if (tappe.slice(0, i).some((x) => DECODIFICA.test(x))) out.nascosto = true;
        for (const x of tappe.slice(0, i).map(P.prima)) if (LEGGONO.test(x.prog)) out.file.push(...P.operandiLetti(x).filter((a) => !/^['"]?s[/|#]/.test(a)).slice(x.prog === 'sed' ? -1 : 0));
      });
    }
    for (const m of testo.matchAll(DA_INGRESSO)) out.file.push(m[1]);
    if (ESEGUE_SOSTITUITO.test(testo)) {
      for (const m of testo.matchAll(DENTRO)) out.file.push(m[1] || m[2]);
      if (DECODIFICA.test(testo)) out.nascosto = true;
    }
    return out;
  }

  // Per costoDettaglio, dopo i pezzi: completa `note.lanciati` e dice perché il codice non c'è ancora da leggere ('' se c'è).
  // 'scarica': lo prende da internet mentre lo esegue. 'crea': lo scrive o lo cambia la stessa riga. 'nascosto' e 'ignoto':
  // quale codice sia si sa solo eseguendo.
  function codiceNonAncoraLeggibile(testo, righe, c, note) {
    const v = alVoloIn(testo, righe, c);
    for (const f of v.file) {
      const p = posto(f, c);
      if (p && !incerta(f)) note.lanciati.set(p.assoluto, 'file'); else note.lancioIgnoto = true;
    }
    if (v.scarica) return 'scarica';
    const percorsi = [...note.lanciati.keys()];
    const chiave = (p) => (c.maiuscole ? String(p).toLowerCase() : String(p)).replace(/\\/g, '/');
    const arrivato = (p) => note.arrivati.some((a) => { const k = chiave(a.percorso); return chiave(p) === k || (a.cartella && chiave(p).startsWith(`${k}/`)); });
    const scritti = new Set([...String(P.shellPosix(c) ? P.scrittureDi(testo, c) : testo).matchAll(/>>?\|?\s*("[^"]*"|'[^']*'|[^\s;&|<>()]+)/g)]
      .map((m) => posto(m[1].replace(/^["']|["']$/g, ''), c)).filter(Boolean).map((p) => chiave(p.assoluto)));
    const piuPezzi = /[;&|\n]/.test(testo);
    for (const p of percorsi) {
      if (note.cambiati.has(p) || arrivato(p) || note.cestino.has(p) || scritti.has(chiave(p))) return 'crea';
      if (c.esiste && stato(p, c) === null) { if (piuPezzi) return 'crea'; note.lanciati.delete(p); }
    }
    return v.nascosto ? 'nascosto' : note.lancioIgnoto ? 'ignoto' : '';
  }

  // Uno script di shell che scarica del codice e lo esegue: chi lo ha letto non ha letto quello.
  function scaricaEdEsegue(testo, shell) {
    const c = P.contesto({ shell, win: shell === 'powershell' || shell === 'cmd', home: '', cwd: '' });
    try { return alVoloIn(testo, P.shellPosix(c) ? P.righeDeiComandi(testo, c, false) : testo, c).scarica; } catch (_) { return false; }
  }

  Object.assign(P, { codiceNonAncoraLeggibile, scaricaEdEsegue, CODICE_NEL_NOME: CODICE });
})(typeof globalThis !== 'undefined' ? globalThis : self);
