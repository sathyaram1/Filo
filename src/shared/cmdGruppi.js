// Parte di cmdClassify.js (#2493): gruppi, sottoespressioni e `if` di PowerShell (#516), variabili, cicli e righe (#1314),
// le letture di ogni shell, la riga piatta.
// Si registra su SN_CMD_PARTI dopo le altre parti, da cui prende al caricamento; la compone cmdClassify.js, con le regole.
(function (global) {
  'use strict';
  const P = global.SN_CMD_PARTI;
  const {
    TRE, unquote, SEGNAPOSTO, shellPosix, programOf, PS_READ, SPOSTAMENTI, LEVEL1, LEVEL1_MUTATES, dequote, FONTI_NOTE,
    CALCOLANO, nomiVariabili, VAR_INNOCUE, peggiore, due, MOTIVI, APICE_TESTO, VIRGOLETTE_TESTO, contesto, segniInterni,
    forsePowerShell, PS_IMPOSTA_AUTOMATICA_RE, PS_PARAMETRO_VARIABILE, forseDash, APICE_CHE_DASH_CHIUDE, sequenzaDiTubi, UNO, classifyOneDet,
    gitAltrove, spostati, chiaveCwd, segmentIsRead, LETTI_DAL_TUBO, PERCORSO_DAL_TUBO, CERCANO_NOME, argomenti,
    parametro, ELENCA_OGGETTI, PS_PIPE_ONLY, perimetroDi, CHAIN_RE, SEGNO_GRUPPO, graffe, mascheraSeparatori, rimettiSeparatori,
    LEVEL1_ESEGUE, tre,
  } = P;
  // Le forme composte di PowerShell (#1314) valgono dove la shell è di sicuro PowerShell: in sh e in cmd `"a" + x`
  // lancia un programma, e senza contesto la shell non si sa.
  const psCerta = (c) => !c.sistemaIgnoto && forsePowerShell(c);
  // Quali virgolette conta la shell (vedi `stringheChiuse`): senza contesto valgono le regole di tutte.
  const famigliaDi = (c) => (c.sistemaIgnoto ? 'tutte' : c.shell === 'cmd' ? 'cmd' : shellPosix(c) ? 'posix' : 'ps');

  // ── Gruppi, sottoespressioni e `if` di PowerShell (#516) ─────────────────
  // `( )`, `@( )` e `$( )` ESEGUONO ciò che contengono, anche come argomento di
  // un comando qualunque (`ls (Remove-Item x)` cancella). Ogni gruppo e ogni
  // ramo di un `if` si classifica per ciò che esegue; il comando attorno, con
  // SEGNAPOSTO al posto del gruppo. Una forma che `smonta` non riconosce è 3.
  const PROF_MAX = 8;
  const CD_RE = /(^|[^\w-])(cd|chdir|set-location|sl|pushd|popd)(?![\w-])/i;
  // Fra virgolette doppie `$( )` esegue: una stringa che lo contiene non è un letterale, ovunque lo si chieda (#1799.1).
  const LETTERALE = String.raw`'[^']*'|"(?:[^"$]|\$(?!\())*"|-?\d+(?:\.\d+)?|\$(?:env:)?[A-Za-z_]\w*`;
  const LETTERALI_RE = new RegExp(`^\\s*(?:${LETTERALE})(?:\\s*,\\s*(?:${LETTERALE}))*\\s*$`, 'i');
  const LETTERALE_G = new RegExp(LETTERALE, 'gi');
  const TERMINE_RE = /^(?:'[^']*'|"[^"]*"|-?\d+(?:\.\d+)?(?:kb|mb|gb|tb|pb)?|\$(?:env:)?[A-Za-z_]\w*)/i;
  const MEMBRI_RE = /^(?:\.[A-Za-z_]\w*|\[-?\d+\])*/;
  const OPERATORE_RE = /^\s*(?:-[ci]?(?:eq|ne|gt|ge|lt|le|like|notlike|match|notmatch|contains|notcontains|in|notin|join|and|or|xor)(?![\w-])|-f(?![\w-])|[+*/%,]|-(?=\s))/i;
  const UNARIO_RE = /^\s*(?:!|-not(?![\w-]))/i;
  const VALORE_RE = new RegExp(`${TERMINE_RE.source}$`, 'i');

  const saltaSpazi = (s, k) => { while (k < s.length && /\s/.test(s[k])) k += 1; return k; };

  // Indice della parentesi che chiude quella in `i`, saltando le stringhe; -1 se manca.
  function chiusura(s, i) {
    const apre = s[i];
    const chiude = apre === '(' ? ')' : '}';
    let prof = 0;
    for (let k = i; k < s.length; k++) {
      const ch = s[k];
      if (ch === '"' || ch === "'") {
        const j = fineStringa(s, k);
        if (j < 0) return -1;
        k = j;
      } else if (ch === apre) prof += 1;
      else if (ch === chiude && (prof -= 1) === 0) return k;
    }
    return -1;
  }

  // Indice della virgoletta che chiude quella in `k`, -1 se manca. Fra virgolette doppie salta le `$( )`: il loro
  // codice ha stringhe sue (`"a $("b") c"`).
  function fineStringa(s, k) {
    const q = s[k];
    for (let j = k + 1; j < s.length; j++) {
      if (s[j] === q) return j;
      if (q === '"' && s[j] === '$' && s[j + 1] === '(' && (j = chiusura(s, j + 1)) < 0) return -1;
    }
    return -1;
  }

  // Una stringa fra virgolette doppie dove ogni `$( )` è un gruppo, che esegue (#1314): `fine` è la virgoletta che
  // chiude, `testo` la stringa col SEGNAPOSTO al posto dei gruppi. null se non si chiude.
  function stringa(s, k, gruppo) {
    let testo = '"';
    for (let j = k + 1; j < s.length; j++) {
      if (s[j] === '"') return { fine: j, testo: `${testo}"` };
      if (s[j] === '$' && s[j + 1] === '(') {
        j = gruppo(j + 1);
        if (j < 0) return null;
        testo += SEGNAPOSTO;
      } else testo += s[j];
    }
    return null;
  }

  // ── Variabili, cicli e righe di PowerShell (#1314) ────────────────────────
  // Una lettura composta (`$n = (gci).Count; $n`, `foreach ($d in "a","b") { gci $d }`, `"a","b" | % { gci $_ }`) si
  // misura sostituendo ogni variabile col suo valore: un letterale com'è scritto, il resto come il gruppo che lo
  // produce, che si classifica per ciò che esegue. Così perimetro e livello vedono quello che il comando riceve.
  const VALORI_MAX = 16;
  // Oltre queste misure in tutta la riga si chiede: i cicli annidati moltiplicano i corpi da misurare.
  const MISURE_RIGA_MAX = 1000;
  // Oltre questa crescita del testo per le sostituzioni si chiede: variabili fatte di due copie della precedente
  // raddoppiano a ogni riga, e il giudizio gira nel main prima di ogni conferma.
  const CRESCITA_MAX = 65536;
  // Automatiche, preferenze (cambiano come lavorano i comandi dopo) e quelle con cui Filo legge l'esito (#718).
  const RISERVATE = new Set([
    '_', 'args', 'input', 'this', 'matches', 'true', 'false', 'null', 'home', 'pwd', 'host', 'error', 'lastexitcode',
    'foreach', 'switch', 'ofs', 'executioncontext', 'myinvocation', 'nestedpromptlevel', 'shellid', 'profile', 'pid',
    'stacktrace', 'event', 'eventargs', 'eventsubscriber', 'sender', 'sourceargs', 'sourceeventargs', 'outputencoding',
    'formatenumerationlimit', 'consolefilename', 'islinux', 'ismacos', 'iswindows', 'iscoreclr', 'transcript',
    'enabledexperimentalfeatures',
  ]);
  const riservata = (n) => RISERVATE.has(n) || /^(?:ps|log|maximum|__filo)|preference$/.test(n);
  // `$n = …`, e coi composti `$n += …` (un totale che cresce): il secondo gruppo è l'operatore.
  const ASSEGNA_RE = /^\$([A-Za-z_]\w*)\s*([-+*/%]?)=(?!=)/;
  const INCREMENTA_RE = /^\$([A-Za-z_]\w*)\s*(?:\+\+|--)/;
  const ASSEGNAZIONI_RE = /\$([A-Za-z_]\w*)\s*(?:[-+*/%]?=(?!=)|\+\+|--)|\bforeach\s*\(\s*\$([A-Za-z_]\w*)|\[ref\]\s*\$([A-Za-z_]\w*)/gi;
  const IMPOSTA_VARIABILI_RE = new RegExp(String.raw`${PS_PARAMETRO_VARIABILE}(?=$|[\s:;|,)}])`, 'i');
  // Le forme che legge solo `smonta`: un'istruzione che comincia con un valore, `foreach (`, `try {`,
  // `ForEach-Object {` (anche dopo -Process).
  const COMPOSTE_RE = /(?:^|[;|]|&&)\s*(?:['"]|-?\d|\$[A-Za-z_])|\bforeach\s*\(|(?:^|[;|]|&&)\s*try\s*\{|(?:^|[\s|])(?:foreach-object|foreach|%)(?:\s+-pr\w*)?\s*\{/i;
  const TESTA_VALORE_RE = /^(?:['"]|-?\d|\$[A-Za-z_])/;
  const UN_LETTERALE_RE = new RegExp(`^(?:${LETTERALE})$`, 'i');

  // Si sostituisce una variabile che la riga assegna una volta sola, con `=`, o solo con `$x = …` in testa a
  // un'istruzione della fila (dopo `;`): lì ogni istruzione la legge col valore dell'ultima assegnazione (#1799.1).
  function variabiliSostituibili(s) {
    if (IMPOSTA_VARIABILI_RE.test(s)) return new Set();
    const inFila = istruzioniInFila(s);
    const conte = new Map();
    for (const m of s.matchAll(ASSEGNAZIONI_RE)) {
      const n = (m[1] || m[2] || m[3]).toLowerCase();
      const [k, fila] = conte.get(n) || [0, true];
      conte.set(n, [k + 1, fila && inFila.has(m.index) && /^\$\w+\s*=$/.test(m[0])]);
    }
    return new Set([...conte].filter(([n, [k, fila]]) => (k === 1 || fila) && !riservata(n)).map(([n]) => n));
  }

  // Dove comincia ogni istruzione che la riga esegue di sicuro, in ordine: in testa o dopo un `;` fuori da stringhe,
  // gruppi e blocchi. Dopo `&&` e `||` l'istruzione può non partire.
  function istruzioniInFila(s) {
    const inizi = new Set();
    for (let k = saltaSpazi(s, 0); k < s.length;) {
      inizi.add(k);
      const f = fineIstruzione(s, k);
      if (f < 0 || s[f] !== ';') break;
      k = saltaSpazi(s, f + 1);
    }
    return inizi;
  }

  // Una lista di soli letterali, anche fra `@( )` o `( )` (`@("a","b")`): il loro testo; null se no.
  function letterali(t) {
    const m = /^@?\(([\s\S]*)\)$/.exec(t.trim());
    const dentro = m ? m[1] : t;
    return LETTERALI_RE.test(dentro) ? dentro.trim() : null;
  }
  const valoreAssegnato = (destra) => letterali(destra) ?? `$(${destra})`;
  // Una variabile che la riga assegna ma che non si può sostituire (riassegnata, un totale che cresce, la variabile di
  // un ciclo dopo il ciclo) vale ciò che le è stato dato, già misurato: un valore che non si sa, non una del sistema.
  const valoreDellaRiga = (nome) => `$(Get-Variable ${nome} -ValueOnly)`;
  // Un corpo che riassegna la variabile del ciclo non la legge più col valore del giro.
  const riassegna = (t, nomi) => [...t.matchAll(ASSEGNAZIONI_RE)].some((m) => nomi.includes((m[1] || m[2] || m[3]).toLowerCase()));
  const comeGruppo = (v) => (v.startsWith('$(') ? v : `$(${v})`);
  const fuoriStringa = (v) => (UN_LETTERALE_RE.test(v) || v.startsWith('$(') ? v : `@(${v})`);
  // Fra virgolette doppie un letterale semplice entra come testo; il resto come `$( )`.
  function inStringa(v) {
    const m = /^(?:'([^'"$`]*)'|"([^"$`]*)"|(-?\d+(?:\.\d+)?)|(\$env:[A-Za-z_]\w*))$/i.exec(v);
    return m ? m.slice(1).find((x) => x != null) : comeGruppo(v);
  }

  // Il testo con le variabili di `valori` (nome minuscolo → valore) sostituite, fuori dagli apici. Seguita da `.` o
  // `[` una variabile diventa un gruppo: la proprietà di un letterale non è quel letterale. `soloPrimo`: non dentro
  // i blocchi, dove `$_` è l'oggetto di un altro tubo. Una variabile che si sta assegnando resta com'è. null se il
  // testo cresce oltre CRESCITA_MAX.
  function sostituisci(t, valori, soloPrimo = false, prof0 = 0, limite = t.length + CRESCITA_MAX) {
    const re = new RegExp(String.raw`\$(${[...valori.keys()].join('|')})(?![\w:${SEGNO_GRUPPO}])(?!\s*(?:[-+*/%]?=(?!=)|\+\+|--))`, 'iy');
    let prof = prof0;
    const trova = (k) => {
      if (t[k] !== '$' || (soloPrimo && prof > 0)) return null;
      re.lastIndex = k;
      return re.exec(t);
    };
    let out = '';
    for (let k = 0; k < t.length; k++) {
      const ch = t[k];
      let m;
      if (ch === "'") {
        const j = t.indexOf("'", k + 1);
        if (j < 0) return out + t.slice(k);
        out += t.slice(k, j + 1);
        k = j;
      } else if (ch === '"') {
        let j = k + 1;
        out += '"';
        for (; j < t.length && t[j] !== '"'; j++) {
          if (t[j] === '$' && t[j + 1] === '(') {
            const c = chiusura(t, j + 1);
            if (c < 0) return out + t.slice(j);
            const dentro = sostituisci(t.slice(j + 2, c), valori, soloPrimo, prof, limite - out.length);
            if (dentro == null) return null;
            out += `$(${dentro})`;
            j = c;
          } else if ((m = trova(j))) {
            out += inStringa(valori.get(m[1].toLowerCase()));
            if (out.length > limite) return null;
            j += m[0].length - 1;
          } else out += t[j];
        }
        if (j >= t.length) return out;
        out += '"';
        k = j;
      } else if ((m = trova(k))) {
        const v = valori.get(m[1].toLowerCase());
        out += /[.[]/.test(t[k + m[0].length] || '') ? comeGruppo(v) : fuoriStringa(v);
        if (out.length > limite) return null;
        k += m[0].length - 1;
      } else {
        if (ch === '{') prof += 1;
        else if (ch === '}') prof -= 1;
        out += ch;
      }
    }
    return out;
  }

  // Dove finisce l'istruzione che comincia in `k`: al primo `;`, `&&` o `||` fuori da stringhe, gruppi e blocchi.
  function fineIstruzione(s, k) {
    for (; k < s.length; k++) {
      const ch = s[k];
      if (ch === '"' || ch === "'") k = fineStringa(s, k);
      else if (ch === '(' || ch === '{') k = chiusura(s, k);
      else if (ch === ';' || (ch === '&' && s[k + 1] === '&') || (ch === '|' && s[k + 1] === '|')) return k;
      if (k < 0) return -1;
    }
    return s.length;
  }

  // I valori che prende la variabile di un ciclo: i letterali della lista uno per uno, o ciò che stampa la sorgente,
  // che si classifica per ciò che esegue. null oltre VALORI_MAX.
  function valoriDi(sorgente, aggiungi) {
    const t = sorgente.trim();
    const l = letterali(t);
    if (l != null) {
      const v = l.match(LETTERALE_G);
      return v.length > VALORI_MAX ? null : v;
    }
    aggiungi(t, false);
    return [`$(${t})`];
  }

  // `foreach ($d in …) { … }` da `k`, dopo la parola: il corpo si misura con ogni valore. -1 se la forma non è questa.
  function perOgni(s, k, aggiungi) {
    k = saltaSpazi(s, k);
    const j = s[k] === '(' ? chiusura(s, k) : -1;
    const m = j < 0 ? null : /^\s*\$([A-Za-z_]\w*)\s+in\s+(\S[\s\S]*)$/i.exec(s.slice(k + 1, j));
    if (!m || riservata(m[1].toLowerCase())) return -1;
    const a = saltaSpazi(s, j + 1);
    const f = s[a] === '{' ? chiusura(s, a) : -1;
    const valori = f < 0 || riassegna(s.slice(a + 1, f), [m[1].toLowerCase()]) ? null : valoriDi(m[2], aggiungi);
    if (!valori) return -1;
    for (const v of valori) {
      const corpo = sostituisci(s.slice(a + 1, f), new Map([[m[1].toLowerCase(), v]]));
      if (corpo == null) return -1;
      aggiungi(corpo, true);
    }
    return f + 1;
  }

  // `… | ForEach-Object { … }` da `i`: `$_` del blocco vale ogni oggetto che arriva da `monte`. Solo la forma con un
  // blocco solo, anche dopo -Process (con -Begin, -End o un nome di metodo vale segmentIsRead). -1 se la forma non è
  // questa. `-p` da solo non è -Process: lo è anche -Parallel.
  function perOgniOggetto(s, i, monte, aggiungi) {
    const p = /^(?:foreach-object|foreach|%)(?:\s+-pr(?:o(?:c(?:e(?:s(?:s)?)?)?)?)?)?(?=\s|\{)/i.exec(s.slice(i));
    const k = p ? saltaSpazi(s, i + p[0].length) : -1;
    const f = s[k] === '{' ? chiusura(s, k) : -1;
    if (f < 0) return -1;
    const dopo = saltaSpazi(s, f + 1);
    if (dopo < s.length && !/^(?:;|&&|\|)/.test(s.slice(dopo))) return -1;
    if (riassegna(s.slice(k + 1, f), ['_', 'psitem'])) return -1;
    const valori = valoriDi(monte, aggiungi);
    if (!valori) return -1;
    for (const v of valori) {
      const corpo = sostituisci(s.slice(k + 1, f), new Map([['_', v], ['psitem', v]]), true);
      if (corpo == null) return -1;
      aggiungi(corpo, true);
    }
    return f + 1;
  }

  // Un comando su più righe: l'a capo dopo `|`, `,`, `;`, `{`, `(`, prima di `|`, `)`, `}` e di `else`, `catch` o
  // `finally` dopo la graffa continua l'istruzione, come il backtick in fondo alla riga; altrove la chiude, come `;`. Un commento, un
  // altro backtick o un a capo dentro una stringa lasciano il testo com'è, che quindi resta 3.
  function unisciRighe(cmd) {
    if (!/[\r\n]/.test(cmd)) return cmd;
    let out = '';
    for (let k = 0; k < cmd.length; k++) {
      const ch = cmd[k];
      if (ch === '"' || ch === "'") {
        const j = fineStringa(cmd, k);
        if (j < 0 || /[\r\n]/.test(cmd.slice(k, j))) return cmd;
        out += cmd.slice(k, j + 1);
        k = j;
      } else if (ch === '#') return cmd;
      else if (ch === '`') {
        const a = /^`\r?\n/.exec(cmd.slice(k));
        if (!a) return cmd;
        out += ' ';
        k += a[0].length - 1;
      } else if (ch === '\r' || ch === '\n') {
        let j = k;
        while (j < cmd.length && /\s/.test(cmd[j])) j += 1;
        const prima = out.trimEnd().slice(-1);
        const dopo = cmd.slice(j);
        const continua = !prima || !dopo || /[|,;{(]/.test(prima) || /^[|)}]/.test(dopo)
          || (prima === '}' && /^(?:else(?:if)?|catch|finally)(?![\w-])/i.test(dopo))
          || (dopo[0] === '{' && (prima === ')' || /\}\s*(?:else|catch(?:\s*\[[\w.]+\])*|finally)$|(?:^|[\s;])try$/i.test(out.trimEnd())));
        out += continua ? ' ' : '; ';
        k = j - 1;
      } else out += ch;
    }
    return out;
  }

  // Un gruppo si apre dopo uno spazio, una virgola, un `!` o il `-Nome:` di un
  // parametro. Attaccato a un nome (`$f.MoveTo(`, `[IO.File]::Delete(`) è una
  // chiamata di metodo, che non si classifica.
  function apreGruppo(s, i) {
    if (i === 0 || /[\s,!]/.test(s[i - 1])) return true;
    if (s[i - 1] !== ':') return false;
    let k = i - 2;
    while (k >= 0 && /[A-Za-z]/.test(s[k])) k -= 1;
    return k < i - 2 && s[k] === '-' && (k === 0 || /\s/.test(s[k - 1]));
  }

  // `if (…) {…} elseif (…) {…} else {…}`: condizioni e corpi diventano pezzi.
  // Ritorna l'indice dopo l'ultima graffa, -1 se la forma non è questa.
  function seIf(s, k, aggiungi) {
    for (let ramo = 'if'; ;) {
      if (ramo !== 'else') {
        k = saltaSpazi(s, k);
        const j = s[k] === '(' ? chiusura(s, k) : -1;
        if (j < 0 || !s.slice(k + 1, j).trim()) return -1;
        aggiungi(s.slice(k + 1, j), false);
        k = j + 1;
      }
      k = saltaSpazi(s, k);
      const j = s[k] === '{' ? chiusura(s, k) : -1;
      if (j < 0) return -1;
      aggiungi(s.slice(k + 1, j), true);
      k = j + 1;
      if (ramo === 'else') return k;
      const m = /^\s*(elseif|else)(?=[\s({]|$)/i.exec(s.slice(k));
      if (!m) return k;
      ramo = m[1].toLowerCase();
      k += m[0].length;
    }
  }

  // `try {…} catch [Tipo] {…} finally {…}` da `k`, dopo la parola: ogni blocco è un corpo. Indice dopo l'ultima graffa,
  // -1 se la forma non è questa.
  function prova(s, k, aggiungi) {
    let blocchi = 0;
    for (;;) {
      k = saltaSpazi(s, k);
      const j = s[k] === '{' ? chiusura(s, k) : -1;
      if (j < 0) return -1;
      aggiungi(s.slice(k + 1, j), true);
      k = j + 1;
      const m = /^\s*(catch(?:\s*\[[\w.]+\](?:\s*,\s*\[[\w.]+\])*)?|finally)(?=\s*\{)/i.exec(s.slice(k));
      if (!m) return blocchi ? k : -1;
      blocchi += 1;
      k += m[0].length;
    }
  }

  // Un'espressione a inizio istruzione (`(gci).Count -gt 0`, `-not (Test-Path x)`):
  // apre con un gruppo, e fuori dai gruppi ammette solo operatori, proprietà,
  // numeri, stringhe e variabili. `lasciato` è il testo che non si riclassifica.
  // `ps`: in PowerShell anche un valore in testa fa un'espressione (`"Trovati: " + (gci).Count`, #1314).
  function espressione(s, k, gruppo, ps) {
    let lasciato = '';
    for (let primo = true; ; primo = false) {
      let m;
      while ((m = UNARIO_RE.exec(s.slice(k)))) k += m[0].length;
      k = saltaSpazi(s, k);
      if (s[k] === '(' || ((s[k] === '@' || s[k] === '$') && s[k + 1] === '(')) {
        const j = gruppo(s[k] === '(' ? k : k + 1);
        if (j < 0) return null;
        k = j + 1;
      } else if (s[k] === '"' && (ps || !primo)) {
        const r = stringa(s, k, gruppo);
        if (!r) return null;
        lasciato += ` ${r.testo}`;
        k = r.fine + 1;
      } else if ((ps || !primo) && (m = TERMINE_RE.exec(s.slice(k)))) {
        lasciato += ` ${m[0]}`;
        k += m[0].length;
      } else return null;
      k += MEMBRI_RE.exec(s.slice(k))[0].length;
      if (!(m = OPERATORE_RE.exec(s.slice(k)))) return { fine: k, lasciato };
      k += m[0].length;
    }
  }

  // Il comando con ogni gruppo ed ogni `if` sostituiti (`testo`) e ciò che quei
  // costrutti eseguono (`pezzi`). null senza gruppi; TRE se la forma non si
  // riconosce. `mosso`: un pezzo cambia cartella, quindi dopo non la si conosce.
  function smonta(s, c) {
    let chiusa = true;
    let gruppi = false;
    for (let k = 0; k < s.length; k++) {
      const ch = s[k];
      if (ch === '"' || ch === "'") {
        const j = fineStringa(s, k);
        if (j < 0) {
          chiusa = false;
          break;
        }
        // Fra virgolette doppie `$( )` esegue come un gruppo (#1314).
        if (ch === '"' && s.slice(k, j).includes('${')) return TRE;
        if (ch === '"' && s.slice(k, j).includes('$(')) gruppi = true;
        k = j;
      } else if (ch === '(' || (ch === '@' && s[k + 1] === '{')) gruppi = true;
    }
    const ps = psCerta(c);
    if (!gruppi && !(ps && COMPOSTE_RE.test(s))) return null;
    // Virgolette che qui non si leggono come le legge la shell (tipografiche, che
    // PowerShell accetta; dopo un backslash, in bash; non chiuse), `@{` (i valori
    // di una tabella sono comandi), `${…}` (in PowerShell legge un file).
    if (!chiusa || /[`\r\n\u2018-\u201e]|\\['"]|\$\{|@\{/.test(s)) return TRE;
    const pezzi = [];
    let out = '';
    let lasciato = '';
    let spostato = false;
    let mosso = false;
    const aggiungi = (testo, corpo) => {
      pezzi.push({ testo, corpo, spostato });
      // Senza virgolette, come le legge la shell: `c""d` è `cd`.
      if (CD_RE.test(unquote(testo))) { spostato = true; mosso = true; }
    };
    // `@()` e `$()` vuoti (la lista da riempire) non eseguono niente; `()` vuoto non è PowerShell, e resta da misurare.
    const gruppo = (a) => {
      const j = chiusura(s, a);
      if (j > a && (s.slice(a + 1, j).trim() || !/[@$]/.test(s[a - 1]))) aggiungi(s.slice(a + 1, j), false);
      return j;
    };
    const sostituibili = ps ? variabiliSostituibili(s) : new Set();
    const segnabili = ps && !IMPOSTA_VARIABILI_RE.test(s);
    const valori = new Map();
    // Dopo un'istruzione, le variabili che ha assegnato senza un valore sostituibile valgono ciò che hanno ricevuto.
    const segnaAssegnate = (fine) => {
      if (!segnabili) return;
      for (const m of s.slice(monte, fine).matchAll(ASSEGNAZIONI_RE)) {
        const n = (m[1] || m[2] || m[3]).toLowerCase();
        if (!riservata(n) && !valori.has(n)) valori.set(n, valoreDellaRiga(n));
      }
    };
    const lunghezza = s.length;
    let dopoTubo = false;
    let monte = 0;
    let tubo = 0;
    let i = 0;
    while (i < s.length) {
      while (i < s.length && /\s/.test(s[i])) out += s[i++];
      if (i >= s.length) break;
      if (!dopoTubo) {
        monte = i;
        // Le variabili assegnate prima si leggono col loro valore; quella che l'istruzione assegna resta com'è.
        if (valori.size) {
          const f = fineIstruzione(s, i);
          if (f < 0) return TRE;
          const a = ASSEGNA_RE.exec(s.slice(i, f));
          const da = i + (a ? a[0].length : 0);
          const sostituita = sostituisci(s.slice(da, f), valori);
          if (sostituita == null) return TRE;
          s = s.slice(0, da) + sostituita + s.slice(f);
          if (s.length > lunghezza + CRESCITA_MAX) return TRE;
        }
      }
      const resto = s.slice(i);
      let a;
      if (/^if\s*\(/i.test(resto)) {
        i = seIf(s, i + 2, aggiungi);
        if (i < 0) return TRE;
        out += `Write-Output ${SEGNAPOSTO}`;
      } else if (ps && /^foreach\s*\(/i.test(resto)) {
        i = perOgni(s, i + 7, aggiungi);
        if (i < 0) return TRE;
        out += `Write-Output ${SEGNAPOSTO}`;
      } else if (ps && /^try\s*\{/i.test(resto)) {
        i = prova(s, i + 3, aggiungi);
        if (i < 0) return TRE;
        out += `Write-Output ${SEGNAPOSTO}`;
      } else if (ps && (a = ASSEGNA_RE.exec(resto))) {
        const nome = a[1].toLowerCase();
        const f = fineIstruzione(s, i);
        const destra = f < 0 ? '' : s.slice(i + a[0].length, f).trim();
        if (!destra || riservata(nome)) return TRE;
        aggiungi(destra, false);
        if (sostituibili.has(nome) && !a[2]) valori.set(nome, valoreAssegnato(destra));
        out += `Write-Output ${SEGNAPOSTO}`;
        i = f;
      } else if (ps && (a = INCREMENTA_RE.exec(resto))) {
        if (riservata(a[1].toLowerCase())) return TRE;
        out += 'Write-Output 0';
        i += a[0].length;
      } else if (/^(?:[@$]?\(|!|-not(?![\w-]))/i.test(resto) || (ps && TESTA_VALORE_RE.test(resto))) {
        // In sh, bash e zsh `$(…)` in testa esegue come comando ciò che stampa, e `@(…)` è un nome da espandere (#2392).
        if (shellPosix(c) && /^(?:(?:!|-not(?![\w-]))\s*)*[@$]\(/i.test(resto)) return TRE;
        const r = espressione(s, i, gruppo, ps);
        if (!r) return TRE;
        lasciato += r.lasciato;
        out += `Write-Output ${SEGNAPOSTO}`;
        i = r.fine;
      } else if (ps && dopoTubo && (a = perOgniOggetto(s, i, s.slice(monte, tubo), aggiungi)) >= 0) {
        out += 'ForEach-Object { $_ }';
        i = a;
      } else {
        const prog = programOf(/^\S*/.exec(resto)[0]);
        while (i < s.length) {
          const ch = s[i];
          if (ch === ';' || ch === '|' || (ch === '&' && s[i + 1] === '&')) break;
          if (ch === ')' || ch === '}') return TRE;
          let j;
          if (ch === '"') {
            const r = stringa(s, i, gruppo);
            if (!r) return TRE;
            out += r.testo;
            j = r.fine;
          } else if (ch === "'") {
            j = s.indexOf(ch, i + 1);
            if (j < 0) return TRE;
            out += s.slice(i, j + 1);
          } else if (ch === '{') {
            // Uno scriptblock resta com'è (lo giudica segmentIsRead), ma senza gruppi dentro, nemmeno fra virgolette.
            j = chiusura(s, i);
            const fuori = j < 0 ? '(' : s.slice(i, j).replace(/'[^']*'|"[^"]*"/g, (m) => (m.includes('$(') ? '(' : ''));
            if (/\(/.test(fuori)) return TRE;
            out += s.slice(i, j + 1);
          } else if (ch === '(' || ((ch === '@' || ch === '$') && s[i + 1] === '(')) {
            if (!apreGruppo(s, i)) return TRE;
            const a = ch === '(' ? i : i + 1;
            j = chiusura(s, a);
            if (j < 0) return TRE;
            const dentro = s.slice(a + 1, j);
            // Un gruppo di soli letterali (`@("a","b")`) vale quei letterali: un cmdlet li riceve come
            // un elenco, un programma esterno come argomenti separati (`git branch ("-D","x")`).
            if (LETTERALI_RE.test(dentro)) out += dentro.match(LETTERALE_G).join(PS_READ.has(prog) ? ',' : ' ');
            else { aggiungi(dentro, false); out += SEGNAPOSTO; }
          } else {
            out += ch;
            j = i;
          }
          i = j + 1;
        }
        if (SPOSTAMENTI.has(prog)) spostato = true;
      }
      i = saltaSpazi(s, i);
      if (i >= s.length) break;
      const sep = /^(?:;|&&|\|\|?)/.exec(s.slice(i));
      if (!sep) return TRE;
      out += sep[0];
      dopoTubo = sep[0] === '|';
      if (!dopoTubo) segnaAssegnate(i);
      tubo = i;
      i += sep[0].length;
    }
    return { testo: out, pezzi, lasciato, mosso };
  }

  // Un gruppo come argomento vale qualcosa che si sa solo eseguendolo: verso un
  // programma esterno (o in bash) può essere un flag (`git checkout $(echo .)`), in
  // PowerShell uno scriptblock (`(Get-Command f).ScriptBlock`), che questi cmdlet
  // eseguono, e con un input dal tubo qualunque cmdlet. Si accetta solo dove nessun
  // valore cambia il livello o il perimetro, e in testa alla pipeline.
  const ESEGUONO_BLOCCHI = new Set([
    'select-object', 'select', 'sort-object', 'group-object', 'group', 'measure-object', 'measure',
    'compare-object', 'format-table', 'ft', 'format-list', 'fl', 'format-wide', 'fw', 'where',
  ]);
  function gruppoComeArgomento(prog) {
    return (PS_READ.has(prog) || LEVEL1.has(prog) || SPOSTAMENTI.has(prog)) && !ESEGUONO_BLOCCHI.has(prog)
      && !LEVEL1_MUTATES[prog] && !LEVEL1_ESEGUE[prog] && prog !== 'grep' && prog !== 'findstr';
  }
  const gruppiAlPosto = (testo) => testo.split(/;|&&|\|\|/).every((istr) => istr.split('|')
    .every((seg, i) => !seg.includes(SEGNAPOSTO) || (i === 0 && gruppoComeArgomento(programOf(dequote(seg))))));

  function valoreNoto(testo) {
    if (/[({]/.test(String(testo).replace(/'[^']*'|"[^"]*"/g, ''))) return false;
    return String(testo).split(/;|&&|\|\|/).every((istr) => istr.split('|').every((seg, i) => {
      const prog = programOf(dequote(seg.trim()));
      return !seg.trim() || (FONTI_NOTE.has(prog) && !(i > 0 && CALCOLANO.has(prog)));
    }));
  }

  function classifica(cmd, c, prof) {
    const trimmed = String(cmd).trim();
    if (!trimmed || prof > PROF_MAX || (c.misure.n += 1) > MISURE_RIGA_MAX) return TRE;
    const sm = smonta(trimmed, c);
    if (sm === null) return classificaPiatta(trimmed, c);
    // Il testo lasciato fuori non passa dai controlli dei separatori: non ne deve avere, neanche fra virgolette.
    if (sm === TRE || /[;|&<>]/.test(sm.lasciato)) return TRE;
    if (!gruppiAlPosto(sm.testo)) return TRE;
    // Un gruppo che prende testo da un file può valere un percorso di rete (#1072).
    if (sm.pezzi.some((p) => !valoreNoto(p.testo))) c = { ...c, valoriIgnoti: true };
    const ignota = { ...c, cwd: null };
    let det = classificaPiatta(sm.testo.trim(), sm.mosso ? ignota : c);
    if (nomiVariabili(sm.lasciato).some((n) => !VAR_INNOCUE.has(n))) det = peggiore(det, due(MOTIVI.variabili));
    for (const p of sm.pezzi) {
      if (det.level === 3) break;
      const t = p.testo.trim();
      // Ciò che un gruppo stampa diventa l'argomento del comando attorno.
      const cc = { ...(p.spostato ? ignota : c), stampaLibera: false };
      // Il corpo di un `if` può essere vuoto o un valore solo (stringa, numero, variabile), che PowerShell stampa.
      if (p.corpo && !t) continue;
      const sub = p.corpo && VALORE_RE.test(t) ? `Write-Output ${t}` : t;
      det = peggiore(det, classifica(sub, cc, prof + 1));
    }
    return det;
  }

  // cmd toglie ogni `^` fuori dalle virgolette prima di passare il comando: `^.ssh` è `.ssh`, `^\^\host` è
  // `\\host`, `-^-force` è `--force` (#1072.1). null dove qui non si legge come cmd: un `^` in coda (si
  // prende la riga dopo), su un separatore (diventa testo), accanto alle espansioni `%` (fatte prima) e `!`.
  // `virgoletta`: cosa scrivere al posto di `^"`; il programma riceve un `"`, ma per cmd non è una virgoletta (#2986).
  function comeCmd(cmd, virgoletta = '"') {
    let out = '';
    let virgolette = false;
    let tolti = false;
    for (let i = 0; i < cmd.length; i++) {
      const ch = cmd[i];
      if (ch !== '^' || virgolette) {
        if (ch === '"') virgolette = !virgolette;
        out += ch;
        continue;
      }
      const dopo = cmd[i + 1];
      if (dopo === undefined || /[&|<>()%\r\n]/.test(dopo)) return null;
      out += dopo === '"' ? virgoletta : dopo; // `^"` non apre né chiude le virgolette
      i += 1;
      tolti = true;
    }
    if ((tolti && out.includes('%')) || (out.includes('!') && out.includes('^'))) return null;
    return out;
  }

  // Livello del comando e, se chiede conferma per il perimetro, il perché.
  // PowerShell legge “ ” „ come `"`, ‘ ’ ‚ ‛ come `'` e – — ― in testa a una parola come `-`: i controlli
  // devono vedere il comando che la shell esegue, non la sua grafia (#1072). Per cmd quei segni sono testo.
  // Per cmd `'` è testo (`' \\host\x '` sono tre argomenti), per i programmi C anche `\"` (findstr); i programmi
  // MSYS (cat, ls di Git) leggono `'` come virgolette. Vale la lettura peggiore, a pari livello la prima (#1072.5).
  function comeLaShell(cmd, c) {
    if (!c.win && c.shell !== 'cmd') return [cmd];
    if (c.shell === 'cmd') {
      const l = comeCmd(cmd);
      if (l == null) return null;
      const interni = l.replace(/'/g, APICE_TESTO);
      const programmiC = interni.replace(/(\\+)"/g, (m, b) => (b.length % 2 ? '\\'.repeat(b.length >> 1) + VIRGOLETTE_TESTO : m));
      // La lettura di cmd stesso: un `^"` è testo, e le stringhe chiuse si contano senza.
      return [...new Set([programmiC, interni, l, comeCmd(cmd, VIRGOLETTE_TESTO)])];
    }
    // ‟ (U+201F) per PowerShell è una lettera (#2986.1): l'elenco è quello di virgoletteShell.js, la sentinella li confronta.
    return [cmd.replace(/[\u201C-\u201E]/g, '"')
      .replace(/[\u2018-\u201B]/g, "'")
      .replace(/(^|[\s(,;|&{=])[\u2013-\u2015]/g, '$1-')];
  }

  // `note` (#1313): chi vuole sapere cosa esce, cosa va nel cestino e di chi fidarsi la passa e la ritrova piena.
  function classifyDetail(cmd, ctx, note = null) {
    if (typeof cmd !== 'string') return TRE;
    const c = { ...contesto(ctx), stampaLibera: true, misure: { n: 0 }, note: note || P.noteVuote() };
    if ([...segniInterni()].some((s) => cmd.includes(s))) return TRE;
    if (forsePowerShell(c) && PS_IMPOSTA_AUTOMATICA_RE.test(cmd)) return TRE;
    const letture = comeLaShell(cmd, c);
    if (letture == null) return TRE;
    const contesti = forseDash(c) && APICE_CHE_DASH_CHIUDE.test(cmd) ? [c, { ...c, senzaAnsi: true }] : [c];
    const righe = psCerta(c) ? (l) => ambitiSemplici(graffeSemplici(unisciRighe(l))) : (l) => l;
    return letture.flatMap((l) => contesti.map((cc) => classifica(righe(l), cc, 0))).reduce(peggiore);
  }

  // In una riga sola di PowerShell `$global:x` (e script, local, private, variable) legge la stessa `$x`: si misura
  // come lei (#2873). Un'assegnazione resta com'è scritta, e così `function:` e `alias:`, che cambiano un comando.
  const AMBITO_LETTO_RE = /'[^']*'|\$(?:global|script|local|private|variable):(?=[A-Za-z_]\w*(?!\w)(?!\s*(?:[-+*/%]?=(?!=)|\?\?=|\+\+|--)))/gi;
  function ambitiSemplici(s) {
    return s.replace(AMBITO_LETTO_RE, (m) => (m.startsWith("'") ? m : '$'));
  }

  // In PowerShell `${d}` è la variabile `$d`, scritta così per farle seguire `:` o lettere (`"${d}: …"`), e vale quanto
  // `$($d)`, che si misura già (#1799.1). Gli altri `${…}` (`${env:x}`, `${C:\f}` che legge un file) restano com'erano,
  // e così dopo un tipo (`[ref]${d}` passa la variabile, non il suo valore).
  function graffeSemplici(s) {
    return s.replace(/'[^']*'|(?<!\$|\]\s*)\$\{([A-Za-z_]\w*)\}/g, (m, nome) => (nome ? `$($${nome})` : m));
  }

  // Il perché di un 3 nato da un segno che qui non si legge (CHAIN_RE), dal più grave.
  function motivoDeiSegni(s) {
    if (/[\r\n]/.test(s)) return MOTIVI.righe;
    if (s.includes('${')) return MOTIVI.graffe;
    if (s.includes('`')) return MOTIVI.accento;
    if (s.includes('$(')) return MOTIVI.dentro;
    if (s.includes('>')) return MOTIVI.scriveFile;
    if (s.includes('<')) return MOTIVI.ingresso;
    if (/(^|[^&])&(?!&)/.test(s)) return MOTIVI.aParte;
    return MOTIVI.unisce;
  }

  const sposta = (pezzo) => SPOSTAMENTI.has(programOf(dequote(pezzo)));

  // Pipeline di sole letture → 1: incanalare una lettura in un'altra non produce niente in
  // più. Basta un segmento non riconosciuto, o uno scriptblock che invochi, e si torna a 3.
  function classificaTubo(tubo, c) {
    const progs = tubo.map((p) => programOf(dequote(p)));
    const cp = progs.some((x) => SPOSTAMENTI.has(x)) ? { ...c, cwd: null } : c;
    // `git -C <cartella>` si misura come da solo: il comando senza `-C`, nella sua cartella (#1994.5).
    const pezzi = tubo.map((p) => gitAltrove(p, cp) || { det: UNO, raw: p, c: cp });
    if (!pezzi.every((p) => segmentIsRead(p.raw, true, p.c))) return P.costoDeiPezzi(tubo, c, tre(MOTIVI.unisce));
    let det = UNO;
    let elenco = false;
    let noto = true;
    pezzi.forEach(({ det: prima, raw: p, c: cg }, i) => {
      det = peggiore(det, prima);
      if (elenco && LETTI_DAL_TUBO.has(progs[i])) det = peggiore(det, due(MOTIVI.ignoto));
      // Testo letto da un file, dato come percorso, può portare in rete (#1072).
      if (!noto && PERCORSO_DAL_TUBO.has(progs[i])) det = peggiore(det, due(MOTIVI.ignoto));
      // Un nome dal tubo si risolve contro la cartella di lavoro: in rete lo riceve il remoto (#1072.4).
      if (i > 0 && (PERCORSO_DAL_TUBO.has(progs[i]) || CERCANO_NOME.has(progs[i])) && cp.cwd && cp.cwd.rete) det = peggiore(det, due(MOTIVI.rete));
      // Join-Path/Split-Path sul valore del tubo compongono ciò che nessun argomento scrive (`'\\' | Join-Path`):
      // chi lo riceve come percorso chiede (noto), e Join-Path -Resolve lo apre da sé.
      if (i > 0 && progs[i] === 'join-path' && argomenti(p, c).some((a) => parametro(a.testo, 'resolve', 1))) det = peggiore(det, due(MOTIVI.ignoto));
      if (!FONTI_NOTE.has(progs[i]) || (i > 0 && CALCOLANO.has(progs[i])) || (c.valoriIgnoti && p.includes(SEGNAPOSTO))) noto = false;
      if (ELENCA_OGGETTI.has(progs[i]) || p.includes(SEGNAPOSTO)) elenco = true;
      const cs = { ...cg, dalTubo: i > 0, stampaLibera: cp.stampaLibera && i === tubo.length - 1 };
      if (!PS_PIPE_ONLY.has(progs[i])) det = peggiore(det, perimetroDi(p, cs));
    });
    return det;
  }

  // Un comando senza gruppi: sequenze, pipeline e comandi singoli.
  function classificaPiatta(trimmed, c) {
    if (!trimmed) return TRE;
    // Ogni passo che spezza o cerca separatori guarda il testo mascherato; i pezzi tornano col testo vero (#2986).
    const mascherato = mascheraSeparatori(trimmed, famigliaDi(c));

    // Sequenza pura → livello massimo dei pezzi, tubi compresi, ognuno nella cartella in cui parte. Vale anche con UN
    // solo pezzo: `git checkout .;` va classificato sul comando vero, non sul token `.;` che non somiglia a niente di noto.
    // Per cmd `;` separa argomenti, non comandi: accanto a un tubo la riga resta da chiedere.
    const letta = sequenzaDiTubi(mascherato);
    const seq = letta && c.shell === 'cmd' && mascherato.includes(';') && letta.some((t) => t.length > 1) ? null : letta;
    if (seq && seq.length) {
      let cands = [c];
      let det = UNO;
      // I valori si raccolgono man mano: rifare l'elenco a ogni `$_` costava il quadrato dei comandi (#1994.1).
      const valori = new Set();
      let primo = true;
      let ignoto = false;
      let misure = 0;
      for (const tubo of seq) {
        if (tubo.length > 1) {
          if (tubo.some((p) => usaUltimoArg(p, c))) return TRE;
          for (const cc of cands) det = peggiore(det, classificaTubo(tubo, cc));
          // Quale pezzo di un tubo giri nella shell stessa dipende dalla shell: `$_` e un suo `cd` dopo non si sanno.
          primo = false;
          ignoto = true;
          if (tubo.some(sposta) && cands.every((x) => x.cwd)) cands = [...cands, { ...c, cwd: null }];
          continue;
        }
        const part = tubo[0];
        let forme = [part];
        if (usaUltimoArg(part, c)) {
          misure += valori.size;
          if (primo || ignoto || valori.size > ULTIMI_MAX || misure > MISURE_MAX) return TRE;
          forme = [...valori].map((v) => part.replace(ULTIMO_ARG_RE, () => comeParola(v)));
        }
        for (const f of forme) {
          for (const cc of cands) det = peggiore(det, classifyOneDet(f, cc));
          primo = false;
          if (ignoto || valori.size > ULTIMI_MAX) continue;
          const u = ultimiArgomenti(f, c);
          if (u) u.forEach((v) => valori.add(v));
          else ignoto = true;
        }
        if (!SPOSTAMENTI.has(programOf(dequote(part)))) continue;
        const visti = new Map();
        for (const cc of cands.concat(cands.map((x) => spostati(part, x)))) visti.set(chiaveCwd(cc), cc);
        cands = [...visti.values()];
        if (cands.length > 8) cands = [c, { ...c, cwd: null }];
      }
      return det;
    }
    const istruzioni = seq ? null : pezziVeri(istruzioniConTubi(mascherato, c));
    if (istruzioni) return istruzioni.map((p) => classificaPiatta(p, c)).reduce(peggiore);

    // Pipeline di sole letture → 1: incanalare una lettura in un'altra non produce niente in
    // più. Basta un segmento non riconosciuto, o uno scriptblock che invochi, e si torna a 3.
    const pipe = pezziVeri(splitSafePipeline(mascherato));
    if (pipe) {
      if (usaUltimoArg(trimmed, c)) return TRE;
      if (!pipe.every((p) => segmentIsRead(p, true, c))) return P.costoDeiPezzi(pipe, c, tre(MOTIVI.unisce));
      const progs = pipe.map((p) => programOf(dequote(p)));
      const cp = progs.some((x) => SPOSTAMENTI.has(x)) ? { ...c, cwd: null } : c;
      let det = UNO;
      let elenco = false;
      let noto = true;
      pipe.forEach((p, i) => {
        if (elenco && LETTI_DAL_TUBO.has(progs[i])) det = peggiore(det, due(MOTIVI.ignoto));
        // Testo letto da un file, dato come percorso, può portare in rete (#1072).
        if (!noto && PERCORSO_DAL_TUBO.has(progs[i])) det = peggiore(det, due(MOTIVI.ignoto));
        // Un nome dal tubo si risolve contro la cartella di lavoro: in rete lo riceve il remoto (#1072.4).
        if (i > 0 && (PERCORSO_DAL_TUBO.has(progs[i]) || CERCANO_NOME.has(progs[i])) && cp.cwd && cp.cwd.rete) det = peggiore(det, due(MOTIVI.rete));
        // Join-Path/Split-Path sul valore del tubo compongono ciò che nessun argomento scrive (`'\\' | Join-Path`):
        // chi lo riceve come percorso chiede (noto), e Join-Path -Resolve lo apre da sé.
        if (i > 0 && progs[i] === 'join-path' && argomenti(p, c).some((a) => parametro(a.testo, 'resolve', 1))) det = peggiore(det, due(MOTIVI.ignoto));
        if (!FONTI_NOTE.has(progs[i]) || (i > 0 && CALCOLANO.has(progs[i])) || (c.valoriIgnoti && p.includes(SEGNAPOSTO))) noto = false;
        if (ELENCA_OGGETTI.has(progs[i]) || p.includes(SEGNAPOSTO)) elenco = true;
        const cs = { ...cp, dalTubo: i > 0, stampaLibera: cp.stampaLibera && i === pipe.length - 1 };
        if (!PS_PIPE_ONLY.has(progs[i])) det = peggiore(det, perimetroDi(p, cs));
      });
      return det;
    }

    // Pipe / background / redirezioni / sostituzioni: non riconoscibili → 3.
    if (!seq && CHAIN_RE.test(mascherato)) {
      return P.costoDeiPezzi(mascherato.split(/&&|\|\||[;&|\r\n]/).map(rimettiSeparatori), c, tre(motivoDeiSegni(mascherato)));
    }
    if (usaUltimoArg(trimmed, c)) return TRE;

    return classifyOneDet(trimmed, c);
  }

  // In sh e bash `$_` vale l'ultimo argomento del comando eseguito prima, che sceglie chi scrive la riga (#1994): si
  // misura con ognuno dei valori che può prendere. In testa alla riga, in un tubo o da un valore ignoto non si sa.
  // Senza contesto resta la lettura di PowerShell, dove `$_` è l'oggetto del tubo.
  // Il SEGNAPOSTO di un gruppo comincia anch'esso con `$_`, ma non è la variabile: `(ls | wc -l)` resta una lettura (#2345).
  const ULTIMO_ARG_RE = new RegExp(String.raw`\$_(?![\w${SEGNO_GRUPPO}])`, 'g');
  const ULTIMI_MAX = 16;
  // Oltre queste misure la riga chiede: ogni `$_` si misura con fino a ULTIMI_MAX comandi, e il conto gira nel main.
  const MISURE_MAX = 4096;
  function usaUltimoArg(s, c) {
    return shellPosix(c) && String(s).search(ULTIMO_ARG_RE) >= 0;
  }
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
    // Un gruppo fra gli argomenti lascia in `$_` ciò che stampa: si sa solo eseguendolo (#2392).
    return out.some((v) => v.includes(SEGNO_GRUPPO)) ? null : out;
  }
  const comeParola = (v) => (/^[\w./:=@%+,-]+$/.test(v) ? v : `'${v.replace(/'/g, "'\\''")}'`);

  Object.assign(P, { comeCmd, classifyDetail, famigliaDi, comeLaShell });
})(typeof globalThis !== 'undefined' ? globalThis : self);
