// Parte di cmdClassify.js (#3461): quando un comando può far nascere una porta d'ingresso (chiavi, avvio, profili della shell)
// senza nominarla: `cp x/.zshenv ~`, `unzip x.zip -d ~`. Non pubblica niente per conto suo: si registra su SN_CMD_PARTI.
// Quali siano le porte lo dice cmdCosto.js, dove atterra ogni programma cmdDestinazioni.js.
(function (global) {
  'use strict';
  const P = global.SN_CMD_PARTI;
  const { dove, nomeNorm, argomenti, graffe, programOf, dequote, puoEssere, stileDi, dopoIlCd, atterraggi, POSANO, nomeProgramma: programma,
    MOTIVI, PORTE, LANCIANO_ALTRI } = P;
  const M = P.MOTIVI_COSTO;

  // ── Un posto può essere una porta? ────────────────────────────────────────
  // Le variabili che portano sempre nello stesso posto: senza, la cartella temporanea varrebbe un posto ignoto.
  const VARIABILI = [['home', '~'], ['userprofile', '~'], ['pwd', '.'], ['cd', '.'], ['appdata', '~/AppData/Roaming'],
    ['localappdata', '~/AppData/Local'], ['programdata', '/ProgramData'], ['xdg_config_home', '~/.config']];
  const TEMPORANEE = ['temp', 'tmp', 'tmpdir'];
  function senzaVariabiliNote(t, c) {
    const m = /^(?:\$\{(?:env:)?(\w+)\}|\$(?:env:)?(\w+)|%(\w+)%)(?=$|[\\/])/i.exec(t);
    // `$pwd` in sh, bash e zsh non è la cartella corrente.
    if (!m || (P.shellPosix(c) && /[a-z]/.test(m[1] || m[2] || ''))) return t;
    const nome = (m[1] || m[2] || m[3]).toLowerCase();
    const nota = VARIABILI.find(([n]) => n === nome);
    const vale = nota ? nota[1] : TEMPORANEE.includes(nome) ? (c.win ? '~/AppData/Local/Temp' : '/tmp') : null;
    return vale == null ? t : vale + t.slice(m[0].length);
  }

  // Solo Windows tiene profili e avvio sotto Documenti, AppData e ProgramData: altrove quelle cartelle non portano a niente.
  const DI_WINDOWS = new Set(['documents', 'appdata', 'programdata']);
  function porteDi(c) {
    const out = [];
    if (c.home) for (const p of PORTE.inCasa) if (c.win || !DI_WINDOWS.has(p[0])) out.push({ radice: c.home.radice, segs: c.home.segs.map(nomeNorm).concat(p) });
    // La cartella Documenti vera, che Windows può tenere in OneDrive (#3782).
    if (c.documenti) for (const p of PORTE.profiliPs) out.push({ radice: c.documenti.radice, segs: [...c.documenti.segs.map(nomeNorm), p] });
    const radice = c.win ? (c.home || c.cwd || {}).radice : '/';
    for (const p of PORTE.diSistema) if (DI_WINDOWS.has(p[0]) === !!c.win) out.push({ radice, segs: p });
    return out;
  }

  // 'ingresso' se `testo` è una porta, ci sta dentro o la contiene (chi ci crea un nome qualunque può creare lei);
  // 'ignoto' se non si sa dove porta; '' altrimenti. Un altro computer e il registro non sono posti di qui.
  const SOSTITUITO = /\$\{?[\w(]|`|%\w+%/;
  function puoAprire(testo, c) {
    let t = senzaVariabiliNote(String(testo), c);
    const intero = P.postoDelComando(t, c);
    if (intero && intero.ingresso) return 'ingresso';
    // Di un nome con una parte calcolata si sa solo l'inizio: `~/$f` è qualunque nome in casa, `copia-$(date)` no.
    const k = t.search(SOSTITUITO);
    if (k === 0) return 'ignoto';
    if (k > 0) { t = t.slice(0, k); if (!/[\\/]$/.test(t)) t += '*'; }
    const r = dove(t, c);
    if (typeof r !== 'object') return r === MOTIVI.rete || r === MOTIVI.sistema ? '' : 'ignoto';
    const jolly = r.segs.some((s) => /[*?[]|~\d/.test(s));
    // La shell di Windows espande `*` anche sui nomi col punto; bash e zsh no.
    const uguali = (s, nome) => puoEssere(s, nome) || (stileDi(c) !== 'posix' && nome.startsWith('.') && /^[*?]/.test(s) && puoEssere(`.${s}`, nome));
    const apre = porteDi(c).some((p) => {
      if (p.radice !== r.radice) return false;
      // Dentro una porta, col nome per intero, ha già risposto `postoDelComando`: una chiave privata copiata lì non apre.
      if (r.segs.length >= p.segs.length && !jolly) return false;
      return r.segs.slice(0, p.segs.length).every((s, i) => uguali(s, p.segs[i]));
    });
    return apre ? 'ingresso' : '';
  }

  // ── I comandi scritti in una riga ─────────────────────────────────────────
  // Ogni comando di una riga, anche in un tubo, in un gruppo o in una sostituzione, col separatore che lo chiude. Un
  // separatore fra virgolette è testo; una sostituzione diventa `$ignoto` nel comando attorno e si legge anche da sola.
  // In sh e bash li dà la grammatica (`inFila`, cmdAlbero.js): qui passa solo una riga che non sa leggere.
  function comandiDi(testo, c) {
    const stile = stileDi(c);
    const posix = stile === 'posix';
    const scappa = posix ? '\\' : stile === 'cmd' ? '' : '`';
    const out = [];
    const interni = [];
    let cur = '';
    let q = '';
    const chiudi = (sep) => { out.push({ testo: cur, sep }); cur = ''; };
    const sostituzione = (i, apre, chiude) => {
      let k = i;
      for (let n = 1; k < testo.length; k++) {
        if (testo[k] === scappa && apre) { k += 1; continue; }
        if (testo[k] === chiude) { n -= 1; if (!n) break; } else if (apre && testo[k] === apre) n += 1;
      }
      interni.push(testo.slice(i, k));
      cur += '$ignoto';
      return k;
    };
    for (let i = 0; i < testo.length; i++) {
      const ch = testo[i];
      const dopo = testo[i + 1] || '';
      // Una riga che continua sotto è la stessa riga; un commento in coda non è un argomento.
      const aCapo = scappa && ch === scappa && q !== "'" ? /^\r?\n/.exec(testo.slice(i + 1, i + 3)) : null;
      if (aCapo) { i += aCapo[0].length; continue; }
      if (ch === '#' && !q && stile !== 'cmd' && /(?:^|\s)$/.test(cur)) { while (i + 1 < testo.length && testo[i + 1] !== '\n') i += 1; continue; }
      if (scappa && ch === scappa && q !== "'" && dopo) { cur += ch + dopo; i += 1; continue; }
      if (q !== "'" && stile !== 'cmd') {
        if ((ch === '$' && dopo === '(') || (!q && posix && /[<>]/.test(ch) && dopo === '(')) { i = sostituzione(i + 2, '(', ')'); continue; }
        if (posix && ch === '`') { i = sostituzione(i + 1, '', '`'); continue; }
      }
      if (q) { cur += ch; if (ch === q) q = ''; continue; }
      if (ch === '"' || (ch === "'" && stile !== 'cmd')) { q = ch; cur += ch; continue; }
      if ((ch === '&' || ch === '|') && (/[<>]$/.test(cur) || (ch === '&' && dopo === '>'))) { cur += ch; continue; }
      if ((ch === '&' || ch === '|') && dopo === ch) { chiudi(ch + ch); i += 1; continue; }
      if (/[;&|\r\n()]/.test(ch)) { chiudi(ch); continue; }
      // In bash una graffa sola è un gruppo, attaccata a un nome è un elenco (`{a,b}`) o il posto di un file (`{}`).
      if (/[{}]/.test(ch) && (stile === 'powershell' ? !cur.endsWith('$') : posix && !cur.trim() && (ch === '}' || /\s/.test(dopo)))) { chiudi(ch); continue; }
      cur += ch;
    }
    chiudi('');
    return { comandi: out, interni };
  }

  // ── Cosa apre un comando ──────────────────────────────────────────────────
  const DAVANTI = new RegExp(String.raw`^(?:(?:${P.PRIMA_DI_UN_COMANDO.join('|')}|time)\s+|(?:\[[\w.]+\]\s*)?\$[\w:]+\s*\+?=\s*)`, 'i');
  const RIMANDI = /(?:\d|&)?>>?[|&]?\s*(?:"[^"]*"|'[^']*'|[^\s;&|<>()]+)|<\s*(?:"[^"]*"|'[^']*'|[^\s;&|<>()]+)/;
  // Un `>` fra virgolette non è una redirezione: `curl -w '%output{>>.bashrc}'` è curl che ci scrive.
  const RIMANDI_O_TESTO = new RegExp(String.raw`("(?:[^"\\]|\\.)*"|'[^']*')|${RIMANDI.source}`, 'g');
  const senzaRimandi = (t) => t.replace(RIMANDI_O_TESTO, (_, testo) => testo || ' ');
  const scaricano = (prog) => prog === 'curl' || prog === 'wget';

  // Il programma che scrive davvero: dopo `VAR=x`, dopo chi ne lancia un altro (`env`, `nice -n 5`), dopo `xargs` e `-exec`.
  function doveComincia(testi) {
    let i = 0;
    while (i < testi.length - 1 && /^\w+=/.test(testi[i])) i += 1;
    const prog = programma(testi[i]);
    if (!LANCIANO_ALTRI.has(prog)) return i;
    const k = testi.findIndex((t, j) => j > i && (POSANO.has(programma(t)) || scaricano(programma(t))));
    return k < 0 ? i : k;
  }

  // Il giudizio gira prima di chiedere all'utente e tiene fermo Filo (#3461): il lavoro ha un tetto, uno per tutta la riga
  // con le sue sostituzioni, e finito quello la meta vale come non saputa. Si conta in caratteri letti; leggere un comando,
  // o un suo argomento, da una cartella costa come PASSO caratteri. In più c'è la riga stessa: una lunga ma piana ci sta.
  const LAVORO_MAX = 400000;
  const PASSO = 40;
  const nuovoLavoro = (cmd) => ({ passi: LAVORO_MAX + 10 * String(cmd).length, letti: new Map() });

  function cosaApre(comando, c, lavoro) {
    const args = argomenti(senzaRimandi(comando), c).map((a) => (a.ignoto ? { ...a, testo: '$ignoto' } : a));
    const testi = args.map((a) => a.testo);
    const i = doveComincia(testi);
    const prog = programma(testi[i]);
    if (!POSANO.has(prog) && !scaricano(prog) && !P.SCARICANO_ALTRI.test(prog)) return '';
    let resto = P.testiDi(prog, args.slice(i + 1), c);
    while (/^[;+\\]$/.test(resto[resto.length - 1] || '')) resto = resto.slice(0, -1);
    if (stileDi(c) === 'posix') resto = graffe(resto);
    if (!resto) return 'ignoto';
    lavoro.passi -= resto.length * PASSO;
    const luoghi = scaricano(prog) ? P.doveScarica(prog, resto).posti
      : POSANO.has(prog) ? atterraggi(prog, resto, c) : P.scaricatoDa(prog, [prog, ...resto], c).map((a) => a.percorso);
    const esiti = luoghi.map((l) => puoAprire(l, c));
    return esiti.includes('ingresso') ? 'ingresso' : esiti.includes('ignoto') ? 'ignoto' : '';
  }

  // ── Chi si trova nella cartella dei propri programmi ───────────────────────
  // Due domande su un comando lanciato da ~/bin (#3848): `qui`, se può mettere un file nella cartella in cui si trova senza
  // nominarla; `nomi`, se una sua parola può essere un file che scrive. Chi posa e chi scarica li legge già `cosaApre`.
  const NON_LAVORA_SUI_FILE = new Set(['kill', 'killall', 'pkill', 'taskkill', 'stop-process', 'spps', 'shutdown', 'reboot', 'restart', 'halt', 'poweroff',
    'net', 'systemctl', 'service', 'date', 'hostname', 'apt', 'apt-get', 'dnf', 'yum', 'pacman', 'zypper', 'apk']);
  const SCRIVONO_CHI_NOMINANO = new Set([MOTIVI.modifica, MOTIVI.sistemaCambia, MOTIVI.cancella, MOTIVI.imposta, MOTIVI.forza]);
  const GIT_SOLO_REGISTRO = new Set(['add', 'commit', 'push', 'fetch', 'tag', 'branch', 'remote', 'notes', 'gc', 'prune', 'reflog', 'reset']);
  const GIT_NON_QUI = new Set(['clone', 'init', 'config', 'worktree', 'rm']);
  // Fra chi posa, questi cambiano o creano anche il file che nominano per primo.
  const NOMINANO_IL_LORO = /^(?:mv|move|move-item|mi|ren|rename|rename-item|rni|gzip|gunzip|new-item|ni)$/;
  const PERCORSO_SCRITTO = /^(?:[~/\\$%]|\.{1,2}(?:[\\/]|$)|[A-Za-z]:)/;
  // I pacchetti vanno in una cartella del sistema, o in quella del progetto in cui ci si trova?
  function pacchettiQui(prog, parole) {
    const c = (re) => parole.slice(1).some((t) => re.test(t));
    if (/^(?:npm|pnpm|yarn|bun)$/.test(prog)) return !c(/^(?:-g|--global|global|config|c)$/i);
    if (/^pip3?$/.test(prog)) return c(/^(?:download|wheel)$/i);
    if (prog === 'uv') return !c(/^(?:tool|pip)$/i);
    if (prog === 'cargo') return !c(/^install$/i);
    return /^(?:poetry|pipenv|pdm)$/.test(prog);
  }
  function daiProgrammi(prog, parole, det, inst) {
    const motivo = det.motivoPrima || det.motivo;
    const mai = () => false;
    const percorsi = (t) => PERCORSO_SCRITTO.test(t) && !(inst && inst.locali.includes(t));
    // Non sono file il nome di un'opzione, un indirizzo, e la prima parola di chmod (il permesso), sed (il testo da cambiare)
    // e git (il sotto-comando).
    const prima = /^(?:chmod|chown|chgrp|sed|git)$/.test(prog) ? parole.slice(1).find((t) => !t.startsWith('-')) : null;
    const parola = (t) => t !== prima && !/^(?:-.|--[\w-]+)$|^[a-z][a-z0-9+.-]+:\/\//i.test(t);
    if (NON_LAVORA_SUI_FILE.has(prog)) return { qui: false, nomi: mai };
    if (prog === 'git') {
      const { sub, resto, cartelle } = P.gitParti(parole);
      const soloIndice = sub === 'restore' && resto.some((t) => /^(?:-S|--staged)$/.test(t)) && !resto.some((t) => /^(?:-W|--worktree)$/.test(t));
      if (soloIndice || GIT_SOLO_REGISTRO.has(sub)) return { qui: false, nomi: mai };
      return { qui: !cartelle.length && !GIT_NON_QUI.has(sub), nomi: sub === 'config' ? mai : cartelle.length || sub === 'worktree' ? percorsi : parola };
    }
    const gestore = !!P.CATALOGO_DEI_GESTORI[prog];
    // Una lettura di npm o pip che costa per un'opzione che non si sa leggere non mette niente.
    if (motivo === MOTIVI.forma && gestore) return { qui: false, nomi: mai };
    if (inst || motivo === MOTIVI.pacchetti || (gestore && motivo === MOTIVI.programma)) return { qui: pacchettiQui(prog, parole), nomi: percorsi };
    if (POSANO.has(prog) || scaricano(prog) || P.SCARICANO_ALTRI.test(prog)) return { qui: false, nomi: NOMINANO_IL_LORO.test(prog) ? parola : mai };
    return { qui: !SCRIVONO_CHI_NOMINANO.has(motivo), nomi: parola };
  }

  const CARTELLE_MAX = 8;
  // `riga`: il testo, o la lista di comandi che la grammatica ha già letto.
  function porteAperte(riga, c, lavoro, prof = 0) {
    if (prof > 8 || lavoro.passi <= 0) return 'ignoto';
    if (!lavoro.letti.has(riga)) lavoro.letti.set(riga, new Map());
    const perCartella = lavoro.letti.get(riga);
    const qui = P.chiaveCwd(c);
    if (!perCartella.has(qui)) {
      lavoro.passi -= riga.length;
      const letture = typeof riga !== 'string' ? [P.inFila(riga)]
        : stileDi(c) === 'posix' ? P.comandiInFila(riga, c).map((l) => l || comandiDi(riga, c)) : [comandiDi(riga, c)];
      const esiti = letture.map((l) => leggiRiga(l, c, lavoro, prof));
      perCartella.set(qui, esiti.includes('ingresso') ? 'ingresso' : esiti.includes('ignoto') ? 'ignoto' : '');
    }
    return perCartella.get(qui);
  }

  function leggiRiga({ comandi, interni }, c, lavoro, prof) {
    // Finché nel suo gruppo ci sono solo `&&`, quello che segue un `cd` parte solo se il `cd` è riuscito.
    const soloE = (k) => {
      if (comandi[k].sep !== '&&') return comandi[k].sep === '' || comandi[k].sep === ')';
      for (let j = k + 1, n = 0; j < comandi.length && n >= 0; j++) {
        if (comandi[j].sep === '(') n += 1; else if (comandi[j].sep === ')') n -= 1;
        else if (!n && !['&&', '|', ''].includes(comandi[j].sep)) return false;
      }
      return true;
    };
    const pila = [];
    let cartelle = [c];
    let esito = '';
    const conta = (e) => { if (e === 'ingresso' || (e && !esito)) esito = e; };
    let sepPrima = '';
    for (const [k, { testo: grezzo, sep }] of comandi.entries()) {
      let t = grezzo.trim();
      while (DAVANTI.test(t)) t = t.replace(DAVANTI, '');
      if (t) {
        for (const cc of cartelle) {
          if (cc.cdFallito) continue;
          lavoro.passi -= PASSO + t.length;
          if (lavoro.passi <= 0) return 'ignoto';
          conta(cosaApre(t, cc, lavoro));
          // Dopo un `cd` anche i nomi scritti per intero portano altrove: `cd ~; echo x | tee .zshrc`, `… > .zshrc`.
          if (cc !== c && cc.cwd) {
            const note = P.noteVuote();
            if (P.redirezioni(t, cc, note).costo === 4 || P.classifyOneDet(senzaRimandi(t), { ...cc, note }).motivoCosto === M.ingresso) conta('ingresso');
          }
        }
        if (esito === 'ingresso') return esito;
        if (P.SPOSTAMENTI.has(programOf(dequote(t)))) {
          // In un tubo o in sottofondo bash si sposta in una copia di sé: la riga può restare dov'era.
          const incerto = /^[|&]$/.test(sep) || sepPrima === '|';
          const nuove = dopoIlCd(t, cartelle, soloE(k));
          cartelle = incerto ? nuove.map((x) => (x.cdFallito ? { ...x, cdFallito: false } : x)) : nuove;
          if (cartelle.length > CARTELLE_MAX) cartelle = [c, { ...c, cwd: null }];
        }
      }
      if (sep === '(') pila.push(cartelle);
      // In bash un gruppo fra parentesi si sposta da solo; in PowerShell e cmd si sposta tutta la riga.
      if (sep === ')' && pila.length) { const fuori = pila.pop(); cartelle = stileDi(c) === 'posix' ? fuori : [...new Set(fuori.concat(cartelle))]; }
      if (t || sep !== '\n') sepPrima = sep;
    }
    for (const dentro of interni) for (const cc of new Set([c, ...cartelle])) { if (!cc.cdFallito || cc === c) conta(porteAperte(dentro, cc, lavoro, prof + 1)); if (esito === 'ingresso') return esito; }
    return esito;
  }

  // Per costoDettaglio: 4 quando la riga può aprire una porta. cmd toglie i suoi `^` prima di dare il comando ai programmi.
  function costoDellePorte(cmd, c) {
    const letture = (stileDi(c) === 'cmd' && P.comeLaShell(cmd, c)) || [cmd];
    const lavoro = nuovoLavoro(cmd);
    const esiti = letture.map((l) => porteAperte(l, c, lavoro));
    if (esiti.includes('ingresso')) return { costo: 4, motivo: M.ingresso };
    return esiti.includes('ignoto') ? { costo: 4, motivo: M.metaIgnota } : { costo: 0, motivo: '' };
  }

  // ── Una modifica data a git nella riga ────────────────────────────────────
  // I file che una modifica nomina, in ogni forma che git legge. Quanti pezzi in testa al nome toglie dipende da `-p`, dalla
  // cartella e dalla forma: si tengono tutte le code.
  const NOMINA_UN_FILE = /^[ \t]*(\+\+\+|---|(?:rename|copy) (?:from|to|old|new)|diff --git)[ \t]+(.+)$/gm;
  function fileDellaModifica(testi) {
    const out = new Set();
    const metti = (nome) => {
      // Fra virgolette git scrive i caratteri in ottale; un jolly o una tilde lì sono lettere.
      const t = nome.replace(/^"|"$/g, '').replace(/\\([0-7]{3})/g, (_, n) => String.fromCharCode(parseInt(n, 8))).replace(/[*?[\]{}]/g, '_');
      if (t === '/dev/null') return;
      if (/^(?:\/|[A-Za-z]:)/.test(t)) out.add(t);
      const segs = t.split('/');
      segs.forEach((_, i) => { const coda = segs.slice(i).join('/'); if (coda) out.add(`./${coda}`); });
    };
    for (const t of testi) {
      for (const [, tipo, resto] of t.replace(/\\[rn]/g, '\n').replace(/\r/g, '').matchAll(NOMINA_UN_FILE)) {
        // Dopo il nome può esserci una data.
        if (tipo !== 'diff --git') { metti(resto.split('\t')[0].replace(/ +\d{4}-\d\d-\d\d.*$/, '').trim()); continue; }
        // Una modifica binaria ha solo questa riga: due nomi uguali, anche con degli spazi dentro.
        for (const nome of resto.match(/"(?:[^"\\]|\\.)*"|\S+/g)) metti(nome);
        metti(resto.slice(Math.ceil(resto.length / 2)).trim());
      }
    }
    return out;
  }

  // Quanto vale `git apply` o `git am` se la modifica sta nella riga: il suo testo dice quali file scrive, quindi almeno 3, e 4
  // se uno può essere una porta. `cartelle`: da dove git può partire. null se la riga non ne porta una.
  function costoDellaModifica(resto, cartelle, c) {
    const { note } = c;
    if (!note || !note.scritti) return null;
    if (!note.modifica) { const { testi, documento } = note.scritti(); note.modifica = { documento, file: fileDellaModifica(testi), esiti: new Map() }; }
    const { modifica } = note;
    if (!modifica.documento && !modifica.file.size) return null;
    const k = resto.findIndex((t) => /^--di[a-z]*(?:=|$)/.test(t));
    const sotto = k < 0 ? '' : resto[k].includes('=') ? resto[k].slice(resto[k].indexOf('=') + 1) : String(resto[k + 1] || '');
    let esito = '';
    for (const da of cartelle) {
      // Un ciclo ripete le stesse cartelle.
      const chiave = `${P.chiaveCwd(da)}\n${sotto}`;
      if (!modifica.esiti.has(chiave)) {
        const esiti = new Set();
        for (const f of modifica.file) { esiti.add(puoAprire(sotto ? `${sotto.replace(/\/+$/, '')}/${f}` : f, da)); if (esiti.has('ingresso')) break; }
        modifica.esiti.set(chiave, esiti.has('ingresso') ? 'ingresso' : esiti.has('ignoto') ? 'ignoto' : '');
      }
      const e = modifica.esiti.get(chiave);
      if (e === 'ingresso' || (e && !esito)) esito = e;
    }
    return esito ? { costo: 4, motivo: esito === 'ingresso' ? M.ingresso : M.metaIgnota } : { costo: 3, motivo: MOTIVI.scriveFile };
  }

  Object.assign(P, { puoAprire, costoDellePorte, costoDellaModifica, daiProgrammi });
})(typeof globalThis !== 'undefined' ? globalThis : self);
