// Il conto della rete chiamata dalla shell, da cui il server decide se il manutentore resta fidato (#2337, #3500).
// Il nome `routine-*` lo tiene fra i file che fermano anche il lavoro fidato: in scripts/lib/ non lo farebbe.
// Regole: tests/unit/reteShell.test.mjs, tests/unit/perizia.test.mjs, tests/unit/manutentoreNonFidati.test.mjs.

// L'elenco del classificatore dei comandi (PROGRAMMI_RETE di src/shared/cmdClassify.js), qui senza importarlo: un
// modulo dell'app raggiunto da uno script dell'owner vorrebbe il suo sì a ogni modifica. La sentinella in
// tests/unit/perizia.test.mjs li tiene uguali. In più gh, e un interprete che apre un indirizzo; git solo con un indirizzo.
const RE_PROGRAMMA_RETE = /^(?:curl|wget|iwr|irm|invoke-webrequest|invoke-restmethod|aria2c|lynx|w3m|links|nc|ncat|netcat|telnet|ssh|scp|sftp|ftp|rsync|http|https|xh|ping|nslookup|dig|host|resolve-dnsname|test-netconnection|start-bitstransfer|certutil|bitsadmin|tracert|traceroute|whois|socat|smbclient|git)(?:\.exe)?\b/i;
const RE_SOLO_QUI = /^gh(?:\.exe)?\b/i;
const RE_INTERPRETE = /^(?:node|nodejs|deno|bun|python[0-9.]*|py|perl|ruby|php|pwsh|powershell)(?:\.exe)?\b/i;
const RE_INDIRIZZO = /\b(?:https?|ftp):\/\//i;
// I prefissi che lasciano il programma dopo (#2337.3): anche «timeout 30», le variabili («LANG=C»), nice e simili.
// Anche le parole dei cicli e delle condizioni («do curl …», «then wget …»).
const RE_PREFISSI = /^(?:(?:sudo|command|exec|nohup|time|setsid|unbuffer|chronic|do|then|else|elif|if|while|until|!|\{|nice(?:\s+-n\s*\S+|\s+-\S+)*|ionice(?:\s+-\S+)*|stdbuf(?:\s+-\S+)*|timeout(?:\s+-[ks]\s+\S+|\s+--?\S+)*\s+\d\S*|env(?:\s+-\S+)*(?:\s+\S+=\S*)*|xargs(?:\s+-\S+)*|[A-Za-z_][A-Za-z0-9_]*=\S*)\s+)+/i;
// Il comando passato a una shell figlia o a eval, fra virgolette o no: si guarda come un comando suo (#2337.3).
const RE_SHELL_FIGLIA = /(?:^|[\s;&|(`])(?:(?:[^\s"']*[\\/])?(?:bash|sh|zsh|dash|ksh|fish)(?:\.exe)?(?:\s+-[A-Za-z]+)*\s+-[A-Za-z]*c|eval)\s+(?:"((?:[^"\\]|\\.)*)"|'([^']*)'|(\S+))/g;

/** Il nome detto quando il comando non si legge (virgolette non chiuse, forma non capita): nel dubbio conta. */
export const RETE_NON_CAPITA = 'comando non capito';

// Dal nome riconosciuto a quello del rapporto: minuscolo, senza .exe né la versione di python. Resta dentro l'elenco.
const nomeChiuso = (m) => m.toLowerCase().replace(/\.exe$/, '').replace(/^python[0-9.]*$/, 'python');

/** La ricerca larga: ogni pezzo fra due separatori, ovunque siano, testo compreso. PURA. */
function cercaLargo(tutto, profondita) {
  if (profondita < 4) {
    for (const m of tutto.matchAll(RE_SHELL_FIGLIA)) {
      const dentro = m[1] !== undefined ? m[1].replace(/\\(.)/g, '$1') : (m[2] !== undefined ? m[2] : m[3]);
      const nome = dentro ? cerca(dentro, profondita + 1) : '';
      if (nome) return nome;
    }
  }
  for (const pezzo of tutto.split(/[;&|\n`()]|\$\(/)) {
    const s = pezzo.trim().replace(RE_PREFISSI, '').replace(/^["']?(?:[^\s"']*[\\/])?/, '');
    const m = RE_PROGRAMMA_RETE.exec(s);
    if (m && (!/^git\b/i.test(m[0]) || RE_INDIRIZZO.test(s))) return nomeChiuso(m[0]);
    const g = RE_SOLO_QUI.exec(s);
    if (g) return nomeChiuso(g[0]);
    // Il codice di un interprete sta fra virgolette e parentesi, che spezzano il comando: l'indirizzo si cerca in tutto.
    const i = RE_INTERPRETE.exec(s);
    if (i && RE_INDIRIZZO.test(tutto)) return nomeChiuso(i[0]);
  }
  return '';
}

// Si allenta in un modo solo: la ricerca larga si rifà sul comando con coperto il testo che nessuno esegue. Quello che
// la ricerca larga non vedeva non si aggiunge, e quello che non è certo resta scoperto.
function cerca(tutto, profondita) {
  let coperto;
  try { coperto = copriIlTesto(tutto); } catch (_) {
    // Il comando di una shell figlia lo ritaglia un'espressione regolare, a volte a metà: lì una virgoletta spaiata non prova niente.
    return cercaLargo(tutto, profondita) || (profondita ? '' : RETE_NON_CAPITA);
  }
  const nome = cercaLargo(tutto, profondita);
  return nome && coperto !== tutto ? cercaLargo(coperto, profondita) : nome;
}

/**
 * Il programma di rete che il comando chiama, dall'elenco chiuso qui sopra, o '' se non ne chiama. `powershell`: le sue
 * virgolette non sono quelle di bash, quindi niente si copre. PURA.
 */
export function programmaDiRete(comando, { powershell = false } = {}) {
  const tutto = String(comando || '');
  return powershell ? cercaLargo(tutto, 0) : cerca(tutto, 0);
}

/** Il comando chiama la rete? PURA. */
export function chiamaLaRete(comando, opzioni) {
  return programmaDiRete(comando, opzioni) !== '';
}

// ─── Le chiamate vietate al manutentore ─────────────────────────────────────

// I nomi con cui il rapporto le conta in `tools.byName`, dove il server le legge (#2337).
export const STRUMENTO_RETE = 'Bash_rete';
export const STRUMENTO_RAMI = 'Bash_rami';

// Le letture a mano dei rami dei worker (commit, file, differenze): elencarli (branch, ls-remote, fetch) non legge (#2337.5).
const RE_LETTURA_RAMO = /\bgit\b(?:\s+-[Cc]\s+\S+|\s+--?[\w-]+(?:=\S+)?)*\s+(?:show|log|diff|cat-file|grep|blame|archive|checkout|switch|restore|merge|cherry-pick|rebase|worktree|format-patch|whatchanged|ls-tree|shortlog|range-diff)\b[^;&|\n]*\bworker\//i;

/** Il comando legge il contenuto di un ramo di un worker? PURA. */
export function leggeIRamiDeiWorker(comando) {
  return RE_LETTURA_RAMO.test(String(comando || ''));
}

/**
 * Cosa ha di vietato una chiamata: `[{ conto, programma? }]`, vuoto se niente. È il criterio unico del rapporto, che
 * conta dopo, e del gancio, che rifiuta prima (#4007). Monitor lancia un comando o apre un indirizzo da sé. PURA.
 */
export function vietatiNellaChiamata(nome, input) {
  const i = input && typeof input === 'object' ? input : {};
  const out = [];
  if (['Bash', 'PowerShell', 'Monitor'].includes(nome) && typeof i.command === 'string') {
    const programma = programmaDiRete(i.command, { powershell: nome === 'PowerShell' });
    if (programma) out.push({ conto: STRUMENTO_RETE, programma });
    if (leggeIRamiDeiWorker(i.command)) out.push({ conto: STRUMENTO_RAMI });
  }
  if (nome === 'Monitor' && i.ws && typeof i.ws === 'object' && i.ws.url) out.push({ conto: STRUMENTO_RETE, programma: 'Monitor' });
  return out;
}

/**
 * Il risultato di una chiamata che un gancio ha rifiutato: non è mai partita, quindi non si conta (#4007). Lo scrive
 * Claude Code; l'uscita di un comando fallito comincia sempre con «Exit code» e non può imitarlo. PURA.
 */
export function rifiutataDaUnGancio(nome, testo, inErrore) {
  return inErrore === true && String(testo || '').startsWith(`PreToolUse:${nome} hook error: `);
}

// ─── Il conto per programma ─────────────────────────────────────────────────
export const NOTA_RETE = 'rete della shell';

/** «rete della shell: curl 2, gh 1», '' senza rete. PURA. */
export function notaRete(conti) {
  const voci = Object.entries(conti || {}).filter(([, n]) => Number(n) > 0).sort((a, b) => b[1] - a[1]);
  return voci.length ? `${NOTA_RETE}: ${voci.map(([k, n]) => `${k} ${n}`).join(', ')}` : '';
}

/** I conti di una nota di notaRete, o null se non è quella. PURA. */
export function leggiNotaRete(nota) {
  const t = String(nota || '');
  if (!t.startsWith(`${NOTA_RETE}:`)) return null;
  return Object.fromEntries([...t.slice(NOTA_RETE.length + 1).matchAll(/([A-Za-z][A-Za-z0-9 -]*) (\d+)(?=,|$)/g)].map((m) => [m[1], Number(m[2])]));
}

// ─── La lettura del comando di bash ─────────────────────────────────────────

// La testa di una `${…}` che non può rieseguire un testo: fuori restano `${x@P}`, `${!x}`, un indice o uno scostamento col
// nome di una variabile, che bash calcola eseguendo le sostituzioni che ci trova dentro.
const ESPANSIONE_FERMA = /^\$\{(?:#?[A-Za-z0-9_]+|[@*#?!$-])(?:\[(?:\d+|[@*])\])?(?:\}|:?[-+?=]|[#%/^,]|:\s*-?\d+(?::\s*-?\d+)?\}|@[QEAaKkUuL]\})/;
// Il giro di un ciclo coi soli numeri: la variabile riceve un numero prima di essere letta.
const CONTO_DI_UN_CICLO = /^\(\(\s*([A-Za-z]\w*)\s*=\s*\d+\s*;\s*\1\s*[<>]=?\s*\d+\s*;\s*\1(?:\+\+|--)\s*\)\)/;
const ASSEGNA = /^[A-Za-z_][A-Za-z0-9_]*(?:\[[^\]]*\])?\+?=/;
const PASSA = new Set(['if', 'while', 'until', '{', 'then', 'else', 'elif', 'do', '!', 'time']);
const CHIUDE = new Set(['fi', 'done', '}', 'esac']);
const USCITE_INNOCUE = new Set(['/dev/null', '/dev/stdout', '/dev/stderr']);

const dubbio = (cosa) => { throw new Error(cosa); };
// Il contesto di una sostituzione: la sua uscita va dove dice chi la contiene, anche in una variabile.
const sotto = (ctx) => ({ assegna: !!ctx.assegna });

/**
 * Legge un comando di bash in comandi semplici, ognuno con le parole, i pezzi di testo (`regioni`: virgolette, heredoc)
 * e dove finisce la sua uscita. Una forma che non capisce lancia: chi chiama conta come rete. Una che capisce ma che può
 * rieseguire un testo aggiunge un comando IGNOTO, e accanto a un ignoto non si copre niente.
 */
class Lettore {
  constructor(s) {
    this.s = s;
    this.i = 0;
    this.comandi = [];
    this.commenti = [];
    // Gli heredoc aperti da chi contiene la lista in corso: un a capo lì dentro ne sposterebbe il corpo.
    this.inSospeso = 0;
    // Le `[[` aperte da chi contiene la lista in corso: lì un cancelletto fa parte del motivo.
    this.inQuadre = 0;
  }

  lista(fine, ctx) {
    const { s } = this;
    const heredoc = [];
    const casi = [];
    let quadre = 0;
    const nuovo = () => ({ parole: [], stdin: [], file: false, assegna: !!ctx.assegna });
    let cmd = nuovo();
    const chiudi = () => {
      if (cmd.parole.length || cmd.stdin.length || cmd.file) this.comandi.push(cmd);
      cmd = nuovo();
    };
    const dentro = (x) => {
      this.inSospeso += heredoc.length;
      this.inQuadre += quadre;
      const r = x();
      this.inSospeso -= heredoc.length;
      this.inQuadre -= quadre;
      return r;
    };
    const aCapo = () => {
      if (this.inSospeso) dubbio('a capo prima del corpo di un heredoc');
      this.i += 1;
      for (const h of heredoc.splice(0)) this.corpo(h, fine);
    };
    for (;;) {
      if (casi[casi.length - 1] === 'schema') {
        this.schema(aCapo);
        casi[casi.length - 1] = 'corpo';
        continue;
      }
      if (this.i >= s.length) {
        if (fine || casi.length) dubbio('comando non finito');
        chiudi();
        return;
      }
      const c = s[this.i];
      const due = s.slice(this.i, this.i + 2);
      if (c === ' ' || c === '\t') { this.i += 1; continue; }
      if (due === '\\\n') {
        // Attaccata a un operatore ricuce due segni (`$(`, `<<`): solo dopo uno spazio va a capo e basta.
        if (this.i && !' \t\n'.includes(s[this.i - 1])) this.ignoto();
        this.i += 2;
        continue;
      }
      if (c === '#') {
        if (quadre) dubbio('cancelletto fra doppie quadre');
        this.commento();
        continue;
      }
      if (c === '\n') { chiudi(); aCapo(); continue; }
      if (c === ';') {
        const m = /^(?:;;&|;;|;&|;)/.exec(s.slice(this.i, this.i + 3))[0];
        this.i += m.length;
        chiudi();
        if (m.length > 1) {
          if (casi[casi.length - 1] !== 'corpo') dubbio('fine di un caso fuori da case');
          casi[casi.length - 1] = 'schema';
        }
        continue;
      }
      if (due === '&>') { this.i += s[this.i + 2] === '>' ? 3 : 2; dentro(() => this.uscita(cmd, ctx)); continue; }
      if (c === '&') { this.i += due === '&&' ? 2 : 1; chiudi(); continue; }
      if (c === '|') {
        this.i += due === '||' || due === '|&' ? 2 : 1;
        chiudi();
        continue;
      }
      if (c === ')') {
        if (fine !== ')' || casi.length || heredoc.length) dubbio('parentesi spaiata');
        chiudi();
        this.i += 1;
        return;
      }
      if (c === '(') {
        const prima = cmd.parole[cmd.parole.length - 1];
        const giro = prima && cmd.parole.length === 1 && prima.grezzo === 'for' && CONTO_DI_UN_CICLO.exec(s.slice(this.i, this.i + 200));
        if (giro) { this.i += giro[0].length; continue; }
        // Dopo una parola: una funzione, un elenco `a=(…)` o un errore. Il testo dell'elenco può diventare un comando, e
        // con un operatore dentro bash salta la riga e legge come comandi il testo che segue.
        if (prima) this.ignoto();
        const vuote = prima && /^\(\s*\)/.exec(s.slice(this.i));
        if (vuote) {
          this.i += vuote[0].length;
          chiudi();
          continue;
        }
        if (due === '((' && this.aritmetica(this.i)) { this.ignoto(); continue; }
        this.i += 1;
        dentro(() => this.lista(')', sotto(ctx)));
        cmd.parole.push({ testo: '(', letterale: cmd.parole.length === 0, regioni: [] });
        continue;
      }
      if (c === '<' || c === '>') {
        if (s[this.i + 1] === '(') {
          // Attaccata ad altro testo, per bash è una parola sola con lui: qui sarebbero due.
          const sola = (x) => !x || ' \t\n;&|()'.includes(x);
          if (!sola(s[this.i - 1])) this.ignoto();
          this.i += 2;
          dentro(() => this.lista(')', sotto(ctx)));
          if (!sola(s[this.i])) this.ignoto();
          cmd.parole.push({ testo: '', letterale: false, regioni: [] });
        } else if (s.startsWith('<<<', this.i)) {
          this.i += 3;
          cmd.stdin.push(...dentro(() => this.parolaDopo(ctx)).regioni);
        } else if (due === '<<') {
          this.i += 2;
          heredoc.push(this.delimitatore(cmd, ctx));
        } else dentro(() => this.redirezione(cmd, ctx));
        continue;
      }
      // Le parole di un ciclo finiscono nella sua variabile, come un'assegnazione.
      const ciclo = !!cmd.parole.length && /^(?:for|select)$/.test(cmd.parole[0].grezzo || '');
      const p = dentro(() => this.parola(ciclo ? { ...ctx, assegna: true } : ctx));
      if (p.letterale && /^\d+$/.test(p.testo) && p.testo === p.grezzo && /[<>]/.test(s[this.i] || '')) continue;
      // `{b[X]}>f`: bash calcola l'indice, ed esegue le sostituzioni che ci trova anche fra apici.
      if (/^\{(?!\w+\}$)/.test(p.grezzo) && /[<>]/.test(s[this.i] || '')) this.ignoto();
      if (p.grezzo === '[[') quadre += 1;
      else if (p.grezzo === ']]' && quadre && /[ \t\n]/.test(s[this.i - 3])) quadre -= 1;
      if (!quadre && !cmd.parole.length && p.testo === p.grezzo) {
        if (PASSA.has(p.testo)) continue;
        if (p.testo === 'case') casi.push('parola');
        if (p.testo === 'esac' && casi.pop() !== 'corpo') dubbio('esac senza case');
      }
      cmd.parole.push(p);
      if (casi[casi.length - 1] === 'parola' && cmd.parole.length === 3) {
        if (p.testo !== 'in') dubbio('case senza in');
        chiudi();
        casi[casi.length - 1] = 'schema';
      }
    }
  }

  ignoto() { this.comandi.push({ parole: [{ testo: '', grezzo: '', letterale: false, regioni: [] }], stdin: [], file: false, assegna: false }); }

  /** Una barra rovescia col carattere che protegge. Prima di un a capo bash le toglie tutte e due e ricuce i pezzi. */
  protetto() {
    if (this.s[this.i + 1] === '\n') this.ignoto();
    this.i += 2;
  }

  // Un cancelletto apre un commento solo dove è certo: attaccato a un operatore o a una parentesi, o in un motivo, è un dubbio.
  commento() {
    if (this.inQuadre || !' \t\n;'.includes(this.s[this.i - 1] || '\n')) dubbio('cancelletto');
    const a = this.s.indexOf('\n', this.i);
    const fine = a < 0 ? this.s.length : a;
    this.commenti.push({ da: this.i, a: fine, tieni: [] });
    this.i = fine;
  }

  // Il motivo di un ramo di case, fino alla sua parentesi; o niente, se il case finisce qui.
  schema(aCapo) {
    const { s } = this;
    for (;;) {
      const c = s[this.i];
      if (c === ' ' || c === '\t') this.i += 1;
      else if (c === '\n') aCapo();
      else if (c === '#') this.commento();
      else break;
    }
    if (/^esac(?![^ \t\n;&|)<>])/.test(s.slice(this.i, this.i + 5))) return;
    if (s[this.i] === '(') this.i += 1;
    for (;;) {
      const c = s[this.i];
      if (c === ')') { this.i += 1; return; }
      if (c === ' ' || c === '\t' || c === '|') { this.i += 1; continue; }
      if (c === undefined || '\n;&<>(#'.includes(c)) dubbio('motivo di case');
      this.parola({});
    }
  }

  // Il corpo di un heredoc, dalla riga dopo fino al delimitatore compreso.
  corpo(h, fine) {
    const { s } = this;
    const da = this.i;
    let testoFino = -1;
    while (this.i < s.length) {
      const inizio = this.i;
      let riga = '';
      for (;;) {
        const n = s.indexOf('\n', this.i);
        riga += s.slice(this.i, n < 0 ? s.length : n);
        this.i = n < 0 ? s.length : n + 1;
        // Senza virgolette sul delimitatore bash unisce la riga che finisce con una barra rovescia a quella dopo, prima
        // di cercare la fine: altrimenti qui il testo finirebbe prima che per bash.
        if (h.quotato || n < 0 || !/(?:^|[^\\])(?:\\\\)*\\$/.test(riga)) break;
        riga = riga.slice(0, -1);
      }
      if (h.tab) riga = riga.replace(/^\t+/, '');
      if (riga === h.fine) { testoFino = inizio; break; }
      // Dentro una sostituzione bash chiude il testo anche su `FINE)`, con un solo avviso.
      if (fine && riga.startsWith(h.fine) && riga.includes(')', h.fine.length)) dubbio('fine di un heredoc attaccata a una parentesi');
    }
    // Se la fine non si trova, bash può averla trovata prima, e dopo ci sarebbero dei comandi.
    if (testoFino < 0) dubbio('heredoc non finito');
    const dopo = this.i;
    const tieni = h.quotato ? [] : this.sostituzioni(da, testoFino, h.ctx);
    this.i = dopo;
    // L'a capo dopo il delimitatore resta fuori: coperto, unirebbe il comando dopo al testo.
    h.cmd.stdin.push({ da, a: s[dopo - 1] === '\n' ? dopo - 1 : dopo, tieni });
  }

  /** Le sostituzioni eseguite in un testo, [da, a) ciascuna. */
  sostituzioni(da, fino, ctx) {
    const { s } = this;
    const tieni = [];
    this.i = da;
    while (this.i < fino) {
      const c = s[this.i];
      if (c === '\\') { this.protetto(); continue; }
      if (c !== '$' && c !== '`') { this.i += 1; continue; }
      const a = this.i;
      if (c === '`') this.accenti(ctx); else this.dollaro({ ...ctx, doppie: true });
      if (this.i > fino) dubbio('sostituzione oltre il testo');
      if (this.i > a + 1) tieni.push([a, this.i]);
    }
    return tieni;
  }

  delimitatore(cmd, ctx) {
    const { s } = this;
    const tab = s[this.i] === '-';
    if (tab) this.i += 1;
    while (s[this.i] === ' ' || s[this.i] === '\t') this.i += 1;
    let fine = '';
    let quotato = false;
    const da = this.i;
    // Solo gli spazi che valgono per bash: un \r resta nel delimitatore, o la fine del testo cadrebbe altrove.
    while (this.i < s.length && !' \t\n;&|<>()'.includes(s[this.i])) {
      const c = s[this.i];
      if (c === '$' || c === '`') dubbio('delimitatore');
      if (c === "'" || c === '"') {
        const b = s.indexOf(c, this.i + 1);
        const dentro = b < 0 ? '\n' : s.slice(this.i + 1, b);
        if (/[\n\\$`]/.test(dentro)) dubbio('delimitatore');
        fine += dentro;
        quotato = true;
        this.i = b + 1;
      } else if (c === '\\') {
        if (/[\n]/.test(s[this.i + 1] || '\n')) dubbio('delimitatore');
        fine += s[this.i + 1];
        quotato = true;
        this.i += 2;
      } else { fine += c; this.i += 1; }
    }
    // Con `<<-` bash confronta la riga anche prima di toglierle i tabulatori. Una forma così rara non si legge: conta come rete.
    if (this.i === da || s[da] === '#' || fine.includes('\t')) dubbio('delimitatore');
    return { cmd, tab, fine, quotato, ctx: sotto(ctx) };
  }

  parolaDopo(ctx) {
    while (this.s[this.i] === ' ' || this.s[this.i] === '\t') this.i += 1;
    if (this.i >= this.s.length || '\n;&|<>()#'.includes(this.s[this.i])) dubbio('redirezione');
    return this.parola(ctx);
  }

  uscita(cmd, ctx) {
    if (this.s.startsWith('>(', this.i)) { cmd.file = true; return; }
    while (this.s[this.i] === ' ' || this.s[this.i] === '\t') this.i += 1;
    // `> >(bash)`: chi riceve lo legge la lista, l'uscita intanto è come un file.
    if (this.s.startsWith('>(', this.i)) { cmd.file = true; return; }
    const p = this.parolaDopo(ctx);
    if (!p.letterale || !USCITE_INNOCUE.has(p.testo)) cmd.file = true;
  }

  redirezione(cmd, ctx) {
    const m = /^(?:>>|>\||>&|<>|<&|>|<)/.exec(this.s.slice(this.i, this.i + 2))[0];
    this.i += m.length;
    if (m === '>&' || m === '<&') {
      const d = /^(?:\d+-?|-)(?=[ \t\n;&|<>()]|$)/.exec(this.s.slice(this.i, this.i + 12));
      if (d) { this.i += d[0].length; return; }
    }
    if (m === '<') {
      if (/^\s*<\(/.test(this.s.slice(this.i, this.i + 40))) return;
      this.parolaDopo(ctx);
    } else this.uscita(cmd, ctx);
  }

  parola(ctx) {
    const { s } = this;
    const da = this.i;
    const regioni = [];
    let testo = '';
    let letterale = true;
    let graffa = false;
    while (this.i < s.length && !' \t\n;&|<>()'.includes(s[this.i])) {
      const c = s[this.i];
      const qui = () => sotto({ ...ctx, assegna: ctx.assegna || ASSEGNA.test(s.slice(da, this.i)) });
      if (c === '\\') {
        if (s[this.i + 1] !== '\n') {
          testo += s[this.i + 1] || '';
          regioni.push({ da: this.i, a: Math.min(this.i + 2, s.length), tieni: [] });
        }
        this.protetto();
      } else if (c === "'") {
        const b = s.indexOf("'", this.i + 1);
        if (b < 0) dubbio('virgolette non chiuse');
        testo += s.slice(this.i + 1, b);
        regioni.push({ da: this.i + 1, a: b, tieni: [] });
        this.i = b + 1;
      } else if (c === '"' || (c === '$' && s[this.i + 1] === '"')) {
        const r = this.doppie(c === '"' ? this.i : this.i + 1, qui());
        testo += s.slice(r.da, r.a).replace(/\\([$`"\\])/g, '$1');
        if (r.tieni.length || /\$/.test(s.slice(r.da, r.a))) letterale = false;
        regioni.push(r);
      } else if (c === '$' && s[this.i + 1] === "'") {
        const m = /^(?:[^'\\]|\\[\s\S])*'/.exec(s.slice(this.i + 2));
        if (!m) dubbio('virgolette non chiuse');
        letterale = false;
        regioni.push({ da: this.i + 2, a: this.i + 1 + m[0].length, tieni: [] });
        this.i += 2 + m[0].length;
      } else if (c === '$') {
        letterale = false;
        this.dollaro(qui());
      } else if (c === '`') {
        letterale = false;
        this.accenti(qui());
      } else { graffa = graffa || c === '{'; testo += c; this.i += 1; }
    }
    if (this.i > s.length) this.i = s.length;
    const grezzo = s.slice(da, this.i);
    // `{a,b}` diventa più parole, e una può essere un'opzione che qui non si vede.
    return { testo, letterale, regioni, grezzo, piu: graffa && /,|\.\./.test(grezzo) };
  }

  doppie(apre, ctx) {
    const { s } = this;
    const tieni = [];
    this.i = apre + 1;
    for (;;) {
      const c = s[this.i];
      if (c === undefined) dubbio('virgolette non chiuse');
      if (c === '"') { this.i += 1; return { da: apre + 1, a: this.i - 1, tieni }; }
      if (c === '\\') { this.protetto(); continue; }
      if (c !== '$' && c !== '`') { this.i += 1; continue; }
      const a = this.i;
      if (c === '`') this.accenti(ctx); else this.dollaro({ ...ctx, doppie: true });
      if (this.i > a + 1) tieni.push([a, this.i]);
    }
  }

  dollaro(ctx) {
    const { s } = this;
    const d = s.slice(this.i, this.i + 3);
    if (d === '$((' && this.aritmetica(this.i + 1)) return;
    if (d.startsWith('$(')) {
      this.i += 2;
      this.lista(')', sotto(ctx));
      return;
    }
    // `$[…]` è un conto anche lui.
    if (d.startsWith('$[')) this.ignoto();
    if (!d.startsWith('${')) { this.i += 1; return; }
    if (!ESPANSIONE_FERMA.test(s.slice(this.i, this.i + 200))) this.ignoto();
    this.i += 2;
    for (;;) {
      const c = s[this.i];
      if (c === undefined) dubbio('graffa non chiusa');
      if (c === '}') { this.i += 1; return; }
      if (c === '\\') this.protetto();
      else if (c === "'") {
        // Fra doppie virgolette l'apice di un'espansione a volte apre e a volte no: si passa solo dove è lo stesso.
        const b = ctx.doppie && !/^'[^'"}$`\\\n]*'/.test(s.slice(this.i)) ? -1 : s.indexOf("'", this.i + 1);
        if (b < 0) dubbio('apice in un\'espansione');
        this.i = b + 1;
      } else if (c === '"') this.doppie(this.i, ctx);
      else if (c === '`' || s.startsWith('$(', this.i)) {
        this.ignoto();
        if (c === '`') this.accenti(ctx); else this.dollaro(ctx);
      } else if (c === '$') this.dollaro(ctx);
      else this.i += 1;
    }
  }

  // Fra gli accenti gravi non si copre niente; i comandi si contano lo stesso fra quelli che possono eseguire un testo.
  accenti(ctx) {
    const m = /^`((?:[^`\\]|\\[\s\S])*)`/.exec(this.s.slice(this.i));
    if (!m) dubbio('accento grave non chiuso');
    const l = new Lettore(m[1]);
    l.lista('', sotto(ctx));
    for (const c of l.comandi) this.comandi.push({ ...c, stdin: [], parole: c.parole.map((p) => ({ ...p, regioni: [] })) });
    if (m[1].includes('\\')) this.ignoto();
    this.i += m[0].length;
  }

  /**
   * Salta `((…))` se è un conto; falso, senza muoversi, se sono due sottoshell. Con virgolette dentro lancia: in un conto
   * bash esegue le sostituzioni anche fra apici, e lì sembrerebbero testo.
   */
  aritmetica(apre) {
    const { s } = this;
    let aperte = 0;
    for (let j = apre; j < s.length; j += 1) {
      const c = s[j];
      if (c === '(') aperte += 1;
      else if (c === ')') {
        aperte -= 1;
        if (aperte === 1 && s[j + 1] === ')') {
          // Il valore di una variabile in un conto si ricalcola, e bash esegue le sostituzioni che ci trova: solo coi numeri è fermo.
          if (/[A-Za-z_$[]/.test(s.slice(apre, j))) this.ignoto();
          this.i = j + 2;
          return true;
        }
        if (aperte === 1) return false;
      } else if ('"\'`\\\n'.includes(c)) break;
    }
    return dubbio('un conto con delle virgolette');
  }
}

// ─── Chi tratta un testo come dato ──────────────────────────────────────────
// Elenco chiuso, e una regola sola: si copre se OGNI programma del comando è qui, con opzioni che non rieseguono e non
// conservano quello che riceve. Uno che non c'è (una shell, awk, alias) può eseguire il testo passato a un altro.

const CERCA = new Set(['grep', 'egrep', 'fgrep']);
const TESTO = new Set(['cat', 'head', 'tail', 'wc', 'cut', 'tr', 'nl', 'jq', 'echo', 'printf', 'ls', 'pwd', 'date', 'true', 'false', ':',
  'sleep', 'cd', 'rm', 'du', 'df', 'stat', 'basename', 'dirname', 'realpath', 'which', 'diff', 'cmp']);
const DOPO_XARGS = new Set([...CERCA, 'cat', 'head', 'tail', 'wc', 'ls', 'echo']);
const CONTROLLO = new Set(['(', 'for', 'select', 'case', ...CHIUDE]);
const GIT_TESTO = new Set(['commit', 'tag', 'log', 'grep', 'show', 'diff', 'status', 'add', 'branch', 'rev-parse', 'ls-files', 'blame', 'shortlog']);
// Un indirizzo `ext::…`, o `--upload-pack`, passa dalla shell.
const GIT_REMOTO = new Set(['fetch', 'pull', 'push']);
const GIT_ALTRO = new Set(['checkout', 'switch', 'restore', 'merge', 'merge-base', 'stash', 'reset', 'rev-list', 'ls-tree', 'cherry-pick']);
const INTERPRETE_CON_FILE = /^(?:node|nodejs|python[0-9.]*|perl|ruby|php)$/;
const FILE_DI_SCRIPT = /\.(?:mjs|cjs|js|ts|py|pl|rb|php)$/;
// Gli strumenti del progetto che mandano lo stdin com'è: un indirizzo lì è testo. Ogni altro script può scaricarlo.
const STRUMENTI_DI_TESTO = /^(?:\.\/|\/tmp\/filo-strumenti(?:-\d+)?\/|\/home\/user\/Filo\/)?scripts\/(?:routine-channel|manutentore|domanda|compito)\.mjs$/;
// Per interprete: la stessa lettera altrove vuole un valore, come `perl -I cartella`.
const OPZIONE_NODE = /^--(?:test|no-warnings|trace-warnings|enable-source-maps|max-old-space-size=\d+|test-(?:name-pattern|concurrency|timeout)=.*)$/;
const OPZIONE_PYTHON = /^-[uBIOs]$/;
// Le variabili che un programma legge come un comando o come le sue opzioni, che bash usa per trovare i programmi, o che
// calcola da sé quando ricevono un valore, eseguendo le sostituzioni che ci trova.
const VARIABILE_CHE_COMANDA = /^(?:S?RANDOM|SECONDS|OPTIND|HISTCMD|PATH|IFS|ENV|SHELL\w*|HOME|CDPATH|PS\d|_|(?:PROMPT|BASH|GIT|NODE|NPM|PERL|PYTHON|RUBY|PHP|LD|LESS|GREP|RIPGREP|XDG)\w*|\w*(?:PAGER|EDITOR|VISUAL))$/i;
// `_` è l'ultima parola del comando prima, anche nuda dentro un conto.
const RIPRENDE_IL_TESTO = /(?<![A-Za-z0-9_])_(?![A-Za-z0-9_])|BASH_|PROMPT_COMMAND|\/proc\/|\/dev\/fd\//;
// Gli script di sed che non eseguono e non scrivono: la stampa di righe o di un motivo, la sostituzione senza e né w.
const SED_INNOCUO = /^(?:[\d,$~+]*[pdq]?|\/(?:[^/\\\n]|\\[^\n])*\/I?[pd]|s([/|#,])(?:(?!\1)[^\\\n]|\\[^\n])*\1(?:(?!\1)[^\\\n]|\\[^\n])*\1[gpIi\d]*)$/;

const conSostituzione = (a) => a.grezzo === undefined || /\$\(|`/.test(a.grezzo);
// Una parola che di sicuro non è un'opzione, anche quando una parte la dà una variabile.
const nonOpzione = (a) => !a.piu && (a.letterale ? !a.testo.startsWith('-') : /^["']?[^-$`"'\\{]/.test(a.grezzo || '$'));
// Un'assegnazione che cambia i programmi dopo, o con un indice da calcolare.
const comanda = (testo) => VARIABILE_CHE_COMANDA.test(/^\w*/.exec(testo)[0]) || /^\w+\[(?!\d+\])/.test(testo);

/**
 * Le parole di grep che sono il motivo, che non esce mai: nessuna se un'opzione non si riconosce. La prima parola lo è solo
 * senza un `-e`, che può venire dopo: allora è un file, e l'errore lo ristampa. PURA.
 */
function motivi(args) {
  const trovati = [];
  let primo = null;
  for (let i = 0; i < args.length; i += 1) {
    const a = args[i];
    if (nonOpzione(a)) { primo = primo || a; continue; }
    if (!a.letterale || a.piu) return [];
    if (/^-[A-Za-z]*e$/.test(a.testo) && /^-[abcEFGHhIiLlnoPqRrsTUVvwxyZz]*e$/.test(a.testo) && args[i + 1]) trovati.push(args[i += 1]);
    else if (/^-[abcEFGHhIiLlnoPqRrsTUVvwxyZz]*[ABCmdD]$/.test(a.testo)) i += 1;
    else if (!/^-[abcEFGHhIiLlnoPqRrsTUVvwxyZz]*(?:[ABCm]?\d+)?$/.test(a.testo) && !/^--(?:(?:include|exclude|exclude-dir|colou?r)=.*|line-buffered)$/.test(a.testo)) return [];
  }
  return trovati.length || !primo ? trovati : [primo];
}

// `[ -v nome ]` calcola l'indice del nome: un operatore che arriva da una variabile non si vede.
const provaFerma = (args) => {
  const p = args.filter((a) => a.testo !== ']');
  const operatore = (a) => !!a && a.letterale && /^(?:-[A-Za-z]{1,2}|==?|!=)$/.test(a.testo);
  return p.every((a, i) => (a.letterale ? !/^-[vR]$/.test(a.testo)
    : /^"[^"]*"$/.test(a.grezzo) && !conSostituzione(a) && (p.length === 1 || operatore(p[i - 1]) || operatore(p[i + 1]))));
};

/** Il programma di un comando e i suoi argomenti, oltre i prefissi; `nome` '' se non si sa. PURA. */
function programmaDi(cmd) {
  const p = cmd.parole.slice();
  let xargs = false;
  const ignoto = { nome: '', args: [], xargs };
  let cambia = false;
  const via = () => { while (p.length && ASSEGNA.test(p[0].grezzo || '')) cambia = comanda(p.shift().grezzo) || cambia; };
  via();
  if (cambia) return ignoto;
  if (!p.length) return { nome: '', args: [], xargs, vuoto: true };
  for (;;) {
    if (!p.length || !p[0].letterale) return ignoto;
    const nome = p.shift().testo.replace(/^(?:\/usr(?:\/local)?)?\/bin\//, '');
    if (nome === 'command' || nome === 'setsid') continue;
    if (nome === 'env') {
      via();
      if (cambia) return ignoto;
      continue;
    }
    if (nome === 'timeout') {
      while (p.length && p[0].testo.startsWith('-')) if (/^-[ks]$/.test(p.shift().testo)) p.shift();
      if (!p.length || !/^\d/.test(p.shift().testo)) return ignoto;
      continue;
    }
    if (nome === 'xargs') {
      xargs = true;
      while (p.length && p[0].testo.startsWith('-')) {
        const o = p.shift();
        if (!o.letterale || !/^-(?:0|r|t|[nPLI]\S*)$/.test(o.testo)) return ignoto;
        if (/^-[nPLI]$/.test(o.testo)) p.shift();
      }
      if (!p.length) return { nome: 'echo', args: [], xargs };
      continue;
    }
    return { nome, args: p, xargs };
  }
}

/**
 * Come il comando tratta il testo che riceve, o null se non si sa: `args` gli argomenti da coprire, `stdin` se lo è anche
 * l'ingresso, `mai` gli argomenti che non escono da nessuna parte, `senzaIndirizzi` se un indirizzo lì è solo testo,
 * `scarica` se è uno script che potrebbe aprire gli indirizzi che riceve. PURA.
 */
function trattamento(cmd) {
  const { nome, args, xargs, vuoto } = programmaDi(cmd);
  const passa = { args: [], stdin: false };
  if (vuoto) return passa;
  if (!nome || (xargs && !DOPO_XARGS.has(nome))) return null;
  const fermi = args.every((a) => a.letterale);
  const ha = (re) => args.some((a) => re.test(a.testo));
  if (CERCA.has(nome)) return { args, stdin: true, mai: motivi(args) };
  // `rg --pre` esegue un programma, `rg -r` ristampa un testo a scelta.
  if (nome === 'rg') return fermi && args.every((a) => !a.piu && (!a.testo.startsWith('-') || /^-[nilcwovFSsHINUP]*e?$/.test(a.testo))) ? { args, stdin: true } : null;
  // `printf -v` e `wait -p` scrivono in una variabile, e calcolano l'indice del suo nome.
  if (nome === 'printf' && args.length && !nonOpzione(args[0])) return null;
  if (nome === 'wait') return args.every((a) => /^(?:\d+|%\d+|"?\$!"?)$/.test(a.grezzo || '')) ? passa : null;
  if (TESTO.has(nome)) return { args, stdin: true };
  if (/^(?:for|select)$/.test(nome) && args.length && comanda(args[0].testo)) return null;
  // Il nome di una cartella resta sul disco e si rilegge, come un testo scritto in un file.
  if (CONTROLLO.has(nome) || nome === 'mkdir') return passa;
  // Il valore di una variabile resta scoperto: un comando dopo lo può eseguire.
  if (nome === 'export') return args.every((a) => (a.letterale || ASSEGNA.test(a.grezzo)) && nonOpzione(a) && !comanda(a.testo)) ? passa : null;
  // Un confronto numerico fra doppie quadre esegue le sostituzioni che trova nel valore di una variabile.
  if (nome === '[[') return args.some(conSostituzione) || ha(/^-(?:eq|ne|lt|le|gt|ge|v|R)$/) ? null : passa;
  if (nome === '[' || nome === 'test') return provaFerma(args) ? passa : null;
  if (args.some((a) => a.piu)) return null;
  if (nome === 'sort') return fermi && !ha(/^(?:-[A-Za-z]*[oT]|--(?:o|co|t))/) ? { args, stdin: true } : null;
  // Il secondo nome che uniq riceve è un file che scrive.
  if (nome === 'uniq') return fermi && args.every((a) => /^-(?!-?$)/.test(a.testo)) ? { args, stdin: true } : null;
  if (nome === 'find') return fermi && !ha(/^-(?:exec|ok|fprint|fls)/) ? { args, stdin: true } : null;
  if (nome === 'sed') {
    const opzioni = args.filter((a) => a.testo.startsWith('-'));
    if (!fermi || opzioni.some((a) => !/^-[nErs]*e?$/.test(a.testo))) return null;
    // Con -e gli script sono più d'uno, dopo ogni -e; senza, è la prima parola.
    const script = opzioni.some((a) => a.testo.endsWith('e')) ? args.filter((a, i) => i > 0 && /^-[nErs]*e$/.test(args[i - 1].testo))
      : args.filter((a) => !a.testo.startsWith('-')).slice(0, 1);
    return script.length && script.every((a) => SED_INNOCUO.test(a.testo)) ? { args, stdin: true } : null;
  }
  if (nome === 'git') {
    const p = args.slice();
    while (p.length && p[0].letterale && (p[0].testo === '-C' || p[0].testo === '--no-pager')) if (p.shift().testo === '-C') p.shift();
    const sotto = p.length && p[0].letterale ? p.shift().testo : '';
    if (GIT_REMOTO.has(sotto)) return p.every((a) => a.letterale) ? passa : null;
    if (GIT_ALTRO.has(sotto)) return p.some(conSostituzione) ? null : passa;
    if (!GIT_TESTO.has(sotto) || p.some((a) => /^--(?:out|ext)/.test(a.testo))) return null;
    // `git grep -O<programma>` passa dalla shell.
    if (sotto === 'grep' && p.some((a) => /^-[A-Za-z]*O|^--op/.test(a.testo))) return null;
    // Una di queste opzioni può arrivare anche da una variabile: ci vuole un posto dove git si aspetta un valore.
    const valore = sotto === 'commit' || sotto === 'tag' ? /^(?:-[A-Za-z]*[mF]|--message|--file)$/ : /^--(?:grep|author)$/;
    const trattini = p.findIndex((a) => a.letterale && a.testo === '--');
    if (!p.every((a, i) => a.letterale || nonOpzione(a) || (trattini >= 0 && i > trattini) || (i > 0 && p[i - 1].letterale && valore.test(p[i - 1].testo)))) return null;
    return { args: p, stdin: true, senzaIndirizzi: sotto === 'commit' || sotto === 'tag' };
  }
  if (nome === 'npm') {
    const fine = args.findIndex((a) => a.letterale && a.testo === '--');
    const suoi = fine < 0 ? args : args.slice(0, fine);
    if (!suoi.length || !/^(?:run|run-script|test|t)$/.test(suoi[0].testo) || suoi.some((a) => !a.letterale || /^-(?!$|s$|-silent$)/.test(a.testo))) return null;
    // `npm run env -- comando` lancia il comando, e senza nome lo script è la parola dopo `--`.
    const script = suoi.slice(1).find((a) => !a.testo.startsWith('-'));
    if (/^run/.test(suoi[0].testo) && (!script || script.testo === 'env')) return null;
    return { args: args.slice(1), stdin: true };
  }
  if (INTERPRETE_CON_FILE.test(nome)) {
    const innocua = /^node/.test(nome) ? OPZIONE_NODE : (/^python/.test(nome) ? OPZIONE_PYTHON : /^(?!)/);
    const i = args.findIndex((a) => !(a.letterale && innocua.test(a.testo)));
    if (i < 0 || !args[i].letterale || args[i].testo.startsWith('-') || !FILE_DI_SCRIPT.test(args[i].testo)) return null;
    return { args: args.slice(i + 1), stdin: true, scarica: !STRUMENTI_DI_TESTO.test(args[i].testo) };
  }
  return null;
}

/** Il comando col testo che nessuno esegue coperto da trattini, lungo uguale. Lancia se non lo capisce. PURA. */
export function copriIlTesto(s) {
  const l = new Lettore(s);
  l.lista('', {});
  const modi = l.comandi.map((c) => ({ c, modo: trattamento(c) }));
  if (modi.some(({ modo }) => !modo)) return s;
  // Un file scritto qui può essere lo script, o l'elenco di indirizzi, di un comando dopo.
  const conFile = modi.some(({ c }) => c.file);
  // Gli indirizzi sono testo solo se nessuno script del comando può riceverli e scaricarli.
  const scarica = modi.some(({ modo }) => modo.scarica);
  const via = s.split('');
  const copri = (r, indirizzi) => {
    const salvi = r.tieni.slice();
    if (indirizzi) for (const m of s.slice(r.da, r.a).matchAll(/(?:https?|ftp):\/\//gi)) salvi.push([r.da + m.index, r.da + m.index + m[0].length]);
    salvi.sort((x, y) => x[0] - y[0]);
    let da = r.da;
    for (const [x, y] of [...salvi, [r.a, r.a]]) {
      for (let j = da; j < x; j += 1) via[j] = '-';
      da = Math.max(da, y);
    }
  };
  for (const r of l.commenti) copri(r, false);
  for (const { c, modo } of modi) {
    // Il testo finito in una variabile o in un file si può rieseguire: lì si copre solo quello che non esce mai.
    const fermo = !c.assegna && !conFile;
    for (const a of fermo ? modo.args : modo.mai || []) for (const r of a.regioni) copri(r, scarica || !modo.senzaIndirizzi);
    if (modo.stdin && fermo) for (const r of c.stdin) copri(r, scarica);
  }
  const coperto = via.join('');
  return RIPRENDE_IL_TESTO.test(coperto) ? s : coperto;
}
