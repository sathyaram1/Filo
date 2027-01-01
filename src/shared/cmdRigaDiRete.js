// Parte di cmdClassify.js (#3599): in una riga che scarica, graffe e asterischi sono codice o testo (`% { … }`, `"{0}" -f`,
// `'*/*'`) solo se nessun pezzo apre un nome trovato o scritto da un altro. Un programma, una variabile o una sostituzione
// fuori dall'elenco e la riga resta com'è: i suoi jolly si misurano. Prove: tests/unit/datiFiloDownload.test.mjs.
(function (global) {
  'use strict';
  const P = global.SN_CMD_PARTI;
  const { valoreDiRete, opzioniDiRete, FRA_GRAFFE } = P;

  const INTERPRETE = '(?:python3?|py|node)(?:\\.exe)?';
  const DI_RETE = new RegExp(String.raw`\b(?:curl|wget|iwr|irm|invoke-webrequest|invoke-restmethod|net\.webclient)\b|\b${INTERPRETE}\b[\s\S]*https?://`, 'i');
  const PROGRAMMA = /^(?:(?:[A-Za-z]:[\\/]windows|\$env:(?:systemroot|windir)|%(?:systemroot|windir)%)[\\/]system32[\\/]|\/(?:usr\/(?:local\/)?)?bin\/)?(curl|wget)(?:\.exe)?$/i;
  // Le parole prima del programma che lo lanciano com'è: `$r = curl.exe …`, `cmd /c curl …`, `do curl …`, `LC_ALL=C curl …`.
  // `PATH=… curl` è un altro curl; un'opzione che prende la parola dopo (`exec -a curl cat`) la ferma `lanciatoDa`.
  const PRIMA = {
    ps: /^(?:\$\w+|=|cmd(?:\.exe)?|\/c)$/i,
    cmd: /^(?:@?cmd(?:\.exe)?|\/c|do|@)$/i,
    posix: new RegExp(String.raw`^(?:${P.PRIMA_DI_UN_COMANDO.join('|')}|time|timeout|\d+[smh]?|sudo|nohup|command|env|exec|nice|xargs|-I\S*|\{\}|-[nPL]\d*|(?!PATH=)[A-Za-z_]\w*=[\s\S]*)$`),
  };
  const lanciatoDa = (prima) => !/(?:^|\s)-[A-Za-z]$/.test(prima.slice(-80).trimEnd());

  // Una variabile, il posto di xargs, una sostituzione: ciò che la parola vale lo decide qualcos'altro.
  const VALE = {
    ps: /\$(?!null\b|true\b|false\b)[\w{(:?^$]|\u0001/i,
    posix: /\$[\w{(@*#?!$'"-]|`|\{\}|\u0001/,
    cmd: /%%?~?[A-Za-z](?!\w*%\{)|![\w]+!/,
  };
  const NOME_VARIABILE = {
    ps: new RegExp(String.raw`(?:${FRA_GRAFFE.ps}|\$[\w:]+)(?:\.\w+|\[\w+\])*`, 'gi'), posix: new RegExp(String.raw`${FRA_GRAFFE.posix}|\$\w+|\{\}`, 'g'), cmd: /%%?~?[A-Za-z]/g,
  };
  const cambia = (parola, fam) => VALE[fam].test(fam === 'cmd' ? parola : parola.replace(/"[^"]*"|'[^']*'/g, (s) => (s[0] === '"' ? s : '')));
  // Una stringa che lancia un comando; il solo valore di una variabile (`"$($r.StatusCode)"`) no.
  const comandoDentro = (s, fam) => (fam === 'ps' ? s.replace(/\$\(\s*\$\w+(?:\.\w+|\[\d+\])*\s*\)/g, '').includes('$(') : fam === 'posix' && /\$\(|`/.test(s));
  const senza = (p, fam) => p.replace(fam === 'cmd' ? /"/g : /["']/g, '');

  const TOKEN = {
    ps: /(?<stringa>'(?:[^'\r\n]|'')*'|"(?:[^"`\r\n]|`[^\r\n])*")|(?<spazio>(?:[^\S\r\n]|`\r?\n)+)|(?<apre>[({])|(?<chiude>[)}])|(?<confine>\|\||&&|[;|\r\n&])|(?<freccia>[<>]+)|(?<parola>\$\{\w+\}|[^\s'"`;|&(){}<>]+|`[^\r\n])/g,
    posix: /(?<stringa>'[^']*'|"(?:[^"\\]|\\[\s\S])*")|(?<spazio>(?:[^\S\r\n]|\\\r?\n)+)|(?<apre>(?:\$|[<>])?\((?!\s*\))|(?<![^\s;|&()])\{(?=\s))|(?<chiude>\)|(?<![^\s;|&()])\}(?![^\s;|&()]))|(?<confine>\|\||&&|[;|\r\n&])|(?<freccia>[<>]+)|(?<parola>(?:\\.|[^\s'"\\;|&()`<>])+)/g,
    cmd: /(?<stringa>"[^"\r\n]*")|(?<spazio>[^\S\r\n]+)|(?<apre>\()|(?<chiude>\))|(?<confine>\|\||&&|[|\r\n&])|(?<freccia>[<>]+)|(?<parola>[^\s"|&()<>^]+)/g,
  };

  // I pezzi della riga con le loro parole, e i segni che li compongono. Una parentesi è un pezzo a sé, e chi la contiene
  // riceve ciò che stampa; una graffa di blocco no. null se la riga non si legge per intero.
  function pezziDi(s, fam) {
    const nuovo = (altro) => { const p = { parole: [], ...altro }; pezzi.push(p); return p; };
    const pezzi = [];
    const segni = [];
    const pila = [];
    let p = nuovo({});
    let fine = 0;
    let unita = false; // la parola continua quella prima
    let rivolto = false; // appena dopo `>` o `<`
    for (const m of s.matchAll(TOKEN[fam])) {
      if (m.index !== fine) return null;
      fine += m[0].length;
      const g = m.groups;
      const segno = { t: m[0], tipo: Object.keys(g).find((k) => g[k] !== undefined), pezzo: p };
      segni.push(segno);
      const prima = segni[segni.length - 2];
      if (segno.tipo === 'spazio') { unita = false; continue; }
      if (segno.tipo === 'freccia') { rivolto = true; unita = false; continue; }
      if (segno.tipo === 'stringa' || segno.tipo === 'parola') {
        if ((segno.t.startsWith('#') && !unita) || (segno.t[0] === '"' && comandoDentro(segno.t, fam))) return null;
        if (rivolto) { if (cambia(segno.t, fam)) return null; rivolto = false; unita = false; continue; }
        if (unita) p.parole[p.parole.length - 1] += segno.t;
        else p.parole.push(segno.t);
        unita = true;
        continue;
      }
      if (segno.t === '&' && prima && prima.tipo === 'freccia') continue; // `2>&1`
      if (rivolto) return null;
      unita = false;
      if (segno.tipo === 'apre') {
        const graffa = segno.t === '{';
        if (!graffa) p.parole.push('\u0001');
        if (graffa && !p.parole.length) p.chiamata = false; // `& { … }`: il blocco è scritto lì
        pila.push({ graffa, fuori: p });
        const tabella = graffa && prima && prima.t.endsWith('@');
        if (tabella) prima.t = prima.t.slice(0, -1);
        if (tabella) p.parole[p.parole.length - 1] = p.parole[p.parole.length - 1].slice(0, -1);
        p = nuovo({ tabella, voci: fam === 'cmd' && /^for$/i.test(p.parole[0] || '') });
      } else if (segno.tipo === 'chiude') {
        const a = pila.pop();
        if (!a || a.graffa !== (segno.t === '}')) return null;
        p = a.graffa || fam === 'cmd' ? nuovo({}) : a.fuori;
      } else {
        p = nuovo({ tabella: pila.length > 0 && p.tabella, voci: p.voci, chiamata: fam === 'ps' && segno.t === '&', dalTubo: segno.t === '|' });
      }
    }
    return fine === s.length && !pila.length ? { pezzi, segni } : null;
  }

  // Il codice di uno script di una riga che parla solo con la rete e con lo schermo.
  const IMPORTA = /^(?:urllib(?:\.(?:request|parse|error))?|json|sys|re|math|time|datetime|requests|ssl|gzip|csv|statistics|collections|httpx)$/;
  const APRE_FILE = /\b(?:open\w*|file\w*|read_\w+|read(?:file|dir|line)\w*|write\w*file\w*|create\w*stream|urlretrieve|i?glob\w*|listdir|scandir|walk|path\w*|fs|os|io|subprocess|child_process|shutil|exec\w*|eval|compile|spawn\w*|system|popen\w*|getattr|globals|locals|vars|modules|builtins|codecs|load\w*|input|function|constructor|globalthis|import)\b|\b__|\bprocess\b(?!\.(?:stdout|stdin|exit)\b)/i;
  function codiceDiRete(codice) {
    let s = codice.replace(/https?:\/\/[^\s'"`)]*/gi, '');
    let certo = true;
    s = s.replace(/\bfrom\s+([\w.]+)\s+import\s+[\w, ]+/g, (m, da) => { certo = certo && IMPORTA.test(da); return ''; })
      .replace(/\bimport\s+([\w.]+(?:\s+as\s+\w+)?(?:\s*,\s*[\w.]+(?:\s+as\s+\w+)?)*)/g, (m, l) => {
        certo = certo && l.split(',').every((x) => IMPORTA.test(x.trim().split(/\s/)[0]));
        return '';
      })
      .replace(/\brequire\((['"])(?:node:)?(?:https?|url|zlib)\1\)/g, '').replace(/\bjson\.loads?\b/gi, '');
    return certo && !APRE_FILE.test(s);
  }

  const elenco = (s) => new Set(s.split(' '));
  // Stampano, contano o trasformano ciò che ricevono: nessun loro argomento è un file.
  const STAMPANO = {
    ps: elenco('echo write-output write-host write-verbose write-warning write-error write-progress out-null out-string out-host out-default start-sleep sleep get-date '
      + 'convertfrom-json convertto-json convertfrom-csv convertto-csv select-object select sort-object sort where-object where ? measure-object measure measure-command '
      + 'group-object group format-table ft format-list fl foreach-object % get-member gm start-job wait-job receive-job if elseif else foreach for while do until try catch '
      + 'finally return break continue switch'),
    posix: elenco('echo printf true false : sleep date seq wait exit break continue'),
    cmd: elenco('echo ping exit rem'),
  };
  // Leggono i file che nominano, o il testo che ricevono: quei nomi devono stare scritti lì.
  const LEGGONO = {
    ps: elenco('get-content gc get-item gi test-path select-string sls jq'),
    posix: elenco('head tail wc tr cut sort uniq grep jq cat ls rm tee test [ [[ mktemp gunzip column'),
    cmd: elenco('findstr find more type jq'),
  };
  const DAI_NOMI = elenco('get-content gc get-item gi test-path');
  const TIPI = /^(?:system\.)?(?:math|int|long|double|decimal|string|bool|datetime|timespan|regex|array|pscustomobject|diagnostics\.stopwatch|net\.servicepointmanager|net\.securityprotocoltype|net\.webclient|[\w.]*exception)$/i;

  // `(gi .).GetFiles('x', 1) | % { $_.OpenText() }`: un oggetto file apre da sé. Senza parentesi (`$r.data.open`) è un dato.
  const METODI = '(?:open|getfile|getdirector|enumerate|copyto|moveto|create|append|upload|readall)\\w*';
  const METODO_CHE_APRE = new RegExp(String.raw`\.${METODI}\s*\u0001|^(?:%|foreach-object)\s+(?:-m\w*\s+)?["']?${METODI}`, 'i');

  function scaricaSoloDaRete(prog, parole, fam) {
    for (const { nome, valore, certo } of opzioniDiRete(prog, parole)) {
      const grezzo = String(valore == null ? '' : valore);
      if (!cambia(grezzo, fam)) continue;
      if (!certo || grezzo.includes('\u0001')) return false;
      const v = senza(grezzo, fam);
      // Un indirizzo, anche tenuto da solo in una variabile.
      if (!nome || nome === '--url') { if (/^https?:\/\//i.test(v) || /^\$\{?\w+\}?$|^%%?[A-Za-z]$|^\{\}$/.test(v)) continue; return false; }
      const come = valoreDiRete(prog, nome, v.replace(NOME_VARIABILE[fam], '@x'));
      // In sh una variabile senza virgolette si espande anche nei suoi jolly: `-o $f` può scrivere su un file che c'è.
      if (!come && fam === 'posix' && !/^"[^"]*"$/.test(grezzo)) return false;
      if (come ? come.esce && come.file.length : !/^(?:-o|-O|-m|--output|--output-document|--max-time)$/.test(nome)) return false;
    }
    return true;
  }

  // Cosa fa un pezzo: 'codice' (i suoi jolly non sono percorsi), 'fermo' (si misura com'è), '' se non si sa.
  function comeAgisce(p, fam) {
    let w = p.parole.filter(Boolean);
    if (p.voci) return 'fermo';
    if (fam === 'ps') {
      const testo = w.join(' ');
      if (/(?:^|\s)\.(?:\s|$)/.test(testo) || /\.invoke|\$(?:executioncontext|function:|alias:|variable:|psscriptroot)/i.test(testo)) return '';
      if (METODO_CHE_APRE.test(testo) || /\.(?:["'$]|ps(?:object|base)\b)/i.test(testo.replace(/'[^']*'|"[^"]*"/g, (s) => s[0] + s[0]))) return '';
      for (const m of testo.replace(/'[^']*'|"[^"]*"/g, '').matchAll(/\[([A-Za-z][\w.]*)\]/g)) if (!TIPI.test(m[1])) return '';
      // L'assegnazione, o la voce di una tabella: conta cosa c'è a destra.
      const i = w.findIndex((x) => /^[-+*/]?=/.test(x) || /^\$[\w:.[\]]+=/.test(x) || (p.tabella && /^[\w-]+=/.test(x)));
      if (i === 0 || (i === 1 && (/^\$/.test(w[0]) || (p.tabella && /^(?:[\w-]+|'[^']*'|"[^"$]*")$/.test(w[0]))))) {
        const resto = w[i].slice(w[i].indexOf('=') + 1);
        w = resto ? [resto, ...w.slice(i + 1)] : w.slice(i + 1);
      }
      while (/^(?:return|\[[\w.]+\]|,|!)$/i.test(w[0] || '')) w = w.slice(1);
      if (/^\[[\w.]+\]\$/.test(w[0] || '')) return comeAgisce({ ...p, parole: [w[0].replace(/^\[[\w.]+\]/, ''), ...w.slice(1)] }, fam);
    } else {
      let k = 0;
      while (k < w.length && PRIMA[fam].test(senza(w[k], fam))) k += 1;
      if (k && k < w.length && !lanciatoDa(`${w[k - 1]} `)) return '';
      // `xargs cat` apre i nomi che riceve: con xargs vale solo un download, che quei nomi li chiede alla rete.
      if (w.slice(0, k).some((x) => senza(x, fam) === 'xargs') && !PROGRAMMA.test(senza(w[k] || '', fam))) return '';
      w = w.slice(k);
    }
    if (!w.length) return p.chiamata ? '' : 'fermo';
    const primo = senza(w[0], fam);
    const rete = PROGRAMMA.exec(primo);
    const resto = w.slice(1);
    if (rete) return scaricaSoloDaRete(rete[1].toLowerCase(), resto, fam) ? 'fermo' : '';
    if (p.chiamata) return '';
    if (fam === 'ps' && /^["'$@\d\u0001.)\]\[,+!*/-]/.test(w[0])) {
      // Una parola che comincia con `-` in un testo può diventare un'opzione di un download (`$x = '-T…'; curl.exe $x`).
      return w.some((x) => /^["']-[A-Za-z]/.test(x)) ? '' : 'codice';
    }
    const prog = primo.toLowerCase().replace(/\.exe$/, '');
    if (fam === 'ps' && /^(?:invoke-webrequest|iwr|invoke-restmethod|irm)$/.test(prog)) return 'fermo';
    if (fam === 'ps' && prog === 'new-object') return resto.length === 1 && /^(?:system\.)?net\.webclient$/i.test(resto[0]) ? 'codice' : '';
    if (new RegExp(`^${INTERPRETE}$`, 'i').test(prog)) {
      if (/^-m$/.test(resto[0] || '')) return /^json\.tool$/.test(resto[1] || '') && !resto.some((x) => cambia(x, fam)) ? 'fermo' : '';
      const i = resto.findIndex((x) => /^(?:-c|-e|-p|--eval|--print)$/.test(x));
      if (i < 0 || !resto.slice(0, i).every((x) => /^-[A-Za-z]$/.test(x)) || i !== resto.length - 2) return '';
      return !cambia(resto[i + 1], fam) && codiceDiRete(resto[i + 1]) ? 'codice' : '';
    }
    if (fam === 'posix' && /^(?:done|fi|esac)$/.test(prog)) return resto.length ? '' : 'fermo';
    if (prog === 'for') return fam === 'posix' ? 'fermo' : fam === 'ps' ? 'codice' : resto.some((x) => /^\/(?!d$)/i.test(x)) ? '' : 'fermo';
    if (fam === 'posix' && prog === 'awk') return resto.length === 1 && /^'/.test(resto[0]) && !/getline|system|[|<>]/i.test(resto[0]) ? 'codice' : '';
    if (STAMPANO[fam].has(prog)) return resto.some((x) => /^-(?:filepath|literalpath|initializationscript)/i.test(x)) ? '' : 'codice';
    if (!LEGGONO[fam].has(prog)) return '';
    if (/^(?:test|\[\[?)$/.test(prog)) return 'fermo';
    const nomi = fam === 'ps' ? resto.map((x) => x.replace(/^"?\$env:te?mp\b/i, '')) : resto;
    if (nomi.some((x) => cambia(x, fam))) return '';
    // In PowerShell questi aprono i nomi che arrivano dal tubo.
    return fam === 'ps' && DAI_NOMI.has(prog) && (p.dalTubo || !nomi.some((x) => !/^-/.test(x))) ? '' : 'fermo';
  }

  // Un testo con un percorso dentro (`'AppData/*/x'`) resta un jolly: può finire in un'opzione che lo segue.
  const TIPO_DI_RETE = /^\s*(?:\*|application|text|image)\/[\w.+*-]+(?:;\s*q=[\d.]+)?\s*$/;
  function pulito(t, { codice }) {
    const dentro = t.replace(/^["']|["']$/g, '');
    const percorso = !codice && !/^https?:\/\//i.test(dentro) && /[\\/]/.test(dentro) && !dentro.split(',').every((x) => TIPO_DI_RETE.test(x));
    return t.replace(percorso ? /[{}]/g : /[{}*?[\]]/g, '0');
  }

  // La riga coi jolly che sono codice o testo tolti di mezzo, o null se non è una riga così.
  function rigaDiRete(s, fam) {
    if (!DI_RETE.test(s) || /\bfile:|(?:-|\b)inf(?:i(?:le?)?)?\b|--%|@['"]\s*[\r\n]/i.test(s)) return null;
    if (fam === 'posix' && /\$_|!\$|!!|\bBASH_|\b(?:hash|alias|eval|source)\b/.test(s)) return null;
    const r = pezziDi(s, fam);
    if (!r) return null;
    for (const p of r.pezzi) { p.come = comeAgisce(p, fam); if (!p.come) return null; }
    const interprete = new RegExp(`^(?:"|')?${INTERPRETE}(?:"|')?$`, 'i');
    return r.segni.map(({ t, tipo, pezzo }) => {
      if (t === '{' || t === '}') return ';';
      const indirizzo = tipo === 'stringa' && /^["']https?:\/\//i.test(t);
      if (pezzo.come !== 'codice' && !indirizzo) return t;
      if (tipo !== 'stringa' && !(tipo === 'parola' && fam !== 'posix')) return t;
      if (t === '/') return '0'; // la divisione di PowerShell
      return pulito(t, { codice: indirizzo || pezzo.parole.some((x) => interprete.test(x) || /^(?:=?\s*)awk$/.test(x)) });
    }).join('');
  }

  // `powershell -Command "…"`, `cmd /c "…"`, `bash -c '…'`: la riga vera è quella fra virgolette, letta dall'altra shell.
  // Solo se la riga è una parola sola, l'ultima, e prima ci sono la shell e opzioni senza percorsi: fuori di lì non si apre niente.
  const SHELL_NUDA = /^(?:\/(?:usr\/)?bin\/)?\w+(?:\.exe)?$/;
  const OPZIONE_NUDA = /^[-+/]?[\w:-]+$/;
  function altraShell(cmd, fam, ctx) {
    // Una virgoletta tipografica per PowerShell chiude la stringa, e un `$(…)` lo esegue lui prima dell'altra shell.
    if (fam === 'tutte' || !DI_RETE.test(cmd) || /[\u2018-\u201F]/.test(cmd) || (fam === 'ps' && cmd.includes('$('))) return null;
    const args = P.argomenti(cmd, ctx);
    const s = P.shellLanciata(args.map((a) => a.testo));
    if (!s || s.da !== args.length - 1 || !SHELL_NUDA.test(args[0].scritta) || !args.slice(1, s.da).every((a) => OPZIONE_NUDA.test(a.scritta))) return null;
    const posix = s.shell === 'sh' || s.shell === 'bash';
    if (!s.shell || (posix ? fam !== 'posix' : s.shell === 'cmd' && !ctx.win)) return null;
    const m = /^(?:"([^"`]*)"|'([^']*)')$/.exec(args[s.da].scritta);
    // In cmd l'apice singolo non chiude una stringa, e in sh le virgolette doppie sciolgono `$`.
    if (!m || (fam === 'cmd' && m[1] == null) || (fam === 'posix' && m[1] != null && /[$\\]/.test(m[1]))) return null;
    // Il contesto si eredita, non si copia: le sonde del main non sono enumerabili.
    return { cmd: m[1] ?? m[2], ctx: Object.assign(Object.create(ctx), { shell: s.shell }) };
  }

  Object.assign(P, { rigaDiRete, altraShell, DI_RETE, TIPO_DI_RETE, PROGRAMMA_DI_RETE: PROGRAMMA, PRIMA_DEL_PROGRAMMA: PRIMA, lanciatoDa });
})(typeof globalThis !== 'undefined' ? globalThis : self);
