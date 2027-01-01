// Parte di cmdClassify.js (#810.14, decisione D-26): il confine della cartella dati di Filo, dove stanno le chiavi. Un
// comando o un percorso che la tocca si ferma a ogni livello e anche dopo un OK; qui nessun livello, solo il sì o il no.
// La cartella e i suoi altri nomi li dà il main (services/datiFilo.js); prove: tests/unit/datiFiloConfine.test.mjs.
(function (global) {
  'use strict';
  const P = global.SN_CMD_PARTI;
  const {
    argomenti, dove, postiPossibili, contesto, nomeNorm, nomeCorto, JOLLY, SPOSTAMENTI, STAMPANO, STAMPANO_CARTELLA, SOLO_NOMI, LETTORI, programOf, dequote,
    mascheraSeparatori, rimettiSeparatori, famigliaDi, comeLaShell, cartellaDa, assolutoDi, qualeFind, lettureDi, filtroDelTubo,
    realeDi, combacia, forsePowerShell, senzaTestiDiRete, paroleIncerte, espansioneIgnota, altraShell, OPZIONI_DI_FIND, IGNOTO, graffe,
  } = P;

  // Le variabili di un percorso si sostituiscono con un segno prima di leggere il comando, e il valore torna dopo, parola per
  // parola: un valore con gli spazi («C:\Users\agenti AI») resta una parola sola.
  const SEGNO_A = '\uE0F0';
  const SEGNO_B = '\uE0F1';
  const SEGNO_RE = /\uE0F0(\d+)\uE0F1/g;
  const VARIABILE_RE = new RegExp([
    String.raw`\$\{env:([A-Za-z_]\w*)\}`, String.raw`\$env:([A-Za-z_]\w*)`, String.raw`%([A-Za-z_]\w*)%`, String.raw`\$\{([A-Za-z_]\w*)\}`,
    String.raw`\$([A-Za-z_]\w*)`, String.raw`\[(?:System\.)?Environment\]::GetEnvironmentVariable\(\s*['"]([A-Za-z_]\w*)['"][^)]*\)`,
    String.raw`\[(?:System\.)?Environment\]::GetFolderPath\(\s*['"]?(?:\[(?:System\.)?Environment\+SpecialFolder\]::)?(\w+)['"]?\s*\)`,
  ].join('|'), 'gi');
  // Le cartelle speciali di .NET che portano alla cartella dati o sopra di lei, col nome della variabile che le vale.
  const CARTELLE_SPECIALI = { applicationdata: 'APPDATA', localapplicationdata: 'LOCALAPPDATA', userprofile: 'USERPROFILE' };

  // In sh, bash e zsh (`posix`) `$DIR` e `$dir` sono due variabili (#2401); le forme delle altre shell non guardano le maiuscole.
  function conVariabili(testo, variabili, posix = false) {
    const nomi = Object.keys(variabili || {});
    const valori = [];
    const segno = (nome, esatto) => {
      const k = nome && nomi.find((n) => (esatto ? n === nome : n.toLowerCase() === nome.toLowerCase()));
      if (k === undefined || !variabili[k]) return null;
      valori.push(String(variabili[k]));
      return `${SEGNO_A}${valori.length - 1}${SEGNO_B}`;
    };
    const out = String(testo).replace(VARIABILE_RE, (m, ...g) => {
      const speciale = g[6] ? CARTELLE_SPECIALI[g[6].toLowerCase()] : '';
      return segno(speciale || g.slice(0, 6).find(Boolean), posix && !!(g[3] || g[4])) ?? m;
    });
    return { testo: out, ripristina: (s) => String(s).replace(SEGNO_RE, (m, i) => valori[+i] ?? m) };
  }

  function stessoNome(pezzo, nome, c) {
    // Un flusso alternativo di NTFS (`storage.json::$DATA`) è lo stesso file.
    const s = c.win ? pezzo.replace(/:.*$/, '') : pezzo;
    if (JOLLY.test(s)) return combacia(s, nome, c);
    if (c.maiuscole ? nomeNorm(s) === nomeNorm(nome) : s === nome) return true;
    return c.win && nomeCorto(s, nome);
  }

  // Dove sta il punto `p` rispetto alla cartella `d`: 'dentro' (o lei), 'antenato' (la contiene), '' altrove. Un pezzo ignoto vale
  // niente, o i nomi che la riga scrive altrove (`c.nominati`). Da una cartella solo immaginata (`c.soloDentro`) un jolly prende ciò
  // che prende la shell, e da solo non basta: un nome della cartella sotto quella personale dev'essere scritto.
  function relazione(p, d, c) {
    if (!p || typeof p !== 'object' || !d || String(p.radice).toLowerCase() !== String(d.radice).toLowerCase()) return '';
    const casa = c.home && d.segs.length > c.home.segs.length ? c.home.segs.length : 0;
    const da = (i, j, scritto) => {
      const s = p.segs[i];
      if (j === d.segs.length || (s && s.includes('**'))) return scritto ? 'dentro' : '';
      if (s === undefined) return 'antenato';
      if (s === IGNOTO) return peggiore(da(i + 1, j, scritto), c.nominati && c.nominati.has(d.segs[j]) ? da(i, j + 1, true) : '');
      if (!stessoNome(s, d.segs[j], c) || (c.soloDentro && /^[*?[]/.test(s) && d.segs[j].startsWith('.'))) return '';
      return da(i + 1, j + 1, scritto || (j >= casa && /[\p{L}\p{N}]/u.test(s)));
    };
    return da(0, 0, !c.soloDentro);
  }

  const peggiore = (a, b) => (a === 'dentro' || b === 'dentro' ? 'dentro' : a || b);

  // Dove si montano i dischi degli altri computer: lì anche chiedere dove porta un percorso li contatta (#1499).
  const MONTAGGI = new Set(['volumes', 'net', 'mnt', 'media', 'run']);

  // Rispetto a tutti i nomi della cartella; una cartella dell'utente lì dentro (`dati.aperte`, la cartella Download
  // delle prove) resta sua.
  function rispettoAiDati(p, dati, c) {
    let r = '';
    for (const d of dati) r = peggiore(r, relazione(p, d, c));
    return r === 'dentro' && dati.aperte.some((a) => relazione(p, a, c) === 'dentro') ? '' : r;
  }

  // Con la sonda del main il punto vale anche per dove porta davvero: giunzioni, collegamenti, nomi corti. Si chiede al
  // disco solo sul disco della cartella dati, fuori dai montaggi.
  function relazioneVera(p, dati, c, sonda) {
    const r = rispettoAiDati(p, dati, c);
    if (r === 'dentro' || !sonda || !p || typeof p !== 'object') return r;
    if (!dati.some((d) => d.radice === p.radice) || (p.radice === '/' && MONTAGGI.has(String(p.segs[0] || '').toLowerCase()))) return r;
    // Il disco risponde una volta per percorso: una riga con molti `cd` chiede gli stessi centinaia di volte.
    const posto = assolutoDi(p, c);
    if (!dati.reali.has(posto)) dati.reali.set(posto, dove(realeDi(posto, c.win, dati.mancano), { ...c, cwd: null }));
    return peggiore(r, rispettoAiDati(dati.reali.get(posto), dati, c));
  }

  // Un pezzo che si sa solo eseguendo: un comando fra accenti o parentesi, una variabile. Attaccato a un nome non vale niente
  // (``.`true`config`` è `.config`); intero fra due barre resta segnato (`IGNOTO`, lo dà cmdCammino.js), e lo legge `relazione`.
  const IGNOTO_RE = /`[^`]*`|\$_\uE000|\$\(\([^()]*\)\)|\$\([^()]*\)|\$\{[^{}]*\}|\$(?:[A-Za-z_]\w*|[0-9@*#?!$-])/g;
  const ATTACCATO_RE = /(?<=[^\s/=;|&(),:<>])\uE0F2|\uE0F2(?=[^\s/=;|&(),:<>])/g;
  const senzaAttaccati = (t) => t.replace(/\uE0F2+/g, IGNOTO).replace(ATTACCATO_RE, '');
  function conIgnoti(riga) {
    let t = riga;
    for (let prima = ''; t !== prima;) { prima = t; t = t.replace(IGNOTO_RE, IGNOTO); }
    return t;
  }
  // Davanti a un percorso può valere anche la cartella personale, o niente.
  const daIgnoto = (f) => (f.startsWith(`${IGNOTO}/`) ? [f, `~${f.slice(1)}`, f.slice(1)] : [f]);

  // I nomi della cartella dati che la riga scrive da qualche parte, anche con un jolly (`x=$(echo Filo)`, `$(ls -d ~/.c*)`).
  function nominatiIn(cmd, dati, c) {
    const testo = cmd.replace(/\\(?=\s)/g, '');
    const parole = testo.split(/[\s\\/'"`$(){}|;&<>=,:]+/).filter((x) => /[\p{L}\p{N}]/u.test(x));
    return new Set(dati.flatMap((d) => d.segs).filter((n) => (/\s/.test(n) ? testo.includes(n) : parole.some((x) => stessoNome(x, n, c)))));
  }

  // Le forme in cui una parola porta un percorso: intera, valore di un'opzione (`--file=x`, `-Path:x`, `if=x`, `-fx`),
  // in un elenco, dopo `@`, come `file://`, `\\?\C:\`, condivisione amministrativa `\\host\C$\`, `/c/` di Git Bash.
  function formeDi(parola, c) {
    const forme = new Set([parola]);
    // Il `=` di un indirizzo web (`…/dati.json?path=/`) è un parametro del sito, non un'opzione con un percorso.
    const valore = /^https?:\/\/\S+$/i.test(parola) ? null : /^[^=]*=(.+)$/.exec(parola) || /^-{1,2}[A-Za-z][\w-]*:(.+)$/.exec(parola) || /^-[A-Za-z]([~\\/.].+)$/.exec(parola);
    if (valore) forme.add(valore[1]);
    // `${C:percorso}`, `${ cat percorso; }`: anche dentro un indirizzo è quel file che si legge.
    // Davanti ci può essere l'unità, il nome intero del disco (`…\FileSystem::`) o un ambito (`global:`): uno o più.
    if (c.espansioneIgnota) {
      for (const m of parola.matchAll(/\$\{([^}]*)/g)) for (let x = m[1], y = ''; x !== y;) { forme.add(x); y = x; x = x.replace(/^.*::|^\s*\w+:/, ''); }
    }
    for (const f of [...forme]) for (const x of f.split(/[,;]/)) forme.add(x);
    for (const f of [...forme]) if (/\s/.test(f)) for (const x of f.split(/\s+/)) forme.add(x);
    const out = new Set();
    for (const f0 of forme) {
      let f = f0.replace(/^@/, '').trim();
      if (!f) continue;
      const url = /^file:\/\/(?:localhost)?(\/.*)$/i.exec(f);
      if (url) { try { f = decodeURIComponent(url[1]); } catch (_) { f = url[1]; } if (/^\/[A-Za-z]:/.test(f)) f = f.slice(1); }
      f = f.replace(/^(?:[\\/]{2}[?.]|[\\/]\?\?)[\\/](?=[A-Za-z]:)/, '');
      const condivisa = /^(?:[\\/]{2}[?.][\\/]UNC[\\/]|[\\/]{2})[^\\/]+[\\/]([A-Za-z])\$(?:[\\/](.*))?$/i.exec(f);
      if (condivisa) f = `${condivisa[1]}:\\${condivisa[2] || ''}`;
      out.add(f);
      if (c.win && /^\/[A-Za-z](\/|$)/.test(f)) out.add(`${f[1]}:\\${f.slice(3)}`);
    }
    return [...out];
  }

  // `attaccato`: la parola è un'opzione sola, e un jolly nel suo valore (`--exclude=.*`) prende i file che cominciano con quel nome.
  function puntiDi(parola, c, attaccato = false) {
    const out = [];
    for (const f of formeDi(parola, c).flatMap(daIgnoto)) {
      const r = postiPossibili(f, attaccato && f !== parola ? { ...c, salita: false } : c);
      if (typeof r !== 'string') out.push(...r);
    }
    return out;
  }

  // In sh, bash e zsh un jolly fra virgolette è testo, e non porta nella cartella sopra (`sed 's/(.*)/x/'`): qui diventa una lettera.
  // Dopo `$'…'` non si sa dove finiscono le virgolette, e la parola vale intera.
  const CITATO = /\\[\s\S]|'[^']*'|"(?:[^"\\]|\\[\s\S])*"/g;
  const jollyVeri = ({ scritta, testo }) => (scritta.includes('$\'') ? testo : scritta.replace(CITATO, (m) => (m[0] === '\\' ? m[1]
    : m[0] === '"' ? m.slice(1, -1).replace(/\\([$`"\\])/g, '$1') : m.slice(1, -1)).replace(/[*?[\]{},]/g, 'x')));
  // I posti di ogni parola: com'è, senza salire, e di nuovo dove un jolly vero può prendere `..`, con le graffe aperte nei nomi che
  // contengono. La riga data a un'altra shell ha le sue parole e le sue virgolette. In un pezzo `tagliato` alle parentesi le virgolette
  // non si vedono più: lì si sale solo nella lettura della riga intera.
  function puntiDelleParole(lette, c, ripristina, tagliato) {
    const dentro = (parole) => {
      const s = P.shellLanciata(parole.map((a) => a.testo));
      return parole.map((a, k) => {
        if (s && s.da >= 0 && (s.resto ? k >= s.da : k === s.da)) return dentro(argomenti(a.testo, c)).flat();
        const vera = jollyVeri(a);
        if (!/[*?[{]|\uE0F0/.test(vera)) return [];
        const aperte = graffe([vera]);
        return (aperte || [vera]).map(ripristina).flatMap((f) => puntiDi(f, aperte ? { ...c, salita: 'aperte' } : c, !!aperte && /^-\S+$/.test(f)));
      });
    };
    const salgono = P.shellPosix(c) && !tagliato ? dentro(lette) : [];
    return lette.map((a, k) => [...puntiDi(ripristina(a.testo), { ...c, salita: false }), ...(salgono[k] || [])]);
  }

  // Programmi che di una cartella guardano al più i nomi, o il testo che ricevono, senza scendere nell'albero: con una
  // cartella che contiene quella dei dati non la aprono. Tutti gli altri, anche quelli che non si conoscono, sì.
  const APRONO = new Set(['explorer', 'open', 'xdg-open', 'invoke-item', 'ii']);
  const TESTO = new Set(['tr', 'sed', 'awk', 'sort', 'uniq', 'wc', 'cut', 'test-path', 'resolve-path', 'convert-path', 'split-path',
    'join-path', 'select-object', 'select', 'sort-object', 'measure-object', 'measure', 'where-object', 'format-table', 'ft',
    'format-list', 'fl', 'format-wide', 'fw', 'out-string', 'get-date']);
  const CERCANO_DENTRO = new Set(['grep', 'findstr', 'select-string', 'sls', 'rg', 'git']);
  function scendeNellAlbero(pezzo, prog, parole, c) {
    if (CERCANO_DENTRO.has(prog) || (prog === 'find' && qualeFind(c) === 'windows')) {
      const l = lettureDi(pezzo, prog, c);
      return !l || l.some((x) => x.tipo === 'cartella');
    }
    if (prog === 'find') return qualeFind(c) !== 'posix' || parole.some((t) => OPZIONI_DI_FIND.has(t));
    return !(SPOSTAMENTI.has(prog) || STAMPANO.has(prog) || STAMPANO_CARTELLA.has(prog) || APRONO.has(prog) || SOLO_NOMI.has(prog)
      || LETTORI.has(prog) || TESTO.has(prog));
  }

  // Di jq è un testo solo il filtro, la prima parola che non è un'opzione (`jq '.data[] | {a}'`): il resto sono file che apre
  // (#3599). Un filtro preso da un file, che importa un modulo o scritto da un altro comando si misura.
  const JQ_VALORI = { '--arg': 2, '--argjson': 2, '--slurpfile': 2, '--rawfile': 2, '--indent': 1, '-L': 1, '--library-path': 1 };
  // Un'altra opzione può prendersi la parola dopo: allora non si sa quale sia il filtro.
  const JQ_SENZA = /^(?:-[nrcsjaSCMeR]+|--(?:null-input|raw-input|raw-output0?|join-output|compact-output|slurp|ascii-output|sort-keys|color-output|monochrome-output|tab|unbuffered|stream|seq|exit-status|args|jsonargs))$/;
  const PAROLA = /(?:'[^']*'|"(?:[^"\\]|\\[\s\S])*"|\\.|[^\s'"\\]|\\(?=\s|$))+/g;
  // Nella riga c'è un percorso che parte da una variabile dal valore ignoto, e un jolly: il file che jq apre può essere uno
  // trovato da lì (`jq . "$PWD"/.config/*/x`, anche tenuto in un'altra variabile).
  function fileDaVariabile(riga, filtroJq, c) {
    const parole = argomenti(riga, c).map((a) => a.testo).filter((t) => t !== filtroJq);
    return parole.some((t) => /[$`]|%\w+%|!\w+!/.test(t) && /[\\/]/.test(t) && !/^https?:\/\//i.test(t))
      && parole.some((t) => /[*?[]|\{[^}]*(?:,|\.\.)/.test(t));
  }
  function senzaFiltroJq(pezzo, parole, c, tagliato, riga) {
    if (parole.some((t) => /^-[A-Za-z]*f|^--from-file|\b(?:import|include)\b/.test(t))) return parole;
    let i = 1;
    while (i < parole.length && /^-/.test(parole[i])) {
      if (!JQ_VALORI[parole[i]] && !JQ_SENZA.test(parole[i])) return parole;
      i += 1 + (JQ_VALORI[parole[i]] || 0);
    }
    if (i >= parole.length || /\$\(|`|^\(/.test(parole[i]) || c.espansioneIgnota || fileDaVariabile(riga, parole[i], c)) return parole;
    // Com'è scritto: senza virgolette la shell può farne più parole, filtro e file (`jq .{,/cartella/*}`).
    // Un pezzo tagliato a metà di una stringa (`tagliato`) non si legge così: lo stesso comando passa anche intero.
    const scritte = pezzo.match(PAROLA) || [];
    const fam = famigliaDi(c);
    if (!(tagliato && /['"]/.test(pezzo.replace(PAROLA, ''))) && (scritte.length !== parole.length || (fam === 'cmd' && pezzo.includes('\''))
      || (fam === 'tutte' ? ['posix', 'ps'] : [fam]).some((f) => {
        const incerta = paroleIncerte(pezzo, f);
        return scritte.slice(1, i + 1).some((x) => incerta(x, true) || x.replace(/'[^']*'|"[^"]*"/g, '').includes('{'));
      }))) return parole;
    return parole.map((t, k) => (k === i ? '0' : t));
  }

  // Le righe di un comando in sequenze di tubi; `parentesi`: anche gruppi, blocchi e sostituzioni fanno da confine. Il numero
  // davanti a una redirezione è suo: in `cd .config 2>/dev/null` non è la cartella.
  function tubiDi(riga, c, parentesi) {
    const m = mascheraSeparatori(riga, famigliaDi(c));
    const confine = parentesi ? /&&|\|\||(?<=\s)(?:\d+|\*)(?=[<>])|[<>;&\r\n(){}`]/ : /&&|\|\||(?<=\s)(?:\d+|\*)(?=[<>])|[<>;&\r\n]/;
    return m.split(confine).map((seq) => seq.split('|').map((s) => rimettiSeparatori(s).trim()).filter(Boolean)).filter((t) => t.length);
  }

  // Le cartelle dopo un `cd`: l'ultima parola che non è un'opzione. Se il `cd` può fallire vale anche la vecchia, come
  // per la shell; con la sonda del main una cartella che c'è prende il posto della vecchia (`cd progetto; rg x`).
  function dopoIlCd(parole, c) {
    const dest = parole.slice(1).filter((t) => t && !/^-/.test(t) && !/^\/[A-Za-z]$/.test(t)).pop();
    // `cd` da solo porta alla casa in sh e in PowerShell 7: vale come una cartella in più.
    if (!dest) return c.home && /^(cd|chdir|set-location|sl)$/i.test(parole[0] || '') ? { cands: [{ ...c, cwd: c.home }], certa: false } : null;
    const r = daIgnoto(dest).flatMap((f) => { const posti = postiPossibili(f, c); return typeof posti === 'string' ? [] : posti; }).map(cartellaDa)
      .filter((x) => x && !x.rete && !x.provider).map((x) => ({ ...x, segs: x.segs.filter((s, i) => s !== IGNOTO || x.segs[i - 1] !== IGNOTO) }));
    if (!r.length) return null;
    let certa = false;
    // In sh e bash con due cartelle, o con un'opzione che non c'è, il `cd` non si muove.
    const scritto = !P.shellPosix(c) || parole.slice(1).filter((t) => !/^-(?:-|[LPe@]+)?$/.test(t)).length === 1;
    try { certa = scritto && r.length === 1 && typeof c.esiste === 'function' && c.esiste(assolutoDi(r[0], c)) === 'cartella'; } catch (_) { certa = false; }
    return { cands: r.map((cwd) => ({ ...c, cwd })), certa };
  }

  // Più `cd` che possono fallire danno più cartelle possibili: il tetto sta sopra ogni riga vera, perché oltre non si guarda.
  const CWD_MAX = 64;
  function unaVolta(cands) {
    const viste = new Map();
    for (const c of cands) { const k = c.cwd && c.cwd.segs ? `${c.cwd.radice}|${c.cwd.segs.join('/')}` : ''; if (!viste.has(k)) viste.set(k, c); }
    return [...viste.values()].slice(0, CWD_MAX);
  }

  // Dopo il tubo ricevono solo il testo di chi li precede: senza operandi non aprono file (`du -sh ~/* | sort -h`).
  const SOLO_DAL_TUBO = new Set(['sort', 'uniq', 'wc', 'tr']);
  const filtro = (f, c) => filtroDelTubo(f, c)
    || (SOLO_DAL_TUBO.has(programOf(dequote(f))) && argomenti(f, c).slice(1).every((a) => /^-/.test(a.testo)));

  // `du` riassunto stampa una misura per operando, mai un nome o un testo da dentro; con una lista presa da un file no.
  function soloIlTotale(prog, parole) {
    if (prog !== 'du' || parole.some((t) => /^--?(files0-from|exclude-from)/.test(t) || /^-[A-Za-z0-9]*X/.test(t))) return false;
    return parole.some((t) => /^-[A-Za-z0-9]*s/.test(t) || t === '--summarize' || t === '--max-depth=0' || t === '-d0');
  }

  // Chi scende nelle sottocartelle senza dire da dove parte dalla cartella di lavoro: `gci -Recurse`, `rg x`, `for /r`,
  // `forfiles /s`, `findstr /s x *.json` (lì un nome senza cartella è un filtro ripetuto in ogni sottocartella).
  function scendeDaQui(pezzo, prog, parole, c) {
    if (prog === 'for') {
      const i = parole.findIndex((t) => /^\/r$/i.test(t));
      return i >= 0 && (!parole[i + 1] || parole[i + 1].startsWith('%'));
    }
    if (prog === 'forfiles') return parole.some((t) => /^\/s$/i.test(t)) && !parole.some((t) => /^[/-]p$/i.test(t));
    const l = lettureDi(pezzo, prog, c);
    if (!l) return prog === 'rg';
    // Anche Get-ChildItem e dir di Windows, con le sottocartelle, cercano quel nome in ognuna: salvo una cartella che c'è.
    const filtroOvunque = prog === 'findstr' || (prog === 'find' && qualeFind(c) === 'windows')
      || ((forsePowerShell(c) || c.shell === 'cmd') && ELENCHI_WIN.has(prog));
    const cartellaVera = (op) => {
      try { return typeof c.esiste === 'function' && c.esiste(assolutoDi(dove(op, c), c)) === 'cartella'; } catch (_) { return false; }
    };
    return l.some((x) => x.tipo === 'cartella' && (x.op === '.' || (filtroOvunque && !/[\\/]/.test(x.op) && !cartellaVera(x.op))));
  }
  const ELENCHI_WIN = new Set(['get-childitem', 'gci', 'ls', 'dir']);

  // Un comando dentro un altro (`gc (gci -r -fi x).FullName`, `cat $(find . -name x)`) che scende dalla cartella di
  // lavoro: chi riceve quei nomi apre i file, salvo chi stampa solo nomi o testo.
  function gruppoScendeDaQui(pezzo, prog, c, ripristina) {
    if (SOLO_NOMI.has(prog) || STAMPANO.has(prog) || STAMPANO_CARTELLA.has(prog) || TESTO.has(prog) || APRONO.has(prog)
      || SPOSTAMENTI.has(prog)) return false;
    const re = /\(([^()]*)\)/g;
    for (let m = re.exec(pezzo); m; m = re.exec(pezzo)) {
      const dentro = m[1].trim();
      if (!dentro) continue;
      const p = programOf(dequote(ripristina(dentro)));
      if (scendeDaQui(dentro, p, argomenti(dentro, c).map((a) => ripristina(a.testo)), c)) return true;
    }
    return false;
  }

  // Come il comando tocca i dati: 'percorso' (li scrive, o una cartella che li contiene), 'dentro' (il terminale lavora lì
  // dentro), 'sotto' (scende da una cartella di lavoro che li contiene); '' se non li tocca. `c0` è il contesto del terminale,
  // `partenza` quello in cui parte la riga, `intera` il comando di cui fa parte; in `arrivi` resta dove può lasciare la shell.
  // `ignoti`: i pezzi che si sanno solo eseguendo valgono ciò che dice `relazione`; senza, la parola che li ha non porta da nessuna parte.
  function rigaTocca(riga, { c0, partenza, dati, sonda, ripristina: valori, intera, parentesi, ignoti = false, arrivi = [] }) {
    let cands = [partenza];
    const ripristina = (t) => { const v = valori(t); return ignoti ? senzaAttaccati(v) : v.replace(/\uE0F2/g, '$_'); };
    for (const tubo of tubiDi(riga, c0, parentesi)) {
      for (let k = 0; k < tubo.length; k++) {
        const pezzo = tubo[k];
        // In sh, bash e zsh un valore può essere un'opzione, o più parole: chi scende lo si sa coi valori al loro posto.
        const letto = P.shellPosix(c0) ? ripristina(pezzo) : pezzo;
        const prog = programOf(dequote(ripristina(pezzo)));
        // Le parentesi di `[ -d x ]` non sono un percorso con un jolly.
        const condizione = P.shellPosix(c0) && /^\[\[?$/.test(prog);
        const nuove = [];
        for (const cc of cands) {
          const qui = cc.cwd && !cc.cwd.rete && !cc.cwd.provider ? relazioneVera(cc.cwd, dati, cc, sonda) : '';
          if (qui === 'dentro' && !SPOSTAMENTI.has(prog)) return cc === c0 ? 'dentro' : 'percorso';
          const lette = argomenti(pezzo, cc);
          const tutte = lette.map((a) => ripristina(a.testo));
          const parole = prog === 'jq' ? senzaFiltroJq(pezzo, tutte, cc, parentesi, intera) : tutte;
          // Per uscire dalla cartella dati conta solo la destinazione intera: `cd` stesso, o un pezzo di «agenti AI\Desktop»,
          // letti da lì dentro sarebbero sempre dentro.
          const punti = qui === 'dentro' ? parole.slice(1).map((w) => dove(w, cc)).filter((r) => r && typeof r === 'object')
            : puntiDelleParole(lette, cc, ripristina, parentesi).filter((_, i) => parole[i] === tutte[i] && !(condizione && /^(?:\[\[?|\]\]?)$/.test(parole[i]))).flat();
          if (qui === 'antenato' && !cc.soloDentro) {
            if (scendeDaQui(pezzo, prog, parole, cc)) punti.push(cc.cwd);
            if (gruppoScendeDaQui(pezzo, prog, cc, ripristina)) return cc === c0 ? 'sotto' : 'percorso';
          }
          const totale = soloIlTotale(prog, parole);
          let sopra = '';
          for (const p of punti) {
            const r = relazioneVera(p, dati, cc, sonda);
            if (r === 'dentro' && !totale) return 'percorso';
            if (r === 'antenato' && !cc.soloDentro) sopra = sopra || (p === c0.cwd ? 'sotto' : 'percorso');
          }
          if (sopra && (scendeNellAlbero(pezzo, prog, parole, cc) || !tubo.slice(k + 1).every((f) => filtro(f, cc)))) return sopra;
          if (SPOSTAMENTI.has(prog)) {
            const n = dopoIlCd(parole, cc);
            // Prima chi è rimasto: oltre il tetto si perdono i posti dove la shell arriva solo se riescono tutti i cambi.
            if (!n || !n.certa) nuove.push(cc);
            if (n) nuove.push(...n.cands);
          }
        }
        if (nuove.length) cands = unaVolta(nuove);
      }
    }
    arrivi.push(...cands);
    return '';
  }

  // Lo stesso per una riga coi valori al posto delle variabili (`conVariabili`), letta anche come la shell la divide.
  function testoTocca({ testo, ripristina }, { c0, partenza = c0, dati, sonda, intera = ripristina(testo), arrivi = [] }) {
    for (const scritta of comeLaShell(testo, c0) || [testo]) {
      const riga = c0.espansioneIgnota ? scritta : senzaTestiDiRete(scritta, c0);
      const come = { c0, partenza, dati, sonda, ripristina, intera };
      const r = (/[(){}`]/.test(riga) && rigaTocca(riga, { ...come, parentesi: true })) || rigaTocca(riga, { ...come, parentesi: false, arrivi });
      if (r) return r;
      if (!P.shellPosix(c0)) continue;
      const incerta = conIgnoti(riga);
      if (ripristina(incerta).includes(IGNOTO) && rigaTocca(incerta, { ...come, partenza: { ...partenza, soloDentro: true }, parentesi: true, ignoti: true, arrivi })) return 'percorso';
    }
    return '';
  }

  class Toccati extends Error {}
  // In sh, bash e zsh si segue la riga comando per comando, con le cartelle e i valori che può avere (#2401). Dove il cammino non
  // arriva conta anche la riga com'è scritta; i testi di curl e wget li riconosce solo `senzaTestiDiRete`, sulla riga intera.
  function posixTocca(cmd, { c0, dati, sonda, variabili }) {
    let come = '';
    const visita = (testo, { c, valori }) => {
      const arrivi = [];
      come = testoTocca(conVariabili(testo, { ...variabili, ...valori }, true), { c0, partenza: c, dati, sonda, intera: cmd, arrivi });
      if (come) throw new Toccati();
      return unaVolta(arrivi);
    };
    try { return { tutta: P.camminaPosix(cmd, c0, variabili, visita), come }; } catch (e) { if (!(e instanceof Toccati)) throw e; return { tutta: true, come }; }
  }

  // Il percorso scritto per intero da qualche parte nel comando, anche dentro una stringa che un'altra shell o un
  // interprete leggerà (`bash -c '…'`, `python -c "open('…')"`): la cartella, o le sue ultime due parti.
  function scrittaNelTesto(testo, ctx, c, dati) {
    const casa = String(ctx.home || '');
    let t = String(testo);
    if (casa) t = t.replace(/(^|[\s'"=(:,;|&<>@])~(?=[\\/]|$|[\s'"])/g, (m, a) => a + casa);
    const norma = (s) => {
      const x = s.replace(/["'`^]/g, '').replace(/[\\/]+/g, '/');
      return c.maiuscole ? x.toLowerCase() : x;
    };
    const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    let tn = norma(t);
    for (const a of dati.aperte) tn = tn.replace(new RegExp(`${esc(norma(assolutoDi(a, c)))}(?=$|/|[^\\w.-])`, 'g'), '');
    for (const d of elencoDati(ctx)) {
      const dn = norma(d).replace(/\/+$/, '');
      const parti = dn.split('/').filter(Boolean);
      const aghi = [dn];
      if (parti.length >= 2) aghi.push(`/${parti.slice(-2).join('/')}`);
      for (const ago of aghi) {
        if (new RegExp(`${esc(ago)}${c.win ? '[ .]*' : ''}(?=$|/|[^\\w.-])`).test(tn)) return true;
      }
    }
    return false;
  }

  const elenco = (v) => (Array.isArray(v) ? v : [v]).filter((x) => typeof x === 'string' && x.trim());
  const elencoDati = (ctx) => elenco(ctx && ctx.datiFilo);
  const assoluti = (l, c) => l.map((x) => dove(x, { ...c, cwd: null })).filter((r) => r && typeof r === 'object' && r.segs.length);

  function datiDi(ctx, c) {
    const dati = assoluti(elencoDati(ctx), c);
    // Solo una cartella più in basso della cartella dati: una che la contiene (la casa) aprirebbe tutto.
    dati.aperte = assoluti(elenco(ctx.datiFiloAperte), c)
      .filter((a) => dati.some((d) => a.segs.length > d.segs.length && relazione(a, d, c) === 'dentro'));
    dati.reali = new Map();
    dati.mancano = new Map();
    return dati;
  }

  // Se e come il comando tocca la cartella dati di Filo (`ctx.datiFilo`, uno o più nomi della stessa cartella; `ctx.variabili`
  // i valori delle variabili d'ambiente che portano un percorso): i valori di `rigaTocca`. Senza la cartella nel contesto non
  // si sa: ''.
  function comeToccaDatiFilo(cmd, ctx) {
    if (typeof cmd !== 'string' || !cmd.trim() || !ctx || typeof ctx !== 'object') return '';
    const c0 = contesto(ctx);
    const dati = datiDi(ctx, c0);
    if (!dati.length) return '';
    const sonda = typeof ctx.esiste === 'function';
    // Il segno scritto nel comando stesso vale un nome qualunque.
    cmd = cmd.replace(/\uE0F2/g, '\uFFFD');
    const { testo, ripristina } = conVariabili(cmd, ctx.variabili, P.shellPosix(c0));
    if (scrittaNelTesto(ripristina(testo), ctx, c0, dati)) return 'percorso';
    cmd = P.conSpaziVeri(cmd, c0);
    c0.nominati = nominatiIn(cmd, dati, c0);
    // Un comando dentro l'altro è più corto di chi lo contiene: la ricorsione finisce.
    // Con un'espansione che può leggere un file (`"${C:…}"`) nessun testo è solo un testo: la riga si misura com'è scritta.
    c0.espansioneIgnota = espansioneIgnota(cmd, famigliaDi(c0));
    const altra = c0.espansioneIgnota ? null : altraShell(cmd, famigliaDi(c0), ctx);
    if (altra) return comeToccaDatiFilo(altra.cmd, altra.ctx);
    if (P.shellPosix(c0) && !c0.espansioneIgnota && !P.DI_RETE.test(cmd)) {
      const { tutta, come } = posixTocca(cmd, { c0, dati, sonda, variabili: ctx.variabili || {} });
      if (tutta || come) return come;
    }
    return testoTocca(conVariabili(P.senzaCommenti(cmd, c0), ctx.variabili, P.shellPosix(c0)), { c0, dati, sonda });
  }

  const toccaDatiFilo = (cmd, ctx) => comeToccaDatiFilo(cmd, ctx) !== '';

  // Un percorso solo (un documento, una cartella da cercare, un file da aprire): 'dentro', 'antenato' o ''.
  function percorsoEDatiFilo(percorso, ctx) {
    if (typeof percorso !== 'string' || !percorso.trim() || !ctx || typeof ctx !== 'object') return '';
    const c = contesto(ctx);
    const dati = datiDi(ctx, c);
    if (!dati.length) return '';
    const { testo, ripristina } = conVariabili(percorso, ctx.variabili);
    let r = '';
    for (const p of puntiDi(ripristina(testo).trim(), c)) r = peggiore(r, relazioneVera(p, dati, c, typeof ctx.esiste === 'function'));
    return r;
  }

  Object.assign(P, { toccaDatiFilo, comeToccaDatiFilo, percorsoEDatiFilo });
})(typeof globalThis !== 'undefined' ? globalThis : self);
