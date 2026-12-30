// I linguaggi della vista codice dell'Editor (#1435): da estensione o contenuto alla lingua, il comando per eseguirla e
// i tipi che Filo prende come programma predefinito (Windows, Linux, Mac). Logica pura, un posto solo: la pagina, il
// main e la ricetta del pacchetto chiedono qui. Sentinella: tests/unit/linguaggiCodice.test.mjs.

(function (global) {
  'use strict';

  // famiglia: le regole di colore (evidenziaCodice.js). associa: entra fra i tipi di cui Filo può diventare il
  // programma predefinito (le pagine web e le immagini no: le apre già il browser). mime/uti: come li chiamano Linux e Mac.
  const LINGUE = Object.freeze({
    javascript: { nome: 'JavaScript', famiglia: 'c', ext: ['js', 'mjs', 'cjs', 'jsx'], mime: ['text/javascript', 'application/javascript', 'application/x-javascript'], uti: ['com.netscape.javascript-source'] },
    typescript: { nome: 'TypeScript', famiglia: 'c', ext: ['ts', 'tsx', 'mts', 'cts'], mime: ['text/x-typescript', 'application/x-typescript'] },
    python: { nome: 'Python', famiglia: 'hash', ext: ['py', 'pyw', 'pyi'], mime: ['text/x-python', 'text/x-python3', 'application/x-python'], uti: ['public.python-script'] },
    json: { nome: 'JSON', famiglia: 'json', ext: ['json', 'jsonc', 'json5', 'webmanifest', 'geojson'], mime: ['application/json'], uti: ['public.json'] },
    html: { nome: 'HTML', famiglia: 'markup', ext: ['html', 'htm', 'xhtml', 'vue', 'svelte'], associa: false },
    xml: { nome: 'XML', famiglia: 'markup', ext: ['xml', 'xsl', 'xslt', 'xsd', 'plist', 'csproj', 'svg'], mime: ['application/xml', 'text/xml'], uti: ['public.xml'], associaExt: ['xml', 'xsl', 'xslt', 'xsd', 'csproj'] },
    css: { nome: 'CSS', famiglia: 'css', ext: ['css', 'scss', 'sass', 'less'], mime: ['text/css', 'text/x-scss', 'text/x-sass'], uti: ['public.css'] },
    markdown: { nome: 'Markdown', famiglia: 'markdown', ext: ['md', 'markdown', 'mdx'], mime: ['text/markdown', 'text/x-markdown'], uti: ['net.daringfireball.markdown'] },
    shell: { nome: 'Shell', famiglia: 'hash', ext: ['sh', 'bash', 'zsh', 'ksh', 'fish'], mime: ['application/x-shellscript', 'text/x-shellscript'], uti: ['public.shell-script'] },
    powershell: { nome: 'PowerShell', famiglia: 'hash', ext: ['ps1', 'psm1', 'psd1'], mime: ['application/x-powershell'] },
    // Un .bat col doppio clic si esegue: Filo al suo posto toglierebbe il modo di lanciarlo.
    batch: { nome: 'Batch', famiglia: 'batch', ext: ['bat', 'cmd'], associa: false },
    c: { nome: 'C', famiglia: 'c', ext: ['c', 'h'], mime: ['text/x-csrc', 'text/x-chdr'], uti: ['public.c-source', 'public.c-header'] },
    cpp: { nome: 'C++', famiglia: 'c', ext: ['cpp', 'cc', 'cxx', 'c++', 'hpp', 'hh', 'hxx', 'ino'], mime: ['text/x-c++src', 'text/x-c++hdr'], uti: ['public.c-plus-plus-source', 'public.c-plus-plus-header'] },
    csharp: { nome: 'C#', famiglia: 'c', ext: ['cs', 'csx'], mime: ['text/x-csharp'] },
    java: { nome: 'Java', famiglia: 'c', ext: ['java'], mime: ['text/x-java', 'text/x-java-source'], uti: ['com.sun.java-source'] },
    kotlin: { nome: 'Kotlin', famiglia: 'c', ext: ['kt', 'kts'], mime: ['text/x-kotlin'] },
    swift: { nome: 'Swift', famiglia: 'c', ext: ['swift'], mime: ['text/x-swift'], uti: ['public.swift-source'] },
    go: { nome: 'Go', famiglia: 'c', ext: ['go'], mime: ['text/x-go'] },
    rust: { nome: 'Rust', famiglia: 'c', ext: ['rs'], mime: ['text/rust', 'text/x-rust'] },
    php: { nome: 'PHP', famiglia: 'c', ext: ['php', 'phtml'], mime: ['application/x-php', 'text/x-php'], uti: ['public.php-script'] },
    ruby: { nome: 'Ruby', famiglia: 'hash', ext: ['rb', 'rake', 'gemspec'], mime: ['application/x-ruby', 'text/x-ruby'], uti: ['public.ruby-script'] },
    perl: { nome: 'Perl', famiglia: 'hash', ext: ['pl', 'pm'], mime: ['application/x-perl', 'text/x-perl'], uti: ['public.perl-script'] },
    lua: { nome: 'Lua', famiglia: 'lua', ext: ['lua'], mime: ['text/x-lua'] },
    sql: { nome: 'SQL', famiglia: 'sql', ext: ['sql'], mime: ['application/sql', 'text/x-sql'] },
    yaml: { nome: 'YAML', famiglia: 'hash', ext: ['yml', 'yaml'], mime: ['application/x-yaml', 'application/yaml', 'text/yaml'], uti: ['public.yaml'] },
    toml: { nome: 'TOML', famiglia: 'ini', ext: ['toml'], mime: ['application/toml'] },
    ini: { nome: 'Configurazione', famiglia: 'ini', ext: ['ini', 'cfg', 'conf', 'properties', 'editorconfig', 'gitignore', 'gitattributes', 'npmrc', 'env'], mime: ['text/x-ini'], associaExt: ['ini', 'cfg', 'conf', 'properties'] },
    r: { nome: 'R', famiglia: 'hash', ext: ['r'], mime: ['text/x-r'] },
    dart: { nome: 'Dart', famiglia: 'c', ext: ['dart'], mime: ['text/x-dart'] },
    testo: { nome: 'Testo', famiglia: 'testo', ext: ['txt', 'text', 'log', 'csv', 'tsv'], associa: false },
  });

  const PAROLE_CHIAVE = Object.freeze({
    javascript: 'await async break case catch class const continue debugger default delete do else export extends finally for from function if import in instanceof let new of return static super switch this throw try typeof var void while with yield',
    typescript: 'abstract any as async await boolean break case catch class const constructor continue declare default delete do else enum export extends finally for from function get if implements import in infer instanceof interface is keyof let module namespace never new number object of private protected public readonly return set static string super switch symbol this throw try type typeof undefined unknown var void while yield',
    python: 'and as assert async await break class continue def del elif else except finally for from global if import in is lambda match case nonlocal not or pass raise return try while with yield self print',
    c: 'auto break case char const continue default do double else enum extern float for goto if inline int long register restrict return short signed sizeof static struct switch typedef union unsigned void volatile while include define ifdef ifndef endif pragma',
    cpp: 'alignas alignof auto bool break case catch char class const constexpr const_cast continue decltype default delete do double dynamic_cast else enum explicit export extern float for friend goto if inline int long mutable namespace new noexcept nullptr operator private protected public register reinterpret_cast return short signed sizeof static static_cast struct switch template this throw try typedef typeid typename union unsigned using virtual void volatile while include define ifdef ifndef endif pragma std',
    csharp: 'abstract as async await base bool break byte case catch char checked class const continue decimal default delegate do double else enum event explicit extern finally fixed float for foreach get goto if implicit in int interface internal is lock long namespace new object operator out override params private protected public readonly ref return sbyte sealed set short sizeof static string struct switch this throw try typeof uint ulong unchecked unsafe ushort using var virtual void volatile while yield',
    java: 'abstract assert boolean break byte case catch char class const continue default do double else enum extends final finally float for goto if implements import instanceof int interface long native new package private protected public return short static strictfp super switch synchronized this throw throws transient try var void volatile while record',
    kotlin: 'abstract annotation as break by catch class companion const constructor continue data do else enum external false final finally for fun get if import in infix init inline inner interface internal is lateinit null object open operator out override package private protected public reified return sealed set super suspend this throw try typealias val var vararg when where while',
    swift: 'as associatedtype break case catch class continue default defer deinit do else enum extension fallthrough fileprivate for func guard if import in init inout internal is let open operator private protocol public repeat rethrows return self Self static struct subscript super switch throw throws try typealias var where while',
    go: 'break case chan const continue default defer else fallthrough for func go goto if import interface map package range return select struct switch type var',
    rust: 'as async await break const continue crate dyn else enum extern fn for if impl in let loop match mod move mut pub ref return self Self static struct super trait type unsafe use where while',
    php: 'abstract and array as break callable case catch class clone const continue declare default do echo else elseif empty enddeclare endfor endforeach endif endswitch endwhile extends final finally fn for foreach function global goto if implements include include_once instanceof insteadof interface isset list match namespace new or print private protected public readonly require require_once return static switch throw trait try unset use var while xor yield',
    ruby: 'alias and begin break case class def defined? do else elsif end ensure for if in module next not or redo rescue retry return self super then undef unless until when while yield require puts',
    perl: 'my our local sub if elsif else unless while until for foreach last next redo return use package require print',
    shell: 'if then else elif fi case esac for select while until do done in function time return exit export local readonly declare echo cd source',
    powershell: 'begin break catch class continue data define do dynamicparam else elseif end exit filter finally for foreach from function if in param process return switch throw trap try until using var while',
    lua: 'and break do else elseif end for function goto if in local not or repeat return then until while',
    sql: 'select from where and or not insert into values update set delete create table drop alter add primary key foreign references index view join inner left right outer full on group by order having limit offset as distinct union all case when then else end is in like between exists begin commit rollback transaction',
    batch: 'echo set if else goto call exit for in do not exist defined errorlevel setlocal endlocal pause shift',
    yaml: '',
    r: 'if else repeat while function for in next break library return',
    dart: 'abstract as assert async await break case catch class const continue covariant default deferred do dynamic else enum export extends extension external factory final finally for get if implements import in interface is late library mixin new on operator part required rethrow return set show static super switch sync this throw try typedef var void while with yield',
  });

  const LETTERALI = 'true false null undefined nil None True False NaN Infinity TRUE FALSE NULL';

  const PER_ESTENSIONE = (() => {
    const m = new Map();
    for (const [id, l] of Object.entries(LINGUE)) for (const e of l.ext) if (!m.has(e)) m.set(e, id);
    return m;
  })();

  const PER_NOME = Object.freeze({
    makefile: 'shell', gnumakefile: 'shell', dockerfile: 'shell', containerfile: 'shell', vagrantfile: 'ruby', gemfile: 'ruby', rakefile: 'ruby',
    '.bashrc': 'shell', '.zshrc': 'shell', '.profile': 'shell', '.bash_profile': 'shell', cmakelists: 'shell',
  });

  function nomeDi(percorso) {
    const s = String(percorso || '');
    const i = Math.max(s.lastIndexOf('/'), s.lastIndexOf('\\'));
    return i >= 0 ? s.slice(i + 1) : s;
  }

  function estensione(percorso) {
    const n = nomeDi(percorso).toLowerCase();
    const i = n.lastIndexOf('.');
    return i > 0 ? n.slice(i + 1) : (i === 0 ? n.slice(1) : '');
  }

  function daContenuto(testo) {
    const t = String(testo || '').replace(/^﻿/, '');
    const prima = t.slice(0, t.indexOf('\n') >= 0 ? t.indexOf('\n') : 200).trim();
    const shebang = /^#!\s*(\S+)(?:\s+(\S+))?/.exec(prima);
    if (shebang) {
      const prog = (/env$/.test(shebang[1]) ? shebang[2] || '' : shebang[1]).split('/').pop();
      if (/^node|^deno|^bun/.test(prog)) return 'javascript';
      if (/^python/.test(prog)) return 'python';
      if (/^(ba|z|k|da|fi)?sh$/.test(prog)) return 'shell';
      if (/^ruby/.test(prog)) return 'ruby';
      if (/^perl/.test(prog)) return 'perl';
      if (/^php/.test(prog)) return 'php';
      if (/^pwsh|^powershell/.test(prog)) return 'powershell';
      return 'shell';
    }
    const inizio = t.slice(0, 2000).trimStart();
    if (/^<\?php/i.test(inizio)) return 'php';
    if (/^<\?xml/i.test(inizio)) return 'xml';
    if (/^<!doctype html|^<html[\s>]/i.test(inizio)) return 'html';
    if (/^[{[]/.test(inizio)) { try { JSON.parse(t); return 'json'; } catch (_) {} }
    return '';
  }

  // { lingua, codice }: `codice` falso per il testo semplice, che si apre senza colori né comando da eseguire.
  function riconosci(percorso, testo = '') {
    const nome = nomeDi(percorso).toLowerCase();
    const perNome = PER_NOME[nome] || PER_NOME[nome.replace(/\.[^.]*$/, '')];
    const ext = estensione(percorso);
    let lingua = perNome || (ext && PER_ESTENSIONE.get(ext)) || '';
    if (!lingua || lingua === 'testo') lingua = daContenuto(testo) || lingua || 'testo';
    return { lingua, codice: lingua !== 'testo' };
  }

  function lingua(id) {
    return Object.prototype.hasOwnProperty.call(LINGUE, id) ? LINGUE[id] : null;
  }

  function paroleChiave(id) {
    const v = PAROLE_CHIAVE[id] != null ? PAROLE_CHIAVE[id] : (lingua(id) && lingua(id).famiglia === 'c' ? PAROLE_CHIAVE.c : '');
    return v;
  }

  // Il nome del file fra virgolette per la shell di quel sistema: PowerShell su Windows, sh altrove (terminal.js).
  function virgolette(nome, piattaforma) {
    const n = String(nome || '');
    if (piattaforma === 'win32') return `"${n.replace(/"/g, '`"')}"`;
    return `'${n.replace(/'/g, `'\\''`)}'`;
  }

  // Il comando che esegue il file dalla sua cartella. '' quando la lingua non ha un modo solo di farlo (C, Rust…):
  // l'utente lo scrive, e Filo lo ricorda per quel file.
  function comando(id, percorso, piattaforma) {
    const win = piattaforma === 'win32';
    const f = virgolette(nomeDi(percorso), piattaforma);
    const qui = win ? virgolette(`.\\${nomeDi(percorso)}`, piattaforma) : virgolette(`./${nomeDi(percorso)}`, piattaforma);
    switch (id) {
      case 'javascript': return `node ${f}`;
      case 'typescript': return `npx tsx ${f}`;
      case 'python': return `${win ? 'python' : 'python3'} ${f}`;
      case 'shell': return `bash ${f}`;
      case 'powershell': return win ? `& ${qui}` : `pwsh -File ${f}`;
      case 'batch': return win ? `& ${qui}` : '';
      case 'ruby': return `ruby ${f}`;
      case 'perl': return `perl ${f}`;
      case 'php': return `php ${f}`;
      case 'lua': return `lua ${f}`;
      case 'go': return `go run ${f}`;
      case 'java': return `java ${f}`;
      case 'kotlin': return /\.kts$/i.test(percorso) ? `kotlinc -script ${f}` : '';
      case 'swift': return `swift ${f}`;
      case 'dart': return `dart run ${f}`;
      case 'r': return `Rscript ${f}`;
      default: return '';
    }
  }

  // I tipi di cui Filo diventa il programma predefinito quando l'utente lo chiede (Preferenze, o a parole).
  // `scelti`: i tipi che si accendono uno per uno (#3493); md e json ci sono finché non si tolgono, gli altri si aggiungono.
  const DI_TESTO = {
    csv: { ext: ['csv', 'tsv'], mime: ['text/csv', 'text/tab-separated-values'], uti: ['public.comma-separated-values-text', 'public.tab-separated-values-text'] },
    log: { ext: ['log'], mime: ['text/x-log'], uti: ['com.apple.log'] },
    txt: { ext: ['txt', 'text'], mime: ['text/plain'], uti: ['public.plain-text'] },
  };
  function associazioni(scelti = {}) {
    const ext = [];
    const mime = [];
    const uti = [];
    const lingue = Object.entries(LINGUE).filter(([id, l]) => l.associa !== false
      && !(id === 'json' && scelti.json === false) && !(id === 'markdown' && scelti.md === false)).map(([, l]) => l);
    for (const l of [...lingue, ...Object.keys(DI_TESTO).filter((t) => scelti[t] === true).map((t) => DI_TESTO[t])]) {
      for (const e of l.associaExt || l.ext) if (!ext.includes(e)) ext.push(e);
      for (const m of l.mime || []) if (!mime.includes(m)) mime.push(m);
      for (const u of l.uti || []) if (!uti.includes(u)) uti.push(u);
    }
    return { ext, mime, uti };
  }

  global.SN_LINGUAGGI_CODICE = Object.freeze({
    LINGUE, LETTERALI, riconosci, lingua, paroleChiave, comando, associazioni, estensione, nomeDi, daContenuto,
  });
})(typeof globalThis !== 'undefined' ? globalThis : this);
