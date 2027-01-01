// Quali file nomina un comando, e quali dei suoi pezzi arrivano alla rete: per la porta di un codice salvato in un file
// (usciteDopoUnCodice.js). Le forme che restano su questo computer stanno in src/shared/comandiLocali.js.
// Prove: tests/unit/usciteDopoUnCodice.test.mjs.

const path = require('node:path');

// Un pezzo di testo che si sa solo eseguendo il comando: `$(…)`, una variabile. Vale come un jolly.
const CALCOLATO = '\uE000';
const JOLLY = /[*?[\uE000]/;
const SHELL = /(?:^|[\s;|&({"'\\/])(?:(?:ba|z|da|k|fi)?sh|eval|source|python[\d.]*|py|node|deno|bun|ruby|perl|php|osascript|powershell|pwsh|cmd|iex|invoke-expression)(?:\.exe)?(?=$|[\s"'])/i;
const NOTE = /^(?:HOME|USERPROFILE)$/i;
// Chi può fabbricare un nome di file che nel comando non si legge.
const COMPONE = /base64|printf|xxd|\b(?:rev|tr|sed|awk|cut)\b|-join|-replace|\[char|\[convert|reverse/i;
// Oltre ai programmi di rete del classificatore e a quelli di posta: chi spedisce una cartella nominandola.
const SPEDISCONO = /(?:^|[\s;|&({"'\\/])(?:rclone|gh|aws|gsutil|gcloud|az|s3cmd|lftp|croc|wormhole|kdeconnect-cli|xdg-email)(?:\.exe)?(?=$|[\s"'])/i;
// Un altro computer scritto dove nessun programma noto lo aspetta: `sito.it/?c=`, `sito.it:443`, un indirizzo IP.
const COMPUTER = /(?:^|[\s"'@=,(])(?:(?:[a-z0-9-]+\.)+[a-z]{2,}(?:[/?]|:\d)|(?:\d{1,3}\.){3}\d{1,3})|\uE000\.[\w-]+\.[a-z]{2,}/i;
const DISPOSITIVO_DI_RETE = /[\\/]dev[\\/](?:tcp|udp)[\\/]/i;
// Dopo di questi l'uscita di un pezzo qualunque può essere già altrove.
const DEVIA = /(?:^|[\s;&|])(?:exec|coproc)\s|\b(?:done|fi|esac)\b\s*(?:\d?[<>]|\|)/;
const APPUNTI_LETTI = /(?:^|[^\w-])(?:pbpaste|get-clipboard|gcb|wl-paste|xclip(?=[^|;&]*\s-o)|xsel(?![^|;&]*\s-(?:[bps]*i|-input)))(?![\w-])/i;
const SENZA_INDIRIZZI = (s) => s.replace(/\bhttps?:\/\/[^\s"'`$<>|()\uE000]*/gi, ' ');
const perRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const dentro = (cartella, file, maiuscole) => {
  const [a, b] = maiuscole ? [cartella.toLowerCase(), file.toLowerCase()] : [cartella, file];
  return a === b || b.startsWith(/[\\/]$/.test(a) ? a : `${a}${path.sep}`);
};

const famigliaDi = (c) => (c.shell === 'cmd' || c.shell === 'powershell' ? c.shell : c.win && !globalThis.SN_CMD_PARTI.shellPosix(c) ? 'powershell' : 'posix');

// `nome`, coi suoi jolly, può essere `vero`? Il tempo non cresce coi jolly, come farebbe un'espressione regolare.
function combacia(nome, vero) {
  const n = [...nome.replace(/\[[^\]]*\]/g, '?')];
  const v = [...vero];
  let i = 0;
  let stella = -1;
  let ripresa = 0;
  for (let j = 0; j < v.length;) {
    if (n[i] === '*' || n[i] === CALCOLATO) {
      stella = i;
      ripresa = j;
      i += 1;
    } else if (i < n.length && (n[i] === '?' || n[i] === v[j])) {
      i += 1;
      j += 1;
    } else if (stella >= 0) {
      i = stella + 1;
      ripresa += 1;
      j = ripresa;
    } else return false;
  }
  return n.slice(i).every((x) => x === '*' || x === CALCOLATO);
}

// Il comando nei suoi pezzi, `{ testo, va }`: `va` è il pezzo che ne riceve l'uscita, il vicino nel tubo o chi contiene `$(…)`.
function scomponi(s, fam) {
  const pezzi = [];
  const apri = (va) => pezzi.push({ testo: '', va }) - 1;
  const leggi = (da, chiude, chi) => {
    let k = apri(chi);
    let q = '';
    let tonde = 0;
    let graffe = 0;
    let i = da;
    const sotto = (salto, fine) => { const mio = k; i = leggi(i + salto, fine, mio); pezzi[mio].testo += CALCOLATO; };
    for (; i < s.length; i++) {
      const ch = s[i];
      const due = s.slice(i, i + 2);
      if (fam === 'posix' && ch === '\\' && q !== '\'') { pezzi[k].testo += due; i += 1; continue; }
      if (q !== '\'') {
        if (fam !== 'cmd' && (due === '$(' || (!q && due === '<('))) { sotto(2, ')'); continue; }
        if (fam === 'posix' && ch === '`') {
          if (chiude === '`') return i;
          sotto(1, '`');
          continue;
        }
      }
      if (q) { if (ch === q) q = ''; pezzi[k].testo += ch; continue; }
      if (ch === '"' || (ch === '\'' && fam !== 'cmd')) q = ch;
      else if (ch === '{') graffe += 1;
      else if (ch === '}') graffe -= 1;
      else if (ch === '(') {
        if (!pezzi[k].testo.trim()) { sotto(1, ')'); continue; }
        tonde += 1;
      } else if (ch === ')') {
        if (tonde) tonde -= 1;
        else if (chiude === ')') return i;
      } else if (graffe <= 0 && !tonde) {
        if (ch === '|' && due !== '||') {
          const dopo = apri(chi);
          pezzi[k].va = dopo;
          k = dopo;
          if (s[i + 1] === '&') i += 1;
          continue;
        }
        const ecommerciale = ch === '&' && !/[<>]$/.test(pezzi[k].testo) && s[i + 1] !== '>';
        if (ch === '|' || ch === '\n' || (ch === ';' && fam !== 'cmd') || ecommerciale) {
          if (due === '||' || due === '&&') i += 1;
          k = apri(chi);
          continue;
        }
      }
      pezzi[k].testo += ch;
    }
    return i;
  };
  leggi(0, '', -1);
  return pezzi;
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
  return SPEDISCONO.test(s) || D.programmaDiPosta(s) || new RegExp(`(?:^|[\\s;|&({"'\\\\/])${C.PROGRAMMI_RETE.source}(?:\\.exe)?(?=$|[\\s"'])`, 'i').test(s);
}

// `percorsi`: i file e le cartelle nominati; `arrivi`: dove il comando scrive ciò che scarica; `rete`: se esce qualcosa.
// Di un file dove è finito un codice: `diretto` se il comando lo nomina, `esce` se arriva alla rete dentro una cartella o un
// nome coi jolly, `tocca` se sta lì dentro e basta.
function cosaNomina(comando, perimetro) {
  const P = globalThis.SN_CMD_PARTI;
  const I = globalThis.SN_INDIRIZZI_COMANDO;
  const c = P.contesto(perimetro);
  const s = String(comando || '').replace(/[\\`]\r?\n/g, ' ');
  const fam = famigliaDi(c);
  const grezzi = scomponi(s, fam);
  const valori = assegnate(grezzi.map((p) => p.testo).join('\n'), fam);
  const maiuscole = perimetro.maiuscole ? 'iu' : 'u';
  const arrivi = new Set();
  let qui = c.cwd;

  const pezzi = grezzi.map(({ testo: grezzo, va }) => {
    const ignote = new Set();
    const testo = espandi(grezzo, fam, valori, ignote).replace(/\{[^{}\s]*(?:,|\.\.)[^{}\s]*\}/g, '*');
    const p = { grezzo, testo, va, ignote, parole: [], rete: false };
    c.cwd = qui;
    const parole = P.argomenti(testo.replace(/[;|<>()\n]/g, ' '), c).map((x) => x.testo);
    const primo = (parole[0] || '').toLowerCase().split(/[\\/]/).pop().replace(/\.exe$/, '');
    const metti = (t, scritta) => {
      if (!t || t.length > 4096) return;
      const r = P.dove(t.replace(/^\$\{HOME\}/i, '~'), c);
      if (r === P.MOTIVI.rete) p.rete = true;
      if (!r || typeof r !== 'object') return;
      const k = r.segs.findIndex((x) => JOLLY.test(x));
      const cartella = P.assolutoDi(k < 0 ? r : { radice: r.radice, segs: r.segs.slice(0, k) }, c);
      // Il nome, coi jolly, se il jolly è lì; '' se sta in una cartella più su.
      p.parole.push({ cartella, nome: k < 0 ? null : k === r.segs.length - 1 ? r.segs[k] : '', scritta, ultimo: t.split(/[\\/]/).pop() });
      if (!p.rete && /[\\/]/.test(t) && globalThis.SN_COMANDI_LOCALI.sincronizzata(r, c, perimetro)) p.rete = true;
    };
    // `@file`, `--opzione=file`, `campo=@file`, `-Tfile`.
    const conLeForme = (t, scritta = false) => {
      if (/^[a-z][a-z0-9+.-]*:\/\//i.test(t) && !/^file:/i.test(t)) return;
      for (const f of new Set([t, t.replace(/^@/, ''), t.replace(/^[^=]*=@?/, ''), t.replace(/^-[A-Za-z]/, ''), t.replace(/^[^@]*@/, '')])) metti(f, scritta);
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
      const prima = parole[i - 1] || '';
      // Dove il comando si sposta non è ciò che manda, ma i nomi dopo si leggono da lì.
      if (/^(?:cd|chdir|pushd|sl|set-location)$/i.test(prima) || (prima === '-C' && /^git$/i.test(parole[i - 2] || ''))) {
        const r = P.dove(t, c);
        if (r && typeof r === 'object') { c.cwd = r; if (prima !== '-C') qui = r; }
        return;
      }
      if (i === arriva || /^(?:-o|-O|-P|--output|--output-document|--output-dir|--directory-prefix|-[Oo]ut[Ff]ile)$/.test(prima)) {
        const r = P.dove(t, c);
        if (r && typeof r === 'object') arrivi.add(P.assolutoDi(r, c));
        return;
      }
      // Il punto di `jq .` e `grep .` è un filtro.
      if (t === '.' && (/^(?:jq|yq)$/.test(primo) || (/grep$/.test(primo) && !parole.some((x) => /^-\w*r/i.test(x))))) return;
      conLeForme(t, true);
      dentroLeVirgolette(t);
    });
    // Chi elenca o spinge la cartella in cui sta, senza nominarla.
    const nomi = parole.slice(1).filter((t) => !t.startsWith('-'));
    if (/^git\b.*\bpush\b/i.test(parole.join(' ')) || (/^(?:ls|dir|gci|get-childitem|find|tree|du)$/.test(primo) && !nomi.length)
      || (/^(?:rg|fd|fdfind|grep|egrep)$/.test(primo) && nomi.length < 2 && va >= 0)) metti('.', false);
    p.rete = p.rete || !I || COMPUTER.test(testo) || programmaDiRete(testo) || I.indirizziDelComando({ comando: testo }).length > 0;
    return p;
  });

  // Chi arriva alla rete: il programma che ci va, chi gli passa qualcosa nel tubo, chi riempie una variabile o un file che usa.
  const assegna = (p, nome) => new RegExp(fam === 'powershell' ? `\\$${nome}\\s*(?:\\+?=|in\\b)` : `(?<![\\w$%{-])${nome}(?=\\+?=|\\s|$)`, 'i').test(p.grezzo);
  const stesso = (a, b) => b.parole.some((y) => y.nome == null && a.parole.some((x) => x.nome == null && (y.cartella === x.cartella || y.cartella.startsWith(`${x.cartella}.`))));
  const fuori = new Set(pezzi.filter((p) => p.rete));
  // Oltre qualche centinaio di pezzi non vale la pena di seguirli: nel dubbio escono tutti.
  if (DISPOSITIVO_DI_RETE.test(s) || DEVIA.test(s) || pezzi.length > 300) for (const p of pezzi) fuori.add(p);
  for (let prima = -1; prima !== fuori.size;) {
    prima = fuori.size;
    for (const p of pezzi) {
      if (!fuori.has(p) && [...fuori].some((f) => pezzi[p.va] === f || [...f.ignote].some((n) => assegna(p, n)) || stesso(p, f))) fuori.add(p);
    }
  }

  const puoEssere = (nome, f) => { const vero = path.basename(f); return perimetro.maiuscole ? combacia(nome.toLowerCase(), vero.toLowerCase()) : combacia(nome, vero); };
  const lettere = (x) => x.replace(/\.[^.]*$/, '').replace(/\[[^\]]*\]/g, '').replace(/[^\p{L}\p{N}]/gu, '').length;
  const prende = (w, f) => dentro(w.cartella, f, perimetro.maiuscole) && (!w.nome || (puoEssere(w.nome, f) && (/[\p{L}\p{N}*?[]/u.test(w.nome) || (w.scritta && COMPONE.test(s)))));
  const senzaVirgolette = (t) => SENZA_INDIRIZZI(t).replace(fam === 'posix' ? /["'\\]/g : /["']/g, '');
  const testi = [SENZA_INDIRIZZI(s), ...pezzi.map((p) => senzaVirgolette(p.testo))];
  const tutte = pezzi.flatMap((p) => p.parole);
  return {
    rete: fuori.size > 0,
    percorsi: [...new Set(tutte.map((w) => w.cartella))],
    arrivi: [...arrivi],
    appunti: APPUNTI_LETTI.test(s),
    diretto: (f) => {
      const nome = path.basename(f);
      // Un nome senza estensione è anche una parola qualunque: conta come percorso.
      const scritto = new RegExp(`(?<=(?:^|[^\\p{L}\\p{N}_-])(?:-[A-Za-z])?)${perRegex(nome)}(?![\\p{L}\\p{N}_-])`, maiuscole);
      return (/[.\d]/.test(nome) && testi.some((t) => scritto.test(t)))
        || tutte.some((w) => (w.nome == null ? dentro(f, w.cartella, perimetro.maiuscole) : lettere(w.nome) > 2 && puoEssere(w.nome, f))
          || (JOLLY.test(w.ultimo) && lettere(w.ultimo) > 2 && puoEssere(w.ultimo, f)));
    },
    esce: (f) => [...fuori].some((p) => p.parole.some((w) => prende(w, f))),
    tocca: (f) => tutte.some((w) => prende(w, f)),
  };
}

module.exports = { cosaNomina, dentro };
