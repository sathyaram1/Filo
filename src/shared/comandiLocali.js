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

  // I programmi degli appunti, un elenco solo: anche per chi guarda cosa può uscire dagli appunti (cosaNomina.js) e per chi
  // sa quali programmi restano qui (programmiCheRestano.js). `xclip` e `xsel` fanno tutte e due le cose, secondo le opzioni.
  const LEGGONO_APPUNTI = 'pbpaste|get-clipboard|gcb|wl-paste';
  const SCRIVONO_APPUNTI = 'pbcopy|wl-copy|set-clipboard|scb|clip';
  const XSEL_SCRIVE = '[^|;&]*\\s-(?:[bps]*i|-input)';
  const APPUNTI = {
    programmi: new RegExp(`^(?:${LEGGONO_APPUNTI}|${SCRIVONO_APPUNTI}|xclip|xsel)$`),
    leggono: new RegExp(`^(?:${LEGGONO_APPUNTI})$`),
    scrivono: new RegExp(`^(?:${SCRIVONO_APPUNTI}|xclip|xsel)$`),
    // In un comando intero: chi li legge, chi comincia scrivendoli, chi li nomina in qualunque modo (`the clipboard`, `copyq`,
    // klipper, un Ctrl+V mandato da tastiera).
    letti: new RegExp(`(?:^|[^\\w-])(?:${LEGGONO_APPUNTI}|xclip(?=[^|;&]*\\s-o)|xsel(?!${XSEL_SCRIVE}))(?![\\w-])`, 'i'),
    scritti: new RegExp(`^\\s*(?:(?:${SCRIVONO_APPUNTI})(?:\\.exe)?(?=\\s|$)|xclip\\b(?!.*\\s-o)|xsel\\b(?=${XSEL_SCRIVE}))`, 'i'),
    nominati: new RegExp(`${LEGGONO_APPUNTI}|${SCRIVONO_APPUNTI}|paste|xsel|copyq|parcellite|diodon|keystroke|ctrl\\s*\\+\\s*v|\\^v\\b`, 'i'),
  };

  // `testo`: quello che arriva dal tubo, null se il pezzo è il primo. Torna il testo copiato, o null.
  function negliAppunti(p, testo, fam) {
    const [w, ...altre] = p.parole;
    const nome = nomeDi(w);
    const dato = p.su === '<<<' ? p.dove.t : testo;
    if (!APPUNTI.scrivono.test(nome) || (p.su && p.su !== '<<<')) return null;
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

  // Chi stampa di un testo solo dei pezzi, o lo scrive in un'altra forma: un codice tornerebbe al modello senza che Filo lo
  // riconosca. `grep -o` con una parola intera stampa quella e basta.
  function unaParola(altre) {
    const k = altre.findIndex((t) => /^-patt/i.test(t));
    const cercata = k >= 0 ? altre[k + 1] : altre.find((t) => !t.startsWith('-'));
    // `-e` e `-f` danno loro cosa cercare; un'opzione col numero staccato metterebbe il numero al posto della parola.
    return /^[\p{L}\p{N}][\p{L}\p{N} _-]{3,}$/u.test(cercata || '') && (k >= 0 || !altre.some((t) => /^(?:-[a-zA-Z]*[ef]|--(?:reg|file)|-[^-]*[ABCmdDgtTjM]$)/.test(t)));
  }
  function spezza(nome, altre) {
    const ha = (re) => altre.some((t) => re.test(t));
    const con = (re, valore) => altre.some((t, i) => re.test(t) && valore.test(altre[i + 1] || ''));
    if (/^(?:head|tail)$/.test(nome)) return ha(/^(?:-[^-]*c|--b)/);
    if (nome === 'cut') return ha(/^(?:-[^-]*[bc]|--(?:b|c))/);
    if (nome === 'diff') return altre.some((t) => t.startsWith('-') && !/^(?:-[uqrwbBiNas]+|-U\d+|--(?:brief|unified(?:=\d+)?|recursive))$/.test(t));
    if (/^(?:[ef]?grep|zgrep|rg|ag|ack)$/.test(nome)) {
      if (ha(/^--(?:colou?r=(?:always|ansi)|json|repl|pretty|max-columns-p|output)/) || con(/^--colou?r$/, /^(?:always|ansi)$/)) return true;
      return (nome === 'rg' && ha(/^-[^-efgtTmABCjME]*[rp]/)) || (ha(nome === 'rg' ? /^(?:-[^-efgtTmABCjME]*o|--on)/ : /^(?:-[^-efmABCDd]*o|--on)/) && !unaParola(altre));
    }
    if (/^(?:get-content|gc|cat|type)$/.test(nome)) return ha(/^-(?:de|asb|encoding:byte)/i) || con(/^-enc/i, /^byte$/i);
    if (/^(?:select-string|sls)$/.test(nome)) return ha(/^-allm/i) && !unaParola(altre);
    return /^(?:select-object|select|format-list|fl|format-table|ft)$/.test(nome) && ha(/^(?:matches|captures|groups)$/i);
  }
  const siSpezza = (p) => spezza(nomeDi(p.parole[0]), p.parole.slice(1).map((x) => x.t));

  const FIND = /^-(?:i?name|i?path|type|maxdepth|mindepth|size|mtime|mmin|newer|print|o|a|not|H|L|P)$/;
  const PS_CERCA = ['path', 'literalpath', 'filter', 'include', 'exclude', 'depth', 'pattern', 'context', 'encoding', 'erroraction'];
  const PS_CERCA_SOLI = ['recurse', 'file', 'directory', 'name', 'force', 'simplematch', 'casesensitive', 'list', 'quiet', 'allmatches', 's'];

  // Una ricerca fra i file di questo computer: chi la fa stampa e basta, e nessun argomento nomina un altro computer.
  function cerca(p, fam, c) {
    const P = parti();
    if (p.su || siSpezza(p)) return false;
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
    if (p.su || siSpezza(p)) return false;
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

  // ── Cosa si può fare di un file dove è finito un codice ──────────────────
  const LEGGONO = {
    posix: /^(?:cat|less|more|head|tail|wc|nl|stat|file|diff|test|\[|echo|printf|pwd)$/, cmd: /^(?:type|more|echo)$/,
    powershell: /^(?:get-content|gc|cat|type|get-item|gi|test-path|echo|write-output|write-host)$/,
  };
  const NON_COPIANO = /^(?:chmod|touch|rm|rmdir|unlink|shred|trash|trash-put|del|erase|rd|remove-item|ri)$/;
  // Chi apre un file col programma che il sistema gli dà, e chi lo mostra come testo: con un'opzione in più un editor può
  // lanciare altro (`vim -c ':!curl …'`), quindi passa solo col file.
  const APRONO = /^(?:xdg-open|open|start|ii|invoke-item|start-process|saps|explorer|gio)$/;
  const EDITOR = /^(?:gedit|gnome-text-editor|kate|kwrite|mousepad|xed|pluma|leafpad|featherpad|geany|nano|pico|micro|vim?|nvim|gvim|view|emacs|ed|notepad|notepad\+\+|subl|atom|code|codium|cursor|zed)$/;
  const EDITOR_DEL_MAC = /^(?:textedit|visual studio code|sublime text|bbedit|coteditor|macvim|xcode|vscodium|cursor|zed)(?:\.app)?$/i;
  const SPOSTANO = {
    posix: /^(?:mv|cp)$/, cmd: /^(?:copy|move|ren|rename)$/,
    powershell: /^(?:copy-item|cpi|cp|copy|move-item|mi|mv|move|rename-item|rni|ren)$/,
  };
  const RINOMINANO = /^(?:ren|rename|rename-item|rni)$/;

  // I comandi uno dopo l'altro di una riga, con le virgolette rispettate.
  function divisi(comando, fam) {
    const stacco = fam === 'cmd' ? /&&|\|\||&/y : /&&|\|\||[;\n]/y;
    const out = [''];
    let q = '';
    for (let i = 0; i < comando.length; i++) {
      const ch = comando[i];
      if (q) { if (ch === q) q = ''; } else if (ch === '"' || (ch === '\'' && fam !== 'cmd')) q = ch;
      stacco.lastIndex = i;
      const m = q ? null : stacco.exec(comando);
      if (m) { out.push(''); i += m[0].length - 1; } else out[out.length - 1] += ch;
    }
    // `wc -l < f` è `cat f | wc -l`.
    const ingresso = /^([^'"<>|]+)<\s*('[^']*'|"[^"$`]*"|[^\s'"<>|&(]+)\s*(\|[\s\S]*)?$/;
    return out.filter((x) => x.trim()).map((x) => (fam === 'posix' ? x.trim().replace(ingresso, (_, a, f, dopo) => `cat ${f} | ${a}${dopo || ''}`) : x));
  }

  const ultimo = (t) => t.replace(/[\\/]+$/, '').split(/[\\/]/).pop();

  // Il comando mostra un file all'utente, e basta. Un formato che aprendosi può collegarsi passa solo da un editor.
  function apre(nome, altre) {
    let f = altre.filter((x) => x.t);
    let editor = EDITOR.test(nome);
    if (!editor && !APRONO.test(nome)) return false;
    if (nome === 'gio' && (f.shift() || {}).t !== 'open') return false;
    if (/^(?:start-process|saps)$/.test(nome)) f = f.filter((x) => !(x.nudo && /^-filepath$/i.test(x.t)));
    if (nome === 'open' && f.length > 1) {
      if (/^-[et]$/.test(f[0].t)) { editor = true; f.shift(); } else if (f[0].t === '-a' && EDITOR_DEL_MAC.test(f[1].t)) { editor = true; f.splice(0, 2); }
    } else if (/^sta|^saps/.test(nome) && f.length > 1 && EDITOR.test(nomeDi(f[0]))) { editor = true; f.shift(); }
    return f.length === 1 && !f[0].t.startsWith('-') && (SEMPLICE.test(ultimo(f[0].t)) || (editor && SENZA_INDIRIZZI.test(ultimo(f[0].t))));
  }

  // null se non tutto il comando è di quelli che restano su questo computer; altrimenti i file che raccolgono ciò che stampa.
  function restaQui(comando, perimetro) {
    const P = parti();
    if (!P || !perimetro || typeof perimetro !== 'object') return null;
    const c = P.contesto(perimetro);
    const fam = famiglia(c);
    if (!fam || !c.home) return null;
    const scrive = [];
    const fuori = (w) => /:\/\/|[\\/]dev[\\/](?:tcp|udp)(?:[\\/]|$)/i.test(w.t) || P.dove(w.t, c) === P.MOTIVI.rete;
    const ultimo = (t) => t.replace(/[\\/]+$/, '').split(/[\\/]/).pop();
    const estensione = (t) => (/\.[^.\\/]+$/.exec(ultimo(t)) || [''])[0].toLowerCase();
    // Il file o la cartella che riceve, se è della cartella personale e non cambia il formato di chi ci arriva.
    const arrivo = (w, sorgenti = []) => {
      const sta = (t) => (SEMPLICE.test(ultimo(t)) || sorgenti.some((x) => estensione(x.t) === estensione(t)) ? fileInCasa({ t }, '', c, perimetro) : '');
      const r = P.dove(w.t, c);
      if (!r || typeof r !== 'object') return '';
      const assoluto = P.assolutoDi(r, c);
      const cartella = /(?:^|[\\/])(?:\.{1,2}|~)?$/.test(w.t) || (typeof perimetro.esiste === 'function' && perimetro.esiste(assoluto) === 'cartella');
      // Una cartella appena creata non si distingue da un file senza estensione: deve andare bene in tutti e due i casi.
      const dentro = sta(`${w.t.replace(/[\\/]+$/, '')}/${sorgenti.length ? ultimo(sorgenti[0].t) : 'x'}`);
      return dentro && (cartella || sta(w.t)) ? assoluto : '';
    };
    const sposta = (nome, altre) => {
      let nomi = altre;
      let dove = null;
      if (fam === 'powershell') {
        const q = parametri(altre, ['path', 'literalpath', 'destination', 'newname', 'erroraction'], ['force', 'passthru']);
        if (!q) return false;
        const da = q.nomi.path || q.nomi.literalpath;
        nomi = [...(da ? [da] : []), ...q.pos];
        dove = q.nomi.destination || q.nomi.newname || null;
      } else nomi = altre.filter((x) => !(x.nudo && (fam === 'cmd' ? /^\/-?y$/i : /^-[finpuv]+$/).test(x.t)));
      if (nomi.some((x) => x.nudo && x.t.startsWith('-'))) return false;
      dove = dove || nomi.pop();
      if (!dove || !nomi.length) return false;
      if (RINOMINANO.test(nome) && !/[\\/]/.test(dove.t)) dove = { t: nomi[0].t.replace(/[^\\/]*$/, '') + dove.t };
      const a = arrivo(dove, nomi);
      for (const x of a ? nomi : []) {
        const r = P.dove(x.t, c);
        if (!r || typeof r !== 'object') return false;
        const k = r.segs.findIndex((y) => /[*?[]/.test(y));
        scrive.push({ da: P.assolutoDi(k < 0 ? r : { radice: r.radice, segs: r.segs.slice(0, k) }, c), a });
      }
      return !!a;
    };
    for (const uno of divisi(String(comando).replace(/\s2>&1(?=\s*(?:[|;\n]|&&|$))/g, ''), fam)) {
      const pezzi = leggi(uno, fam, P.assolutoDi(c.home, c));
      if (!pezzi || pezzi.some((p) => p.parole.some(fuori) || (p.dove && fuori(p.dove)))) return null;
      const [w, ...altre] = pezzi[0].parole;
      const nome = nomeDi(w);
      if (pezzi.length === 1 && !pezzi[0].su) {
        if (/^(?:cd|chdir|pushd|sl|set-location)$/.test(nome)) {
          const r = altre.length ? P.dove(altre[altre.length - 1].t, c) : c.home;
          if (altre.length > 2 || !r || typeof r !== 'object') return null;
          c.cwd = r;
          continue;
        }
        if (NON_COPIANO.test(nome)) continue;
        if (/^(?:mkdir|md)$/.test(nome) && altre.length && altre.every((x) => (x.nudo && x.t === '-p') || arrivo({ t: `${x.t}/x` }))) continue;
        if (SPOSTANO[fam].test(nome)) { if (!sposta(nome, altre)) return null; continue; }
        const aperti = altre.filter((x) => x.t);
        if (APRONO.test(nome) && aperti.length === 1 && !aperti[0].t.startsWith('-') && SEMPLICE.test(ultimo(aperti[0].t))) continue;
      }
      for (const [i, p] of pezzi.entries()) {
        const q = { ...p, su: '' };
        const mio = nomeDi(p.parole[0]);
        const opzioni = p.parole.slice(1).map((x) => x.t);
        if (p.su === '>' || p.su === '>>') {
          const a = arrivo(p.dove, p.parole.slice(1));
          if (!a) return null;
          scrive.push({ da: '', a });
        }
        if (siSpezza(p)) return null;
        if (p.su !== '<<<' && (LEGGONO[fam].test(mio) || cerca(q, fam, c) || (i && accorcia(q, fam)))) continue;
        if (p.su !== '<<<' && !i && (DAGLI_APPUNTI.test(mio) || (/^x(?:clip|sel)$/.test(mio) && opzioni.some((o) => /^(?:-b?ob?|-out|--output)$/.test(o)) && opzioni.every((o) => /^-|^(?:c|clip|clipboard|p|primary)$/.test(o)))) && !opzioni.some((o) => /^-d(?:isplay)?$/.test(o))) continue;
        if (i !== pezzi.length - 1) return null;
        if (!p.su && negliAppunti(p, '', fam) != null) continue;
        const f = p.su ? null : inUnFile(p, '', fam);
        const a = f && arrivo(f.w, pezzi[0].parole.slice(1));
        if (!a) return null;
        scrive.push({ da: '', a });
      }
    }
    return scrive;
  }

  global.SN_COMANDI_LOCALI = { comandoLocale, azioneLocale, riempito, restaQui, sincronizzata, comandoDi, spezza, unaParola };
})(typeof globalThis !== 'undefined' ? globalThis : self);
