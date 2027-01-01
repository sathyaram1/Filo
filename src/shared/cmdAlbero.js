// Parte di cmdClassify.js (#2401): quanto vale una riga di sh o bash (zsh si legge come bash). Cammina sull'albero di cmdGrammatica.js, misura da
// solo ogni comando che la shell può lanciare, nella cartella e coi valori che avrà, e tiene il peggiore.
// Ciò che l'albero non sa leggere vale 3. Prove: tests/unit/cmdGrammatica.test.mjs.
(function (global) {
  'use strict';
  const P = global.SN_CMD_PARTI;
  const {
    MOTIVI, UNO, TRE, due, tre, peggiore, SEGNO_GRUPPO, SEGNAPOSTO, SPOSTAMENTI, FONTI_NOTE, CALCOLANO, LEVEL1, LEVEL1_MUTATES, LEVEL1_ESEGUE, OPZIONI_DI_FIND,
    leggiPosix, testoDellaParola, NonSiLegge, classificaTubo, nonSiSa, gruppoComeArgomento, forseDash, graffe, argomenti, dopoIlCd,
    chiaveCwd, programOf, dequote, mascheraSeparatori, rimettiSeparatori, SEGNO_ULTIMO, sicura, fraApici,
  } = P;

  const CARTELLE_MAX = 8;
  // Le misure di tutti i giri di tutti i cicli di una riga: annidati si moltiplicano, e il conto gira nel main.
  const GIRI_MAX = 4096;
  // Quanto può crescere un comando coi valori delle variabili al posto dei nomi.
  const RIGA_MAX = 131072;
  // I valori di `$_` in una riga, le misure che ne nascono e la lunghezza di uno: attaccato a sé stesso (`$_$_`) raddoppia a
  // ogni comando (#1994.2).
  const ULTIMI_MAX = 16;
  const MISURE_MAX = 4096;
  const VALORE_MAX = 4096;

  // Le variabili che si possono dare a un comando o alla riga senza cambiare quale programma parte o cosa fa. Un nome che
  // nessuno legge dall'ambiente è di chi scrive la riga; quelli della shell e dei programmi no.
  const DI_LINGUA = /^(?:LC_[A-Z]+|LANG|NO_COLOR|COLUMNS|LINES)$/;
  const VALORE_DI_LINGUA = /^[\w.@-]*$/;
  const DEI_PROGRAMMI = [
    /path|proxy|npm_config/i,
    /PAGER|EDITOR|OPTIONS|OPTS?$|CONFIG|ARGS|FLAGS|PRELOAD|SHELL/,
    /^(?:HOME|PWD|OLDPWD|ENV|IFS|VISUAL|BROWSER|USER|USERNAME|USERPROFILE|LOGNAME|TEMP|PS\d|E?[UG]ID|ARGV0|STTY|DISPLAY|MAGIC|HOSTALIASES|LOCALDOMAIN|COMSPEC|COLUMNS|LINES)$/,
    /^(?:GLOBIGNORE|EXECIGNORE|FIGNORE|NULLCMD|READNULLCMD|HISTFILE|FCEDIT|OPTIND|OPTARG|REPLY|RANDOM|SECONDS|TIMEFORMAT|POSIXLY_CORRECT|ZDOTDIR)$/,
    /^(?:GIT|LC|LD|DYLD|BASH|ZSH|LS|GREP|TREE|SSH|GPG|GNUPG|NODE|NPM|PIP|GEM|JDK|XDG|MSYS|CYGWIN|RES|SSL|CURL|OPENSSL|KRB5|AWS|DOCKER|KUBE|RIPGREP|BAT|FZF)_/,
    /^(?:LESS|LANG|TERM|TMP|TZ|PROMPT|PYTHON|PERL|RUBY|JAVA|MALLOC|_)/,
    // Il valore lo mette bash, e ignora quello scritto: `FUNCNAME=src` resta vuota.
    /^(?:BASHPID|DIRSTACK|EPOCHREALTIME|EPOCHSECONDS|FUNCNAME|GROUPS|HISTCMD|LINENO|PIPESTATUS|PPID|SRANDOM)$/,
  ];
  // Un nome che è già nell'ambiente, riassegnato, arriva ai programmi: quali siano lo dice il main. Senza, un nome fatto come
  // quelli dell'ambiente (`VOLTA_HOME`) può esserlo.
  const COME_L_AMBIENTE = /^[A-Z][A-Z0-9]*_[A-Z0-9_]*$/;
  const nellAmbiente = (nome, { ambiente, win }) => (ambiente ? ambiente.has(win ? nome.toUpperCase() : nome) : COME_L_AMBIENTE.test(nome));
  const diChiScrive = (nome, c) => !DEI_PROGRAMMI.some((re) => re.test(nome)) && !nellAmbiente(nome, c);

  // Filo lancia la riga senza argomenti: `$1`, `$@` e `$!` non valgono niente, e `cat $1/etc/x` legge `/etc/x`. `$#`, `$?` e `$$` sono
  // un numero. `$0` può essere il percorso della shell e `$-` è vuoto o no: il valore non si sa.
  const PARAMETRI = [...[...'123456789@*!'].map((n) => [n, '']), ...[...'#?$'].map((n) => [n, '0']), ['0', null], ['-', null]]
    .map(([n, testo]) => [n, testo === null ? null : { testo, jolly: false }]);
  // Dove si è e cosa si sa mentre la riga scorre. `cands`: le cartelle possibili. `valori`: le variabili che la riga ha
  // assegnato, null se il valore si sa solo eseguendo. `ultimi`: i valori possibili di `$_`, `null` se non si sa.
  const statoDa = (c) => ({ cands: [c], valori: new Map(PARAMETRI), ultimi: null, incerto: 0, nelCiclo: 0, conti: { giri: 0, ultimi: 0, vuote: new Set() } });
  const copia = (st, libera = true) => ({
    ...st, valori: new Map(st.valori), ultimi: st.ultimi && new Set(st.ultimi), cands: libera ? st.cands.slice() : st.cands.map((c) => ({ ...c, stampaLibera: false })),
  });
  function unisciCartelle(st, ...altre) {
    const visti = new Map();
    for (const c of [st.cands, ...altre].flat()) { const k = chiaveCwd(c); if (!visti.has(k)) visti.set(k, c.cdFallito ? { ...c, cdFallito: false } : c); }
    st.cands = [...visti.values()];
    if (st.cands.length > CARTELLE_MAX) st.cands = [st.cands[0], { ...st.cands[0], cwd: null }];
  }
  const nonSiSaDove = (st) => { if (st.cands.every((c) => c.cwd)) st.cands = [...st.cands, { ...st.cands[0], cwd: null }]; };

  // ── ciò che un pezzo dell'albero contiene ─────────────────────────────────────────────────────────────────
  const listeDi = (n) => [n.lista, n.prima, n.corpo, n.altro, ...(n.rami || []).flatMap((r) => (Array.isArray(r) ? [r] : [r.prima, r.corpo]))].filter(Boolean);
  function* comandiDi(lista) {
    for (const v of lista) for (const n of v.tubo) { yield n; for (const l of listeDi(n)) yield* comandiDi(l); }
  }
  const paroleDi = (n, documenti = true) => [...(n.parole || []), ...(n.valori || []), ...(n.assegna || []).map((a) => a.parola),
    ...n.rimandi.filter((r) => documenti || r.documento === undefined).map((r) => r.parola)];
  const listeNelle = (parole) => parole.filter(Boolean).flatMap((p) => p.pezzi).filter((x) => x.tipo === 'sostituzione').map((x) => x.lista);
  // Anche i comandi che scrivono una parola o un documento.
  function* ovunque(lista) {
    for (const n of comandiDi(lista)) { yield n; for (const l of listeNelle(paroleDi(n))) yield* ovunque(l); }
  }
  // Se un pezzo cambia la cartella di chi lo segue: fra parentesi il cambio finisce con loro. Un nome che non si sa leggere può
  // essere un `cd`.
  const spostano = (lista) => lista.some((v) => v.tubo.some((n) => {
    if (n.tipo !== 'semplice') return !n.sotto && listeDi(n).some(spostano);
    if (!n.parole.length) return false;
    const nome = testoDellaParola(n.parole[0]);
    return nome === null || SPOSTAMENTI.has(nome.toLowerCase());
  }));
  // Le variabili che un ciclo o un ramo può assegnare: dopo, il loro valore dipende da cosa è girato.
  function dimentica(liste, st) {
    for (const l of liste) for (const n of comandiDi(l)) { for (const a of n.assegna || []) st.valori.set(a.nome, null); if (n.tipo === 'per') st.valori.set(n.nome, null); }
  }

  // ── parole ────────────────────────────────────────────────────────────────────────────────────────────────
  // I comandi scritti dentro una parola si misurano qui; `ignoto`: la parola porta un valore che si sa solo eseguendo, `letto`:
  // quel valore può venire da un file.
  function scrivi(parola, st) {
    const r = { testo: '', det: UNO, ignoto: false, letto: false };
    // `"$@"` da solo non è nemmeno una parola vuota: chi conta gli argomenti lo sa già, e lo vuole com'è scritto.
    const sola = parola.pezzi.length === 1 && parola.pezzi[0].nome === '@';
    if (sola || parola.pezzi.every((p) => p.tipo === 'testo' || (p.tipo === 'variabile' && p.nome !== '_' && !st.valori.has(p.nome)))) return { ...r, testo: parola.scritta };
    parola.pezzi.forEach((p, i) => {
      if (p.tipo === 'testo') { r.testo += p.citato ? fraApici(p.v) || "''" : p.v; return; }
      if (p.nome === '_') { r.testo += SEGNO_ULTIMO; return; }
      if (p.tipo === 'sostituzione') {
        r.det = peggiore(r.det, misuraLista(p.lista, copia(st, false)));
        if (!valoreNoto(p.lista)) r.letto = true;
      } else if (p.nome && !st.valori.has(p.nome)) {
        const dopo = parola.pezzi[i + 1];
        r.testo += p.citato ? `"$${p.nome}"` : `$${p.nome}${dopo && /^\w/.test(dopo.v || '') ? '""' : ''}`;
        return;
      } else {
        const v = st.valori.get(p.nome);
        if (v) {
          // Fuori dalle virgolette la shell divide il valore in parole. Un nome preso dai file resta il jolly che lo ha dato.
          r.testo += v.jolly ? v.testo : p.citato ? fraApici(v.testo) || "''" : divisa(v.testo);
          return;
        }
        r.letto = true;
      }
      r.ignoto = true;
      r.testo += SEGNAPOSTO;
    });
    return r;
  }
  const COL_JOLLY = /^[\w./:=@%+,*?[\]-]*$/;
  const divisa = (v) => v.split(/[ \t\n]+/).map((x) => (COL_JOLLY.test(x) ? x : fraApici(x))).join(' ');

  // Una sostituzione che stampa solo ciò che si legge nella riga, non testo preso da un file.
  function valoreNoto(lista) {
    return lista.every((v) => v.tubo.every((n, i) => {
      if (n.tipo !== 'semplice' || !n.parole.length || n.rimandi.length) return false;
      if (n.parole.some((p) => p.pezzi.some((x) => x.tipo === 'sostituzione'))) return false;
      const prog = programOf(testoDellaParola(n.parole[0]) || '');
      return FONTI_NOTE.has(prog) && !(i > 0 && CALCOLANO.has(prog));
    }));
  }

  // Il valore di un'assegnazione o di una voce di ciclo: { testo, jolly }, null se si sa solo eseguendo.
  function valoreDi(parola, st) {
    let testo = '';
    let jolly = false;
    const { home } = st.cands[0];
    const casa = home && home.segs ? P.assolutoDi(home, st.cands[0]) : null;
    for (const [i, p] of parola.pezzi.entries()) {
      if (p.tipo === 'sostituzione') return null;
      const v = p.tipo === 'testo' ? p : p.nome === 'HOME' && casa && !st.valori.has('HOME') ? { testo: casa } : st.valori.get(p.nome);
      if (!v) return null;
      if (p.tipo === 'testo' && !p.citato) {
        if (p.v === '~') {
          // La shell mette qui la cartella personale, e il valore la porta con sé anche fra virgolette.
          const dopo = parola.pezzi[i + 1];
          if (i || !casa || (dopo && (dopo.citato || dopo.v !== '/'))) return null;
          testo += casa;
          continue;
        }
        if (/[*?[]/.test(p.v)) jolly = true;
      }
      if (v.jolly) jolly = true;
      testo += p.tipo === 'testo' ? p.v : v.testo;
    }
    if (testo.length > VALORE_MAX || (jolly && !COL_JOLLY.test(testo))) return null;
    return { testo, jolly };
  }

  // Una parola che nessun comando riceve (un documento, un valore assegnato, le voci di un ciclo): valgono i comandi che ha
  // dentro, e le variabili che non sono nate nella riga quanto stamparle.
  function misuraParola(parola, st) {
    let { det } = scrivi(parola, st);
    const nomi = new Set(parola.pezzi.filter((p) => p.tipo === 'variabile' && p.nome !== '_' && !st.valori.has(p.nome)).map((p) => p.nome));
    for (const nome of nomi) det = peggiore(det, P.classifyOneDet(`echo "$${nome}"`, st.cands[0]));
    return det;
  }

  // ── redirezioni ───────────────────────────────────────────────────────────────────────────────────────────
  function misuraRimandi(rimandi, st) {
    let det = UNO;
    for (const { op, parola } of rimandi) {
      if (!parola) continue; // un documento crudo è solo testo
      if (op.startsWith('<<')) { det = peggiore(det, misuraParola(parola, st)); continue; }
      const r = scrivi(parola, st);
      det = peggiore(det, r.det);
      const file = testoDellaParola(parola);
      if ((op === '>&' || op === '<&') && file !== null && /^(?:\d+-?|-)$/.test(file)) continue;
      if (op === '<&') det = peggiore(det, TRE);
      else if (op === '<') {
        // `/dev/tcp/host/porta` non è un file: bash si collega.
        if (/\/dev\/+(?:tcp|udp)\//.test(file === null ? r.testo : file)) det = peggiore(det, tre(MOTIVI.rete));
        else if (r.ignoto || usaUltimo(r.testo)) det = peggiore(det, due(MOTIVI.ignoto));
        else for (const c of st.cands) det = peggiore(det, P.classifyOneDet(`cat ${r.testo.replace(/^-/, './-')}`, c));
      } else if (file === null || !P.eDispositivo(file, st.cands[0])) det = peggiore(det, tre(MOTIVI.scriveFile));
    }
    return det;
  }

  // ── comandi semplici ──────────────────────────────────────────────────────────────────────────────────────
  // Il comando come lo riceve chi lo classifica, e ciò che valgono già le sue parole: { raw, det, ignoto, letto, strano, finto }.
  function prepara(n, st) {
    const r = { raw: '', det: UNO, ignoto: false, letto: false, strano: false, finto: false };
    const scritte = [];
    n.parole.forEach((p, i) => {
      const x = scrivi(p, st);
      r.det = peggiore(r.det, x.det);
      let testo = x.testo;
      if (x.ignoto && siConfronta(n, i, programOf(scritte[0] || ''))) { scritte.push('x'); return; }
      r.ignoto = r.ignoto || x.ignoto;
      r.letto = r.letto || x.letto;
      if (i === 0) {
        // Il programma è la parola intera, come la legge la shell: `ls" /../x"` lancia `x`, non `ls`.
        const nome = testoDellaParola(p);
        if (x.ignoto || (nome !== null && !/^[\w./+~@:,=[\]!?*{}$%#-]+$/.test(nome))) r.strano = true;
        else if (nome !== null && sicura(nome)) testo = nome;
      } else if (/^[*?[-]/.test(testo) && restaUnFile(n, i, programOf(scritte[0]))) testo = `./${testo}`;
      if (testo || p.pezzi.some((y) => y.citato)) scritte.push(testo);
    });
    r.raw = scritte.join(' ');
    if (r.raw.length > RIGA_MAX) throw new NonSiLegge(MOTIVI.forma);
    r.det = peggiore(r.det, misuraRimandi(n.rimandi, st));
    const interna = rigaInterna(n, st);
    if (interna) for (const c of st.cands) if (c.note) c.note.interne.push({ ...interna, cwd: c.cwd ? P.assolutoDi(c.cwd, c) : '' });
    const prog = programOf(dequote(r.raw));
    if (puoDiventareOpzione(prog, scritte.slice(1).map(inChiaro), st.cands)) r.det = peggiore(r.det, due(MOTIVI.ignoto));
    if (r.strano) {
      r.det = peggiore(r.det, r.raw.startsWith(SEGNAPOSTO) ? tre(MOTIVI.dentro) : { ...tre(MOTIVI.programma), pezzo: inChiaro(r.raw) });
    } else if (r.ignoto && !gruppoComeArgomento(prog)) {
      r.det = peggiore(r.det, TRE);
      // Il livello è già il massimo: il costo si misura con un nome qualunque al posto di ciò che non si sa.
      r.raw = r.raw.split(SEGNAPOSTO).join('x');
      r.finto = true;
    }
    return r;
  }

  // In `[ -d "$f" ]` il nome preso dai file è una parola sola: può valere `-v`, che calcola l'indice del nome dopo, ma lì un
  // indice non c'è. In `[[ … ]]` nessun valore diventa un'opzione.
  function restaUnFile(n, i, prog) {
    const p = n.parole[i];
    if (!p.pezzi.some((x) => x.tipo === 'variabile')) return false;
    if (n.tipo === 'prova') return true;
    const dopo = n.parole[i + 1];
    return (prog === 'test' || prog === '[') && p.pezzi.every((x) => x.citato) && (!dopo || /^[\w=!~\]-]+$/.test(testoDellaParola(dopo) ?? ''));
  }

  // In `[ -n "$(ls)" ]` e `[ "$n" -gt 3 ]` un valore fra virgolette è una parola sola, e quelle accanto dicono già che si
  // confronta: qualunque cosa valga, resta un testo. Dopo un'altra opzione no (`-v "$x"` ne calcola l'indice).
  const COL_TESTO = new Set(['-n', '-z']);
  const DUE_TESTI = new Set(['=', '==', '!=', '=~', '-eq', '-ne', '-lt', '-le', '-gt', '-ge']);
  const PRIMA_DI_UN_TESTO = new Set(['!', '-a', '-o', '(']);
  function siConfronta(n, i, prog) {
    if (i === 0 || (prog !== 'test' && prog !== '[') || !n.parole[i].pezzi.every((x) => x.citato)) return false;
    const [prima, dopo] = [n.parole[i - 1], n.parole[i + 1]].map((p) => (p ? testoDellaParola(p) : null));
    return COL_TESTO.has(prima) || DUE_TESTI.has(prima) || (DUE_TESTI.has(dopo) && (i === 1 || PRIMA_DI_UN_TESTO.has(prima)));
  }

  // La riga che questo comando dà a un'altra shell o a `eval`, anche dall'ingresso (`sh <<E`), null se non ce n'è una che si legge.
  function rigaInterna({ parole, rimandi }, st) {
    const t = parole.map((p) => { const v = valoreDi(p, st); return v && v.testo; });
    const s = P.shellLanciata(t);
    if (!s) return null;
    const shell = s.shell || st.cands[0].shell;
    const daQui = t.slice(s.da);
    let comando = null;
    if (s.da < 0) {
      const r = rimandi.filter((x) => x.op.startsWith('<')).pop();
      comando = r && r.op.startsWith('<<') ? (r.parola && valoreDi(r.parola, st)?.testo) ?? r.documento ?? null : null;
    } else if (s.resto && daQui.length > 1) comando = daQui.every((x) => x !== null) ? daQui.join(' ') : null;
    else {
      // Un testo fra virgolette con dentro valori che non si sanno si misura com'è scritto.
      const cruda = /^(["'])([\s\S]*)\1$/.exec(parole[s.da].scritta);
      comando = daQui[0] ?? (cruda && !cruda[2].includes(SEGNAPOSTO) ? cruda[2] : null);
    }
    return comando === null ? null : { comando, shell };
  }

  // Un jolly in testa a una parola può diventare un file che si chiama come un'opzione (`git log *` con un file
  // `--output=x`): chiede, se la sonda del main non dice che nella cartella un nome così non c'è. Vale per i programmi che
  // con un'opzione scrivono o lanciano, e per quelli che con un'opzione stampano un file, salvo quando l'estensione scritta
  // dice già quale file. du e wc ne leggono solo uno della cartella stessa: senza la sonda partono.
  const conTrattino = (c) => { try { return !c.cwd || !!c.conTrattino(P.assolutoDi(c.cwd, c)); } catch (_) { return true; } };
  function puoDiventareOpzione(prog, scritte, cands) {
    const [c] = cands;
    const modifica = prog === 'git' || !!LEVEL1_MUTATES[prog] || !!LEVEL1_ESEGUE[prog];
    if (!modifica && !P.daElenco(prog, [], c)) return false;
    const conSonda = typeof c.conTrattino === 'function';
    if (prog !== 'uniq' && (conSonda ? scritte.some((t) => /[*?[]/.test(t)) && !cands.some(conTrattino) : prog === 'du' || prog === 'wc')) return false;
    const fine = prog === 'find' ? -1 : scritte.indexOf('--');
    return scritte.some((parola, i) => {
      // Il secondo file di uniq è quello in cui scrive: un jolly qualunque può valerne due.
      const nudo = parola.replace(/\\([\s\S])|'([^']*)'|"((?:[^"\\]|\\.)*)"/g, (_, a, b, d) => (a ?? b ?? d).replace(/[*?[{]/g, 'x'))
        // Una variabile può essere vuota, e lasciare il jolly in testa.
        .replace(/\$[A-Za-z_]\w*/g, '');
      if (!/[*?[]/.test(nudo)) return false;
      if (prog === 'uniq') return true;
      if (fine >= 0 && i > fine) return false;
      return (nudo.includes('{') ? graffe([nudo]) || ['*'] : [nudo]).some((t) => {
        const primo = /^\[[^\]]+\]/.exec(t);
        if (!/^(?:-.*)?[*?[]/.test(t) || (primo && !P.puoEssere(primo[0], '-'))) return false;
        if (prog === 'find') return [...OPZIONI_DI_FIND.keys()].some((o) => P.puoEssere(t, o));
        return modifica || !/\.\w+$/.test(t);
      });
    });
  }

  const usaUltimo = (raw) => raw.includes(SEGNO_ULTIMO);
  const alPosto = (raw, v) => raw.split(SEGNO_ULTIMO).join(v);
  const inChiaro = (raw) => alPosto(raw, '"$_"');

  // In sh e bash `$_` vale l'ultimo argomento del comando prima, che sceglie chi scrive la riga (#1994): dopo questo comando
  // può valere queste parole. null se si sa solo eseguendo.
  function ultimiArgomenti(raw, c) {
    const out = [];
    for (const vuote of [false, true]) {
      const args = argomenti(raw, { ...c, vuote });
      const ultimo = args[args.length - 1];
      if (!ultimo || ultimo.variabile || ultimo.ignoto) return null;
      const parole = graffe(args.map((a) => a.testo));
      if (!parole || !parole.length) return null;
      out.push(parole[parole.length - 1]);
      // bash toglie le parole vuote nate da graffe o da "$@" (`echo --output=x {,}` lascia `--output=x` in `$_`).
      const piene = parole.filter(Boolean);
      if (piene.length) out.push(piene[piene.length - 1]);
    }
    // `$_` tiene il percorso già aperto: la tilde vale la cartella personale, anche se poi sta fra virgolette.
    for (const v of [...out]) {
      if (!v.startsWith('~')) continue;
      if (!/^~(?:\/|$)/.test(v) || !c.home || !c.home.segs) return null;
      out.push(P.assolutoDi(c.home, c) + v.slice(1));
    }
    return out.some((v) => v.includes(SEGNO_GRUPPO) || v.length > VALORE_MAX) ? null : out;
  }

  // Le forme del comando con `$_` al suo valore, una per valore possibile; null se non si sa.
  function conUltimo(raw, st) {
    if (!usaUltimo(raw)) return [raw];
    if (!st.ultimi || st.ultimi.size > ULTIMI_MAX || (st.conti.ultimi += st.ultimi.size) > MISURE_MAX) return null;
    // Fuori dalle virgolette la shell divide il valore in parole e apre i suoi jolly: si misurano tutte e due le letture.
    const forme = [...st.ultimi].flatMap((v) => [...new Set([fraApici(v), divisa(v)])].map((x) => alPosto(raw, x)));
    return forme.some((f) => f.length > raw.length + VALORE_MAX) ? null : forme;
  }

  function misuraSemplice(n, st, soloE) {
    const r = prepara(n, st);
    let { det } = r;
    for (const a of n.assegna) {
      det = peggiore(det, misuraParola(a.parola, st));
      const lingua = DI_LINGUA.test(a.nome) && !a.aggiunge && VALORE_DI_LINGUA.test(testoDellaParola(a.parola) ?? ' ');
      if (n.parole.length ? !lingua : !lingua && !diChiScrive(a.nome, st.cands[0])) det = peggiore(det, tre(MOTIVI.ambiente));
      if (!n.parole.length) st.valori.set(a.nome, a.aggiunge || st.incerto ? null : valoreDi(a.parola, st));
    }
    if (!r.raw) { st.ultimi = null; return det; }
    // Con delle variabili davanti si misura anche la riga com'è scritta: chi guarda il costo le cerca lì.
    const davanti = det.level === 3 && n.assegna.length ? n.assegna.map((a) => `${a.nome}=${a.parola.scritta} `).join('') : '';
    const prog = programOf(dequote(r.raw));
    const forme = conUltimo(r.raw, st);
    const conLetti = (c) => (r.letto ? { ...c, valoriIgnoti: true } : c);
    if (!forme) {
      for (const c of st.cands) det = peggiore(det, nonSiSa([inChiaro(r.raw)], conLetti(c)));
      st.ultimi = null;
    }
    const ultimi = new Set();
    let noti = !!forme && !r.finto;
    for (const f of forme || []) {
      for (const c of st.cands) {
        det = peggiore(det, P.classifyOneDet(f, conLetti(c)));
        if (davanti) det = peggiore(det, P.classifyOneDet(davanti + f, conLetti(c)));
      }
      const u = noti ? ultimiArgomenti(f, st.cands[0]) : null;
      if (u) for (const v of u) ultimi.add(v); else noti = false;
    }
    st.ultimi = noti && ultimi.size <= ULTIMI_MAX ? ultimi : null;
    // dash non imposta `$_`: lì di solito è vuoto, e la parola dopo può diventare il programma.
    const vuote = usaUltimo(r.raw) && forseDash(st.cands[0]) ? ["''", ''].map((v) => alPosto(r.raw, v)).filter((f) => f.trim()) : [];
    for (const f of vuote) {
      for (const c of st.cands) {
        // Una catena le ripete uguali: la riga vale già il loro peggio.
        const chiave = `${chiaveCwd(c)}\n${!!c.stampaLibera}${r.letto}\n${f}`;
        if (st.conti.vuote.has(chiave)) continue;
        st.conti.vuote.add(chiave);
        det = peggiore(det, P.classifyOneDet(f, conLetti(c)));
      }
    }
    if (SPOSTAMENTI.has(prog)) {
      const dopo = [...(forme || [r.raw]), ...vuote].flatMap((f) => dopoIlCd(f, st.cands, soloE));
      if (dopo.length > CARTELLE_MAX) unisciCartelle(st, dopo); else st.cands = dopo;
    }
    return det;
  }

  // ── tubi, liste e strutture ───────────────────────────────────────────────────────────────────────────────
  function misuraTubo(tubo, st, soloE) {
    if (st.nelCiclo && (st.conti.giri += tubo.length * st.cands.length) > GIRI_MAX) throw new NonSiLegge(MOTIVI.forma);
    if (tubo.length === 1) return misuraComando(tubo[0], st, soloE);
    let det = UNO;
    if (tubo.every((n) => n.tipo === 'semplice' && !n.assegna.length && n.parole.length)) {
      const pezzi = tubo.map((n) => prepara(n, copia(st)));
      for (const p of pezzi) det = peggiore(det, p.det);
      // Il valore di un gruppo verso chi riceve dal tubo può essere un'opzione qualunque.
      if (pezzi.some((p, i) => p.ignoto && i > 0)) det = peggiore(det, TRE);
      const righe = pezzi.map((p) => inChiaro(p.raw));
      const misura = pezzi.some((p) => usaUltimo(p.raw)) ? nonSiSa : classificaTubo;
      for (const c of st.cands) det = peggiore(det, misura(righe, pezzi.some((p) => p.letto) ? { ...c, valoriIgnoti: true } : c));
    } else for (const n of tubo) det = peggiore(det, misuraComando(n, { ...copia(st, n === tubo[tubo.length - 1]), ultimi: null }, false));
    // Quale pezzo di un tubo giri nella shell stessa dipende dalla shell: `$_` e un suo `cd` dopo non si sanno.
    st.ultimi = null;
    if (spostano([{ tubo }])) nonSiSaDove(st);
    return det;
  }

  function misuraLista(lista, st) {
    let det = UNO;
    // Una riga di soli `&&` si ferma al primo `cd` che fallisce.
    const soloE = lista.every((v, i) => !v.sfondo && (!i || v.op === '&&'));
    let sfondo = null;
    for (const v of lista) {
      if (v.sfondo && v.op === ';') sfondo = copia(st);
      const dove = v.sfondo ? sfondo : st;
      const prima = dove.ultimi;
      if (v.op !== ';') dove.incerto += 1;
      det = peggiore(det, misuraTubo(v.tubo, dove, soloE));
      if (v.op !== ';') {
        dove.incerto -= 1;
        // Dopo `&&` e `||` può non partire: `$_` allora è ancora quello di prima.
        dove.ultimi = prima && dove.ultimi && new Set([...prima, ...dove.ultimi]);
      }
      if (v.sfondo) st.ultimi = null;
    }
    return det;
  }

  // Un pezzo che può partire o no, più volte o nessuna: `gira` lo misura su una copia, e dopo valgono tutte le uscite.
  function strade(st, gira) {
    let det = UNO;
    const uscite = [];
    st.ultimi = null;
    st.incerto += 1;
    gira((lista) => { det = peggiore(det, misuraLista(lista, st)); unisciCartelle(st); }, (lista) => {
      const s = copia(st);
      det = peggiore(det, misuraLista(lista, s));
      uscite.push(s.cands);
    });
    st.incerto -= 1;
    st.ultimi = null;
    unisciCartelle(st, ...uscite);
    return det;
  }

  // Una redirezione che può non riuscire (il file non c'è): allora la shell salta il pezzo intero.
  function puoSaltare({ op, parola, documento }) {
    if (!parola || documento !== undefined || op.startsWith('<<')) return false;
    const file = testoDellaParola(parola);
    return file === null || !(op === '>&' || op === '<&' ? /^(?:[012]|-)$/ : /^\/dev\/null$/).test(file);
  }
  function misuraComando(n, st, soloE) {
    if (!n.rimandi.some(puoSaltare)) return misuraPezzo(n, st, soloE);
    const prima = st.cands;
    const det = misuraPezzo(n, st, soloE);
    // Dopo, ciò che il pezzo ha assegnato o spostato può essere ancora com'era.
    if (!n.sotto) dimentica([[{ tubo: [n] }]], st);
    unisciCartelle(st, prima);
    st.ultimi = null;
    return det;
  }

  function misuraPezzo(n, st, soloE) {
    if (n.tipo === 'semplice') return misuraSemplice(n, st, soloE);
    let det = misuraRimandi(n.rimandi, st);
    const interne = listeDi(n);
    if (n.tipo === 'gruppo') {
      const dove = n.sotto ? copia(st) : st;
      det = peggiore(det, misuraLista(n.lista, dove));
      if (n.sotto) st.ultimi = null; else unisciCartelle(st);
      return det;
    }
    if (n.tipo === 'prova') return peggiore(det, misuraProva(n, st));
    dimentica(interne, st);
    // Un `cd` dentro un ciclo sposta anche il giro dopo.
    if ((n.tipo === 'per' || n.tipo === 'finche') && interne.some(spostano)) nonSiSaDove(st);
    if (n.tipo === 'se') {
      return peggiore(det, strade(st, (sempre, forse) => {
        for (const r of n.rami) { sempre(r.prima); forse(r.corpo); }
        if (n.altro) forse(n.altro);
      }));
    }
    if (n.tipo === 'finche') return peggiore(det, strade(st, (sempre, forse) => { sempre(n.prima); forse(n.corpo); }));
    for (const p of n.parole || n.valori || []) det = peggiore(det, misuraParola(p, st));
    if (n.tipo === 'caso') return peggiore(det, strade(st, (_, forse) => n.rami.forEach(forse)));
    if (!diChiScrive(n.nome, st.cands[0])) det = peggiore(det, tre(MOTIVI.ambiente));
    const valori = vociDi(n.valori, st);
    st.nelCiclo += 1;
    det = peggiore(det, strade(st, (_, forse) => {
      for (const v of valori) { st.valori.set(n.nome, v); forse(n.corpo); }
    }));
    st.nelCiclo -= 1;
    st.valori.set(n.nome, null);
    return det;
  }

  // I valori della variabile di un `for`, null al posto di quelli che si sanno solo eseguendo.
  function vociDi(parole, st) {
    if (!parole) return [null];
    const out = parole.flatMap((p) => {
      const aperte = p.pezzi.some((x) => x.tipo === 'testo' && !x.citato && x.v === '{');
      const t = aperte ? testoDellaParola(p) : null;
      if (aperte) return t === null ? [null] : (graffe([t]) || [null]).map((v) => (v === null || /[*?[~]/.test(v) ? null : { testo: v, jolly: false }));
      // Una variabile senza virgolette può valere più parole.
      return [p.pezzi.some((x) => x.tipo === 'variabile' && !x.citato) ? null : valoreDi(p, st)];
    });
    return out.length ? out : [null];
  }

  // `[[ … ]]` calcola i termini dei confronti fra numeri: un nome lì dentro può eseguire comandi (#3782).
  const CONFRONTI = new Set(['-eq', '-ne', '-lt', '-le', '-gt', '-ge']);
  function calcola(parole) {
    const testi = parole.map(testoDellaParola);
    return testi.some((t, i) => CONFRONTI.has(t) && ![testi[i - 1], testi[i + 1]].every((x) => /^-?\d+$/.test(x ?? '')));
  }
  const TEST = { scritta: 'test', pezzi: [{ tipo: 'testo', v: 'test', citato: false }] };
  function misuraProva(n, st) {
    const r = prepara({ tipo: 'prova', parole: [TEST, ...n.parole], rimandi: [] }, st);
    let det = calcola(n.parole) ? peggiore(r.det, tre(MOTIVI.calcolo)) : r.det;
    for (const c of st.cands) det = peggiore(det, P.classifyOneDet(alPosto(r.raw, '$'), r.letto ? { ...c, valoriIgnoti: true } : c));
    st.ultimi = null;
    return det;
  }

  // ── la riga intera ────────────────────────────────────────────────────────────────────────────────────────
  // Dove /bin/sh può essere dash le stesse lettere possono dire altro: vale la lettura peggiore.
  const DASH_LEGGE_ALTRO = new RegExp(String.raw`${P.APICE_CHE_DASH_CHIUDE.source}|&>|>&(?![\d-])|\[\[|<\(|<<<|\|&`);
  function letture(cmd, c) {
    return forseDash(c) && DASH_LEGGE_ALTRO.test(cmd) ? [c, { ...c, senzaAnsi: true }] : [c];
  }

  function misuraPosix(cmd, c) {
    const tutte = letture(cmd, c);
    let mute = 0;
    return tutte.map((cc) => {
      try {
        return misuraLista(leggiPosix(cmd, { dash: !!cc.senzaAnsi }), statoDa(cc));
      } catch (e) {
        if (!(e instanceof NonSiLegge)) throw e;
        // La shell che rifiuta la riga non lancia niente: decide l'altra lettura, se c'è.
        if (e.nonParte && (mute += 1) < tutte.length) return UNO;
        // Non si sa leggere: chiede. I pezzi che si riconoscono si misurano lo stesso, per il costo.
        return P.costoDeiPezzi(mascheraSeparatori(cmd, 'posix').split(/&&|\|\||[;&|\r\n]/).map(rimettiSeparatori), cc, tre(e.motivo));
      }
    }).reduce(peggiore);
  }

  // La riga come sequenza di tubi, per chi ne legge l'uscita: [[comando, …], …], null se ha altro che comandi e `if`.
  function tubiPosix(cmd, c) {
    if (letture(cmd, c).length > 1) return null;
    const out = [];
    const semplice = (n) => n.tipo === 'semplice' && n.parole.length && !n.assegna.length
      && n.rimandi.every((r) => r.op.startsWith('>') && r.parola && /^(?:\d+|\/dev\/null)$/.test(testoDellaParola(r.parola) || '') && (r.op === '>&') === /^\d+$/.test(testoDellaParola(r.parola)))
      && n.parole.every((p) => p.pezzi.every((x) => x.tipo !== 'sostituzione'));
    const scorri = (lista) => lista.every((v) => {
      if (v.tubo.length === 1 && v.tubo[0].tipo === 'se' && !v.tubo[0].rimandi.length) {
        return !spostano([v]) && listeDi(v.tubo[0]).every(scorri);
      }
      if (v.sfondo || !v.tubo.every(semplice)) return false;
      out.push(v.tubo.map((n) => inChiaro(prepara(n, statoDa(c)).raw)));
      return true;
    });
    try { return scorri(leggiPosix(cmd, { dash: !!c.senzaAnsi })) ? out : null; } catch (e) { if (e instanceof NonSiLegge) return null; throw e; }
  }

  // L'albero della riga in ogni sua lettura, coi posti dei suoi commenti; null al posto di una che non si legge.
  const alberi = (cmd, c) => letture(cmd, c).map((cc) => alberoDi(cmd, cc));
  function alberoDi(cmd, cc) {
    const commenti = [];
    try { return Object.assign(leggiPosix(cmd, { dash: !!cc.senzaAnsi, commenti }), { commenti }); } catch (e) { if (e instanceof NonSiLegge) return null; throw e; }
  }

  // La riga senza i commenti; com'è scritta se non si legge, o se le sue letture li mettono in posti diversi.
  function senzaCommentiPosix(cmd, c) {
    if (!cmd.includes('#')) return cmd;
    const lette = alberi(cmd, c);
    if (lette.some((l) => !l || String(l.commenti) !== String(lette[0].commenti))) return cmd;
    return lette[0].commenti.reduceRight((t, [da, a]) => t.slice(0, da) + t.slice(a), cmd);
  }

  // Una voce per lettura della riga, null dove non si legge: i comandi, sostituzioni comprese, per chi guarda cosa lanciano.
  // `comandi`, ognuno con le sue `parole` (null dove si sa solo eseguendo), `dati`, tutto il testo che può ricevere, e `davanti`, i
  // valori delle sue variabili; `documenti`, i testi dati in ingresso.
  const comandiScritti = (cmd, c) => alberi(cmd, c).map((lista) => lista && scritti(lista));
  function scritti(albero) {
    const comandi = [];
    const documenti = [];
    const valori = [];
    // Il testo che si legge in una parola, con quello dei comandi che la scrivono.
    const intera = (p) => p.pezzi.map((x) => {
      if (x.tipo !== 'sostituzione') return x.v || '';
      return ` ${[...comandiDi(x.lista)].flatMap((n) => [...(n.parole || []), ...(n.valori || [])].map(intera)).join(' ')} `;
    }).join('');
    for (const n of ovunque(albero)) {
      const date = (n.assegna || []).filter((a) => !DI_LINGUA.test(a.nome)).map((a) => intera(a.parola));
      const parole = n.tipo === 'semplice' ? n.parole : n.tipo === 'prova' ? [TEST, ...n.parole] : [];
      if (parole.length) {
        const variabile = parole.some((p) => p.pezzi.some((x) => x.tipo !== 'testo'));
        comandi.push({ parole: parole.map(testoDellaParola), dati: parole.map(intera), davanti: date, variabile });
      } else valori.push(...date, ...(n.valori || []).map(intera));
      for (const r of n.rimandi) documenti.push(r.documento ?? intera(r.parola));
    }
    // Una variabile può portare il valore che la riga le ha dato.
    for (const x of comandi) if (x.variabile) x.dati.push(...valori);
    return { comandi, documenti };
  }

  // La riga coi soli comandi, uno per riga coi suoi tubi, senza commenti, parole della shell e variabili di lingua: cicli e
  // condizioni valgono ciò che contengono. Una voce per lettura: `cicli`, i valori scritti di ogni variabile di `for`; `aTratti`,
  // se qualcosa può partire o no. null se una parte si sa solo eseguendo. Un ciclo che cambia cartella si ripete giro per giro: il
  // `cd` di un giro vale in quello dopo, e uno che non si sa quanto duri risale al più tutta la cartella di partenza.
  function righePiatte(cmd, c) {
    const giri = ((c.cwd && c.cwd.segs) || []).length + 8;
    const tutte = alberi(senzaCommentiPosix(cmd, c), c).map((lista) => lista && piatta(lista, giri));
    return tutte.every((p) => p && p.nota) ? tutte : null;
  }
  const nomina = (n, elenchi) => { const nome = programOf(testoDellaParola(n.parole[0]) || ''); return elenchi.some((e) => e.has(nome)); };
  // Di un documento in ingresso stampano il testo, o non lo guardano.
  const soloTesto = (n) => n.tipo !== 'semplice' || !n.parole.length || nomina(n, [P.LETTORI, P.STAMPANO, P.SOLO_NOMI]);
  // Le voci di un `for` com'è scritto, con le graffe aperte; null se sono troppe.
  function vociScritte(n) {
    const out = (n.valori || []).map((p) => {
      const t = p.pezzi.map((x) => (x.tipo === 'variabile' ? `$${x.nome}` : x.v)).join('');
      return p.pezzi.some((x) => x.tipo === 'testo' && !x.citato && x.v === '{') ? graffe([t]) : [t];
    });
    return out.includes(null) ? null : out.flat();
  }
  const INTERROMPONO = new Set(['break', 'continue', 'exit', 'return']);
  const RIGHE_MAX = 4096;
  // `giri`: quante volte ripetere un ciclo che cambia cartella senza dire quante volte gira; 0, ogni ciclo una volta sola.
  function piatta(albero, giri = 0) {
    const righe = [];
    const tutti = [];
    const cicli = new Map();
    let aTratti = false;
    let nota = true;
    const scritta = (p) => { if (listeNelle([p]).length) nota = false; return p.scritta; };
    const testoDi = (n) => {
      if (n.tipo === 'prova') return `[ ${n.parole.map(scritta).join(' ')} ]`;
      if (n.tipo === 'caso') n.parole.forEach(scritta);
      if (n.tipo !== 'semplice') return null;
      return n.comando && !n.rimandi.length && n.assegna.every((a) => DI_LINGUA.test(a.nome) && !listeNelle([a.parola]).length) ? n.comando : n.testo;
    };
    // Le righe di un ciclo, dal posto `da` in poi, una volta per giro, ognuna col suo valore.
    const ripeti = (n, da) => {
      const corpo = righe.splice(da);
      const voci = n.tipo === 'per' ? vociScritte(n) : [];
      if (!voci || (voci.length || giri) * corpo.length > RIGHE_MAX) { nota = false; righe.push(...corpo); return; }
      const nome = new RegExp(String.raw`\$(?:\{${n.nome}\}|${n.nome}(?!\w))`, 'g');
      for (let k = 0; k < (voci.length || giri); k += 1) {
        const suo = `${n.nome}__${cicli.size}`;
        if (voci.length) cicli.set(suo, [voci[k]]);
        for (const r of corpo) righe.push(voci.length ? r.replace(nome, () => `$${suo}`) : r);
      }
    };
    const scendi = (lista, prima, dopo) => {
      // Un `cd` dopo `&&` o `||` può non partire, e chi viene dopo la catena parte lo stesso.
      if (lista.some((v, i) => i && v.op !== ';' && spostano([v]) && lista.slice(i + 1).some((w) => w.op !== '&&'))) aTratti = true;
      for (const { tubo } of lista) {
        tutti.push(...tubo);
        const testi = tubo.map(testoDi);
        const vicini = (da, a) => testi.slice(da, a).filter((t) => t !== null);
        tubo.forEach((n, i) => {
          // I comandi scritti in un documento girano prima di chi lo riceve, che li legge come da un tubo.
          for (const l of listeNelle(n.rimandi.filter((r) => r.documento !== undefined).map((r) => r.parola))) {
            aTratti = true;
            const riceve = [...comandiDi([{ tubo: [n] }])].every(soloTesto) ? [] : [testi[i] ?? 'sh'];
            intera(l, [...riceve, ...vicini(i + 1), ...dopo]);
          }
        });
        if (testi.every((t) => t !== null)) { righe.push([...prima, ...testi, ...dopo].join(' | ')); continue; }
        // Ciò che sta nel blocco riceve e passa il tubo del blocco intero, e finisce nel suo file.
        tubo.forEach((n, i) => {
          const file = n.rimandi.filter((r) => r.op.startsWith('>')).map((r) => `cat ${r.op} ${r.parola.scritta}`);
          const gira = giri > 0 && (n.tipo === 'per' || n.tipo === 'finche') && listeDi(n).some(spostano);
          // Di un `for` con le sue voci scritte si sa che ogni giro parte, se niente lo interrompe.
          const certo = gira && tubo.length === 1 && n.valori && n.valori.length && !n.rimandi.length
            && ![...comandiDi(n.corpo)].some((x) => x.parole && x.parole.length && nomina(x, [INTERROMPONO]));
          if (!certo && testi[i] === null) aTratti = true;
          const da = righe.length;
          for (const l of listeDi(n)) scendi(l, [...prima, ...vicini(0, i)], [...file, ...vicini(i + 1), ...dopo]);
          if (gira) ripeti(n, da);
        });
      }
    };
    // Con un programma che può eseguire il testo di un documento, anche quel testo è una riga.
    const intera = (lista, dopo) => {
      scendi(lista, [], dopo);
      const qui = [...comandiDi(lista)];
      if (!qui.every(soloTesto)) righe.push(...qui.flatMap((n) => n.rimandi).map((r) => r.documento).filter(Boolean));
    };
    intera(albero, []);
    for (const n of tutti) {
      for (const r of n.rimandi) {
        if (n.tipo !== 'semplice' && r.parola && r.documento === undefined) righe.push(`cat ${r.op} ${scritta(r.parola)}`);
      }
      if (n.tipo !== 'per') continue;
      (n.valori || []).forEach(scritta);
      const voci = vociScritte(n);
      if (!voci) nota = false; else cicli.set(n.nome, [...(cicli.get(n.nome) || []), ...voci]);
    }
    // Il valore di un ciclo passato a un'altra variabile non si segue, e nemmeno attaccato a una che non si sa (`$x$f`).
    const daUnCiclo = (p) => p.pezzi.some((x) => x.tipo === 'variabile' && cicli.has(x.nome));
    const conAltre = (p) => daUnCiclo(p) && p.pezzi.some((x) => x.tipo === 'variabile' && !cicli.has(x.nome));
    if (tutti.some((n) => (n.tipo === 'per' ? [] : n.parole || []).some(conAltre))) nota = false;
    if (tutti.some((n) => [...(n.assegna || []).map((a) => a.parola), ...(n.tipo === 'per' ? n.valori || [] : [])].some(daUnCiclo))) nota = false;
    return { riga: righe.join('\n'), cicli, aTratti, nota, tutti };
  }

  // Ogni comando della riga, anche dentro una sostituzione, uno per riga coi suoi tubi: per chi cerca nel testo un programma
  // con ciò che riceve. La riga com'è scritta dove non si legge.
  function righeDeiComandi(cmd, c) {
    const conInterne = (albero) => {
      const { riga, tutti } = piatta(albero);
      return [riga, ...tutti.flatMap((n) => listeNelle(paroleDi(n, false))).map(conInterne)].join('\n');
    };
    return [...new Set(alberi(cmd, c).map((lista) => (lista ? conInterne(lista) : cmd)))].join('\n');
  }

  // Le sole redirezioni che scrivono, per chi cerca `>` nel testo. Com'è scritta se un programma può eseguire il testo che
  // riceve (`sh -c "… > f"`, `find -exec`), o se non si legge.
  const LANCIANO_TESTO = new Set(Object.keys(LEVEL1_ESEGUE));
  // Per questi comandi di git il testo in ingresso è un messaggio o una modifica; una variabile davanti può dargli un altro editor.
  const GIT = new Set(['git']);
  const GIT_COL_TESTO = new Set(['commit', 'tag', 'notes', 'merge', 'apply', 'am', 'add', 'status', 'log', 'diff', 'show']);
  const gitColTesto = (n) => nomina(n, [GIT]) && !n.assegna.length && !!n.parole[1] && GIT_COL_TESTO.has(testoDellaParola(n.parole[1]));
  const esegueTesto = (n) => n.tipo === 'semplice' && !!n.parole.length && !gitColTesto(n)
    && (nomina(n, [LANCIANO_TESTO]) || !(soloTesto(n) || nomina(n, [P.LEVEL1, P.LEVEL2])));
  function scrittureDi(cmd, c) {
    // La riga data a un'altra shell si misura da sé, nella sua cartella.
    const nonEsegue = (n) => !esegueTesto(n) || rigaInterna(n, statoDa(c));
    return [...new Set(alberi(cmd, c).map((lista) => {
      const tutti = lista && [...ovunque(lista)];
      if (!tutti || !tutti.every(nonEsegue)) return cmd;
      return tutti.flatMap((n) => n.rimandi).filter((r) => /^&?>/.test(r.op)).map((r) => `${r.op} ${r.parola.scritta}`).join('\n');
    }))].join('\n');
  }
  // La riga senza i documenti che nessun comando esegue, per chi cerca un percorso fra le sue parole; com'è scritta negli altri casi.
  function senzaTesti(cmd, c) {
    return [...new Set(alberi(cmd, c).map((lista) => {
      const tutti = lista && [...ovunque(lista)];
      if (!tutti || tutti.some(esegueTesto) || !tutti.some((n) => n.rimandi.some((r) => r.documento))) return cmd;
      return tutti.flatMap((n) => paroleDi(n, false)).map((p) => p.scritta).join('\n');
    }))].join('\n');
  }

  // I comandi di ogni lettura della riga, per chi cerca dove vanno in rete (cmdPezzi.js): { c, pezzi }, coi campi che dice lì.
  // `codice`: la riga è il testo dato a un linguaggio.
  function pezziPosix(cmd, c, codice) {
    return alberi(cmd, c).map((albero, k) => {
      const qui = letture(cmd, c)[k];
      const pezzi = [];
      const visti = new Set();
      const metti = (testo, tubo = false) => { if (testo.trim()) pezzi.push({ testo: testo.split(SEGNAPOSTO).join('$_SOTTO'), aperta: false, tubo }); };
      const scritte = (parole) => parole.filter(Boolean).map((p) => p.scritta).join(' ');
      const scendi = (lista, dalTubo) => {
        for (const { tubo } of lista) {
          tubo.forEach((n, i) => {
            for (const l of listeNelle(paroleDi(n))) scendi(l, false);
            const testi = n.rimandi.filter((r) => r.op === '<<<').map((r) => r.parola);
            if (testi.length) metti(`echo ${scritte(testi)}`);
            const riceve = dalTubo || i > 0 || testi.length > 0;
            if (n.tipo === 'semplice') metti([...n.assegna.map((a) => `${a.nome}=${a.parola.scritta}`), scritte(n.parole)].join(' '), riceve);
            else if (n.tipo === 'prova') metti(`[ ${scritte(n.parole)} ]`);
            else metti(n.parole || n.valori ? `echo ${scritte(n.parole || n.valori)}` : '');
            for (const l of listeDi(n)) scendi(l, riceve);
          });
        }
      };
      // Il testo di un documento è un programma solo se un comando della riga lo può eseguire.
      const riga = (testo, lista, eseguita, prof) => {
        if (!lista || prof > 20) {
          if (eseguita ? eseguita.every((n) => P.LINGUAGGI.test(programOf(testoDellaParola(n.parole[0]) || ''))) : codice) pezzi.push(...testo.split('\n').filter((t) => t.trim()).map((t) => ({ testo: t, codice: true }))); else pezzi.push({ testo, dubbio: true });
          return;
        }
        scendi(lista, false);
        const tutti = [...ovunque(lista)];
        const eseguono = tutti.filter(esegueTesto);
        const chi = eseguono.length ? eseguono : eseguita;
        if (!chi) return;
        for (const { documento } of tutti.flatMap((n) => n.rimandi)) {
          if (!documento || visti.has(documento)) continue;
          visti.add(documento);
          riga(documento, alberoDi(documento, qui), chi, prof + 1);
        }
      };
      riga(cmd, albero, null, 0);
      return { c: qui, pezzi };
    });
  }

  // I comandi in fila, per chi cerca le porte d'ingresso (cmdPorte.js): `comandi`, ognuno col separatore che lo chiude, e
  // `interni`, ciò che gira da solo: le sostituzioni, e il testo di un documento se un comando lo può eseguire.
  function inFila(lista) {
    const comandi = [];
    const interni = [];
    const esegue = [...comandiDi(lista)].some((n) => n.rimandi.some((r) => r.documento)) && [...ovunque(lista)].some(esegueTesto);
    const metti = (parti, sep) => comandi.push({ testo: parti.join(' ').split(SEGNAPOSTO).join('$ignoto'), sep });
    const scendi = (l, fine) => l.forEach((v, i) => {
      const dopo = l[i + 1] ? l[i + 1].op : fine;
      v.tubo.forEach((n, k) => {
        const sep = k < v.tubo.length - 1 ? '|' : v.sfondo && dopo !== '&&' && dopo !== '||' ? '&' : dopo;
        interni.push(...listeNelle(paroleDi(n)), ...(esegue ? n.rimandi.map((r) => r.documento).filter(Boolean) : []));
        const file = n.rimandi.filter((r) => r.parola && !r.op.startsWith('<<')).map((r) => `${r.op} ${r.parola.scritta}`);
        if (n.tipo === 'semplice') { metti([...n.assegna.map((a) => `${a.nome}=${a.parola.scritta}`), ...n.parole.map((p) => p.scritta), ...file], sep); return; }
        if (n.sotto) metti([], '(');
        for (const interna of listeDi(n)) scendi(interna, ';');
        if (n.sotto) comandi[comandi.length - 1].sep = ')';
        metti(file, sep);
      });
    });
    scendi(lista, '');
    return { comandi, interni };
  }
  // Una voce per lettura della riga, null dove non si legge.
  const comandiInFila = (cmd, c) => alberi(cmd, c).map((lista) => lista && inFila(lista));

  Object.assign(P, { pezziPosix, misuraPosix, tubiPosix, comandiScritti, senzaCommentiPosix, righePiatte, righeDeiComandi, scrittureDi, senzaTesti, inFila, comandiInFila });
})(typeof globalThis !== 'undefined' ? globalThis : self);
