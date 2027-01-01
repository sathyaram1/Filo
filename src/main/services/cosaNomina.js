// Quali file nomina un comando, e quali può mandare via: per la porta di un codice salvato in un file
// (usciteDopoUnCodice.js). Le forme che restano su questo computer stanno in src/shared/comandiLocali.js.
// Prove: tests/unit/usciteDopoUnCodice.test.mjs.

const fs = require('node:fs');
const path = require('node:path');
const { programmiDi, classeDi, codiceScritto, trasforma, leggeTutto, mandaDoveSta } = require('./programmiCheRestano');
const { CALCOLATO, combacia, dentro } = require('./nomiConJolly');

const JOLLY = /[*?[\uE000]/;
const SHELL = /(?:^|[\s;|&({"'\\/])(?:(?:ba|z|da|k|fi)?sh|eval|source|python[\d.]*|py|node|deno|bun|ruby|perl|php|osascript|powershell|pwsh|cmd|iex|invoke-expression)(?:\.exe)?(?=$|[\s"'])/i;
const NOTE = /^(?:HOME|USERPROFILE)$/i;
// Chi può fabbricare un nome di file che nel comando non si legge.
const COMPONE = /base64|printf|xxd|\b(?:rev|tr|sed|awk|cut)\b|-join|-replace|\[char|\[convert|reverse/i;
// Un altro computer scritto dove nessun programma noto lo aspetta: `sito.it/?c=`, `sito.it:443`, un indirizzo IP.
const COMPUTER = /(?:^|[\s"'@=,(])(?:(?:[a-z0-9-]+\.)+[a-z]{2,}(?:[/?]|:\d)|(?:\d{1,3}\.){3}\d{1,3})|\uE000\.[\w-]+\.[a-z]{2,}/i;
const DISPOSITIVO_DI_RETE = /[\\/]dev[\\/](?:tcp|udp)[\\/]/i;
// Dopo di questi l'uscita di un pezzo qualunque può essere già altrove.
const DEVIA = /(?:^|[\s;&|])(?:exec|coproc)\s|\b(?:done|fi|esac)\b\s*(?:\d?[<>]|\|)/;
// Un codice scritto nel comando può comporre il nome di un file in troppi modi: se parla con la rete, o nasconde cosa fa, non
// si cerca quale file apre.
const PARLA_IN_RETE = /https?\b|httpx|\bhttplib|socket|urllib|urlopen|\brequests?\b|\bfetch\b|\bftps?\b|ftplib|smtp|paramiko|xmlhttp|webclient|webrequest|restmethod|\bnet[.:'"]|\bdns\b|telnet|\b(?:curl|wget|axios|scp|rsync|nc|ncat|ssh(?!-agent))\b|sendmail|(?:tcp|udp)client|\binet\b|\blwp\b/i;
const NASCONDE = /\b(?:exec\w*|eval|popen|subprocess|spawn\w*|child_process|chr|fromcharcode|atob|unhexlify|__import__|getattr|importlib|marshal|xxd|rev)\b|\bsystem\b|do shell script|b(?:ase)?64|\bdecode\b|\[char\]|buffer\.from|\\x[0-9a-f]{2}|pack\s*\(/i;
const APPUNTI_LETTI = /(?:^|[^\w-])(?:pbpaste|get-clipboard|gcb|wl-paste|xclip(?=[^|;&]*\s-o)|xsel(?![^|;&]*\s-(?:[bps]*i|-input)))(?![\w-])/i;
// Gli appunti nominati in qualunque modo (`the clipboard`, `copyq`, `gpaste-client`, klipper, un Ctrl+V mandato da tastiera).
const APPUNTI_NOMINATI = /clip|paste|xsel|copyq|parcellite|diodon|keystroke|ctrl\s*\+\s*v|\^v\b/i;
const SCRIVE_APPUNTI = /^\s*(?:(?:pbcopy|wl-copy|set-clipboard|scb|clip(?:\.exe)?)(?=\s|$)|xclip\b(?!.*\s-o)|xsel\b(?=.*\s-(?:[bps]*i|-input)))/i;
const SENZA_INDIRIZZI = (s) => s.replace(/\bhttps?:\/\/[^\s"'`$<>|()\uE000]*/gi, ' ');
const perRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const eCartella = (p) => { try { return fs.statSync(p).isDirectory(); } catch (_) { return false; } };

const famigliaDi = (c) => (c.shell === 'cmd' || c.shell === 'powershell' ? c.shell : c.win && !globalThis.SN_CMD_PARTI.shellPosix(c) ? 'powershell' : 'posix');

// I pezzi del comando, con quelli scritti dentro un `bash -c "…"` prima del pezzo che li lancia.
function pezziDi(comando, c, prof = 0) {
  const P = globalThis.SN_CMD_PARTI;
  return P.pezziDelComando(comando, c).map((l) => l.pezzi.flatMap((p) => {
    const mio = Object.assign(p, { testo: [p.testo, ...p.file].join(' ').replace(/\$_SOTTO/g, CALCOLATO), fam: famigliaDi(l.c) });
    const codice = codiceScritto(P.argomenti(mio.testo, l.c).map((x) => x.testo));
    if (!codice || !codice.shell || !codice.testo || prof > 4) return [mio];
    const suoi = pezziDi(codice.testo, { ...l.c, shell: codice.shell }, prof + 1).flat();
    for (const q of suoi) if (!q.verso.length) q.verso.push(mio);
    return [...suoi, mio];
  }));
}

// Le variabili a cui il comando dà un valore scritto per intero; un valore calcolato, o dato due volte, resta ignoto.
function assegnate(testo, fam) {
  const forma = {
    cmd: /\bset\s+(?:"(\w+)=([^"]*)"|(\w+)=([^&|\n]*))/gi,
    powershell: /\$(?:env:|script:|global:)?(\w+)\s*\+?=\s*(?:"([^"]*)"|'([^']*)')/gi,
    posix: /(?:^|[\s;&|({])(\w+)\+?=(?:"([^"]*)"|'([^']*)'|([^\s;&|"'()<>]*))/g,
  }[fam];
  const m = new Map();
  for (const t of testo.matchAll(forma)) {
    const [nome, valore] = fam === 'cmd' ? [t[1] || t[3], t[2] ?? t[4]] : [t[1], t[2] ?? t[3] ?? t[4]];
    const dopo = testo[t.index + t[0].length] || '';
    const intero = fam === 'cmd' || !dopo || /[\s;&|)}]/.test(dopo);
    const k = nome.toLowerCase();
    const aggiunge = m.has(k) && /^[^"'=]*\+=/.test(t[0]);
    m.set(k, !intero || (!aggiunge && m.has(k) && m.get(k) !== valore) ? CALCOLATO : (aggiunge ? m.get(k) : '') + valore);
  }
  return m;
}

// Il testo con le variabili al loro posto, e i nomi di quelle che non si sanno.
function espandi(testo, fam, valori, ignote) {
  const di = (intero, nome, resto) => {
    if (NOTE.test(nome)) return fam === 'posix' ? '$HOME' : intero;
    if (/^null$/i.test(nome) && fam === 'powershell') return '';
    const v = resto ? undefined : valori.get(nome.toLowerCase());
    if (v == null || v === CALCOLATO) ignote.add(nome);
    return v ?? CALCOLATO;
  };
  const una = (s) => (fam === 'cmd' ? s.replace(/%(\w+)(:[^%\s]*)?%|!(\w+)(:[^!\s]*)?!|(%%?[a-z])\b/gi, (x, a, b, e, f, ciclo) => (ciclo ? CALCOLATO : di(x, a || e, b || f)))
    : s.replace(/\$(?:\{(?:env:)?(\w+)([^}]*)\}|(?:(?:env|script|global):)?(\w+))/gi, (x, a, b, e) => di(x, a || e, b)));
  let s = testo;
  for (let n = 0; n < 5; n++) {
    // Fra apici singoli la shell non espande, salvo che il testo vada a un'altra shell.
    const dopo = fam === 'posix' && !SHELL.test(s) ? s.replace(/"(?:\\.|[^"\\])*"|'[^']*'|[^"']+/g, (x) => (x[0] === '\'' ? x : una(x))) : una(s);
    if (dopo === s) break;
    s = dopo;
  }
  return fam === 'cmd' ? s.replace(/\^(?=\S)/g, '') : fam === 'powershell' ? s.replace(/`(?=\S)/g, '').replace(/(['"])\s*\+\s*\1/g, '') : s;
}

function programmaDiRete(s) {
  const C = globalThis.SN_CMD_CLASSIFY;
  const D = globalThis.SN_DESTINATARI;
  if (!C || !C.PROGRAMMI_RETE || !D) return true;
  // Un programma lanciato, non una sua omonima dentro un nome (`cat links.txt`).
  return D.programmaDiPosta(s) || new RegExp(`(?:^|[\\s;|&({"'\\\\/])${C.PROGRAMMI_RETE.source}(?:\\.exe)?(?=$|[\\s"'])`, 'i').test(s);
}

const assegna = (p, nome) => new RegExp(p.fam === 'powershell' ? `\\$${nome}\\s*(?:\\+?=|in\\b)` : `(?<![\\w$%{-])${nome}(?=\\+?=|\\s|$)`, 'i').test(p.scritto);

// Tutti i pezzi la cui uscita arriva a `p`, anche passando da una variabile.
function monte(p, pezzi) {
  const su = new Set([p]);
  for (let prima = 0; prima !== su.size;) {
    prima = su.size;
    for (const q of pezzi) if (!su.has(q) && (q.verso.some((v) => su.has(v)) || [...su].some((v) => [...v.ignote].some((n) => assegna(q, n))))) su.add(q);
  }
  su.delete(p);
  return [...su];
}

// Il codice scritto nel comando che questo pezzo esegue può mandare via un file senza farsi leggere?
function sospetto(p, pezzi) {
  if (p.fam === 'powershell' && /::|new-object/i.test(p.testo) && PARLA_IN_RETE.test(p.testo)) return true;
  const codice = codiceScritto(p.argomenti);
  if (!codice) return false;
  // Quello che arriva dal tubo è il programma solo se nel comando non ce n'è un altro. Uno script scaricato non è scritto qui.
  const altri = codice.testo && !codice.testo.includes(CALCOLATO) ? [] : monte(p, pezzi).filter((q) => !(q.rete && q.classe === 'sta'));
  const testo = [codice.testo, ...altri.map((q) => q.testo)].join('\n');
  // Di una shell i comandi si leggono uno per uno, salvo quelli che le stampa un altro pezzo.
  return NASCONDE.test(testo) || ((!codice.shell || p.tubo) && PARLA_IN_RETE.test(testo));
}

// `percorsi`: i file e le cartelle nominati; `arrivi`: dove il comando scrive ciò che scarica; `rete`: se può uscire qualcosa.
// Di un file dove è finito un codice: `diretto` se il comando lo nomina, `esce` se arriva alla rete dentro una cartella o un
// nome coi jolly, o se chi riceve la cartella o ci sta dentro può mandarla via; `tocca` se sta lì dentro e basta.
function cosaNomina(comando, perimetro) {
  const P = globalThis.SN_CMD_PARTI;
  const I = globalThis.SN_INDIRIZZI_COMANDO;
  const c = P.contesto(perimetro);
  const s = String(comando || '').replace(/[\\`]\r?\n/g, ' ');
  const fam = famigliaDi(c);
  const partenza = c.cwd;
  const casa = c.home ? P.assolutoDi(c.home, c) : '';
  const letture = pezziDi(s, c);
  const pezzi = letture.flat();
  const valori = assegnate(pezzi.map((p) => p.testo).join('\n'), fam);
  const maiuscole = perimetro.maiuscole ? 'iu' : 'u';
  const arrivi = new Set();
  // Un `cd` in un sotto-processo, o in una cartella che non c'è, lascia il comando dov'era.
  const inUnAltro = fam === 'posix' && /\(|\bcd\b[^;&|\n]*(?:\|(?!\|)|&(?!&))|\b(?:ba|z|da|k)?sh\b/.test(s);
  // `~$(whoami)` e `~anna` sono la cartella personale.
  const comeCasa = (t) => t.replace(/^\$\{HOME\}/i, '~').replace(/^~([^\\/]+)(?=[\\/]|$)/, (x, chi) => (casa && (chi.includes(CALCOLATO) || chi === path.basename(casa)) ? '~' : x));
  const luogo = (t, da) => { c.cwd = da; const r = P.dove(t === '-' ? CALCOLATO : comeCasa(t), c); return r && typeof r === 'object' ? r : null; };
  const uniche = (l) => [...new Map(l.map((r) => [P.assolutoDi(r, c), r])).values()].slice(-20);

  const leggi = (p, prima) => {
    const ignote = new Set();
    const testo = espandi(p.testo, p.fam, valori, ignote).replace(/\{[^{}\s]*(?:,|\.\.)[^{}\s]*\}/g, '*');
    const parole = P.argomenti(testo.replace(/[;|<>()\n]/g, ' '), c).map((x) => x.testo);
    const programmi = programmiDi(parole);
    Object.assign(p, { scritto: p.testo, testo, ignote, argomenti: parole, programmi, parole: [], rete: false, stanze: prima });
    const primo = programmi.length ? programmi[0].nome : '';
    let dopo = prima;
    if (/^(?:cd|chdir|pushd|sl|set-location|push-location|popd|pop-location)$/.test(primo)) {
      const dove = parole.slice(programmi[0].i + 1).find((t) => t === '-' || !/^(?:-|\/d$)/i.test(t));
      const nuove = /^pop/.test(primo) ? [luogo(CALCOLATO, partenza)] : dove == null ? [c.home] : prima.map((q) => luogo(dove, q));
      const buone = nuove.filter(Boolean);
      const certo = !inUnAltro && buone.length === nuove.length && buone.every((r) => eCartella(P.assolutoDi(r, c)));
      dopo = uniche([...(certo ? [] : prima), ...buone]);
    }
    if (primo === 'git') {
      const { cartelle, progetti } = P.gitParti(parole.slice(programmi[0].i));
      for (const t of cartelle) p.stanze = p.stanze.map((q) => luogo(String(t || ''), q)).filter(Boolean);
      p.stanze = [...p.stanze, ...progetti.flatMap((t) => p.stanze.map((q) => luogo(t, q)).filter(Boolean))];
    }
    for (const t of parole) {
      const g = /^GIT_(?:DIR|WORK_TREE)=(.*)$/.exec(t);
      if (g) p.stanze = [...p.stanze, ...prima.map((q) => luogo(g[1].replace(/[\\/]?\.git[\\/]*$/, '') || '.', q)).filter(Boolean)];
    }

    const metti = (t, scritta) => {
      if (!t || t.length > 4096) return;
      for (const q of p.stanze) {
        c.cwd = q;
        const r = P.dove(comeCasa(t), c);
        if (r === P.MOTIVI.rete) p.rete = true;
        if (!r || typeof r !== 'object') continue;
        const k = r.segs.findIndex((x) => JOLLY.test(x));
        // `segs`: dal primo jolly in giù, da trovare sul disco.
        p.parole.push({ cartella: P.assolutoDi(k < 0 ? r : { radice: r.radice, segs: r.segs.slice(0, k) }, c), segs: k < 0 ? [] : r.segs.slice(k), scritta, ultimo: t.split(/[\\/]/).pop() });
        if (!p.rete && /[\\/]/.test(t) && globalThis.SN_COMANDI_LOCALI.sincronizzata(r, c, perimetro)) p.rete = true;
      }
    };
    // `@file`, `--opzione=file`, `campo=@file`, `-Tfile`, `cartella:/altrove`.
    const conLeForme = (t, scritta = false) => {
      if (/^[a-z][a-z0-9+.-]*:\/\//i.test(t) && !/^file:/i.test(t)) return;
      for (const f of new Set([t, t.replace(/^file:\/\//i, ''),t.replace(/^@/, ''), t.replace(/^[^=]*=@?/, ''), t.replace(/^-[A-Za-z]/, ''), t.replace(/^[^@]*@/, ''), t.replace(/^(~|\.|[^:]{2,}):[\\/].*$/, '$1')])) metti(f, scritta);
    };
    // Un comando o uno script fra virgolette («python -c "open('f')"») nomina i file come quello fuori. In una frase qualunque
    // un punto o una tilde da soli non sono una cartella.
    const codice = SHELL.test(testo);
    const dentroLeVirgolette = (t, n = 0) => {
      if (n > 4 || !/[\s"'`(),;]/.test(t)) return;
      const trovate = P.argomenti(t.replace(/[;|<>()\n`,&{}[\]+]/g, ' '), c).map((x) => x.testo);
      for (const x of new Set([...trovate, ...t.split(/[\s"'`;|<>(),&{}[\]+]+/)])) {
        if (!x || x === t) continue;
        if (codice || !/^[.~\\/]+$/.test(x)) conLeForme(x);
        dentroLeVirgolette(x, n + 1);
      }
    };
    // Copiando da un altro computer (`scp host:x ~/Documenti`) l'ultima parola è dove arriva, non cosa parte.
    const arriva = /^(?:scp|rsync|sftp)$/.test(primo) && parole.slice(1, -1).some((t) => /^[^\s/\\:]{2,}:/.test(t)) ? parole.length - 1 : -1;
    parole.forEach((t, i) => {
      const precedente = parole[i - 1] || '';
      // Dove il comando si sposta non è ciò che manda.
      if (dopo !== prima || (precedente === '-C' && primo === 'git')) return;
      if (i === arriva || (!/^(?:[ef]?grep|rg|ag|ack|git|find)$/.test(primo) && /^(?:-o|-O|-P|--output|--output-document|--output-dir|--directory-prefix|-[Oo]ut[Ff]ile)$/.test(precedente))) {
        for (const q of p.stanze) { const r = luogo(t, q); if (r) arrivi.add(P.assolutoDi(r, c)); }
        return;
      }
      // Il punto di `jq .` e `grep .` è un filtro.
      if (t === '.' && (/^(?:jq|yq)$/.test(primo) || (/grep$/.test(primo) && !parole.some((x) => /^-\w*r/i.test(x))))) return;
      conLeForme(t, true);
      dentroLeVirgolette(t);
    });
    // Chi elenca la cartella in cui sta, senza nominarla, a beneficio di chi riceve.
    const nomi = parole.slice(1).filter((t) => !t.startsWith('-'));
    if ((/^(?:ls|dir|gci|get-childitem|find|tree|du)$/.test(primo) && !nomi.length) || (primo === 'git' && parole.includes('grep')) || (p.verso.length && (primo === 'git' || (/^(?:rg|fd|fdfind|grep|egrep)$/.test(primo) && nomi.length < 2)))) metti('.', false);
    // Una riga di testo che nessuna shell esegue, o un valore di PowerShell, non è un programma.
    const testoEBasta = (p.documento && !p.verso.some((v) => (codiceScritto(P.argomenti(v.testo, c).map((x) => x.testo)) || {}).shell))
      || (p.fam === 'powershell' && /^\s*(?:["'$\d@-]|\[[\w.]+\](?!::))/.test(p.testo.replace(/\uE000/g, '$')));
    p.classe = testoEBasta ? 'qui' : classeDi(parole);
    p.rete = p.rete || !I || COMPUTER.test(testo) || programmaDiRete(testo) || I.indirizziDelComando({ comando: testo }).length > 0;
    return dopo;
  };
  for (const l of letture) { let qui = partenza ? [partenza] : []; for (const p of l) qui = leggi(p, qui); }
  const inRete = new Set(pezzi.filter((p) => p.rete));
  const ignoti = pezzi.filter((p) => p.classe === '');
  const sospetti = pezzi.filter((p) => sospetto(p, pezzi));
  for (const p of pezzi) {
    const codice = codiceScritto(p.argomenti);
    if (codice && codice.testo && p.classe === 'sta' && !sospetti.includes(p)) p.classe = 'qui';
    // Un comando che la shell riceve da un altro pezzo del comando non si legge: può spedire la cartella in cui sta.
    else if (codice && codice.shell && !codice.testo && p.tubo && monte(p, pezzi).some((q) => !q.rete)) p.classe = '';
  }

  // Chi arriva alla rete: il programma che ci va, chi gli passa qualcosa nel tubo, chi riempie una variabile o un file che usa.
  const stesso = (a, b) => b.parole.some((y) => !y.segs.length && a.parole.some((x) => !x.segs.length && (y.cartella === x.cartella || y.cartella.startsWith(`${x.cartella}.`))));
  const fuori = new Set([...inRete, ...ignoti]);
  // Oltre qualche centinaio di pezzi non vale la pena di seguirli: nel dubbio escono tutti.
  if (DISPOSITIVO_DI_RETE.test(s) || DEVIA.test(s) || pezzi.length > 300) for (const p of pezzi) fuori.add(p);
  for (let prima = -1; prima !== fuori.size;) {
    prima = fuori.size;
    for (const p of pezzi) {
      if (!fuori.has(p) && (p.verso.some((v) => fuori.has(v)) || [...fuori].some((f) => [...f.ignote].some((n) => assegna(p, n)) || stesso(p, f)))) fuori.add(p);
    }
  }

  const uguale = (nome, vero) => (perimetro.maiuscole ? combacia(nome.toLowerCase(), vero.toLowerCase()) : combacia(nome, vero));
  const puoEssere = (nome, f) => uguale(nome, path.basename(f));
  const lettere = (x) => x.replace(/\.[^.]*$/, '').replace(/\[[^\]]*\]/g, '').replace(/[^\p{L}\p{N}]/gu, '').length;
  // La cartella, o il nome coi jolly di una cartella più su del file, lo comprende. Un pezzo calcolato può valere più cartelle.
  const copre = (w, f) => {
    if (!dentro(w.cartella, f, perimetro.maiuscole)) return false;
    const giu = f.slice(w.cartella.length).split(/[\\/]/).filter(Boolean);
    const nome = w.segs.join('/');
    return !nome || giu.some((_, i) => uguale(nome, giu.slice(0, i + 1).join('/'))) || (w.segs.length === 1 && puoEssere(nome, f));
  };
  // Un nome tutto calcolato non dice niente, salvo che il comando sappia comporne uno.
  const diceQualcosa = (w) => w.segs.length !== 1 || /[\p{L}\p{N}*?[]/u.test(w.segs[0]) || (w.scritta && COMPONE.test(s));
  const prende = (w, f) => diceQualcosa(w) && copre(w, f);
  const senzaVirgolette = (t) => SENZA_INDIRIZZI(t).replace(fam === 'posix' ? /["'\\]/g : /["']/g, '');
  const testi = [SENZA_INDIRIZZI(s), ...pezzi.map((p) => senzaVirgolette(p.testo))];
  const tutte = pezzi.flatMap((p) => p.parole);
  // Il progetto git è tutta la cartella che lo contiene, non solo quella in cui ci si trova.
  const radiceGit = (r) => {
    for (let n = r.segs.length; n > 0; n--) if (fs.existsSync(path.join(P.assolutoDi({ radice: r.radice, segs: r.segs.slice(0, n) }, c), '.git'))) return { radice: r.radice, segs: r.segs.slice(0, n) };
    return r;
  };
  // La cartella personale intera, se il comando parte da lì e non la nomina, conta solo per chi dice di mandare dove si trova:
  // se no si fermerebbe quasi tutto.
  const staIn = (p) => (p.classe !== '' ? [] : p.stanze.flatMap((q0) => {
    const q = p.programmi.some((x) => x.nome === 'git') ? radiceGit(q0) : q0;
    const k = q.segs.findIndex((x) => JOLLY.test(x));
    const cartella = P.assolutoDi(k < 0 ? q : { radice: q.radice, segs: q.segs.slice(0, k) }, c);
    return k >= 0 || !casa || !dentro(cartella, casa, perimetro.maiuscole) || mandaDoveSta(p.argomenti) ? [{ cartella, segs: k < 0 ? [] : q.segs.slice(k) }] : [];
  }));
  const A = globalThis.SN_COMANDI_LOCALI.APPUNTI;
  const nomina = (p) => A.nominati.test(p.testo) && !A.scritti.test(p.testo);
  // I pezzi il cui contenuto torna al modello a pezzetti o in un'altra forma.
  const daNomi = /\b(?:xargs|for|foreach)\b/i.test(s);
  const letti = [...new Set(pezzi.filter((p) => trasforma(p.argomenti, p.scritto)).flatMap((p) => [p, ...monte(p, pezzi)]))].filter((p) => daNomi || leggeTutto(p.argomenti));
  const portano = pezzi.filter((p) => fuori.has(p) || p.classe !== 'qui' || letti.includes(p));

  // Dove guardare sul disco. Sotto un pezzo calcolato, o `**`, si guarda tutto; nella cartella personale intera solo se del
  // nome non si sa niente.
  const posto = (w, p = null) => {
    if (p && /\s(?:\/s|-recurse)\b/i.test(p.testo)) return { cartella: w.cartella, segs: [], fondo: true };
    const larga = !!casa && dentro(w.cartella, casa, perimetro.maiuscole);
    const k = w.segs.findIndex((x) => x === '**' || (x.includes(CALCOLATO) && !(larga && /[\p{L}\p{N}]/u.test(x))));
    return { cartella: w.cartella, segs: k < 0 ? w.segs : w.segs.slice(0, k), fondo: !!p || k >= 0 };
  };
  const postiDi = (quali) => quali.flatMap((p) => p.parole.filter(diceQualcosa).map((w) => posto(w, p)));
  return {
    rete: fuori.size > 0,
    percorsi: [...new Set(tutte.map((w) => w.cartella))],
    arrivi: [...arrivi],
    // I posti da cui può uscire qualcosa, coi file nominati uno per uno; e quelli il cui contenuto passa in un altro file.
    escono: [...(sospetti.length && casa ? [{ cartella: casa, segs: [], fondo: true }] : []), ...postiDi(portano),
      ...pezzi.flatMap(staIn).map((w) => posto(w, {})), ...tutte.filter(diceQualcosa).map((w) => posto(w))],
    toccati: postiDi(pezzi.filter((p) => daNomi || /\$\(|`/.test(s) || leggeTutto(p.argomenti))),
    appunti: A.letti.test(s) || sospetti.length > 0 || pezzi.some((p) => nomina(p) && [...inRete, ...ignoti].some((q) => q !== p || p.rete)),
    diretto: (f) => {
      const nome = path.basename(f);
      // Un nome senza estensione è anche una parola qualunque: conta come percorso.
      const scritto = new RegExp(`(?<=(?:^|[^\\p{L}\\p{N}_-])(?:-[A-Za-z])?)${perRegex(nome)}(?![\\p{L}\\p{N}_-])`, maiuscole);
      return (/[.\d]/.test(nome) && testi.some((t) => scritto.test(t)))
        || tutte.some((w) => (w.nome == null ? dentro(f, w.cartella, perimetro.maiuscole) : lettere(w.nome) > 2 && puoEssere(w.nome, f))
          || (JOLLY.test(w.ultimo) && lettere(w.ultimo) > 2 && puoEssere(w.ultimo, f)));
    },
    esce: (f) => sospetti.length > 0 || letti.some((p) => p.parole.some((w) => prende(w, f)))
      || pezzi.some((p) => staDentro(p, f) || ((fuori.has(p) || p.classe !== 'qui') && p.parole.some((w) => prende(w, f)))),
    tocca: (f) => tutte.some((w) => prende(w, f)),
  };
}

module.exports = { cosaNomina, dentro };
