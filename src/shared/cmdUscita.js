// Parte di cmdClassify.js (#2987): cosa stampa un comando di lettura (nomi, contenuto di file, cartelle intere), per la
// classe della sua uscita. Nomi e contenuto si ricavano dagli elenchi del perimetro (LETTORI, ELENCHI): qui nessun elenco
// di programmi innocui. La classe la decide ESEGUI_COMANDO.fonte (actionLevels.js); sentinella tests/unit/comandoFonte.test.mjs.
(function (global) {
  'use strict';
  const P = global.SN_CMD_PARTI;
  const {
    LETTORI, ELENCHI, ELENCHI_COL_TESTO, ELENCA_CARTELLA, SPOSTAMENTI, operandiLettore, operandiGrep, operandiFindstr, operandiSls,
    operandiRg, argomenti, dove, fuoriDa, contesto, assolutoDi, valoreDuePunti, parametro, qualeFind, shellPosix, forsePowerShell,
    JOLLY, nomeNorm, segniInterni, mascheraSeparatori, rimettiSeparatori, splitSafeSequence, famigliaDi, comeLaShell, programOf,
    dequote, spostati, chiaveCwd,
  } = P;

  // Stampano la cartella di lavoro: un nome come quelli di un elenco.
  const STAMPANO_CARTELLA = new Set(['pwd', 'get-location', 'gl']);
  // Stampano nomi e metadati, mai testo preso da dentro un file.
  const SOLO_NOMI = new Set([...ELENCHI].filter((p) => !ELENCHI_COL_TESTO.has(p)));
  const CANDIDATE_MAX = 8;

  // Una cartella elencata con le sue sottocartelle: i nomi vengono da tutto l'albero, nascosti compresi.
  function ricorsivo(prog, testi, c) {
    if (prog === 'tree' || prog === 'find') return true;
    if (prog === 'du') return !testi.some((t) => /^-[A-Za-z]*s/.test(t) || t === '--summarize');
    if (!ELENCA_CARTELLA.has(prog)) return false;
    const ps = forsePowerShell(c);
    const posix = shellPosix(c) || c.sistemaIgnoto;
    const cmd = c.shell === 'cmd' || c.sistemaIgnoto;
    return testi.some((t) => (ps && (parametro(t, 'recurse', 1) || parametro(t, 'depth', 2)))
      || (posix && (/^-[A-Za-z]*R/.test(t) || t === '--recursive'))
      || (cmd && /^\/s/i.test(t)));
  }

  function operandiElenco(testi, c) {
    const ops = [];
    for (const t of testi) {
      const v = valoreDuePunti(t);
      if (v) { ops.push(...v.split(',')); continue; }
      if (!t || t.startsWith('-') || (c.shell === 'cmd' && /^\/[A-Za-z?]/.test(t))) continue;
      ops.push(...t.split(','));
    }
    return ops;
  }

  // Le letture di un comando singolo nella cartella `c`: [{ tipo, op }], [] se non stampa niente di letto, null se non si sa.
  function lettureDi(parte, prog, c) {
    const args = argomenti(parte, c).slice(1);
    if (args.some((a) => a.variabile || a.ignoto)) return null;
    const testi = args.map((a) => a.testo);
    const di = (tipo, ops) => ops.filter((o) => o && o !== '-').map((op) => ({ tipo, op }));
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
    if (SOLO_NOMI.has(prog)) {
      const ops = operandiElenco(testi, c);
      const tutti = ops.length ? ops : (ELENCA_CARTELLA.has(prog) ? ['.'] : []);
      return di(ricorsivo(prog, testi, c) ? 'cartella' : 'nomi', tutti);
    }
    return null;
  }

  // git: lo stato stampa nomi di file, `git grep` il contenuto della cartella. Un'opzione prima del sotto-comando può
  // spostare il repository (`-C`, `--git-dir`): lì non si sa.
  function lettureGit(testi) {
    const k = testi.findIndex((t) => !t.startsWith('-'));
    if (k !== 0) return null;
    const sub = testi[0].toLowerCase();
    if (sub === 'status') return ['.', ...testi.slice(1).filter((t) => t && !t.startsWith('-'))].map((op) => ({ tipo: 'nomi', op }));
    // Un pathspec magico (`:/`) cerca dalla radice del repository, che qui non si conosce; senza pathspec, la cartella.
    if (sub === 'grep') {
      if (testi.some((t) => t.startsWith(':'))) return null;
      const dove = operandiGrep(testi.slice(1).filter((t) => t !== '--')).file;
      return (dove.length ? dove : ['.']).map((op) => ({ tipo: 'cartella', op }));
    }
    return null;
  }

  // Un gruppo, un blocco o una sostituzione stampano ciò che si sa solo eseguendoli.
  const conGruppo = (s) => /[(){}]/.test(String(s).replace(/'[^']*'|"[^"]*"/g, ''));

  // Le letture di una riga come la legge la shell: una sequenza di letture e `cd`, ogni pezzo in ogni cartella possibile.
  function lettureDellaRiga(riga, c) {
    const seq = splitSafeSequence(mascheraSeparatori(riga.trim(), famigliaDi(c)));
    if (!seq || !seq.length) return null;
    let cands = [c];
    const out = [];
    for (const parte of seq.map(rimettiSeparatori)) {
      if (conGruppo(parte)) return null;
      const prog = programOf(dequote(parte));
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

  // Cosa stampa il comando, come lo eseguirà la shell nel contesto del perimetro (più `scaricati`, la cartella Download):
  // [{ tipo: 'nomi'|'file'|'cartella', percorso, dentro, scaricato, trovato }], o null se non si sa con certezza.
  // `dentro`: nel perimetro di lettura; `scaricato`: tocca la cartella Download; `trovato`: il file c'è sul disco.
  function uscitaDi(cmd, ctx) {
    if (typeof cmd !== 'string' || !cmd.trim() || !ctx || !ctx.scaricati) return null;
    if ([...segniInterni()].some((s) => cmd.includes(s))) return null;
    const c = contesto(ctx);
    const d = dove(String(ctx.scaricati), { ...c, cwd: null });
    if (!d || typeof d !== 'object') return null;
    const righe = comeLaShell(cmd, c);
    if (!righe) return null;
    const out = [];
    for (const riga of righe) {
      const l = lettureDellaRiga(riga, c);
      if (!l) return null;
      for (const { tipo, op, c: cc } of l) {
        const p = dove(op, cc);
        if (!p || typeof p !== 'object') return null;
        const a = assolutoDi(p, cc);
        const percorso = cc.win ? a.charAt(0).toUpperCase() + a.slice(1) : a;
        const scaricato = tipo === 'cartella' ? nellAlbero(p, d, cc) : sotto(p, d, cc, tipo === 'file');
        let trovato = false;
        try { trovato = tipo === 'file' && P.statoDi(op, cc) === 'file'; } catch (_) { trovato = false; }
        out.push({ tipo, percorso, dentro: fuoriDa(op, cc) === '', scaricato, trovato });
      }
    }
    return out;
  }

  Object.assign(P, { uscitaDi, SOLO_NOMI, STAMPANO_CARTELLA });
})(typeof globalThis !== 'undefined' ? globalThis : self);
