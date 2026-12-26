// Parte di cmdClassify.js (#3461): come copie, spostamenti ed estrattori leggono i loro argomenti, e quali file possono creare.
// Non pubblica niente per conto suo: si registra su SN_CMD_PARTI. Cosa costa crearli lo decide cmdCosto.js.
// Si carica dopo cmdPerimetro.js e prima di cmdSovrascritture.js, che legge gli argomenti da qui.
(function (global) {
  'use strict';
  const P = global.SN_CMD_PARTI;
  const { JOLLY, SEGNO_GRUPPO, shellPosix, opzioneLunga, valoreDuePunti, parametro, pezzi } = P;

  const nomeDi = (p) => pezzi(p).pop() || '';
  const unisci = (cartella, nome) => `${String(cartella).replace(/[\\/]+$/, '')}/${nome}`;
  const statoDi = (p, c) => (c.esiste ? P.statoDi(p, c) : 'ignoto');

  // Lo stile della riga: PowerShell (cp e mv sono Copy-Item e Move-Item), cmd (opzioni con la barra) o POSIX.
  function stileDi(c) {
    if (!c.win || shellPosix(c)) return 'posix';
    return c.shell === 'cmd' ? 'cmd' : 'powershell';
  }

  // Gli argomenti come li riceve il programma. Per una cmdlet una parola fra virgolette, dopo `--` o dopo una virgola non è mai
  // un parametro (`-ov '-WhatIf'` copia davvero): vale il file `./-WhatIf`. A un programma vero le virgolette non arrivano.
  const ALIAS_PS = /^(?:cp|mv|copy|move|cpi|mi|ren|rni|ni|clc|iwr|irm)$/;
  function testiDi(prog, args, c) {
    if (!/^[a-z]+-[a-z]+$/.test(prog) && !(stileDi(c) === 'powershell' && ALIAS_PS.test(prog))) return args.map((a) => a.testo);
    const out = [];
    let fine = false;
    args.forEach((a, i) => {
      if (a.testo === '--' && !a.citato && !fine) { fine = true; return; }
      const testo = fine || a.citato || (i > 0 && args[i - 1].testo.endsWith(','));
      out.push(testo && a.testo.startsWith('-') ? `./${a.testo}` : a.testo);
    });
    return out;
  }

  // Dove due versioni dello stesso programma leggono una lettera in modo diverso, chi giudica le guarda tutte e tiene la più
  // severa. Il cp e l'install del Mac non hanno `-t`, e il loro `-S` non prende un valore.
  function lettureposix(prog, testi, c) {
    const install = prog === 'install';
    const gnu = leggiPosix(testi, install ? 'tSmog' : 'tS');
    if (c.win || !c.maiuscole) return [gnu];
    const mac = leggiPosix(testi, install ? 'Bfgmo' : '');
    return JSON.stringify(gnu) === JSON.stringify(mac) ? [gnu] : [gnu, mac];
  }

  // cp, mv, ln, install: `conValore` le opzioni corte che prendono un valore (attaccato, o la parola dopo).
  function leggiPosix(testi, conValore) {
    const r = { ops: [], target: null, noClobber: false, maiDentro: false, forzato: false, intero: false, cartelle: false };
    for (let i = 0; i < testi.length; i++) {
      const t = testi[i];
      if (!t.startsWith('-') || t === '-') { r.ops.push(t); continue; }
      if (t === '--') { r.ops.push(...testi.slice(i + 1)); break; }
      if (t.startsWith('--')) {
        const [nome, ...v] = t.split('=');
        const lunga = (n, min) => opzioneLunga(nome, n, min) != null;
        if (lunga('target-directory', 1)) r.target = v.length ? v.join('=') : testi[++i];
        else if (lunga('no-clobber', 4) || (nome === '--update' && /^none/.test(v.join('=')))) r.noClobber = true;
        else if (lunga('no-target-directory', 4)) r.maiDentro = true;
        else if (lunga('force', 2)) r.forzato = true;
        else if (lunga('parents', 2)) r.intero = true;
        else if (lunga('directory', 1)) r.cartelle = true;
        else if (!v.length && (nome === '--suffix' || (conValore.includes('m') && /^--(?:mode|owner|group|strip-program)$/.test(nome)))) i += 1;
        continue;
      }
      for (let k = 1; k < t.length; k++) {
        const ch = t[k];
        if (ch === 'n') r.noClobber = true;
        else if (ch === 'T') r.maiDentro = true;
        else if (ch === 'f') r.forzato = true;
        else if (ch === 'd') r.cartelle = true;
        if (!conValore.includes(ch)) continue;
        const valore = t.slice(k + 1) || testi[++i];
        if (ch === 't') r.target = valore;
        break;
      }
    }
    return r;
  }

  // xcopy legge un `*` in coda alla meta come «è un file», senza chiedere: il file è quello senza l'asterisco.
  // Con un operando solo la copia arriva nella cartella di lavoro, col suo nome (`dest` null).
  function leggiCmd(prog, testi) {
    const ops = testi.filter((t) => !/^\/[-A-Za-z0-9:]+$/.test(t));
    if (ops.length < 2) return { sorgenti: ops, dest: null };
    const dest = ops[ops.length - 1];
    return { sorgenti: ops.slice(0, -1).flatMap((s) => s.split('+')).filter(Boolean), dest: prog === 'xcopy' ? dest.replace(/\*$/, '') : dest };
  }

  // I parametri di ogni cmdlet che prendono un valore, coi loro alias: chi non li conosce scambia il valore per un operando.
  const PS_COMUNI = ['erroraction', 'warningaction', 'informationaction', 'progressaction', 'errorvariable', 'warningvariable', 'informationvariable',
    'outvariable', 'outbuffer', 'pipelinevariable'];
  const PS_COMUNI_ALIAS = /^-(?:ea|wa|infa|proga|ev|wv|iv|ov|ob|pv)(?::|$)/i;
  const comunePs = (t) => PS_COMUNI_ALIAS.test(t) || PS_COMUNI.some((n) => parametro(t, n, 2));

  // `-Path` e `-LiteralPath` le sorgenti, `-Destination` la meta; il resto con un valore cambia quali file: `ignoto`, che vince
  // su `prova` (con un parametro che non si conosce non si sa se `-WhatIf` è lui o il valore di un altro).
  const PS_INTERRUTTORI = ['force', 'recurse', 'container', 'passthru', 'confirm', 'verbose', 'debug'];
  const PS_CON_VALORE = ['filter', 'include', 'exclude', 'credential', 'fromsession', 'tosession'];
  function leggiPowerShell(testi) {
    const r = { sorgenti: [], dest: null, ignoto: false, prova: false };
    const posizionali = [];
    for (let i = 0; i < testi.length; i++) {
      const t = testi[i];
      if (!/^-[A-Za-z]/.test(t)) { posizionali.push(t); continue; }
      const legato = valoreDuePunti(t);
      const valore = () => (legato != null ? legato : testi[++i]);
      // `-WhatIf: $false`: dopo i due punti il valore è la parola dopo, anche per un interruttore.
      const acceso = () => (t.endsWith(':') ? valore() : legato);
      if (parametro(t, 'destination', 1)) r.dest = valore();
      else if (parametro(t, 'literalpath', 1) || parametro(t, 'path', 1)) r.sorgenti.push(...String(valore() || '').split(','));
      else if (parametro(t, 'whatif', 1)) { const v = acceso(); r.prova = v == null ? !t.endsWith(':') : /^\$true$/i.test(v); }
      else if (PS_INTERRUTTORI.some((n) => parametro(t, n, 2))) acceso();
      else {
        r.ignoto = true;
        if (comunePs(t) || PS_CON_VALORE.some((n) => parametro(t, n, 2))) valore();
      }
    }
    for (const p of posizionali) {
      if (!r.sorgenti.length) r.sorgenti.push(...p.split(','));
      else if (r.dest == null) r.dest = p;
      else r.ignoto = true;
    }
    r.prova = r.prova && !r.ignoto;
    return r;
  }

  // rsync e scp: gli operandi senza le opzioni coi loro valori. Un `host:percorso` sta su un altro computer.
  const RSYNC_CON_VALORE = /^-[ef]$|^--(?:rsh|filter|exclude|include|exclude-from|include-from|files-from|backup-dir|suffix|partial-dir|temp-dir|chmod|chown|password-file|port|rsync-path|log-file)$/;
  const remoto = (t) => /^(?:[\w.-]+@)?[\w.-]+:/.test(t) && !/^[A-Za-z]:(?:[\\/]|$)/.test(t);
  function operandiConRete(testi, conValore) {
    const ops = [];
    for (let i = 0; i < testi.length; i++) {
      if (conValore.test(testi[i])) i += 1;
      else if (!testi[i].startsWith('-')) ops.push(testi[i]);
    }
    return ops;
  }

  // Un argomento il cui testo lo dà la shell al lancio: può essere anche un'opzione, o un `--`.
  const calcolato = (t) => /[$`]|%\w+%/.test(String(t || ''));

  // Il tar di Mac e Windows è quello di BSD, ma al suo posto può esserci quello di GNU: si leggono tutti e due.
  const tarDiBsd = (prog, c) => prog === 'bsdtar' || (prog === 'tar' && (c.win ? stileDi(c) !== 'posix' : !!c.maiuscole));
  const TAR_CON_VALORE = ['add-file', 'after-date', 'blocking-factor', 'checkpoint-action', 'exclude', 'exclude-from', 'exclude-ignore',
    'exclude-ignore-recursive', 'exclude-tag', 'exclude-tag-all', 'exclude-tag-under', 'files-from', 'format', 'gid', 'gname', 'group', 'group-map', 'include',
    'index-file', 'info-script', 'label', 'level', 'listed-incremental', 'mode', 'mtime', 'new-volume-script', 'newer', 'newer-mtime', 'no-quote-chars', 'options',
    'owner', 'owner-map', 'passphrase', 'pax-option', 'quote-chars', 'quoting-style', 'record-size', 'rmt-command', 'rsh-command', 'sort', 'sparse-version',
    'starting-file', 'strip-components', 'suffix', 'tape-length', 'to-command', 'transform', 'uid', 'uname', 'use-compress-program', 'volno-file', 'warning',
    'xattrs-exclude', 'xattrs-include', 'xform'];
  const TAR_SENZA_VALORE = /^--(?:checkpoint|list|sparse|xattrs)$/;

  // tar: `modo` la prima fra c, x, t…; più `-C` di fila si sommano, ognuno dalla cartella di prima. Il valore di un'altra
  // opzione, o un nome dopo `--`, non è un'opzione: `--exclude -O` estrae. BSD smette di leggere opzioni al primo nome di file.
  const lettureTar = (prog, testi, c) => (tarDiBsd(prog, c) ? [leggiTar(testi, true), leggiTar(testi, false)] : [leggiTar(testi, false)]);
  function leggiTar(testi, bsd) {
    const r = { modo: '', archivio: null, cartella: null, tiene: false, stampa: false, ovunque: false };
    const conValore = bsd ? 'bCfITsXW' : 'bCfFgHIKLNTVX';
    let incerto = false;
    let stampaIncerta = false;
    let alPrimoNome = null;
    const suSchermo = () => { r.tiene = true; r.stampa = true; stampaIncerta = incerto; };
    const assoluta = (p) => /^(?:[\\/~$%]|[A-Za-z]:)/.test(p);
    const spostata = (p) => { r.cartella = r.cartella == null || assoluta(String(p)) ? p : unisci(r.cartella, p); };
    const daLeggere = [];
    const lettere = (s, attaccato) => {
      for (let k = 0; k < s.length; k++) {
        const ch = s[k];
        if ('cxtruAd'.includes(ch) && !r.modo) r.modo = ch;
        else if (ch === 'k') r.tiene = true;
        else if (ch === 'O') suSchermo();
        else if (ch === 'P') r.ovunque = true;
        else if (conValore.includes(ch)) {
          const resto = attaccato ? s.slice(k + 1) : '';
          if (resto) { if (ch === 'f') r.archivio = resto; if (ch === 'C') spostata(resto); return; }
          daLeggere.push(ch);
          if (attaccato) return;
        }
      }
    };
    for (let i = 0; i < testi.length; i++) {
      const t = testi[i];
      if (daLeggere.length) { const ch = daLeggere.shift(); if (ch === 'f') r.archivio = t; if (ch === 'C') spostata(t); continue; }
      if (t === '--') break;
      if (t.startsWith('--')) {
        const [nome, ...v] = t.split('=');
        const valore = () => (v.length ? v.join('=') : testi[++i]);
        const lunga = (n, min) => opzioneLunga(nome, n, min) != null;
        if (lunga('create', 2)) r.modo = r.modo || 'c';
        else if (lunga('extract', 3) || lunga('get', 1)) r.modo = r.modo || 'x';
        else if (nome === '--file') r.archivio = valore();
        else if (lunga('directory', 2)) spostata(valore());
        else if (lunga('to-stdout', 4)) suSchermo();
        else if (lunga('absolute-names', 2)) r.ovunque = true;
        else if (/^--(keep-old-files|skip-old-files|keep-newer-files)$/.test(nome)) r.tiene = true;
        else if (!v.length && !TAR_SENZA_VALORE.test(nome) && TAR_CON_VALORE.some((n) => lunga(n, 2))) i += 1;
        continue;
      }
      if (t.startsWith('-') && t.length > 1) { lettere(t.slice(1), true); continue; }
      if (i === 0 && /^[A-Za-z]+$/.test(t)) { lettere(t, false); continue; }
      alPrimoNome = alPrimoNome || { ...r };
      if (calcolato(t)) incerto = true;
    }
    // Quello di BSD ignora ciò che segue, ma al suo posto può esserci un tar di GNU: resta solo ciò che rende più severi.
    if (bsd && alPrimoNome) {
      const { tiene, stampa, cartella } = alPrimoNome;
      Object.assign(r, { tiene, stampa, cartella: r.cartella === cartella ? cartella : '$ignoto' });
    }
    // `tar -xf a.tar "$f" -O` è la forma di tutti i giorni; con una cartella data stampare a schermo non ha senso.
    if (stampaIncerta && r.cartella != null) r.stampa = false;
    return r;
  }

  // unzip: `-d` anche in un gruppo o attaccato (`-qod dir`, `-ddir`). `-l`, `-p` e compagne spengono l'estrazione solo
  // prima dell'archivio e senza un `-` che le nega (`--p`): dopo, contano `-d` (la prima) e ciò che rende più severi.
  function leggiUnzip(testi) {
    const r = { estrae: true, archivio: null, dest: null, sostituisce: false, ovunque: false };
    let spento = false;
    let negato = false;
    for (let i = 0; i < testi.length; i++) {
      const t = testi[i];
      const dopo = r.archivio != null;
      if (!/^-./.test(t)) { if (!dopo) r.archivio = t; continue; }
      if (dopo && t.startsWith('-d')) { const v = t.slice(2) || testi[++i]; if (r.dest == null) r.dest = v; continue; }
      for (let k = 1; k < t.length; k++) {
        const ch = t[k];
        if (ch === 'o') r.sostituisce = true;
        else if (ch === ':') r.ovunque = true;
        else if (dopo) continue;
        else if (ch === '-') negato = true;
        else if ('ltvpczZh'.includes(ch)) spento = true;
        else if ('dPOI'.includes(ch)) { const v = t.slice(k + 1) || testi[++i]; if (ch === 'd') r.dest = v; break; }
      }
    }
    // Un archivio che si sa solo lanciando può portare con sé altre opzioni.
    const incerto = negato || (calcolato(r.archivio) && (r.sostituisce || r.dest != null));
    r.estrae = !(spento && !incerto) && !(testi.length === 1 && /^--(?:help|version)$/.test(testi[0]));
    return r;
  }

  // gzip e gunzip: dopo `--` ogni parola è un file, e quella dopo `-S` è il suffisso.
  function leggiGzip(testi) {
    const r = { decomprime: false, stampa: false, nomeDentro: false, suffisso: '', file: [] };
    for (let i = 0; i < testi.length; i++) {
      const t = testi[i];
      if (t === '--') { r.file.push(...testi.slice(i + 1)); break; }
      if (!/^-./.test(t)) { r.file.push(t); continue; }
      if (t.startsWith('--')) {
        const lunga = (...nomi) => nomi.some((n) => opzioneLunga(t, n, 2) != null);
        if (lunga('decompress', 'uncompress')) r.decomprime = true;
        else if (lunga('stdout', 'to-stdout', 'list', 'test')) r.stampa = true;
        else if (lunga('name')) r.nomeDentro = true;
        else if (lunga('suffix')) r.suffisso = t.includes('=') ? t.replace(/^[^=]*=/, '') : testi[++i] || '';
        continue;
      }
      for (let k = 1; k < t.length; k++) {
        const ch = t[k];
        if (ch === 'd') r.decomprime = true;
        else if ('clt'.includes(ch)) r.stampa = true;
        else if (ch === 'N') r.nomeDentro = true;
        else if (ch === 'S') { r.suffisso = t.slice(k + 1) || testi[++i] || ''; break; }
      }
    }
    return r;
  }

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

  // Un estrattore: { archivio, dest (null: la cartella di lavoro), sostituisce, ovunque }; null se non estrae su disco.
  const TAR = /^(?:tar|bsdtar|gtar)$/;
  const SETTE_ZIP = /^(?:7z|7za|7zz|7zr)$/;
  function leggiEstrazione(prog, testi, c) {
    if (TAR.test(prog)) {
      const t = leggiTar(testi, tarDiBsd(prog, c));
      return t.modo === 'x' && !t.stampa ? { archivio: t.archivio, dest: t.cartella, sostituisce: !t.tiene, ovunque: t.ovunque } : null;
    }
    if (prog === 'unzip') { const u = leggiUnzip(testi); return u.estrae ? u : null; }
    if (SETTE_ZIP.test(prog)) {
      // Dopo `--` ogni parola è un nome di file, anche `-so`.
      const fine = testi.indexOf('--');
      const prima = fine < 0 ? testi : testi.slice(0, fine);
      const nomi = prima.filter((t) => !t.startsWith('-')).concat(fine < 0 ? [] : testi.slice(fine + 1));
      const o = prima.find((t) => /^-o./i.test(t));
      const r = { archivio: nomi[1] || null, dest: o ? o.slice(2) : null,
        sostituisce: prima.some((t) => /^-(?:y|aoa)$/i.test(t)), ovunque: prima.some((t) => /^-spf/i.test(t)) };
      const so = prima.findIndex((t) => /^-so$/i.test(t));
      const spento = so >= 0 && !(prima.slice(0, so).some(calcolato) && (r.sostituisce || o));
      return /^[xe]$/i.test(nomi[0] || '') && !spento ? r : null;
    }
    if (prog === 'expand-archive') {
      const { posizionali, opz } = valoriPs(testi, ['path', 'literalpath', 'destinationpath']);
      const archivio = opz.path || opz.literalpath || posizionali[0] || null;
      // Senza destinazione Expand-Archive estrae in una cartella col nome dell'archivio.
      const dest = opz.destinationpath || (opz.path || opz.literalpath ? posizionali[0] : posizionali[1])
        || (archivio && archivio !== '$ignoto' ? nomeDi(archivio).replace(/\.zip$/i, '') : null);
      return { archivio, dest, sostituisce: !!opz.force, ovunque: false };
    }
    return null;
  }

  // ── Cosa può nascere (#3461) ──────────────────────────────────────────────
  // I percorsi che il comando può creare anche quando non li scrive: `cp x/.zshenv ~` crea ~/.zshenv. Una cartella nella
  // lista vale «qualunque nome lì sotto» (un archivio, il contenuto di una cartella); '$ignoto' un posto che non si sa.
  const COPIANO_PS = new Set(['copy-item', 'cpi', 'move-item', 'mi']);
  const RINOMINANO = new Set(['ren', 'rename', 'rename-item', 'rni']);
  const POSANO = new Set(['cp', 'mv', 'ln', 'install', 'copy', 'move', 'xcopy', 'robocopy', 'rsync', 'scp', ...COPIANO_PS, ...RINOMINANO,
    'tar', 'bsdtar', 'gtar', 'unzip', '7z', '7za', '7zz', '7zr', 'expand-archive', 'gzip', 'gunzip', 'new-item', 'ni']);

  // Il nome che la sorgente prende nella meta, '' se non si sa o se ci finisce il suo contenuto (`dir/.`, `~`, `$f`, `{}`).
  function nomePosato(s, c, intero) {
    const t = (remoto(s) ? s.replace(/^[^:]*:/, '') : String(s)).replace(/[\\/]+$/, '');
    const n = nomeDi(t);
    if (!n || /^(?:\.{1,2}|~.*|[A-Za-z]:)$/.test(n) || /\$|\{\}|`|%[^%]+%/.test(n) || n.includes(SEGNO_GRUPPO)) return '';
    return intero ? t.replace(/^.*[\\/]\.[\\/]/, '').replace(/^~?[\\/]+/, '') : n;
  }

  function posa(sorgenti, dest, c, { inCartella = false, maiDentro = false, intero = false, contenuto = null } = {}) {
    if (dest == null) return [];
    if (maiDentro) return [dest];
    const cartella = inCartella || /[\\/]$|(?:^|[\\/])\.{1,2}$|^(?:~|\$(?:env:)?(?:home|userprofile)|%userprofile%)$/i.test(dest)
      || statoDi(dest, c) === 'cartella';
    const out = cartella ? [] : [dest];
    for (const s of sorgenti.length ? sorgenti : ['']) {
      const n = contenuto && contenuto(s) ? '' : nomePosato(s, c, intero);
      out.push(n ? unisci(dest, n) : dest);
    }
    return out;
  }

  function atterraggi(prog, testi, c) {
    const stile = stileDi(c);
    const qui = { inCartella: true };
    if (COPIANO_PS.has(prog) || (stile === 'powershell' && /^(?:cp|mv|copy|move)$/.test(prog))) {
      const r = leggiPowerShell(testi);
      if (r.prova) return [];
      return posa(r.ignoto ? [] : r.sorgenti, r.dest == null ? '.' : r.dest, c, { inCartella: r.dest == null });
    }
    if (prog === 'xcopy' || prog === 'copy' || prog === 'move') {
      const r = leggiCmd(prog, testi);
      const ricorsiva = testi.some((t) => /^\/[se]$/i.test(t));
      // copy e xcopy portano il contenuto di una cartella, non lei: solo di un file che c'è si sa il nome.
      const contenuto = prog === 'move' ? null : (s) => ricorsiva || (!JOLLY.test(s) && statoDi(s, c) !== 'file');
      return posa(r.sorgenti, r.dest == null ? '.' : r.dest, c, { inCartella: r.dest == null, contenuto });
    }
    if (prog === 'robocopy') { const ops = testi.filter((t) => !/^\/[A-Za-z]/.test(t)); return ops.length >= 2 ? [ops[1]] : []; }
    if (prog === 'cp' || prog === 'mv' || prog === 'ln' || prog === 'install') {
      const r = leggiPosix(testi, prog === 'install' ? 'tSmog' : 'tS');
      if (prog === 'install' && r.cartelle) return [];
      // cp del Mac (e di BSD) di una cartella con la barra in coda copia il contenuto, non la cartella.
      const contenuto = !c.win && c.maiuscole && prog === 'cp' ? (s) => /\/$/.test(s) : null;
      const opz = { maiDentro: r.maiDentro, intero: r.intero, contenuto };
      if (r.target != null) return posa(r.ops, r.target, c, { ...opz, ...qui });
      if (prog === 'ln' && r.ops.length === 1) return posa(r.ops, '.', c, qui);
      return r.ops.length < 2 ? [] : posa(r.ops.slice(0, -1), r.ops[r.ops.length - 1], c, opz);
    }
    if (prog === 'rsync' || prog === 'scp') {
      const ops = operandiConRete(testi, prog === 'rsync' ? RSYNC_CON_VALORE : /^-[PiFloScJDX]$/);
      const dest = ops[ops.length - 1];
      if (ops.length < 2 || remoto(dest)) return [];
      const intero = prog === 'rsync' && testi.some((t) => /^-[A-Za-z]*R|^--relative$|^--files-from/.test(t));
      return posa(intero && testi.some((t) => t.startsWith('--files-from')) ? [] : ops.slice(0, -1), dest, c, { intero, contenuto: prog === 'rsync' ? (s) => /[\\/]$/.test(s) : null });
    }
    if (RINOMINANO.has(prog)) {
      // Il nome nuovo sta nella cartella del file, non in quella di lavoro. Il `rename` di Linux ha un'altra forma.
      if (stile === 'posix' && !/^(?:rename-item|rni)$/.test(prog)) return [];
      const { posizionali, opz } = valoriPs(testi, ['path', 'literalpath', 'newname']);
      const da = opz.path || opz.literalpath || posizionali.shift();
      const nuovo = opz.newname || posizionali[0];
      return da && nuovo ? [/[\\/]/.test(da) && !/[\\/]/.test(nuovo) ? da.replace(/[^\\/]*[\\/]*$/, '') + nuovo : nuovo] : [];
    }
    if (prog === 'new-item' || prog === 'ni') {
      const { posizionali, opz } = valoriPs(testi, ['path', 'name', 'itemtype', 'type', 'value', 'target', 'credential']);
      return opz.name ? [unisci(opz.path || posizionali[0] || '.', opz.name)] : [];
    }
    if (prog === 'gzip' || prog === 'gunzip') {
      const g = leggiGzip(testi);
      if ((prog === 'gzip' && !g.decomprime) || g.stampa) return [];
      // `-N` rimette il nome scritto dentro il file, `-r` scende nella cartella.
      const senza = (t) => (g.suffisso && t.toLowerCase().endsWith(g.suffisso.toLowerCase()) ? t.slice(0, -g.suffisso.length) : t.replace(/\.(?:gz|z)$|[-_]z$/i, ''));
      return g.file.map((t) => (g.nomeDentro ? t.replace(/[^\\/]*$/, '') || '.' : senza(t)));
    }
    const e = leggiEstrazione(prog, testi, c);
    return !e ? [] : e.ovunque ? ['$ignoto'] : [e.dest == null ? '.' : e.dest];
  }

  Object.assign(P, { stileDi, leggiPosix, leggiCmd, leggiPowerShell, operandiConRete, RSYNC_CON_VALORE, remoto, tarDiBsd, leggiTar, leggiEstrazione,
    valoriPs, nomeDi, unisci, atterraggi, POSANO });
})(typeof globalThis !== 'undefined' ? globalThis : self);
