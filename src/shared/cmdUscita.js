// Parte di cmdClassify.js (#2987): cosa stampa un comando di lettura (nomi, contenuto di file, cartelle intere), per la
// classe della sua uscita. Nomi e contenuto si ricavano dagli elenchi del perimetro (LETTORI, ELENCHI): qui nessun elenco
// di programmi innocui. La classe la decide ESEGUI_COMANDO.fonte (actionLevelsTerminale.js); sentinella tests/unit/comandoFonte.test.mjs.
(function (global) {
  'use strict';
  const P = global.SN_CMD_PARTI;
  const {
    LETTORI, ELENCHI, ELENCHI_COL_TESTO, ELENCA_CARTELLA, SPOSTAMENTI, LETTI_DAL_TUBO, operandiLettore, operandiGrep,
    operandiFindstr, operandiSls, operandiRg, argomenti, dove, fuoriDa, contesto, assolutoDi, valoreDuePunti, parametro,
    qualeFind, shellPosix, forsePowerShell, JOLLY, nomeNorm, segniInterni, mascheraSeparatori, sequenzaDiTubi,
    famigliaDi, comeLaShell, programOf, dequote, spostati, chiaveCwd,
  } = P;
  // Solo nel main (e nelle prove): un collegamento si segue sul disco. Senza, vale il percorso scritto.
  const fs = (() => { try { return typeof require === 'function' ? require('node:fs') : null; } catch (_) { return null; } })();

  // Stampano la cartella di lavoro: un nome come quelli di un elenco.
  const STAMPANO_CARTELLA = new Set(['pwd', 'get-location', 'gl']);
  // Stampano nomi e metadati, mai testo preso da dentro un file.
  const SOLO_NOMI = new Set([...ELENCHI].filter((p) => !ELENCHI_COL_TESTO.has(p)));
  // Senza operandi guardano la cartella di lavoro (`du` tutto il suo albero).
  const GUARDANO_LA_CARTELLA = new Set([...ELENCA_CARTELLA, 'du']);
  const CANDIDATE_MAX = 8;
  // Opzioni corte che prendono il valore nella parola dopo: quella parola può non essere un percorso.
  const VALORE_CORTO = { ls: 'ITw', du: 'BdtX', tree: 'HILPTo', stat: 'cft' };
  const VALORE_DEL_FILTRO = { head: 'nc', tail: 'ncs', cut: 'bcdf', uniq: 'fsw', column: 'cos', nl: 'bdfhilnsvw' };
  // Opzioni lunghe senza valore: dopo di loro un operando è un percorso.
  const LUNGHE_SENZA_VALORE = new Set(['--all', '--almost-all', '--recursive', '--human-readable', '--summarize', '--long', '--directory']);
  // PowerShell: dopo questi parametri la parola è un percorso; dopo uno senza valore, la parola dopo è un operando.
  const PS_PERCORSO = ['path', 'literalpath'];
  const PS_SENZA_VALORE = ['recurse', 'force', 'name', 'directory', 'file', 'hidden', 'readonly', 'system', 'followsymlink', 'verbose', 'debug'];
  const PS_ALIAS_SENZA_VALORE = new Set(['s', 'ad', 'af', 'ah', 'ar', 'as', 'd', 'h']);
  // Cmdlet che danno forma agli oggetti di un elenco senza aprire i file, con le sole proprietà di nome e metadati.
  // Format-List resta fuori: la sua vista predefinita di un programma ne stampa la descrizione scritta da chi l'ha fatto.
  const DANNO_FORMA = new Set(['select-object', 'select', 'sort-object', 'format-table', 'ft', 'format-wide', 'fw', 'measure-object', 'measure']);
  const PROPRIETA_DI_NOMI = new Set([
    'name', 'fullname', 'basename', 'extension', 'length', 'mode', 'attributes', 'directoryname', 'directory', 'parent', 'root',
    'psiscontainer', 'isreadonly', 'exists', 'pschildname', 'pspath', 'psparentpath', 'count', 'lastwritetime', 'lastwritetimeutc',
    'creationtime', 'creationtimeutc', 'lastaccesstime', 'lastaccesstimeutc',
  ]);
  const FORMA_CON_NUMERO = ['first', 'last', 'skip', 'skiplast', 'index'];
  const FORMA_SENZA_VALORE = ['descending', 'unique', 'autosize', 'wrap', 'hidetableheaders', 'casesensitive', 'stable', 'sum', 'average', 'maximum', 'minimum'];

  // Una cartella elencata con le sue sottocartelle: i nomi vengono da tutto l'albero, nascosti compresi.
  // Le opzioni si leggono come le legge la shell: attaccate (`/b/s`), con cifre (`-1R`), abbreviate (`--rec`, `-s`).
  function ricorsivo(prog, testi, c) {
    if (prog === 'tree' || prog === 'find') return true;
    if (prog === 'du') return !testi.some((t) => /^-[A-Za-z0-9]*s/.test(t) || t === '--summarize');
    if (!ELENCA_CARTELLA.has(prog)) return false;
    const ps = forsePowerShell(c);
    const posix = shellPosix(c) || c.sistemaIgnoto;
    const cmd = c.shell === 'cmd' || c.sistemaIgnoto;
    return testi.some((t) => (ps && (parametro(t, 'recurse', 1) || parametro(t, 'depth', 2) || /^-s(?::|$)/i.test(t)))
      || (posix && (/^-[A-Za-z0-9]*R/.test(t) || (t.length >= 5 && '--recursive'.startsWith(t))))
      || (cmd && /^\//.test(t) && t.split('/').some((x) => /^s$/i.test(x))));
  }

  const nomeParametro = (t) => (/^-([A-Za-z]+)$/.exec(t) || [])[1];
  const unoFra = (t, nomi) => nomi.some((n) => parametro(t, n, 1));

  // Gli operandi di un elenco: { op, forse } dove `forse` dice che la parola può essere il valore di un'opzione.
  function operandiElenco(prog, testi, c) {
    const ops = [];
    const ps = forsePowerShell(c);
    const posix = shellPosix(c);
    const corto = VALORE_CORTO[prog] || '';
    let dopo = '';
    let fine = false;
    for (const t of testi) {
      const prima = dopo;
      dopo = '';
      if (!t) continue;
      if (fine) { ops.push({ op: t, forse: false }); continue; }
      const v = valoreDuePunti(t);
      if (v) { ops.push(...v.split(',').map((op) => ({ op, forse: !unoFra(t.split(':')[0], PS_PERCORSO) }))); continue; }
      if (t === '--') { fine = posix; continue; }
      if (c.shell === 'cmd' && /^\/[A-Za-z?]/.test(t)) continue;
      if (t.startsWith('-')) {
        const n = nomeParametro(t);
        if (ps && n && unoFra(t, PS_PERCORSO)) dopo = 'percorso';
        else if (ps && n && (PS_ALIAS_SENZA_VALORE.has(n.toLowerCase()) || unoFra(t, PS_SENZA_VALORE))) dopo = '';
        else if (ps && n && !posix) dopo = 'valore';
        if (posix && /^-[^-]/.test(t) && corto.includes(t[t.length - 1])) dopo = 'valore';
        if (posix && t.startsWith('--') && !t.includes('=') && !LUNGHE_SENZA_VALORE.has(t) && !(t.length >= 5 && '--recursive'.startsWith(t))) dopo = 'valore';
        continue;
      }
      ops.push(...t.split(',').map((op) => ({ op, forse: prima === 'valore' })));
    }
    return ops;
  }

  // `find` posix: i punti di partenza stanno prima dell'espressione; senza, la cartella di lavoro.
  function radiciFind(testi) {
    const r = [];
    for (let i = 0; i < testi.length; i++) {
      const t = testi[i];
      if (/^-[HLP]$/.test(t) || /^-O\d*$/.test(t)) continue;
      if (t === '-D') { i += 1; continue; }
      if (t.startsWith('-') || t === '(' || t === '!' || t === ')') break;
      r.push(t);
    }
    return r.length ? r : ['.'];
  }

  // Le letture di un comando singolo nella cartella `c`: [{ tipo, op }], [] se non stampa niente di letto, null se non si sa.
  function lettureDi(parte, prog, c) {
    const args = argomenti(parte, c).slice(1);
    if (args.some((a) => a.variabile || a.ignoto)) return null;
    const testi = args.map((a) => a.testo);
    // I nomi presi dal contenuto di un file finiscono stampati.
    if (testi.some((t) => /^--?files0-from/.test(t))) return null;
    const di = (tipo, ops) => ops.filter((o) => o && o !== '-').map((op) => ({ tipo, op }));
    // Le righe di un file d'elenco si stampano: contano come il suo contenuto (#3782).
    const elenco = P.daElenco(prog, testi, c);
    if (elenco && elenco.ignoto) return null;
    if (elenco && elenco.file.length) {
      return di('file', elenco.file).concat(di('nomi', testi.filter((t) => !t.startsWith('-') && !elenco.file.includes(t))));
    }
    if (STAMPANO_CARTELLA.has(prog)) return di('nomi', ['.']);
    if (prog === 'git') return lettureGit(testi);
    let cerca = null;
    if (prog === 'grep') cerca = operandiGrep(testi);
    else if (prog === 'findstr' || (prog === 'find' && qualeFind(c) === 'windows')) cerca = operandiFindstr(testi);
    else if (prog === 'select-string' || prog === 'sls') cerca = operandiSls(testi);
    else if (prog === 'rg') cerca = operandiRg(testi, { ...c, dalTubo: false });
    if (cerca) {
      if (cerca.ignoto) return null;
      if (cerca.nomi) return di('cartella', cerca.nomi.length ? cerca.nomi : ['.']);
      if (cerca.ricorsivo) return di('cartella', cerca.file.length ? cerca.file : ['.']);
      return di('file', cerca.file);
    }
    if (LETTORI.has(prog)) return di('file', operandiLettore(prog, testi).flatMap((t) => String(t).split(',')));
    if (prog === 'find' && !qualeFind(c)) return null;
    if (prog === 'find') return di('cartella', radiciFind(testi));
    if (SOLO_NOMI.has(prog)) {
      const ops = operandiElenco(prog, testi, c);
      const tutti = ops.map((x) => x.op);
      // Una parola che può essere il valore di un'opzione non toglie la cartella di lavoro: vale anche quella.
      if (GUARDANO_LA_CARTELLA.has(prog) && ops.every((x) => x.forse)) tutti.push('.');
      return di(ricorsivo(prog, testi, c) ? 'cartella' : 'nomi', tutti);
    }
    return null;
  }

  // git: lo stato stampa nomi di file, `git grep` il contenuto della cartella. Un'opzione prima del sotto-comando può
  // spostare il repository (`-C`, `--git-dir`): lì non si sa. Lo stato esteso (`-v`) stampa anche le righe cambiate.
  function lettureGit(testi) {
    const k = testi.findIndex((t) => !t.startsWith('-'));
    if (k !== 0) return null;
    const sub = testi[0].toLowerCase();
    if (sub === 'status') {
      if (testi.slice(1).some((t) => /^-[A-Za-z]*v/.test(t) || t.startsWith('--v'))) return null;
      return ['.', ...testi.slice(1).filter((t) => t && !t.startsWith('-'))].map((op) => ({ tipo: 'nomi', op }));
    }
    // Un pathspec magico (`:/`) cerca dalla radice del repository, che qui non si conosce; senza pathspec, la cartella.
    if (sub === 'grep') {
      if (testi.some((t) => t.startsWith(':'))) return null;
      const percorsi = operandiGrep(testi.slice(1)).file;
      return (percorsi.length ? percorsi : ['.']).map((op) => ({ tipo: 'cartella', op }));
    }
    return null;
  }

  // Un gruppo, un blocco o una sostituzione stampano ciò che si sa solo eseguendoli.
  const conGruppo = (s) => /[(){}]/.test(String(s).replace(/'[^']*'|"[^"]*"/g, ''));

  // PowerShell: Select-Object e simili con le sole proprietà di nome e metadati.
  function formaDiNomi(testi) {
    let attesa = '';
    for (const t of testi) {
      if (attesa === 'numero') { if (!/^\d+$/.test(t)) return false; attesa = ''; continue; }
      if (t.startsWith('-')) {
        if (!nomeParametro(t)) return false;
        if (unoFra(t, FORMA_CON_NUMERO)) attesa = 'numero';
        else if (parametro(t, 'property', 1)) attesa = '';
        else if (!unoFra(t, FORMA_SENZA_VALORE)) return false;
        continue;
      }
      // `FullName, Length`: la virgola resta attaccata alla prima parola e lascia un pezzo vuoto.
      if (!t.split(',').every((p) => !p.trim() || PROPRIETA_DI_NOMI.has(p.trim().toLowerCase()))) return false;
    }
    return attesa === '';
  }

  // Un pezzo dopo il tubo che riceve solo il testo (o gli oggetti) di chi lo precede e non apre altri file: l'uscita
  // resta quella del primo pezzo. I lettori e le ricerche senza file sono gli elenchi del perimetro; in PowerShell
  // quelli che dal tubo aprono i file elencati (LETTI_DAL_TUBO) no.
  function filtroDelTubo(seg, c) {
    const prog = programOf(dequote(seg));
    const args = argomenti(seg, c).slice(1);
    if (args.some((a) => a.variabile || a.ignoto)) return false;
    const testi = args.map((a) => a.testo);
    const ps = forsePowerShell(c);
    if (ps && LETTI_DAL_TUBO.has(prog)) return false;
    if (ps && DANNO_FORMA.has(prog)) return formaDiNomi(testi);
    if (LETTORI.has(prog)) {
      // `head -n 20`: il numero è il valore dell'opzione, non un file da aprire.
      const valore = VALORE_DEL_FILTRO[prog] || '';
      const propri = testi.filter((t, i) => !(i > 0 && /^-[A-Za-z]+$/.test(testi[i - 1]) && valore.includes(testi[i - 1].slice(-1))));
      return operandiLettore(prog, propri).length === 0;
    }
    let cerca = null;
    if (prog === 'grep') cerca = operandiGrep(testi);
    else if (prog === 'findstr' || (prog === 'find' && qualeFind(c) === 'windows')) cerca = operandiFindstr(testi);
    else if (prog === 'rg') cerca = operandiRg(testi, { ...c, dalTubo: true });
    return !!cerca && !cerca.ignoto && !cerca.nomi && !cerca.ricorsivo && !cerca.file.length;
  }

  // Le letture di una riga come la legge la shell: una sequenza di letture e `cd`, ogni pezzo in ogni cartella possibile.
  function lettureDellaRiga(riga, c) {
    const seq = shellPosix(c) ? P.tubiPosix(riga, c) : sequenzaDiTubi(mascheraSeparatori(P.senzaForme(riga, c).trim(), famigliaDi(c)));
    if (!seq || !seq.length) return null;
    let cands = [c];
    const out = [];
    for (const [parte, ...filtri] of seq) {
      if (conGruppo(parte) || filtri.some(conGruppo)) return null;
      const prog = programOf(dequote(parte));
      if (filtri.length && (SPOSTAMENTI.has(prog) || cands.some((cc) => !filtri.every((f) => filtroDelTubo(f, cc))))) return null;
      // In cmd `cd` da solo stampa la cartella di lavoro, come `pwd`.
      if (c.shell === 'cmd' && (prog === 'cd' || prog === 'chdir') && argomenti(parte, c).length === 1) {
        for (const cc of cands) out.push({ tipo: 'nomi', op: '.', c: cc });
        continue;
      }
      if (SPOSTAMENTI.has(prog)) {
        // pushd e popd stampano la pila delle cartelle, che viene dai comandi di prima.
        if (prog === 'pushd' || prog === 'popd') return null;
        const visti = new Map();
        // Un `cd` che fallisce lascia la cartella di prima: valgono tutte e due.
        for (const cc of cands.concat(cands.map((x) => spostati(parte, x)))) visti.set(chiaveCwd(cc), cc);
        cands = [...visti.values()];
        if (cands.length > CANDIDATE_MAX || cands.some((cc) => !cc.cwd || cc.cwd.rete || cc.cwd.provider)) return null;
        for (const cc of cands) out.push({ tipo: 'nomi', op: '.', c: cc });
        continue;
      }
      for (const cc of cands) {
        const l = lettureDi(parte, prog, cc);
        if (!l) return null;
        out.push(...l.map((x) => ({ ...x, c: cc })));
      }
    }
    return out;
  }

  const uguali = (a, b, c) => (c.maiuscole ? nomeNorm(a) === nomeNorm(b) : a === b);

  // Un pezzo di percorso col jolly prende il nome `nome`? Nel dubbio sì. Su Windows `*.*` prende anche un nome senza punto.
  function combacia(pat, nome, c) {
    if (!JOLLY.test(pat)) return uguali(pat, nome, c);
    if (/[{}�]/.test(pat)) return true;
    let re = '';
    for (let i = 0; i < pat.length; i++) {
      const ch = pat[i];
      if (ch === '*') re += '.*';
      else if (ch === '?') re += '.';
      else if (ch === '[') {
        const j = pat.indexOf(']', i + 2);
        if (j < 0) return true;
        re += `[${pat.slice(i + 1, j).replace(/^!/, '^').replace(/\\/g, '\\\\')}]`;
        i = j;
      } else re += ch.replace(/[.+^$|\\()\]]/g, '\\$&');
    }
    try {
      const r = new RegExp(`^${re}$`, c.maiuscole ? 'is' : 's');
      return r.test(nome) || (c.win && r.test(`${nome}.`));
    } catch (_) { return true; }
  }

  // Il punto `p` può stare nella cartella `d` (o esserla, se non `stretto`)? Un `**` scende ovunque.
  function sotto(p, d, c, stretto) {
    if (p.radice !== d.radice) return false;
    for (let i = 0; i < d.segs.length; i++) {
      const s = p.segs[i];
      if (s === undefined) return false;
      if (s.includes('**')) return true;
      if (!combacia(s, d.segs[i], c)) return false;
    }
    return !stretto || p.segs.length > d.segs.length;
  }

  // L'albero sotto `p` (fino al primo jolly) comprende la cartella `d`, o sta dentro di lei?
  function nellAlbero(p, d, c) {
    if (p.radice !== d.radice) return false;
    const k = p.segs.findIndex((s) => JOLLY.test(s));
    const q = k < 0 ? p.segs : p.segs.slice(0, k);
    for (let i = 0; i < Math.min(q.length, d.segs.length); i++) if (!uguali(q[i], d.segs[i], c)) return false;
    return true;
  }

  // Dove porta davvero un percorso assoluto, oltre collegamenti e giunzioni: la parte che sul disco non c'è resta com'è.
  // `mancano`: i percorsi che il disco ha già detto che non ci sono, con dove portano; ciò che sta sotto non si chiede.
  function realeDi(a, win, mancano = new Map()) {
    const vero = fs && (fs.realpathSync.native || fs.realpathSync);
    if (!vero || !a) return a;
    const sep = win ? '\\' : '/';
    const taglio = (p) => Math.max(p.lastIndexOf('/'), p.lastIndexOf('\\'));
    let sopra = a;
    while (sopra && !mancano.has(sopra)) sopra = sopra.slice(0, Math.max(taglio(sopra), 0));
    if (sopra) {
      mancano.set(a, `${mancano.get(sopra)}${a.slice(sopra.length)}`);
      return mancano.get(a);
    }
    let testa = a;
    let soloMancanti = true;
    const coda = [];
    for (let i = 0; i < 256; i++) {
      const prova = win && /^[A-Za-z]:$/.test(testa) ? `${testa}\\` : (testa || '/');
      const k = taglio(testa);
      try {
        let r = vero(prova);
        // Un percorso dell'altro sistema (le prove di Linux su Windows) o un disco di rete resta com'è scritto.
        if (win ? !/^[A-Za-z]:/.test(r) : !r.startsWith('/')) r = testa;
        for (let qui = testa.length; coda.length;) {
          const nome = coda.pop();
          r = `${r.replace(/[\\/]+$/, '')}${sep}${nome}`;
          qui += nome.length + 1;
          if (soloMancanti) mancano.set(a.slice(0, qui), r);
        }
        return r;
      } catch (e) { soloMancanti = soloMancanti && !!e && e.code === 'ENOENT'; /* si risale */ }
      if (k < 0 || prova === '/' || /^[A-Za-z]:\\$/.test(prova)) return a;
      coda.push(testa.slice(k + 1));
      testa = testa.slice(0, k);
    }
    return a;
  }

  // Cosa stampa il comando, come lo eseguirà la shell nel contesto del perimetro (più `scaricati`, la cartella Download):
  // [{ tipo: 'nomi'|'file'|'cartella', percorso, dentro, scaricato, trovato }], o null se non si sa con certezza.
  // `dentro`: nel perimetro di lettura; `scaricato`: tocca la cartella Download; `trovato`: il file c'è sul disco.
  // Con la sonda del disco (`esiste`) un percorso vale anche per dove porta davvero: un collegamento alla cartella
  // Download, o fuori dalla cartella personale, non è un nome scelto da te.
  function uscitaDi(cmd, ctx) {
    if (typeof cmd !== 'string' || !cmd.trim() || !ctx || !ctx.scaricati) return null;
    if ([...segniInterni()].some((s) => cmd.includes(s))) return null;
    const c = contesto(ctx);
    const d = dove(String(ctx.scaricati), { ...c, cwd: null });
    if (!d || typeof d !== 'object') return null;
    const righe = shellPosix(c) ? [cmd] : comeLaShell(cmd, c);
    if (!righe) return null;
    let disco = null;
    if (typeof ctx.esiste === 'function' && fs) {
      const cr = contesto({ ...ctx, home: realeDi(String(ctx.home || ''), c.win), cwd: '' });
      const dr = dove(realeDi(String(ctx.scaricati), c.win), cr);
      if (dr && typeof dr === 'object') disco = { c: cr, d: dr };
    }
    const out = [];
    for (const riga of righe) {
      const l = lettureDellaRiga(riga, c);
      if (!l) return null;
      for (const { tipo, op, c: cc } of l) {
        const p = dove(op, cc);
        if (!p || typeof p !== 'object') return null;
        const a = assolutoDi(p, cc);
        const percorso = cc.win ? a.charAt(0).toUpperCase() + a.slice(1) : a;
        const nelScaricato = (q, dd, ccc) => (tipo === 'cartella' ? nellAlbero(q, dd, ccc) : sotto(q, dd, ccc, tipo === 'file'));
        let scaricato = nelScaricato(p, d, cc);
        let dentro = fuoriDa(op, cc) === '';
        if (disco) {
          const r = realeDi(percorso, cc.win);
          const pr = dove(r, disco.c);
          if (!pr || typeof pr !== 'object') dentro = false;
          else {
            scaricato = scaricato || nelScaricato(pr, disco.d, disco.c);
            dentro = dentro && fuoriDa(r, disco.c) === '';
          }
        }
        let trovato = false;
        try { trovato = tipo === 'file' && P.statoDi(op, cc) === 'file'; } catch (_) { trovato = false; }
        out.push({ tipo, percorso, dentro, scaricato, trovato });
      }
    }
    return out;
  }

  Object.assign(P, { uscitaDi, SOLO_NOMI, STAMPANO_CARTELLA, DANNO_FORMA, lettureDi, filtroDelTubo, realeDi, combacia });
})(typeof globalThis !== 'undefined' ? globalThis : self);
