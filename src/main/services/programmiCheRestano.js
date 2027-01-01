// I programmi che in una cartella con dentro un codice non la mandano via: per cosaNomina.js. Chi non è in questi elenchi
// (`vercel`, `restic`, `git push`) conta come uno che la spedisce: l'elenco di chi spedisce non finirebbe mai.
// Prove: tests/unit/usciteDopoUnCodice.test.mjs.

const elenco = (s) => new Set(s.trim().split(/\s+/));

// Leggono, cercano, filtrano, spostano o aprono: possono anche ricevere la cartella per nome. Gli editor di testo e i
// programmi degli appunti li elenca comandiLocali.js.
const QUI = elenco(`
  ls dir vdir eza exa cat bat tac head tail less more wc nl stat file diff cmp comm cut sort uniq tr sed awk gawk mawk grep egrep fgrep zgrep
  rg ag ack fd fdfind find locate plocate mdfind tree du df ncdu pwd echo printf test [ [[ (( true false : sleep date cal basename dirname realpath readlink
  tee touch mkdir rmdir rm unlink mv cp ln chmod chown chgrp shred trash trash-put trash-empty rename install split paste join fold fmt pr column rev expand
  tar zip unzip zipinfo gzip gunzip zcat xz unxz bzip2 bunzip2 zstd unzstd 7z 7za 7zz unrar rar ar cpio md5sum sha1sum sha256sum sha512sum shasum cksum b2sum
  base64 base32 xxd od hexdump strings iconv dos2unix jq yq xmllint seq yes expr bc dd sync cd pushd popd dirs export set unset alias source . read mapfile
  return exit break continue shift local declare typeset readonly trap wait jobs fg bg disown history type which whereis where command hash ulimit umask
  for case select in do done then fi esac function { } ! man info tldr help clear tput
  xdg-open open gio explorer nautilus dolphin thunar nemo pcmanfm caja ranger mc typora evince okular atril zathura xreader eog gwenview feh sxiv loupe libreoffice soffice lowriter localc
  vlc mpv totem rhythmbox celluloid shotwell gimp inkscape krita blender audacity
  pandoc ffmpeg ffprobe convert magick mogrify identify montage composite exiftool pdftotext pdftoppm pdfunite pdfseparate pdfinfo qpdf pdftk gs ocrmypdf tesseract
  sox lame flac oggenc opusenc cwebp dwebp rsvg-convert wkhtmltopdf weasyprint latex pdflatex xelatex lualatex bibtex latexmk sqlite3 csvtool mlr dot
  ps top htop btop free uptime uname whoami id groups hostname hostnamectl lscpu lsblk lsusb lspci lsof mount umount findmnt blkid sensors nvidia-smi dmesg journalctl
  systemctl service loginctl timedatectl localectl kill killall pkill pgrep env printenv getconf locale fc-list fc-cache xrandr xset xdotool wmctrl xprop gsettings dconf
  pactl pamixer amixer wpctl playerctl brightnessctl nmcli nmtui iw rfkill bluetoothctl ip ifconfig ss netstat route notify-send zenity kdialog say espeak spd-say
  sw_vers system_profiler defaults launchctl diskutil pmset caffeinate sips qlmanage mdls mdutil textutil plutil afplay screencapture networksetup scutil
  apt apt-get apt-cache dpkg dnf yum rpm pacman yay paru zypper apk snap flatpak brew port nix winget choco scoop
  copy move ren del erase md rd xcopy robocopy findstr fc attrib icacls takeown ver vol set setx setlocal endlocal title cls rem call if else goto echo. echo: systeminfo tasklist taskkill
  ipconfig reg sc powercfg shutdown driverquery chkdsk sfc mklink cacls
  gc gci gi gp gl gm sls ii ni mi mv cpi ri rni sl select where sort measure group compare tee ft fl fw foreach foreach-object % ?
  elseif switch while try catch finally param throw begin process end
`);
const CMDLET = /^(?:get|select|sort|where|measure|group|compare|format|test|resolve|split|join|convertto|convertfrom|convert|write|set|add|clear|new|copy|move|rename|remove|push|pop|tee|import|export|expand|compress|start-sleep|out|show|hide|enable|disable|stop|restart|read|update|unblock)-[a-z]+$/;
// Cmdlet con quei verbi che si collegano o lanciano altro.
const CMDLET_NO = /^(?:new-(?:object|pssession|psdrive|smbshare|webserviceproxy|mailmessage)|export-pssession|import-pssession|set-alias|new-alias|publish-.*|copy-vmfile|get-wmiobject|get-ciminstance)$/;

// Lavorano sul progetto in cui stanno; lo mandano via solo con una parola di INTERA.
const COSTRUISCONO = elenco(`
  npm pnpm yarn pip pip3 pipx uv poetry pipenv conda mamba cargo rustc rustup go make gmake cmake ninja meson gcc g++ cc c++ clang clang++ ld javac mvn mvnw gradle gradlew
  dotnet msbuild nuget composer bundle gem rake swift swiftc xcodebuild flutter dart kotlinc tsc tsx ts-node eslint prettier biome stylelint ruff black isort flake8 mypy pylint
  pytest tox nox jest vitest mocha phpunit rspec ctest webpack vite rollup esbuild parcel babel sass postcss hugo jekyll mkdocs sphinx-build doxygen electron
  hyperfine shellcheck shfmt pre-commit nvm fnm volta pyenv rbenv asdf mise direnv
`);
// Un programma scritto in un file: dove si trova non lo manda, ma una cartella che gli si passa per nome può mandarla.
const INTERPRETI = /^(?:python[\d.]*|pypy3?|py|node|nodejs|deno|bun|ruby|perl|php|lua|rscript|osascript|java|tclsh|(?:ba|z|da|k|fi)?sh|powershell|pwsh|cmd)$/;
const SHELL = /^(?:(?:ba|z|da|k|fi)?sh|powershell|pwsh|cmd)$/;
const ESEGUONO_TESTO = /^(?:eval|iex|invoke-expression)$/;
// Con una di queste parole anche chi costruisce, o un programma qualunque nella cartella personale, manda via dove si trova.
const INTERA = /^(?:-*(?:push|publish|deploy|upload|share)|sync|serve|http\.server|simplehttpserver|httpd|http-server|live-server|backup|release|tunnel|expose|mirror|webdav)$/i;
const LANCIANO_ALTRI = /^(?:exec|dlx|x|pack|link)$/i;
// Solo per chi scarica: la parola è la stessa ma porta qui le librerie del progetto.
const SYNC_SCARICA = /^(?:uv|poetry|pipenv|conda)$/;
const ELENCA = /^(?:(?:[a-z]+ )?(?:ps|list|ls|status|info|version|help|logs|images|search|view)(?: |$)|(?:--version|--help|-V|-h)$)/;
const SCARICANO =/^(?:yt-dlp|youtube-dl|gallery-dl|openssl|speedtest(?:-cli)?|mtr)$/;
const MODULI_PYTHON = /^(?:json\.tool|venv|pip|ensurepip|pytest|unittest|doctest|compileall|py_compile|zipfile|tarfile|timeit|calendar|this|black|ruff|mypy|isort|flake8|pylint|build|site|sysconfig)$/;
// `fetch` e `pull` portano qui; push, archive, bundle, send-email, un alias e gli altri restano fuori.
const GIT = elenco(`status log diff show add commit checkout switch branch pull fetch clone init merge rebase stash restore reset tag remote config blame rev-parse rev-list
  ls-files ls-tree ls-remote rm mv clean cherry-pick revert grep describe worktree shortlog reflog gc fsck apply am bisect cat-file notes sparse-checkout check-ignore
  merge-base name-rev count-objects prune symbolic-ref for-each-ref whatchanged range-diff help version`);

const DAVANTI = /^(?:do|then|else|elif|if|while|until|!|\{|\}|&|sudo|doas|time|nohup|command|builtin|exec|env|nice|ionice|stdbuf|timeout|xargs|setsid|chrt|taskset|caffeinate|time)$/;
const LANCIATI = /^-{1,2}(?:exec|execdir|ok|okdir|x|exec-batch)$/i;
const nome = (t) => globalThis.SN_CMD_PARTI.nomeProgramma(String(t).replace(/^['"]|['"]$/g, ''));

// I programmi che un pezzo lancia, col posto della loro parola: dopo `VAR=x`, dopo `sudo` e `xargs`, dopo il `-exec` di find.
function programmiDi(parole) {
  const out = [];
  let cerca = true;
  for (let i = 0; i < parole.length; i++) {
    const t = parole[i];
    if (!cerca) { if (/^(?:find|fd|fdfind)$/.test(out[out.length - 1].nome) && LANCIATI.test(t)) cerca = true; continue; }
    if (/^\+?=$/.test(parole[i + 1] || '')) { i += 1; continue; }
    // La condizione di un `if` di PowerShell è un pezzo suo; quella di cmd sta davanti al programma (`if exist x echo`).
    if (i && /^(?:if|elseif|while|until)$/i.test(parole[0])) {
      if (/^(?:exist|errorlevel|defined)$/i.test(t)) { i += 1; continue; }
      if (/^(?:\uE000+|not|\/i)$/i.test(t) || t.includes('==')) continue;
    }
    if (!t || /^[$\w:]+(?:\[[^\]]*\])?\+?=/.test(t) || /^(?:-|\{\}$|\d+(?:\.\d+)?[smhd]?$)/.test(t) || DAVANTI.test(nome(t))) continue;
    out.push({ nome: nome(t), i });
    cerca = false;
  }
  return out;
}

// Il codice scritto nel comando che questo pezzo esegue: `{ shell, testo, da }` (`testo` vuoto se gli arriva da un altro
// pezzo), o null per chi esegue un file.
function codiceScritto(parole) {
  for (const { nome: n, i } of programmiDi(parole)) {
    const resto = parole.slice(i + 1);
    if (ESEGUONO_TESTO.test(n)) return { shell: '', testo: resto.join(' ') };
    if (!INTERPRETI.test(n) || n === 'java') continue;
    const shell = SHELL.test(n) ? (n === 'cmd' ? 'cmd' : /^p/.test(n) ? 'powershell' : 'bash') : '';
    const opzione = n === 'cmd' ? /^\/[ckr]/i : shell === 'powershell' ? /^-(?:c(?:o(?:mmand)?)?|e\w*)$/i : shell ? /^-[a-z]*c[a-z]*$/ : /^(?:-[a-zA-Z]*[ceEprR]|--?(?:eval|print|run)|eval)(?:=|$)/;
    const k = resto.findIndex((t) => opzione.test(t));
    const file = resto.findIndex((t) => !t.startsWith('-') && !(n === 'cmd' && t.startsWith('/')));
    if (k >= 0 && (file < 0 || k < file || shell === 'powershell')) {
      const testo = resto.slice(k + 1).join(' ');
      return shell === 'powershell' && /^-e/i.test(resto[k]) ? { shell: '', testo: `base64 ${testo}` } : { shell, testo };
    }
    if (file < 0 && !resto.some((t) => /^(?:-m|-V|-v|--version|-h|--help)$/.test(t))) return { shell, testo: '' };
  }
  return null;
}

// Cosa fa di una cartella chi ci sta dentro o la riceve per nome: 'qui' non la manda in nessun caso, 'sta' non la manda finché
// non gliela si passa, '' non si sa.
function classeDi(parole) {
  const programmi = programmiDi(parole);
  const una = ({ nome: n, i }) => {
    const resto = parole.slice(i + 1);
    const intera = (re) => resto.some((t) => t.split(/[:=]/).some((x) => re.test(x)));
    if (n === 'git') { const { sub } = globalThis.SN_CMD_PARTI.gitParti(parole.slice(i)); return !sub || GIT.has(sub) ? 'qui' : ''; }
    if (SYNC_SCARICA.test(n) && resto[0] === 'sync') return 'qui';
    if (COSTRUISCONO.has(n)) return intera(INTERA) || intera(LANCIANO_ALTRI) ? '' : 'qui';
    // `start vercel` lancia vercel; `start lettera.docx` apre un file.
    if (/^(?:start|start-process|saps)$/.test(n)) {
      const k = resto.findIndex((t) => t && !/^(?:-|\/\w+$)/.test(t));
      return k < 0 || /[\\/.:]/.test(resto[k]) ? 'qui' : una({ nome: nome(resto[k]), i: i + 1 + k });
    }
    const L = globalThis.SN_COMANDI_LOCALI;
    if (QUI.has(n) || L.EDITOR.test(n) || L.APPUNTI.programmi.test(n) || (CMDLET.test(n) && !CMDLET_NO.test(n))) return 'qui';
    if (globalThis.SN_CMD_PARTI.NOMI_RETE.has(n) || SCARICANO.test(n)) return 'sta';
    if (ESEGUONO_TESTO.test(n)) return 'sta';
    // `docker ps`, `gh pr list`: chi chiede un elenco non manda la cartella in cui sta.
    if (!INTERPRETI.test(n)) return ELENCA.test(resto.slice(0, 2).join(' ')) ? 'sta' : '';
    const m = resto.indexOf('-m');
    if (m >= 0 && /^(?:py|pypy)/.test(n) && !MODULI_PYTHON.test(resto[m + 1] || '')) return '';
    return intera(INTERA) || (n === 'php' && intera(/^-S/)) ? '' : 'sta';
  };
  const classi = programmi.map(una);
  return classi.includes('') ? '' : classi.includes('sta') ? 'sta' : 'qui';
}

// Chi dice di una cartella solo i nomi o i conti, non cosa c'è scritto nei file.
const SOLO_NOMI = /^(?:ls|dir|vdir|eza|exa|gci|get-childitem|find|fd|fdfind|locate|plocate|mdfind|tree|du|df|ncdu|stat|file|wc|test|\[|\[\[|basename|dirname|realpath|readlink|for|mkdir|rm|mv|cp|git|cd)$/;
const TRASFORMANO = /^(?:fold|rev|tr|sed|g?awk|mawk|base64|base32|xxd|od|hexdump|strings|iconv|expand|paste|dd)$/;
// Stampa a pezzi, o in un'altra forma, quello che legge: il modello lo riceverebbe senza che Filo lo riconosca.
function trasforma(parole, testo) {
  const L = globalThis.SN_COMANDI_LOCALI;
  const codice = codiceScritto(parole);
  if (codice && codice.testo && !codice.shell) return /\b(?:open|read\w*|slurp|cat)\b/i.test(codice.testo);
  if (/\.(?:substring|split|tochararray|replace|remove|insert)\b|-split\b|-replace\b|\[char|\$\{\w+:\s*[-(]?\d/i.test(testo)) return true;
  return programmiDi(parole).some(({ nome: n, i }) => {
    const git = n === 'git' ? globalThis.SN_CMD_PARTI.gitParti(parole.slice(i)) : null;
    return TRASFORMANO.test(n) || (git ? L.spezza(git.sub, git.resto) : L.spezza(n, parole.slice(i + 1)));
  });
}
// `grep -rn ciao note` stampa le righe con quella parola: quella col codice, se non la cerca, non c'è.
const leggeTutto = (parole) => !programmiDi(parole).every(({ nome: n, i }) => (SOLO_NOMI.test(n) && !(n === 'git' && parole.some((t) => /^(?:grep|show|diff|-p|--patch|blame)$/.test(t)))) || (/^(?:[ef]?grep|rg|ag|ack|sls|select-string|findstr)$/.test(n) && globalThis.SN_COMANDI_LOCALI.unaParola(parole.slice(i + 1))));

const mandaDoveSta =(parole) => parole.some((t) => t.split(/[:=]/).some((x) => INTERA.test(x)));

module.exports = { programmiDi, classeDi, codiceScritto, trasforma, leggeTutto, mandaDoveSta };
