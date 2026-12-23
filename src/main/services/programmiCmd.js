// I programmi che un comando CONFERMATO del modello chiama per nome in cmd: diventano il percorso intero preso dal PATH,
// senza la cartella di lavoro (#2312). Gli script che quei nomi avviano cercano i loro compagni come sempre (#2312.1).
// Il comando non si esegue e non si giudica qui. Sentinella: tests/unit/programmiCmd.test.mjs.

const fs = require('node:fs');
const path = require('node:path');
const { programmaDiCmd } = require('./programmaIntero');

// Toglie la cartella di lavoro dalla ricerca di cmd, ma la ereditano anche gli script: in un comando confermato si
// accende solo per un nome che nel PATH non si è trovato, o per tutto quando questo file non sa leggerlo.
const VARIABILE = 'NoDefaultCurrentDirectoryInExePath';
const suaCopia = (k) => k.toLowerCase() === VARIABILE.toLowerCase();

// Su Windows i nomi delle variabili non distinguono le maiuscole: una seconda copia potrebbe vincere su questa.
function senzaCartella(env) {
  const out = Object.fromEntries(Object.entries(env).filter(([k]) => !suaCopia(k)));
  out[VARIABILE] = '1';
  return out;
}

const INTERNI = new Set(('assoc break call cd chdir cls color copy date del dir dpath echo endlocal erase exit for ftype '
  + 'goto if keys md mkdir mklink move path pause popd prompt pushd rd rem ren rename rmdir set setlocal shift start time '
  + 'title type ver verify vol').split(' '));

const SPAZI = /[ \t,;=\v\f\u00a0\u00ff]/;
const INCERTO = Symbol('comando che non si sa leggere');

// `cd..`, `echo.`, `echo(`, `dir/b`: il nome interno finisce dove comincia il segno. `time.exe` e `start\x.exe` invece
// sono programmi.
function interno(nome) {
  const m = /^([a-z]+)(?:$|[/:[\]+(]|\.(?![a-z0-9_]))/i.exec(nome) || /^(cd|chdir|dir|md|mkdir|rd|rmdir)\\/i.exec(nome);
  return m && INTERNI.has(m[1].toLowerCase()) ? m[1].toLowerCase() : '';
}

// Uno script gira dentro la stessa cmd: se tocca il PATH (activate, vcvars), i nomi dopo di lui li può cercare solo cmd.
function scriptCambiaPath(file) {
  const estensione = path.win32.extname(file);
  if (estensione && !/^\.(?:bat|cmd)$/i.test(estensione)) return false;
  if (!path.isAbsolute(file)) return true;
  let testo;
  try { testo = fs.readFileSync(file, 'latin1'); } catch (_) { return true; }
  return !/\bsetlocal\b/i.test(testo) || /\bset\s+(?:\/\w\s+)?"?\s*path\s*=|(?:^|[&(@\s])path\s*[=;]/im.test(testo);
}

const fraVirgolette = (p) => (/^[\w.:\\~-]+$/.test(p) ? p : `"${p}"`);

function applica(testo, modifiche) {
  let out = testo;
  for (const m of [...modifiche].sort((x, y) => y.da - x.da)) out = out.slice(0, m.da) + m.testo + out.slice(m.a);
  return out;
}

// I comandi semplici di `s`: { da, a, tipo, modifiche }. tipo: 'interno', 'chiaro' (percorso scritto o trovato nel PATH),
// 'cerca' (il nome lo deve cercare cmd). Lancia INCERTO davanti a quello che non sa leggere.
function comandiDi(s, { trova, annidato = false, sporco = false }) {
  const segmenti = [];
  let livello = 0;

  // Fino al prossimo spazio o separatore fuori dalle virgolette; `valore` è senza virgolette né accenti circonflessi.
  function parola(i, { tonda = false } = {}) {
    while (i < s.length && SPAZI.test(s[i])) i += 1;
    const da = i;
    let valore = '';
    let dentro = false;
    for (; i < s.length; i++) {
      const c = s[i];
      if (c === '\n' || c === '\r') break;
      if (c === '"') { dentro = !dentro; continue; }
      if (!dentro) {
        if (c === '^') {
          if (s[i + 1] === '\r' && s[i + 2] === '\n') { i += 2; continue; }
          i += 1;
          if (i < s.length && s[i] !== '\n') valore += s[i];
          continue;
        }
        if (SPAZI.test(c) || '&|<>'.includes(c) || (c === ')' && livello) || (c === '(' && tonda)) break;
      }
      valore += c;
    }
    return { da, a: Math.min(i, s.length), valore, vuota: i <= da };
  }

  function finoAllaFine(i) {
    let dentro = false;
    let freccia = false;
    let tonda = false;
    for (; i < s.length; i++) {
      const c = s[i];
      if (c === '\n') break;
      if (c === '"') { dentro = !dentro; freccia = false; continue; }
      if (dentro) continue;
      if (c === '^') { i += s[i + 1] === '\r' ? 2 : 1; freccia = false; continue; }
      if (c === '|' || (c === '&' && !freccia) || (c === ')' && livello)) break;
      if (c === ')') tonda = true;
      freccia = c === '<' || c === '>';
    }
    let a = Math.min(i, s.length);
    while (a > 0 && /\s/.test(s[a - 1])) a -= 1;
    return { i: Math.min(i, s.length), a, intera: !dentro && !tonda };
  }

  function dopoIf(i) {
    let t = parola(i, { tonda: true });
    while (/^(?:\/i|not)$/i.test(t.valore)) t = parola(t.a, { tonda: true });
    if (t.vuota) throw INCERTO;
    if (/^(?:exist|defined|errorlevel|cmdextversion)$/i.test(t.valore)) {
      t = parola(t.a, { tonda: true });
    } else {
      let p = t.a;
      while (/[ \t]/.test(s[p] || '')) p += 1;
      if (s.startsWith('==', p)) t = parola(p + 2, { tonda: true });
      else {
        const op = parola(p, { tonda: true });
        if (!/^(?:equ|neq|lss|leq|gtr|geq)$/i.test(op.valore)) throw INCERTO;
        t = parola(op.a, { tonda: true });
      }
    }
    if (t.vuota) throw INCERTO;
    return t.a;
  }

  function dopoFor(i) {
    let righe = false;
    let t = parola(i, { tonda: true });
    while (!t.vuota && !/^in$/i.test(t.valore)) {
      if (/^\/f$/i.test(t.valore)) righe = true;
      t = parola(t.a, { tonda: true });
    }
    let p = t.a;
    while (SPAZI.test(s[p] || '')) p += 1;
    if (t.vuota || s[p] !== '(') throw INCERTO;
    let q = p + 1;
    for (let dentro = false; q < s.length && (dentro || s[q] !== ')'); q++) {
      if (s[q] === '"') dentro = !dentro;
      else if (s[q] === '^' && !dentro) q += 1;
    }
    // `for /f … in ('comando')`: quel comando lo esegue un'altra cmd, coi suoi nomi.
    if (q >= s.length || (righe && /['`]/.test(s.slice(p, q)))) throw INCERTO;
    t = parola(q + 1, { tonda: true });
    if (!/^do$/i.test(t.valore)) throw INCERTO;
    return t.a;
  }

  // Il testo di `cmd /c …` o `cmd /k …`: i suoi nomi li cerca la cmd nuova. Torna la modifica, null se non serve.
  function dentroCmd(da, a) {
    const m = /^((?:\s*\/(?![ckr])[a-z](?::\w+)?)*\s*\/[ckr]\s*)([\s\S]*)$/i.exec(s.slice(da, a));
    if (!m || !m[2]) return null;
    const inizio = da + m[1].length;
    let corpo = m[2];
    const quotato = corpo[0] === '"';
    if (quotato) {
      const fine = corpo.lastIndexOf('"');
      if (fine === 0 || !/^\s*(?:\d?[<>].*)?$/.test(corpo.slice(fine + 1))) throw INCERTO;
      corpo = corpo.slice(1, fine);
    } else if (corpo.includes('^')) throw INCERTO;
    const interni = comandiDi(corpo, { trova, annidato: true, sporco });
    if (interni.some((x) => x.tipo === 'cerca')) return 'cerca';
    const nuovo = applica(corpo, interni.flatMap((x) => x.modifiche));
    if (nuovo === corpo) return null;
    // Le virgolette aggiunte capovolgono quelle che la cmd di fuori vede: qui un segno finirebbe scoperto.
    if (annidato || (livello && /[()]/.test(nuovo)) || (!quotato && (/[<>]/.test(corpo) || (/"/.test(corpo) && /[&|()]/.test(corpo))))) return 'cerca';
    return { da: inizio, a: inizio + corpo.length + (quotato ? 2 : 0), testo: `"${nuovo}"` };
  }

  // Il nome in `t`: mette nel segmento il tipo e le sostituzioni.
  function programma(t, seg, fine, { avviato = null } = {}) {
    let nome = t.valore;
    let a = t.a;
    const nudo = s.slice(t.da, t.a) === nome;
    if (/%/.test(nome) && !/\\/.test(nome)) throw INCERTO;
    let scelto = null;
    if (/[\\:]/.test(nome) || /^\.*(?:\/|$)/.test(nome) || (!nudo && nome.includes('/'))) {
      scelto = nome;
    } else {
      const barra = nome.indexOf('/');
      if (barra > 0) { nome = nome.slice(0, barra); a = t.da + barra; }
      const trovato = sporco && !/^cmd(?:\.exe)?$/i.test(nome) ? null : trova(nome);
      if (!trovato || /["%\r\n]/.test(trovato) || (annidato && /[&|<>^]/.test(trovato))) { seg.tipo = 'cerca'; return; }
      scelto = trovato;
      const testo = fraVirgolette(trovato);
      // `start` passa uno script a una `cmd /k`, che davanti ad altre virgolette o a una tonda toglie quelle del percorso.
      if (avviato && testo[0] === '"' && /\.(?:bat|cmd)$/i.test(trovato) && (/[&()^@|<>]/.test(trovato) || s.slice(a, fine).includes('"'))) {
        seg.tipo = 'cerca';
        return;
      }
      seg.modifiche.push({ da: t.da, a, testo });
      // La prima cosa fra virgolette dopo `start` è il titolo della finestra.
      if (avviato && !avviato.titolo && testo[0] === '"') seg.modifiche.push({ da: avviato.dopo, a: avviato.dopo, testo: ' ""' });
    }
    seg.tipo = 'chiaro';
    if (/^cmd(?:\.exe)?$/i.test(scelto.split(/[\\/]/).pop())) {
      const m = dentroCmd(a, fine);
      if (m === 'cerca') { seg.tipo = 'cerca'; seg.modifiche = []; } else if (m) seg.modifiche.push(m);
    } else if (!avviato && !sporco) sporco = scriptCambiaPath(scelto);
  }

  function avvio(da, seg, fine) {
    let titolo = false;
    for (let t = parola(da); ; t = parola(t.a)) {
      if (t.vuota) return;
      if (s[t.da] === '"' && !titolo) {
        // `start ""whoami`: dove finisca il titolo e cominci il programma lo sa solo cmd.
        if (!/^"[^"]*"$/.test(s.slice(t.da, t.a))) throw INCERTO;
        titolo = true;
        continue;
      }
      if (t.valore[0] === '/') {
        if (/^\/(?:d|affinity|node)$/i.test(t.valore)) t = parola(t.a);
        continue;
      }
      if (!interno(t.valore)) programma(t, seg, fine, { avviato: { titolo, dopo: da } });
      return;
    }
  }

  function comando(inizio) {
    let i = inizio;
    for (;;) {
      while (i < s.length && (s[i] === '@' || SPAZI.test(s[i]))) i += 1;
      const r = /^\d?(?:>>|>|<)(&\d)?/.exec(s.slice(i, i + 5));
      if (!r) break;
      i = r[1] ? i + r[0].length : parola(i + r[0].length).a;
    }
    if (s[i] === '(') return i;
    let t = parola(i);
    if (/^if$/i.test(t.valore)) return dopoIf(t.a);
    if (/^for$/i.test(t.valore)) return dopoFor(t.a);
    const { i: dopo, a: fine, intera } = finoAllaFine(i);
    const seg = { da: inizio, a: fine, tipo: 'interno', modifiche: [], intera };
    segmenti.push(seg);
    while (/^call$/i.test(t.valore)) t = parola(t.a);
    if (t.vuota) return Math.max(dopo, i + 1);
    const chi = interno(t.valore);
    if (chi === 'start') {
      if (!/^start/i.test(s.slice(t.da))) throw INCERTO;
      avvio(t.da + 5, seg, fine);
    } else if (!chi) programma(t, seg, fine);
    else if (/^(?:path[^\S\n]*[^\s]|set[^\S\n]+(?:\/\w[^\S\n]*)?"?[^\S\n]*path(?:ext)?[^\S\n]*=)/i.test(s.slice(t.da, fine).replace(/\^/g, ''))) sporco = true;
    return dopo;
  }

  let i = 0;
  while (i < s.length) {
    const c = s[i];
    if (c === '\n' || c === '\r' || c === '&' || c === '|' || SPAZI.test(c)) i += 1;
    else if (c === '(') { livello += 1; i += 1; } else if (c === ')') {
      if (!livello) throw INCERTO;
      livello -= 1;
      const t = parola(i + 1, { tonda: true });
      i = /^else$/i.test(t.valore) ? t.a : finoAllaFine(i + 1).i;
    } else i = comando(i);
  }
  if (livello) throw INCERTO;
  return segmenti;
}

// Il comando come va scritto a cmd, e se la variabile va accesa già alla partenza (`protetto`). Quando un nome trovato e
// uno da cercare stanno insieme, la variabile si accende e si spegne attorno a ognuno.
function riscrivi(comando, { trova }) {
  const intatto = { testo: comando, protetto: true };
  let segmenti;
  try {
    segmenti = comandiDi(comando, { trova });
  } catch (e) {
    if (e === INCERTO) return intatto;
    throw e;
  }
  const esterni = segmenti.filter((x) => x.tipo !== 'interno');
  const cerca = esterni.some((x) => x.tipo === 'cerca');
  if (!cerca) return { testo: applica(comando, esterni.flatMap((x) => x.modifiche)), protetto: false };
  if (!esterni.some((x) => x.tipo === 'chiaro')) return intatto;
  // Dentro le tonde aggiunte una variabile espansa, o una tonda del comando, chiuderebbe il blocco prima del tempo.
  if (esterni.some((x) => !x.intera || comando.slice(x.da, x.a).includes('%'))) return intatto;
  return {
    testo: applica(comando, esterni.map((x) => {
      const suo = applica(comando.slice(x.da, x.a), x.modifiche.map((m) => ({ ...m, da: m.da - x.da, a: m.a - x.da })));
      return { da: x.da, a: x.a, testo: `(set ${VARIABILE}=${x.tipo === 'cerca' ? '1' : ''}& ${suo})` };
    })),
    protetto: false,
  };
}

function perCmd(comando, env) {
  // Chi ce l'ha già nel suo ambiente ha scelto lui: vale anche per i suoi script.
  const sua = Object.keys(env).find(suaCopia);
  if (sua && env[sua]) return { comando, env };
  const pulito = { ...env };
  if (sua) delete pulito[sua];
  const noti = new Map();
  const trova = (nome) => {
    if (!noti.has(nome)) noti.set(nome, programmaDiCmd(nome, { env }));
    return noti.get(nome);
  };
  const { testo, protetto } = riscrivi(String(comando), { trova });
  return { comando: testo, env: protetto ? senzaCartella(env) : pulito };
}

module.exports = { perCmd, riscrivi, senzaCartella };
