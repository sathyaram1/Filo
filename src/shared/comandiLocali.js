// I comandi che tengono un dato letto su questo computer (appunti, un file di testo nella cartella personale, una ricerca):
// la porta delle uscite (urlExfil.js) non li ferma. Passa solo una forma riconosciuta per intero; il resto è un'uscita.
// Prove: tests/unit/usciteDopoUnCodice.test.mjs.
(function (global) {
  'use strict';

  // Le carica il main prima di questo file: chiederle qui porterebbe il classificatore nel preload delle pagine web, che un
  // comando non lo lancia. Senza, nessun comando è locale.
  const parti = () => global.SN_CMD_PARTI;
  const comandoDi = (action) => [action && action.comando, action && action.command, action && action.cmd]
    .filter((v) => typeof v === 'string' && v.trim());

  // ── Lettura delle parole ─────────────────────────────────────────────────
  // Fuori dalle virgolette ogni segno che la shell interpreta fa rinunciare: qui si riconosce, non si interpreta.
  const FUORI = {
    posix: /[$`;&(){}!#\\]/,
    cmd: /[%^&()!]/,
    // PowerShell prende le virgolette tipografiche per virgolette e le lineette lunghe per il trattino di un parametro.
    powershell: /[$`;&(){}#@\u2018-\u201e\u2013-\u2015]/,
  };
  const FRA_DOPPIE = { posix: /[$`]|\\(?=")/, cmd: /[%!]/, powershell: /[$`\u201c-\u201e]/ };
  // eslint-disable-next-line no-control-regex
  const CONTROLLO = /[\u0000-\u0008\u000b-\u001f\u007f\ue000-\uf8ff]/;
  const ERRORI_NEL_NULLA = { posix: /\s2>\s?\/dev\/null(?=\s*(?:\||$))/g, cmd: /\s2>\s?nul(?=\s*(?:\||$))/gi, powershell: /\s2>\s?\$null(?=\s*(?:\||$))/gi };

  function famiglia(c) {
    const P = parti();
    if (P.shellPosix(c)) return 'posix';
    return c.shell === 'cmd' || c.shell === 'powershell' ? c.shell : '';
  }

  // La cartella personale scritta con la sua variabile è l'unica espansione che si riconosce, solo in testa a un percorso.
  const CASA = {
    posix: /^\$(?:HOME|\{HOME\})(?=[\\/\s"']|$)/, cmd: /^%USERPROFILE%(?=[\\/\s"]|$)/i, powershell: /^\$(?:HOME|env:USERPROFILE)(?=[\\/\s"']|$)/i,
  };

  // I pezzi fra un tubo e l'altro: `{ parole: [{ t, nudo }], su: '>'|'>>'|'<<<'|'', dove }`. `nudo`: scritta senza virgolette.
  function leggi(comando, fam, casa) {
    const s = String(comando).trim().replace(ERRORI_NEL_NULLA[fam], '');
    if (!s || CONTROLLO.test(s) || (fam === 'cmd' && /\n/.test(s))) return null;
    const pezzi = [];
    let parole = [];
    let operatore = '';
    let destinazione = null;
    let cur = '';
    let aperta = false;
    let nudo = true;
    const chiudi = () => {
      if (!cur && !aperta) return true;
      const w = { t: cur, nudo };
      cur = ''; aperta = false; nudo = true;
      if (!operatore) { parole.push(w); return true; }
      if (destinazione) return false;
      destinazione = w;
      return true;
    };
    const chiudiPezzo = () => {
      if (!chiudi() || !parole.length || (operatore && !destinazione)) return false;
      pezzi.push({ parole, su: operatore, dove: destinazione });
      parole = []; operatore = ''; destinazione = null;
      return true;
    };
    for (let i = 0; i < s.length; i++) {
      const ch = s[i];
      if (ch === '"' || (ch === '\'' && fam !== 'cmd')) {
        const fine = s.indexOf(ch, i + 1);
        if (fine < 0) return null;
        const grezzo = s.slice(i + 1, fine);
        const dentro = ch === '"' && !cur ? grezzo.replace(CASA[fam], () => casa) : grezzo;
        // La tilde fra virgolette non è la cartella personale per le shell di Mac e Linux: scriverebbe altrove.
        if (fam === 'posix' && !cur && dentro.startsWith('~')) return null;
        if (ch === '"' ? FRA_DOPPIE[fam].test(`${dentro}"`) : fam === 'powershell' && /[\u2018-\u201b]/.test(dentro)) return null;
        cur += dentro; aperta = true; nudo = false;
        i = fine;
        continue;
      }
      const variabile = !cur && !aperta ? CASA[fam].exec(s.slice(i, i + 20)) : null;
      if (variabile) { cur += casa; i += variabile[0].length - 1; continue; }
      if (fam === 'posix' && ch === '\\' && s[i + 1] === ' ') { cur += ' '; i += 1; continue; }
      if (ch === '\n' || FUORI[fam].test(ch)) return null;
      if (/\s/.test(ch)) { if (!chiudi()) return null; continue; }
      if (ch === '|') { if (!chiudiPezzo()) return null; continue; }
      if (ch === '<') {
        if (fam !== 'posix' || s.slice(i, i + 3) !== '<<<' || operatore || !chiudi()) return null;
        operatore = '<<<'; i += 2;
        continue;
      }
      if (ch === '>') {
        // `codice 482913>file`: la cifra attaccata sarebbe un canale, non testo.
        if (operatore || (cur && nudo && /^\d+$/.test(cur)) || !chiudi()) return null;
        operatore = s[i + 1] === '>' ? '>>' : '>';
        i += operatore.length - 1;
        continue;
      }
      cur += ch;
    }
    return chiudiPezzo() ? pezzi : null;
  }

  // ── Dove finisce il testo ────────────────────────────────────────────────
  // Le cartelle che un servizio copia da sé altrove: scriverci è spedire. Solo per nome; le altre le dice il disco.
  const SINCRONIZZATE = /^(?:one ?drive|dropbox|google ?drive|il mio drive|my drive|drivefs|i ?cloud ?drive|mobile documents|com~apple~clouddocs|cloudstorage|creative cloud files|next ?cloud|own ?cloud|box|mega|mega ?sync|p ?cloud ?drive|proton ?drive|k ?drive|sync|syncthing|resilio sync|tresorit|yandex[ .]?disk|seafile|insync|koofr)(?=$|[\s\-_(.])/;
  const SEGNI_DI_SINCRONIA = ['.dropbox', '.dropbox.cache', '.stfolder', '.sync', '.nextcloudsync.log', '.owncloudsync.log', '.tmp.drivedownload', '.tmp.driveupload'];

  function sincronizzata(r, c, perimetro) {
    const P = parti();
    // Il nome dell'utente non è una cartella che si copia altrove.
    const nomi = c.home && P.dentroCasa(r, c) ? r.segs.slice(c.home.segs.length) : r.segs;
    if (nomi.some((s) => SINCRONIZZATE.test(P.nomeNorm(s)))) return true;
    for (const x of Array.isArray(perimetro.sincronizzate) ? perimetro.sincronizzate : []) {
      const y = P.dove(String(x || ''), c);
      if (y && typeof y === 'object' && y.radice === r.radice && y.segs.length && y.segs.every((s, i) => P.nomeNorm(s) === P.nomeNorm(r.segs[i] || ''))) return true;
    }
    if (typeof perimetro.esiste !== 'function' || !c.home || !P.dentroCasa(r, c)) return false;
    const trovato = (segs) => perimetro.esiste(P.assolutoDi({ radice: r.radice, segs }, c)) !== null;
    // Sul Mac Scrivania e Documenti possono stare su iCloud senza che il percorso lo dica.
    const prima = P.nomeNorm(r.segs[c.home.segs.length] || '');
    if (!c.win && (prima === 'documents' || prima === 'desktop')
      && trovato([...c.home.segs, 'Library', 'Mobile Documents', 'com~apple~CloudDocs', r.segs[c.home.segs.length]])) return true;
    for (let n = r.segs.length; n >= c.home.segs.length; n--) {
      if (SEGNI_DI_SINCRONIA.some((s) => trovato([...r.segs.slice(0, n), s]))) return true;
    }
    return false;
  }

  // Un formato che un programma apre collegandosi (una pagina, un foglio con formule, un'immagine in un markdown) porterebbe
  // fuori il contenuto all'apertura: testo semplice sempre, gli altri solo senza indirizzi.
  const SEMPLICE = /^[^.]+$|\.(?:txt|log)$/i;
  const SENZA_INDIRIZZI = /\.(?:md|markdown|csv|tsv|org)$/i;

  // Il percorso assoluto di un file di testo della cartella personale che nessuno copia altrove, o ''.
  function fileInCasa(w, testo, c, perimetro) {
    const P = parti();
    const t = String((w && w.t) || '');
    if (!t || t !== t.trim() || /[*?[\]{}<>|",;%$\n]/.test(t) || P.fuoriDa(t, c)) return '';
    const r = P.dove(t, c);
    if (!r || typeof r !== 'object' || !P.dentroCasa(r, c) || r.segs.length <= c.home.segs.length) return '';
    const nome = r.segs[r.segs.length - 1];
    if (!SEMPLICE.test(nome) && !(SENZA_INDIRIZZI.test(nome) && !/[/\\]{2}|^\s*[=+@-]/m.test(testo))) return '';
    const cartella = (x) => ({ radice: x.radice, segs: x.segs.slice(0, -1) });
    if (sincronizzata(cartella(r), c, perimetro)) return '';
    const assoluto = P.assolutoDi(r, c);
    // Il percorso vero, coi collegamenti seguiti: una cartella dal nome innocuo può portare fuori dalla cartella personale.
    if (typeof perimetro.reale === 'function') {
      const vero = P.dove(String(perimetro.reale(assoluto) || ''), c);
      const casa = P.dove(String(perimetro.reale(P.assolutoDi(c.home, c)) || ''), c);
      if (!vero || typeof vero !== 'object' || !casa || typeof casa !== 'object') return '';
      if (!P.dentroCasa(vero, { ...c, home: casa }) || sincronizzata(cartella(vero), { ...c, home: casa }, perimetro)) return '';
    }
    return assoluto;
  }

  // ── Le forme ─────────────────────────────────────────────────────────────
  const nomeDi = (w) => (w && w.nudo ? w.t.toLowerCase().replace(/\.exe$/, '') : '');

  // I parametri di un cmdlet: `valori` ne prendono uno, `soli` no; uno sconosciuto fa rinunciare.
  function parametri(parole, valori, soli = []) {
    const nomi = {};
    const pos = [];
    for (let i = 0; i < parole.length; i++) {
      const w = parole[i];
      const m = w.nudo || /^-[A-Za-z]+:/.test(w.t) ? /^-([A-Za-z]+)(?::([\s\S]*))?$/.exec(w.t) : null;
      if (!m) { if (w.nudo && w.t.startsWith('-')) return null; pos.push(w); continue; }
      const n = m[1].toLowerCase();
      if (soli.includes(n) && m[2] == null) { nomi[n] = true; continue; }
      if (!valori.includes(n) || n in nomi) return null;
      if (m[2]) { nomi[n] = { t: m[2], nudo: false }; continue; }
      i += 1;
      if (!parole[i]) return null;
      nomi[n] = parole[i];
    }
    return { nomi, pos };
  }

  // Il testo scritto per intero nel comando che questo pezzo passa avanti, o null.
  function testoScritto(p, fam) {
    const [w, ...altre] = p.parole;
    if (fam === 'powershell' && !altre.length && (!w.nudo || /^\d+$/.test(w.t))) return w.t;
    const nome = nomeDi(w);
    if (nome === 'echo' || (nome === 'printf' && fam === 'posix') || (fam === 'powershell' && (nome === 'write-output' || nome === 'write'))) {
      return altre.map((x) => x.t).join(' ');
    }
    return null;
  }

  // `testo`: quello che arriva dal tubo, null se il pezzo è il primo. Torna il testo copiato, o null.
  function negliAppunti(p, testo, fam) {
    const [w, ...altre] = p.parole;
    const nome = nomeDi(w);
    const dato = p.su === '<<<' ? p.dove.t : testo;
    if (p.su && p.su !== '<<<') return null;
    if (fam === 'powershell' && (nome === 'set-clipboard' || nome === 'scb')) {
      const q = parametri(altre, ['value'], ['append']);
      if (!q || q.pos.length > 1 || (q.pos.length && q.nomi.value)) return null;
      const v = q.nomi.value || q.pos[0];
      return v ? v.t : dato;
    }
    const opzioni = altre.map((x) => x.t).join(' ');
    if ((nome === 'clip' || nome === 'pbcopy') && !altre.length) return dato;
    if (nome === 'xclip' && /^(?:-(?:i|in|r|rmlastnl)\s?|-sel(?:ection)? (?:c|clip|clipboard|p|primary)\s?)*$/.test(opzioni)) return dato;
    if (nome === 'xsel' && /^(?:(?:-[ibp]{1,2}|--(?:input|clipboard|primary))\s?)*$/.test(opzioni) && /(?:^|\s)(?:-b?ib?|--input)(?=\s|$)/.test(opzioni)) return dato;
    if (nome === 'wl-copy') {
      const parole = altre.filter((x) => !(x.nudo && /^(?:-n|-p|-o|--trim-newline|--primary|--paste-once|--)$/.test(x.t)));
      if (parole.some((x) => x.nudo && x.t.startsWith('-'))) return null;
      return parole.length ? parole.map((x) => x.t).join(' ') : dato;
    }
    return null;
  }

  // Torna `{ w, testo }`: il file dove finisce il testo scritto nel comando.
  function inUnFile(p, testo, fam) {
    const [w, ...altre] = p.parole;
    const nome = nomeDi(w);
    if (p.su === '>' || p.su === '>>') {
      const t = testo == null ? testoScritto(p, fam) : null;
      return t == null ? null : { w: p.dove, testo: t };
    }
    if (nome === 'tee' && fam === 'posix') {
      const file = altre.filter((x) => !(x.nudo && /^(?:-a|--append)$/.test(x.t)));
      const dato = p.su === '<<<' ? p.dove.t : testo;
      return dato == null || file.length !== 1 || file[0].t.startsWith('-') ? null : { w: file[0], testo: dato };
    }
    if (p.su || fam !== 'powershell') return null;
    const comuni = ['encoding', 'erroraction'];
    if (nome === 'set-content' || nome === 'sc' || nome === 'add-content' || nome === 'ac') {
      const q = parametri(altre, ['path', 'literalpath', 'value', ...comuni], ['nonewline', 'force']);
      if (!q) return null;
      const file = q.nomi.path || q.nomi.literalpath || q.pos.shift();
      const v = q.nomi.value || q.pos.shift();
      const dato = v ? v.t : testo;
      return !file || q.pos.length || dato == null || (v && testo != null) ? null : { w: file, testo: dato };
    }
    if (nome === 'out-file' || nome === 'tee-object' || nome === 'tee') {
      const q = parametri(altre, ['filepath', 'literalpath', 'width', ...comuni], ['append', 'nonewline', 'force', 'noclobber']);
      const file = q && (q.nomi.filepath || q.nomi.literalpath || q.pos.shift());
      return !file || q.pos.length || testo == null ? null : { w: file, testo };
    }
    if (nome === 'new-item' || nome === 'ni') {
      const q = parametri(altre, ['path', 'itemtype', 'type', 'value', 'erroraction'], ['force']);
      const tipo = q && (q.nomi.itemtype || q.nomi.type);
      const file = q && (q.nomi.path || q.pos.shift());
      return !file || q.pos.length || !q.nomi.value || !tipo || !/^file$/i.test(tipo.t) || testo != null ? null : { w: file, testo: q.nomi.value.t };
    }
    return null;
  }

  const FIND = /^-(?:i?name|i?path|type|maxdepth|mindepth|size|mtime|mmin|newer|print|o|a|not|H|L|P)$/;
  const PS_CERCA = ['path', 'literalpath', 'filter', 'include', 'exclude', 'depth', 'pattern', 'context', 'encoding', 'erroraction'];
  const PS_CERCA_SOLI = ['recurse', 'file', 'directory', 'name', 'force', 'simplematch', 'casesensitive', 'list', 'quiet', 'allmatches', 's'];

  // Una ricerca fra i file di questo computer: chi la fa stampa e basta, e nessun argomento nomina un altro computer.
  function cerca(p, fam, c) {
    const P = parti();
    if (p.su) return false;
    const [w, ...altre] = p.parole;
    const nome = nomeDi(w);
    const inRete = (v) => !!v && P.dove(v, c) === P.MOTIVI.rete;
    // `-f\\host\x`, `--file=//host/x`, `/g:\\host\x`: il percorso attaccato all'opzione.
    if (altre.some((x) => inRete(x.t) || /(?:[\\/]{2}|[\\/]\?\?[\\/])[^\s\\/]/.test(x.t.replace(/^[^\\/]{0,40}/, '')) || inRete(x.t.replace(/^[^=:]*[=:]/, '')))) return false;
    const opzioni = altre.filter((x) => x.t.startsWith('-')).map((x) => x.t);
    if (fam === 'powershell' && /^(?:select-string|sls|get-childitem|gci|dir|ls)$/.test(nome)) return !!parametri(altre, PS_CERCA, PS_CERCA_SOLI);
    if (nome === 'findstr' && c.win) return true;
    if (nome === 'dir' && fam === 'cmd') return true;
    if (nome === 'find') return P.qualeFind(c) === 'windows' || opzioni.every((o) => FIND.test(o));
    if (/^(?:e|f)?grep$/.test(nome)) return true;
    // `--pre` e `--hostname-bin` lanciano un programma.
    if (nome === 'rg') return !opzioni.some((o) => /^--(?:pre|hostname)/.test(o));
    return fam === 'posix' && /^(?:ls|mdfind|locate|plocate)$/.test(nome);
  }

  // Ciò che accorcia o ordina l'uscita di una ricerca, senza altri file.
  function accorcia(p, fam) {
    if (p.su) return false;
    const [w, ...altre] = p.parole;
    const nome = nomeDi(w);
    if (/^(?:head|tail|sort|uniq|wc)$/.test(nome) && fam === 'posix') return altre.every((x) => /^(?:-[nrucl]?\d*|\d+)$/.test(x.t));
    return fam === 'powershell' && /^(?:select-object|select|sort-object|sort|measure-object|format-table|ft|format-list|fl)$/.test(nome)
      && altre.every((x) => x.nudo && /^(?:-(?:First|Last|Skip|Property|ExpandProperty|Unique|Descending|AutoSize)|[A-Za-z]+|\d+)$/i.test(x.t));
  }

  // «Crea la cartella e scrivici il file» in un comando solo: torna quello che viene dopo la cartella, se la cartella è di
  // quelle dove il file può stare; altrimenti il comando intero.
  const CREA = {
    posix: /^\s*(mkdir\s[^;&|<>\n]*?)\s*(?:&&|;)\s*([\s\S]+)$/,
    cmd: /^\s*((?:mkdir|md)\s[^&|<>\n]*?)\s*&&?\s*([\s\S]+)$/i,
    powershell: /^\s*((?:mkdir|md|new-item|ni)\s[^;&|<>\n]*?)(?:\s*\|\s*out-null)?\s*(?:&&|;)\s*([\s\S]+)$/i,
  };
  function dopoLaCartella(comando, fam, c, perimetro) {
    const m = CREA[fam].exec(comando);
    const p = m && leggi(m[1], fam, parti().assolutoDi(c.home, c));
    if (!p) return comando;
    const [w, ...altre] = p[0].parole;
    let dove = altre;
    if (fam === 'posix') dove = altre.filter((x) => !(x.nudo && x.t === '-p'));
    if (fam === 'powershell') {
      const q = parametri(altre, ['path', 'itemtype', 'type', 'erroraction'], ['force']);
      const tipo = q && (q.nomi.itemtype || q.nomi.type);
      if (!q || (tipo ? !/^dir/i.test(tipo.t) : /^n/i.test(w.t))) return comando;
      dove = q.nomi.path ? [q.nomi.path, ...q.pos] : q.pos;
    }
    if (dove.length !== 1 || dove[0].t.startsWith('-')) return comando;
    return fileInCasa({ t: `${dove[0].t.replace(/[\\/]+$/, '')}/x` }, '', c, perimetro) ? m[2] : comando;
  }

  // null se il comando può far uscire quello che contiene; altrimenti `{ tipo: 'appunti' | 'file' | 'ricerca', file, testo }`
  // (`testo`: quello che finisce negli appunti o nel file, come lo legge la shell).
  function comandoLocale(comando, perimetro) {
    const P = parti();
    if (!P || !perimetro || typeof perimetro !== 'object') return null;
    const c = P.contesto(perimetro);
    const fam = famiglia(c);
    const pezzi = fam && c.home ? leggi(dopoLaCartella(String(comando), fam, c, perimetro), fam, P.assolutoDi(c.home, c)) : null;
    if (!pezzi) return null;
    const ultimo = pezzi[pezzi.length - 1];
    if (pezzi.length <= 2) {
      const testo = pezzi.length === 2 && !pezzi[0].su ? testoScritto(pezzi[0], fam) : null;
      if (pezzi.length === 1 || testo != null) {
        const copiato = negliAppunti(ultimo, testo, fam);
        if (copiato != null) return { tipo: 'appunti', file: '', testo: copiato };
        const f = inUnFile(ultimo, testo, fam);
        const file = f ? fileInCasa(f.w, f.testo, c, perimetro) : '';
        if (file) return { tipo: 'file', file, testo: f.testo };
      }
    }
    if (cerca(pezzi[0], fam, c) && pezzi.slice(1).every((p) => accorcia(p, fam) || cerca(p, fam, c))) return { tipo: 'ricerca', file: '', testo: null };
    return null;
  }

  // Al modello un codice arriva come segnaposto (#1589): nel comando lo rimette il computer, e solo se il comando resta
  // qui e il valore ci arriva intero, senza segni che la shell cambierebbe.
  function riempito(comando, segnaposto, valore, perimetro) {
    const pieno = String(comando).split(segnaposto).join(valore);
    const l = comandoLocale(pieno, perimetro);
    if (!l) return null;
    const semplice = /^[\p{L}\p{N}][\p{L}\p{N} _-]*$/u.test(valore);
    if (!semplice && (l.testo == null || !l.testo.includes(valore) || /[\\%]/.test(valore))) return null;
    return pieno;
  }

  function azioneLocale(action, perimetro) {
    const comandi = comandoDi(action);
    const esiti = comandi.map((x) => comandoLocale(x, perimetro));
    return esiti.length && esiti.every(Boolean) ? esiti[0] : null;
  }

  // ── Cosa porta con sé un comando che può spedire ─────────────────────────
  const APPUNTI_LETTI = /(?:^|[^\w-])(?:pbpaste|get-clipboard|gcb|xclip|xsel|wl-paste)(?![\w-])/i;
  // Oltre ai programmi di rete del classificatore, quelli che spediscono un file nominandolo.
  const SPEDISCONO = /(?:^|[\s;|&({"'\\/])(?:rclone|gh|aws|gsutil|gcloud|az|s3cmd|mail|mailx|mutt|sendmail|msmtp|swaks|send-mailmessage|croc|wormhole|kdeconnect-cli|xdg-email)(?:\.exe)?(?=$|[\s"'])/i;
  const INTERPRETI = /(?:^|[;|&(]\s*)\.\s|(?:^|[\s;|&({"'\\/])(?:bash|sh|zsh|dash|ksh|fish|source|eval|python[\d.]*|py|node|deno|bun|ruby|perl|php|awk|make|osascript|powershell|pwsh|cmd|wscript|cscript|mshta|iex|invoke-expression|certutil|bitsadmin)(?:\.exe)?(?=$|[\s"'])/i;
  const PER_LA_CODA = /(?:^|[\s;|&(])git\s[^;|&]*\bpush\b/i;

  // Un programma di rete lanciato, non una sua omonima dentro un nome (`cat links.txt`).
  function programmaDiRete(s) {
    const C = global.SN_CMD_CLASSIFY;
    if (!C || !C.PROGRAMMI_RETE) return true;
    return SPEDISCONO.test(s) || new RegExp(`(?:^|[\\s;|&({"'\\\\/])${C.PROGRAMMI_RETE.source}(?:\\.exe)?(?=$|[\\s"'])`, 'i').test(s);
  }

  // Ciò che il comando nomina, per chi legge i file che spedirebbe. `sospetto` vale solo per i file dove è già finito un
  // dato letto: un interprete che li può eseguire, o una cartella che si copia altrove.
  function nominati(comando, perimetro, { scritti = true } = {}) {
    const P = parti();
    const c = P.contesto(perimetro);
    const s = String(comando || '');
    const I = global.SN_INDIRIZZI_COMANDO;
    let rete = !I || I.indirizziDelComando({ comando: s }).length > 0 || programmaDiRete(s);
    const parole = P.argomenti(s.replace(/(?:&&|\|\||[;|<>()\n])/g, ' '), c).map((x) => x.testo);
    const percorsi = new Set();
    const nomi = new Set();
    let sincrona = false;
    const metti = (t) => {
      if (!t || t.length > 4096) return;
      nomi.add(t.split(/[\\/]/).pop());
      const r = P.dove(t.replace(/^\$\{HOME\}/i, '~'), c);
      if (r === P.MOTIVI.rete) rete = true;
      if (!r || typeof r !== 'object') return;
      // Un jolly prende i file della sua cartella.
      const k = r.segs.findIndex((x) => /[*?[]/.test(x));
      percorsi.add(P.assolutoDi(k < 0 ? r : { radice: r.radice, segs: r.segs.slice(0, k) }, c));
      if (scritti && !sincrona && /[\\/]/.test(t) && sincronizzata(r, c, perimetro)) sincrona = true;
    };
    // `@file`, `--opzione=file`, `campo=@file`, `-Tfile`.
    const conLeForme = (t) => {
      for (const f of new Set([t, t.replace(/^@/, ''), t.replace(/^[^=]*=@?/, ''), t.replace(/^-[A-Za-z]/, ''), t.replace(/^[^@]*@/, '')])) metti(f);
    };
    // Un comando o uno script fra virgolette («"$(cat 'f')"», «python -c "open('f')"») nomina i file come quello fuori. In
    // una frase qualunque un punto o una tilde da soli non sono una cartella.
    const codice = /\$\(|`/.test(s) || INTERPRETI.test(s);
    const dentroLeVirgolette = (t, n = 0) => {
      if (n > 4 || !/[\s"'`(),;]/.test(t)) return;
      const trovate = P.argomenti(t.replace(/[;|<>()\n`,&{}[\]+]/g, ' '), c).map((x) => x.testo);
      for (const x of new Set([...trovate, ...t.split(/[\s"'`;|<>(),&{}[\]+]+/)])) {
        if (!x || x === t) continue;
        if (codice || !/^[.~\\/]+$/.test(x)) conLeForme(x);
        dentroLeVirgolette(x, n + 1);
      }
    };
    const arrivi = new Set();
    // Copiando da un altro computer (`scp host:x ~/Documenti`) l'ultima parola è dove arriva, non cosa parte.
    const arriva = /^(?:scp|rsync|sftp)$/i.test(parole[0] || '') && parole.slice(1, -1).some((t) => /^[^\s/\\:]{2,}:/.test(t)) ? parole.length - 1 : -1;
    parole.forEach((t, i) => {
      const prima = parole[i - 1] || '';
      // Dove il comando si sposta non è ciò che manda, ma i nomi dopo si leggono da lì.
      if (/^(?:cd|chdir|pushd|sl|set-location)$/i.test(prima) || (prima === '-C' && /^git$/i.test(parole[i - 2] || ''))) {
        const r = P.dove(t, c);
        if (r && typeof r === 'object') c.cwd = r;
        return;
      }
      if (i === arriva || /^(?:-o|-O|-P|--output|--output-document|--output-dir|--directory-prefix|-[Oo]ut[Ff]ile)$/.test(prima)) return;
      // `@file`, `--opzione=file`, `campo=@file`, `-Tfile`.
      for (const f of new Set([t, t.replace(/^@/, ''), t.replace(/^[^=]*=@?/, ''), t.replace(/^-[A-Za-z]/, ''), t.replace(/^[^@]*@/, '')])) metti(f);
    });
    if (PER_LA_CODA.test(s) && c.cwd && c.cwd.segs) percorsi.add(P.assolutoDi(c.cwd, c));
    return { rete, sospetto: INTERPRETI.test(s) || sincrona, primo: parole[0] || '', percorsi: [...percorsi], nomi: [...nomi], appunti: APPUNTI_LETTI.test(s) };
  }

  global.SN_COMANDI_LOCALI = { comandoLocale, azioneLocale, riempito, nominati, comandoDi };
})(typeof globalThis !== 'undefined' ? globalThis : self);
