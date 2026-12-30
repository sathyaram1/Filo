// Parte di cmdClassify.js (#1313): cosa installa un gestore di pacchetti e da dove, i pacchetti noti di ogni catalogo, i nomi simili.
// Non pubblica niente per conto suo: si registra su SN_CMD_PARTI. L'elenco di serie lo sostituisce, catalogo per catalogo,
// la configurazione remota (pacchettiNoti in config/models). Regole e prove: tests/unit/terminaleCosti.test.mjs.
(function (global) {
  'use strict';
  const P = global.SN_CMD_PARTI;

  // Fra i più scaricati di ogni catalogo, scritti come li normalizza `nomeDi`. Un nome che manca costa una domanda in più.
  const DI_SERIE = Object.freeze({
    npm: `react react-dom next vue nuxt svelte @sveltejs/kit angular @angular/core @angular/cli express koa fastify hapi
      lodash underscore ramda axios node-fetch got request superagent moment dayjs date-fns luxon chalk commander yargs
      inquirer ora debug dotenv cross-env uuid nanoid classnames clsx prop-types redux react-redux @reduxjs/toolkit
      zustand mobx rxjs typescript ts-node tsx @types/node @types/react @types/express eslint prettier jest mocha chai
      vitest @testing-library/react @testing-library/jest-dom cypress playwright @playwright/test puppeteer webpack
      webpack-cli webpack-dev-server vite rollup esbuild parcel babel-loader @babel/core @babel/preset-env
      @babel/preset-react postcss autoprefixer tailwindcss sass less styled-components @emotion/react @mui/material
      bootstrap jquery three d3 chart.js socket.io ws mongoose mongodb mysql mysql2 pg sequelize prisma @prisma/client
      typeorm knex sqlite3 better-sqlite3 redis ioredis jsonwebtoken bcrypt bcryptjs passport cors helmet body-parser
      cookie-parser morgan multer nodemon pm2 concurrently rimraf glob fs-extra chokidar yaml js-yaml semver minimist
      body-parser http-server serve electron electron-builder zod joi yup ajv graphql apollo-server @apollo/client
      firebase firebase-admin aws-sdk @aws-sdk/client-s3 stripe openai sharp jimp marked markdown-it highlight.js
      cheerio jsdom node-cron nodemailer winston pino immer react-router react-router-dom @tanstack/react-query swr
      framer-motion gsap lit preact solid-js astro gatsby @vitejs/plugin-react eslint-plugin-react husky lint-staged
      npm yarn pnpm serve-static compression qs uuidv4 xlsx pdfkit pdf-lib canvas`,
    pypi: `requests numpy pandas matplotlib scipy scikit-learn tensorflow torch torchvision torchaudio keras flask django
      fastapi uvicorn gunicorn starlette pydantic sqlalchemy alembic psycopg2 psycopg2-binary pymysql redis celery
      boto3 botocore awscli google-cloud-storage openai anthropic transformers datasets tokenizers huggingface-hub
      pillow opencv-python beautifulsoup4 lxml html5lib selenium playwright scrapy httpx aiohttp urllib3 certifi
      chardet charset-normalizer idna six setuptools wheel pip virtualenv pipenv poetry black flake8 pylint mypy isort
      ruff pytest pytest-cov tox coverage jupyter jupyterlab notebook ipython ipykernel seaborn plotly bokeh dash
      streamlit gradio tqdm click typer rich colorama pyyaml toml tomli python-dotenv jinja2 markupsafe werkzeug
      itsdangerous python-dateutil pytz tzdata arrow pendulum cryptography pyjwt bcrypt paramiko fabric pexpect
      psutil docker kubernetes openpyxl xlrd xlsxwriter pypdf pypdf2 reportlab python-docx markdown pygments nltk spacy
      gensim networkx sympy statsmodels xgboost lightgbm catboost joblib numba cython protobuf grpcio pyarrow polars
      dask sqlite-utils pymongo elasticsearch langchain llama-index tiktoken sentence-transformers accelerate
      pyinstaller pyserial pygame kivy pyqt5 pyside6 tkcalendar wxpython youtube-dl yt-dlp ffmpeg-python moviepy
      pydub librosa soundfile speechrecognition pyttsx3 gtts`,
    brew: `git wget curl node python python@3.12 python@3.11 go rust openjdk ffmpeg imagemagick gh jq yq tree htop
      tmux vim neovim zsh bash fish fzf ripgrep fd bat eza exa coreutils gnu-sed gawk cmake make gcc llvm pkg-config
      openssl readline sqlite postgresql postgresql@16 mysql redis mongodb-community docker docker-compose kubectl
      helm terraform awscli azure-cli google-cloud-sdk pyenv nvm rbenv yarn pnpm deno bun poetry pipx uv watchman
      git-lfs gnupg pinentry-mac yt-dlp youtube-dl pandoc ghostscript tesseract graphviz p7zip unzip xz zstd
      visual-studio-code google-chrome firefox iterm2 rectangle spotify slack zoom vlc obsidian notion discord
      docker-desktop raycast alfred whatsapp telegram`,
    winget: `git.git microsoft.visualstudiocode microsoft.powershell microsoft.windowsterminal microsoft.powertoys
      openjs.nodejs openjs.nodejs.lts python.python.3.12 python.python.3.11 python.python.3.13 gyan.ffmpeg
      google.chrome mozilla.firefox microsoft.edge 7zip.7zip videolan.vlc notepad++.notepad++ docker.dockerdesktop
      github.cli github.githubdesktop rustlang.rustup golang.go oracle.jdk.21 eclipseadoptium.temurin.21.jdk
      microsoft.dotnet.sdk.8 microsoft.dotnet.sdk.9 spotify.spotify discord.discord slacktechnologies.slack zoom.zoom
      obsidian.obsidian notion.notion valve.steam epicgames.epiclauncher imagemagick.imagemagick jqlang.jq
      burntsushi.ripgrep.msvc sharkdp.fd sharkdp.bat junegunn.fzf yt-dlp.yt-dlp audacity.audacity obsproject.obsstudio
      gimp.gimp inkscape.inkscape blender.blender kde.krita libreoffice.libreoffice thedocumentfoundation.libreoffice
      adobe.acrobat.reader.64-bit sumatrapdf.sumatrapdf whatsapp.whatsapp telegram.telegramdesktop
      winscp.winscp putty.putty wireguard.wireguard voidtools.everything microsoft.teams anaconda.miniconda3
      astral-sh.uv pnpm.pnpm yarn.yarn denoland.deno oven-sh.bun cmake.cmake kitware.cmake`,
    choco: `git nodejs nodejs-lts python python3 googlechrome firefox 7zip vlc notepadplusplus vscode ffmpeg jq ripgrep
      fzf curl wget docker-desktop golang rust openjdk temurin dotnet-sdk powershell-core microsoft-windows-terminal
      everything sumatrapdf gimp inkscape obs-studio audacity libreoffice-fresh putty winscp yt-dlp imagemagick cmake
      make mingw llvm`,
    scoop: `git nodejs nodejs-lts python ffmpeg 7zip curl wget jq ripgrep fd bat fzf gh vscode googlechrome firefox vlc
      go rust openjdk temurin21-jdk deno bun uv pnpm yarn cmake make gcc llvm neovim vim yt-dlp imagemagick`,
    crates: `serde serde_json tokio rand clap anyhow thiserror regex log env_logger tracing reqwest hyper axum actix-web
      chrono itertools once_cell lazy_static futures bytes uuid base64 sha2 rayon crossbeam syn quote proc-macro2
      ripgrep fd-find bat exa eza cargo-edit cargo-watch cargo-update wasm-pack trunk tauri-cli sqlx diesel_cli
      mdbook just starship zoxide hyperfine tokei bottom du-dust sd`,
    rubygems: `rails rake bundler rack rspec minitest puma sinatra nokogiri json pg mysql2 sqlite3 devise sidekiq
      activerecord activesupport rubocop pry byebug faraday httparty thor jekyll cocoapods fastlane colorize`,
    flathub: `org.gimp.gimp org.videolan.vlc org.mozilla.firefox com.spotify.client com.discordapp.discord
      org.libreoffice.libreoffice org.inkscape.inkscape org.blender.blender com.obsproject.studio org.audacityteam.audacity
      org.kde.krita com.visualstudio.code com.google.chrome com.brave.browser org.telegram.desktop com.slack.slack
      us.zoom.zoom com.valvesoftware.steam org.signal.signal md.obsidian.obsidian org.chromium.chromium
      org.onlyoffice.desktopeditors com.github.tchx84.flatseal org.gnome.boxes org.qbittorrent.qbittorrent
      io.mpv.mpv org.kde.kdenlive org.shotcut.shotcut net.lutris.lutris com.heroicgameslauncher.hgl
      org.thunderbird.thunderbird com.bitwarden.desktop org.keepassxc.keepassxc org.darktable.darktable`,
    snap: `vlc firefox chromium spotify discord code slack zoom-client telegram-desktop signal-desktop obsidian gimp
      inkscape blender libreoffice thunderbird postman node go rustup kubectl helm terraform docker lxd multipass
      notepad-plus-plus steam bitwarden keepassxc obs-studio audacity krita htop jq yq ffmpeg`,
  });

  // I gestori e il loro catalogo. `npx`, `pnpx`, `bunx`, `uvx`: scaricano e lanciano subito, come un'installazione.
  const CATALOGO = Object.freeze({
    npm: 'npm', npx: 'npm', yarn: 'npm', pnpm: 'npm', pnpx: 'npm', bun: 'npm', bunx: 'npm',
    pip: 'pypi', pip3: 'pypi', uv: 'pypi', uvx: 'pypi', pipx: 'pypi',
    brew: 'brew', winget: 'winget', choco: 'choco', scoop: 'scoop', cargo: 'crates', gem: 'rubygems', go: 'go',
    // I gestori di Python che prendono dallo stesso catalogo di pip; conda ha nomi quasi sempre uguali a quelli di pip.
    poetry: 'pypi', pipenv: 'pypi', pdm: 'pypi', conda: 'pypi', mamba: 'pypi', micromamba: 'pypi',
    flatpak: 'flathub', snap: 'snap',
  });
  // Sotto-comandi che installano (o scaricano e lanciano) per gestore; senza nomi, `install` installa il progetto.
  const INSTALLANO = Object.freeze({
    npm: ['install', 'i', 'in', 'ins', 'inst', 'insta', 'instal', 'isnt', 'isnta', 'isntal', 'isntall', 'add', 'ci',
      'clean-install', 'install-clean', 'install-test', 'it', 'install-ci-test', 'cit', 'update', 'up', 'upgrade',
      'udpate', 'exec', 'exe', 'x', 'rebuild', 'rb'],
    yarn: ['add', 'install', 'dlx', 'upgrade', 'up'],
    pnpm: ['add', 'install', 'i', 'dlx', 'update', 'up', 'upgrade'],
    bun: ['add', 'a', 'install', 'i', 'x', 'update'],
    pip: ['install', 'download', 'wheel'], pip3: ['install', 'download', 'wheel'],
    uv: ['add', 'sync', 'pip install', 'tool install', 'tool run'], pipx: ['install', 'run', 'inject'],
    brew: ['install', 'reinstall', 'upgrade', 'tap'], winget: ['install', 'add', 'upgrade', 'update'],
    choco: ['install', 'upgrade'], scoop: ['install', 'update', 'bucket add'], cargo: ['install', 'add'],
    gem: ['install', 'update'], go: ['install', 'get'],
    poetry: ['add', 'install', 'update', 'sync'], pipenv: ['install', 'sync', 'update'], pdm: ['add', 'install', 'sync', 'update'],
    conda: ['install', 'update', 'create'], mamba: ['install', 'update', 'create'], micromamba: ['install', 'update', 'create'],
    flatpak: ['install', 'update'], snap: ['install', 'refresh'],
  });
  // I canali di conda e i remoti di flatpak che sono il catalogo di sempre: un altro è un indirizzo come un registro.
  const CANALI_DI_SERIE = new Set(['defaults', 'conda-forge', 'bioconda', 'pytorch', 'nvidia', 'flathub', 'fedora']);
  // Le opzioni che dicono in quale cartella sta il progetto che si installa (`npm --prefix p install`, `yarn --cwd p`).
  const CARTELLA = new Set(['--prefix', '--cwd', '-C', '--dir', '--project', '--directory']);
  const eCartella = (prog, nome) => CARTELLA.has(nome) && !(nome === '-C' && CATALOGO[prog] === 'pypi' && prog !== 'uv' && prog !== 'poetry');
  // Quelle che il gestore riconosce anche prima del sotto-comando: con un'altra non si sa quale parola sia il sotto-comando.
  const CARTELLA_PRIMA = { yarn: ['--cwd'], pnpm: ['-C', '--dir', '--prefix'], bun: ['--cwd'], uv: ['--directory', '--project'], poetry: ['-C', '--directory', '--project'] };
  // La cartella in cui un gestore lavora, se il comando la dice con un'opzione, ovunque sia scritta; '' altrimenti.
  function cartellaDelGestore(parole) {
    const prog = String(parole[0] || '').toLowerCase().replace(/\.(?:exe|cmd|bat|ps1)$/, '');
    let cartella = '';
    if (!CATALOGO[prog]) return cartella;
    for (let i = 1; i < parole.length && parole[i] !== '--'; i++) {
      const [nome, ...v] = parole[i].split('=');
      if (eCartella(prog, nome)) cartella = v.length ? v.join('=') : String(parole[i + 1] || '');
    }
    return cartella;
  }
  // Opzioni che prendono un valore nella parola dopo: il valore non è un pacchetto.
  const CON_VALORE = new Set([
    '--prefix', '--tag', '--workspace', '-w', '--omit', '--include', '--cache', '--userconfig', '--globalconfig',
    '--target', '-t', '--root', '--python-version', '--platform', '--implementation', '--abi', '--upgrade-strategy',
    '-c', '--constraint', '--src', '--cache-dir', '--log', '--proxy', '--cert', '--client-cert', '--python', '-p',
    '--version', '--scope', '--location', '--architecture', '-a', '--override', '--log-level', '--with',
    '--source', '--manifest', '-m', '--filter', '--dir', '-C', '--cwd', '--modules-folder', '--jobs', '-j',
    '--features', '--profile', '--bin', '--branch', '--tag', '--rev', '--config', '--install-dir', '-i', '-n', '--name',
  ]);
  // `-s` è una sorgente per questi, «silenzioso» per gli altri: con un valore di troppo il pacchetto dopo spariva (#3782).
  const S_CON_VALORE = new Set(['winget', 'choco', 'gem']);
  // Yarn, pnpm e bun: quasi tutte le loro opzioni corte non prendono un valore.
  const JS_ALTRI = new Set(['yarn', 'pnpm', 'pnpx', 'bun', 'bunx']);
  // npm e pip come leggono loro le proprie opzioni (nopt con le sue definizioni, optparse): quale prende un valore
  // decide qual è il sotto-comando. Un'opzione che manca qui non si sa leggere e vale 3. `recenti` mancano anche a npm 6:
  // prima del sotto-comando valgono 3 con qualunque valore. `rischiose` scelgono un programma, una configurazione o un file
  // da scrivere anche in una lettura; `registro` scelgono da chi arrivano i pacchetti, `proxy` il computer da cui si passa:
  // tutti e due sono un altro computer contattato.
  const lista = (s) => new Set(s.split(/\s+/).filter(Boolean));
  const PROPRIE = {
    npm: {
      valore: lista(`-C --prefix -m --message --registry -reg --userconfig --globalconfig --cache --cache-max --cache-min --tag
        --loglevel --scope --otp --access --auth-type --audit-level --before --depth --fetch-retries --fetch-retry-factor
        --fetch-retry-maxtimeout --fetch-retry-mintimeout --cafile --ca --cert --key --proxy --https-proxy --noproxy --save-prefix
        --tag-version-prefix --searchlimit --searchopts --searchexclude --searchstaleness --maxsockets --umask --user-agent --cidr
        --logs-max --heading --local-address --preid --only --also --script-shell --node-options --shell --editor --viewer --git`),
      recenti: lista(`-w --workspace -L --location -c --call --omit --include --package --install-strategy --fetch-timeout
        --pack-destination --os --cpu --libc --lockfile-version --diff --replace-registry-host --sbom-format --sbom-type
        --expect-result-count --logs-dir`),
      senza: lista(`-g --global -D --save-dev -S --save -O --save-optional -P --save-prod -E --save-exact -B --save-bundle --save-peer
        -y --yes -n -f --force -a --all -l --long -p --parseable --json -s --silent -q --quiet -d -dd -ddd --verbose -h --help -H -?
        --usage -v --version --versions --audit --fund --progress --timing --unicode --dry-run --offline --prefer-offline
        --prefer-online --prefer-dedupe --legacy-peer-deps --strict-peer-deps --strict-ssl --package-lock --package-lock-only
        --shrinkwrap --engine-strict --production --optional --dev --link --bin-links --ignore-scripts --foreground-scripts
        --if-present --install-links --global-style --legacy-bundling --rebuild-bundle -ws --workspaces -iwr
        --include-workspace-root --workspaces-update --update-notifier --description --desc --local`),
      // Solo le opzioni sì/no: `--no-browser`, `--no-diff` e simili prendono lo stesso la parola dopo.
      nega: (n) => n.startsWith('--no-') && (PROPRIE.npm.senza.has(`--${n.slice(5)}`) || /^--no-(?:color|proxy|git-tag-version|commit-hooks)$/.test(n)),
      rischiose: ['script-shell', 'node-options', 'shell', 'editor', 'viewer', 'browser', 'git', 'logs-dir', 'userconfig', 'globalconfig'],
      registro: lista('--registry -reg'),
      proxy: lista('--proxy --https-proxy'),
      // Vogliono una cartella, un file o un indirizzo, e ogni npm le conosce: la parola dopo è sempre loro.
      sempre: lista(`-C --prefix --userconfig --globalconfig --cache --cafile --ca --cert --key --proxy --https-proxy --registry -reg
        --shell --editor --viewer --git`),
      // I comandi che fanno qualcosa, e i loro altri nomi. Un npm che non conosce un'opzione ne prende il valore come
      // comando, e quali conosca dipende dalla versione: di `--before run list` si paga il più caro dei due modi di leggerlo.
      agiscono: lista(`access add adduser author build bugs cache ci cit cleaninstall completion config create ddp dedupe deprecate
        disttags docs edit exec explore finddupes fund get home hook init innit install installcitest installtest isntall issues link
        ln login logout org ogr owner pack pkg profile prune publish rb rebuild remove repo restart rm rum runscript set shrinkwrap
        sit star stars start stop team test tst token udpate unbuild uninstall unlink unpublish unstar update upgrade urn verison
        version audit xmas substack visnup ic installclean isntallclean`),
    },
    pip: {
      valore: lista(`--log --log-file --local-log --python --proxy --retries --timeout --default-timeout --exists-action --trusted-host
        --cert --client-cert --cache-dir --keyring-provider --use-feature --use-deprecated -r --requirement -c --constraint
        -e --editable -t --target --platform --python-version --implementation --abi --root --prefix --src --upgrade-strategy
        -C --config-settings --config-setting --global-option --install-option --build-option --no-binary --only-binary
        --progress-bar --root-user-action --report --group -i --index-url --pypi-url --extra-index-url -f --find-links
        -d --dest --destination-dir -w --wheel-dir --path --format --exclude`),
      senza: lista(`-h --help --debug --isolated --require-virtualenv --verbose -V --version --quiet --no-input --no-cache-dir
        --disable-pip-version-check --no-color --no-python-version-warning --no-deps --pre --dry-run --user -U --upgrade
        --force-reinstall -I --ignore-installed --ignore-requires-python --no-build-isolation --use-pep517 --no-use-pep517
        --check-build-dependencies --break-system-packages --compile --no-compile --no-warn-script-location --no-warn-conflicts
        --prefer-binary --require-hashes --no-clean --no-index -y --yes -o --outdated -u --uptodate -l --local
        --not-required --include-editable --exclude-editable --files --all`),
      recenti: new Set(),
      nega: (n) => /^-(?:v+|q+)$/.test(n),
      rischiose: ['log-file', 'local-log', 'python'],
      registro: lista('-i --index-url --pypi-url --extra-index-url -f --find-links'),
      proxy: lista('--proxy'),
    },
  };
  const proprieDi = (prog) => (prog === 'npm' || prog === 'npx' ? PROPRIE.npm : /^pip3?$/.test(prog) ? PROPRIE.pip : null);
  // Il valore staccato di quest'opzione, per un'altra versione del gestore, può essere una parola a sé: pip invece rifiuta il
  // comando intero se non conosce un'opzione.
  const puoEssereUnaParola = (sue, nome) => !!sue.sempre && !sue.sempre.has(nome);
  // Un indirizzo di questo computer non contatta nessuno. urlNav.js si carica dopo: senza, ogni indirizzo è di un altro.
  const altrove = (indirizzo) => !(global.SN_URL_NAV && global.SN_URL_NAV.restaSulComputer(indirizzo));
  // npm accetta i nomi dei comandi accorciati, e `runScript` per `run-script`.
  function fa(sue, parola) {
    const n = String(parola).replace(/-/g, '').toLowerCase();
    return n.length < 2 ? /^[cirtx]$/.test(n) : [...sue.agiscono].some((c) => c.startsWith(n));
  }
  // Le parole di npm e pip dopo il programma: { posizionali, indice (del sotto-comando), ignota (un'opzione non letta
  // prima di lui), ignotaDopo, rischiosa, contatta (un'opzione o un argomento nomina un altro computer) }. `incerte`: per ogni
  // parola, se la shell può dividerla o toglierla (`incerteDi`); fino al sotto-comando ne basta una e non si sa quale sia.
  function leggiGestore(prog, parole, incerte = []) {
    const sue = proprieDi(prog);
    const out = { posizionali: [], indice: -1, ignota: false, ignotaDopo: false, rischiosa: false, contatta: false };
    let fine = false;
    for (let i = 0; i < parole.length; i++) {
      const t = parole[i];
      if (!fine && t === '--') { fine = true; continue; }
      if (fine || !t.startsWith('-') || t === '-') {
        if (out.indice < 0) out.indice = i;
        else if (eIndirizzo(CATALOGO[prog], t) && altrove(t)) out.contatta = true;
        out.posizionali.push(t);
        continue;
      }
      const nome = t.split('=')[0];
      if (sue.rischiose.some((n) => P.opzioneLunga(nome, n, 3) != null) && !sue.senza.has(nome) && nome !== '--loglevel') out.rischiosa = true;
      const attaccato = t.includes('=');
      const v = attaccato ? t.slice(nome.length + 1) : String(parole[i + 1] || '');
      if ((sue.registro.has(nome) || sue.proxy.has(nome)) && altrove(v)) out.contatta = true;
      const recente = sue.recenti.has(nome);
      const conValore = recente || sue.valore.has(nome);
      // npm rilegge come opzione un valore che comincia col trattino, e come parola a sé quello dato a un sì/no (`--json=x`).
      const capita = conValore ? !v.startsWith('-') : (sue.senza.has(nome) || sue.nega(nome)) && /^(?:true|false)$/.test(v) === attaccato;
      const sub = String(out.posizionali[0] || '').toLowerCase();
      const altraParola = conValore && !attaccato && puoEssereUnaParola(sue, nome);
      if (!capita || (altraParola && (sub ? sub === 'config' : recente || fa(sue, v)))) out[sub ? 'ignotaDopo' : 'ignota'] = true;
      // Dopo il sotto-comando, per un npm che non la conosce il valore è un altro argomento. `list -w cartella/pacchetto`
      // è la forma di sempre: `utente/progetto` conta solo dove npm lo andrebbe a cercare.
      if (altraParola && sub && eIndirizzo(CATALOGO[prog], v) && altrove(v) && (INDIRIZZO.test(v) || /^(?:view|show)$/.test(sub))) out.contatta = true;
      if (conValore && !attaccato && capita) i += 1;
    }
    if (incerte.slice(0, out.indice < 0 ? undefined : out.indice + 1).some(Boolean)) out.ignota = true;
    return out;
  }
  function prendeValore(prog, nome) {
    const sue = proprieDi(prog);
    if (sue) return sue.valore.has(nome) || sue.recenti.has(nome) || (prog === 'npx' && nome === '-p');
    if (nome === '-s') return S_CON_VALORE.has(prog);
    if (JS_ALTRI.has(prog) && /^-[a-zA-Z]$/.test(nome)) return nome === '-C' || (nome === '-p' && prog !== 'pnpm') || nome === '-F';
    return CON_VALORE.has(nome) || PACCHETTO_DEL_LANCIO.has(nome);
  }
  // I sotto-comandi che scaricano e lanciano subito, e le opzioni che nominano il pacchetto da cui viene il comando.
  const LANCIA = Object.freeze({ npm: ['exec', 'exe', 'x'], yarn: ['dlx'], pnpm: ['dlx'], bun: ['x'], pipx: ['run'], uv: ['tool run'] });
  const PACCHETTO_DEL_LANCIO = new Set(['--package', '--from', '--with', '--spec', '--with-editable']);
  // Lanciano un comando del progetto o già installato, senza scaricare: contano le loro parole come da sole.
  const LANCIA_DA_QUI = Object.freeze({ yarn: ['exec', 'node'], pnpm: ['exec'], bun: ['run'], deno: ['run'], go: ['run'], uv: ['run'], poetry: ['run'], pipenv: ['run'], pdm: ['run'], pipx: ['runpip'] });
  function lanciaDaQui(parole) {
    const prog = String(parole[0] || '').toLowerCase().replace(/\.(?:exe|cmd|bat|ps1)$/, '');
    const sub = LANCIA_DA_QUI[prog];
    if (!sub) return null;
    let i = 1;
    while (i < parole.length && parole[i].startsWith('-')) i += !parole[i].includes('=') && prendeValore(prog, parole[i]) ? 2 : 1;
    return sub.includes(String(parole[i] || '').toLowerCase()) ? { argomenti: parole.slice(i + 1), comandi: [] } : null;
  }
  // Le sole opzioni che lasciano un pacchetto noto al costo 2: le altre (`--script-shell`, `--userconfig`…) possono
  // scegliere cosa parte durante l'installazione, e il pacchetto resta al 3.
  const SICURE = new Set(['-D', '--save-dev', '-S', '--save', '-E', '--save-exact', '-g', '--global', '-O',
    '--save-optional', '--save-peer', '--no-save', '-P', '--save-prod', '--legacy-peer-deps', '-y', '--yes', '-U',
    '--upgrade', '--user', '-q', '--quiet', '--cask', '--formula', '-e', '--exact', '--silent', '-h',
    '--accept-package-agreements', '--accept-source-agreements', '--no-fund', '--no-audit', '--ignore-scripts',
    '--frozen-lockfile', '--dev', '--pre', '--no-cache-dir', '--locked', '--no-progress', '--prefer-offline',
    '--exact-version', '--disable-interactivity', '--force-reinstall', '--no-deps', '--tag', '--workspace', '-w',
    '--omit', '--include', '--version', '--scope', '--location', '--architecture', '-a', '--python-version',
    '--platform', '--features', '--classic', '--noninteractive', '--assumeyes', '--system', '--name', '--prefix',
    '-n']);
  // Opzioni che cambiano il registro o l'indice: da lì in poi l'autore è chi tiene quell'indirizzo.
  const REGISTRO = new Set(['--registry', '--index-url', '-i', '--extra-index-url', '--find-links', '-f', '--index',
    '--default-index', '--source', '--git', '--clear-sources']);
  // Opzioni che installano il progetto della cartella (le sue dipendenze, i suoi script).
  const PROGETTO = new Set(['-r', '--requirement', '-e', '--editable', '--path', '--manifest', '-m']);
  const SOLO_PIP = new Set(['-r', '--requirement', '-e', '--editable']);
  function eRegistro(prog, nome) {
    const sue = proprieDi(prog);
    if (sue) return sue.registro.has(nome);
    if (nome === '-s') return S_CON_VALORE.has(prog);
    return REGISTRO.has(nome) && !(JS_ALTRI.has(prog) && /^-[if]$/.test(nome));
  }

  function normalizzaNome(catalogo, nome) {
    const n = String(nome || '').trim().toLowerCase();
    // pip confronta i nomi con trattini, trattini bassi e punti come uguali (PEP 503).
    return catalogo === 'pypi' ? n.replace(/[-_.]+/g, '-') : n;
  }
  let noti = null;
  function costruisci(remoto) {
    const out = {};
    for (const [cat, testo] of Object.entries(DI_SERIE)) out[cat] = new Set(testo.split(/\s+/).filter(Boolean).map((n) => normalizzaNome(cat, n)));
    if (remoto && typeof remoto === 'object') {
      for (const [cat, elenco] of Object.entries(remoto)) {
        if (!Array.isArray(elenco) || !/^[a-z]+$/.test(cat)) continue;
        const tenuti = elenco.filter((n) => typeof n === 'string' && n.trim() && n.length <= 214).map((n) => normalizzaNome(cat, n));
        if (tenuti.length) out[cat] = new Set(tenuti);
      }
    }
    return out;
  }
  function elenchi() { if (!noti) noti = costruisci(null); return noti; }
  // La configurazione remota sostituisce un catalogo per intero; null torna all'elenco di serie.
  function usaPacchettiNoti(remoto) { noti = costruisci(remoto); }

  // Il classificatore è quello dei domini sosia (#890, #891): scheletro, coppie, distanza e soglie stanno lì, una volta.
  let sosia;
  function classificatore() {
    if (sosia === undefined) {
      try { sosia = typeof require === 'function' ? require('../main/services/safebrowse/confusables.js') : null; } catch (_) { sosia = null; }
    }
    return sosia;
  }
  // Il pacchetto famoso a cui un nome sconosciuto somiglia, '' se nessuno (o senza il classificatore).
  function somigliaA(catalogo, nome) {
    const set = elenchi()[catalogo];
    const S = classificatore();
    const n = normalizzaNome(catalogo, nome);
    if (!S || !set || set.has(n)) return '';
    const sn = S.skeletonCoppie(n);
    for (const k of set) {
      const tetto = S.typoThreshold(k.length);
      if (!tetto || Math.abs(k.length - n.length) > tetto) continue;
      if (S.skeletonCoppie(k) === sn || S.osaDistance(n, k) <= tetto) return k;
    }
    return '';
  }
  function noto(catalogo, nome) {
    const set = elenchi()[catalogo];
    return !!set && set.has(normalizzaNome(catalogo, nome));
  }

  // L'autore di un indirizzo: chi lo tiene. Su un servizio di codice anche il proprietario (github.com/nome); su una
  // piattaforma che serve i file di chiunque, il proprietario che dice l'elenco unico (piattaformeCondivise.js).
  const SERVIZI_DI_CODICE = /^(?:www\.)?(?:github\.com|gitlab\.com|bitbucket\.org|codeberg\.org|gist\.github\.com|sourceforge\.net)$/;
  const GITHUB_PER_PROPRIETARIO = /^codeload\.github\.com$/;
  const piattaforme = () => global.SN_PIATTAFORME_CONDIVISE
    || (typeof require === 'function' ? (() => { try { return require('./piattaformeCondivise.js'); } catch (_) { return null; } })() : null);
  function autoreDi(indirizzo) {
    // Col nome del pacchetto davanti (`nome@https://…`, `nome@github:…`) l'autore è quello dell'indirizzo.
    let s = String(indirizzo || '').trim().replace(/^@?[\w./-]+@(?=[a-z][a-z0-9+.-]*:\/\/|(?:github|gitlab|bitbucket|gist):)/i, '').replace(/^git\+/, '');
    const scorciatoia = /^(github|gitlab|bitbucket|gist):([^/\s]+)/i.exec(s);
    if (scorciatoia) return `${scorciatoia[1].toLowerCase() === 'gist' ? 'gist.github' : scorciatoia[1].toLowerCase()}.${scorciatoia[1].toLowerCase() === 'bitbucket' ? 'org' : 'com'}/${scorciatoia[2].toLowerCase()}`;
    // `git@github.com:nome/progetto.git`
    const ssh = /^[\w.-]+@([\w.-]+):\/?([^/\s]+)/.exec(s);
    if (ssh) s = `ssh://${ssh[1]}/${ssh[2]}`;
    // I gestori accettano anche una barra o nessuna (`http:sito/x`).
    s = s.replace(/^(https?|ftp|git|ssh):[\\/]*/i, '$1://');
    const m = /^[a-z][a-z0-9+.-]*:\/\/(?:[^@/\s]*@)?(\[[^\]/\s]*\]|[^/:?#\s]+)(?::\d+)?(\/[^?#\s]*)?/i.exec(s);
    if (!m) return '';
    const host = m[1].toLowerCase();
    const percorso = m[2] || '/';
    const primo = (percorso.split('/').filter(Boolean)[0] || '').toLowerCase().replace(/\.git$/, '');
    if (SERVIZI_DI_CODICE.test(host)) return primo ? `${host.replace(/^www\./, '')}/${primo}` : host;
    // Gli archivi di GitHub portano il proprietario in testa al percorso: è lo stesso autore del suo repo.
    if (GITHUB_PER_PROPRIETARIO.test(host)) return primo ? `github.com/${primo}` : host;
    const PC = piattaforme();
    const v = PC && PC.voce(host, percorso);
    if (v) {
      const proprio = PC.hostedOwner(host, percorso);
      // Un server di file di tutti senza un proprietario nel percorso: ogni file è un autore a sé, mai il server intero.
      if (!proprio && v.intero) return `${host}${percorso.replace(/\/+$/, '')}`.toLowerCase();
      return `${host}${(proprio || (primo ? `/${primo}` : '')).toLowerCase()}`;
    }
    return host;
  }
  const INDIRIZZO = /^(?:@?[\w./-]+@)?(?:[a-z][a-z0-9+.-]*:\/\/|git\+|(?:https?|ftp|git|ssh|github|gitlab|bitbucket|gist):)|^[\w.-]+@[\w.-]+:/i;
  const LOCALE = /^(?:\.{1,2}(?:[\\/]|$)|[\\/]|~|[A-Za-z]:[\\/]|file:)|\.(?:tgz|tar\.gz|tar|zip|whl)$/i;
  // `nome@file:cartella` somiglia a `utente@computer:percorso`: come indirizzo l'autore era «file» per ogni cartella.
  const DA_CARTELLA = /^(?:@?[\w./-]+@)?file:/i;
  // Per npm `utente/progetto` è un progetto di GitHub.
  const eDiGithub = (catalogo, p) => catalogo === 'npm' && !LOCALE.test(p) && /^[\w.-]+\/[\w.-]+(?:#.*)?$/.test(p);
  const eIndirizzo = (catalogo, p) => !DA_CARTELLA.test(p) && (INDIRIZZO.test(p) || eDiGithub(catalogo, p));

  // Toglie la versione: `express@4`, `@scope/nome@1`, `requests==2.0`, `requests[socks]>=2`, `nome@npm:altro`.
  function nomeDi(catalogo, spec) {
    let s = String(spec);
    if (catalogo === 'npm') {
      const alias = /@npm:(.+)$/.exec(s);
      if (alias) s = alias[1];
      const at = s.indexOf('@', s.startsWith('@') ? 1 : 0);
      return at > 0 ? s.slice(0, at) : s;
    }
    if (catalogo === 'pypi') return s.split(/[<>=!~;[\s@]/)[0];
    if (catalogo === 'crates' || catalogo === 'rubygems') return s.split(/[@:]/)[0];
    return s;
  }

  // Il valore di un'opzione che per qualche versione del gestore è un pacchetto in più da installare: quello di un'opzione
  // recente (`--omit x` per npm 6) e quello attaccato a un sì/no (`--save=x`).
  const VALORE_DI_SEMPRE = /^(?:dev|optional|peer|prod|global|user|project|true|false)$/;
  function eAncheUnPacchetto(prog, nome, valore, conValore, attaccato, sicura) {
    const sue = proprieDi(prog);
    const spazio = !!sue && /^(?:-w|--workspace)$/.test(nome);
    const dubbio = attaccato ? !conValore && (sicura || nome.startsWith('--no-') || !!sue && sue.senza.has(nome))
      : sue ? sue.recenti.has(nome) || (conValore && puoEssereUnaParola(sue, nome) && eIndirizzo('npm', valore)) : JS_ALTRI.has(prog) && conValore;
    if (!dubbio || VALORE_DI_SEMPRE.test(valore)) return false;
    // Un nome conta solo dove l'opzione avrebbe lasciato lo sconto; un indirizzo sempre, perché dice di chi è il codice.
    return eIndirizzo('npm', valore) ? !spazio || INDIRIZZO.test(valore) : sicura && !spazio;
  }

  // Cosa installa un comando: null se non installa niente; altrimenti
  // { catalogo, nomi, indirizzi: [autore], registro: autore|'', progetto, locali }. `incerte` come in `leggiGestore`.
  function installazione(parole, incerte = []) {
    const t = parole.map((x) => String(x));
    let prog = String(t[0] || '').toLowerCase().replace(/\.(?:exe|cmd|bat|ps1)$/, '');
    let resto = t.slice(1);
    let divise = incerte.slice(1);
    // `python -m pip install …`, `py -m pip …`
    if (/^(?:python[\d.]*|py)$/.test(prog) && resto[0] === '-m' && /^pip3?$/.test(resto[1] || '')) { prog = 'pip'; resto = resto.slice(2); divise = divise.slice(2); }
    const catalogo = CATALOGO[prog];
    if (!catalogo) return null;
    const lanciaSubito = prog === 'npx' || prog === 'pnpx' || prog === 'bunx' || prog === 'uvx';
    let i = 0;
    let prima = false;
    let cartella = '';
    let registro = '';
    let lancio = lanciaSubito;
    const sicura = (nome) => SICURE.has(nome) || (nome === '-s' && !S_CON_VALORE.has(prog));
    const sue = proprieDi(prog);
    // Il valore dopo un'opzione; uno che comincia col trattino resta lì, e si legge come opzione. Certe opzioni di npm e pip
    // lo prendono lo stesso: da lì in poi un indirizzo può essere un pacchetto anche dove sembra un valore. `diviso`: la
    // shell può farne più parole, e la seconda essere un pacchetto.
    let sfasato = false;
    let diviso = false;
    const prossimo = () => {
      if (divise[i + 1]) diviso = true;
      if (!String(resto[i + 1] || '').startsWith('-')) return String(resto[++i] || '');
      sfasato = true;
      return '';
    };
    if (!lanciaSubito) {
      // Le opzioni prima del sotto-comando (`npm --prefix x install`, `brew --cask install`) si saltano. Se non si è certi
      // che prendano (o non prendano) la parola dopo, il sotto-comando può essere un altro: niente sconto.
      prima = !!sue && leggiGestore(prog, resto, divise).ignota;
      for (; i < resto.length && resto[i].startsWith('-'); i++) {
        const [nome, ...v] = resto[i].split('=');
        const diCartella = eCartella(prog, nome);
        const diRegistro = eRegistro(prog, nome);
        const conValore = diCartella || diRegistro || prendeValore(prog, nome);
        const valore = v.length ? v.join('=') : conValore ? prossimo() : '';
        if (diCartella) cartella = valore;
        else if (diRegistro) registro = valore;
        else if (!sicura(nome)) prima = true;
        if (conValore ? !valore || valore.startsWith('-') : v.length) prima = true;
        if (!sue && conValore && !diRegistro && !(CARTELLA_PRIMA[prog] || []).includes(nome)) prima = true;
      }
      // Col sotto-comando incerto vale il primo che installa, ovunque sia scritto: così un indirizzo dopo dice di chi è.
      if (prima && sue) {
        const parti = resto.flatMap((p) => (/^-[^=]*=/.test(p) ? [p, p.slice(p.indexOf('=') + 1)] : [p]));
        const k = parti.findIndex((p) => INSTALLANO[prog].includes(p.toLowerCase()));
        if (k >= 0) { resto = parti; i = k; divise = []; }
      }
      // `yarn` da solo installa il progetto; `yarn global add x` aggiunge in globale, come `yarn add x`.
      if (prog === 'yarn' && String(resto[i] || '').toLowerCase() === 'global') i += 1;
      const sub = String(resto[i] || '').toLowerCase();
      const due = `${sub} ${String(resto[i + 1] || '').toLowerCase()}`;
      const elenco = INSTALLANO[prog] || [];
      if (elenco.includes(due)) i += 2;
      else if (elenco.includes(sub)) i += 1;
      else if (!(prog === 'yarn' && !sub)) return null;
      lancio = (LANCIA[prog] || []).some((l) => l === sub || l === due);
    }
    // `lancio`: scarica e lancia subito. `argomenti` sono le parole del comando lanciato, lui compreso; `comandi` i testi
    // che una shell esegue (`npx -c "…"`).
    const out = { catalogo, nomi: [], indirizzi: [], registro: registro && (autoreDi(registro) || registro), progetto: false, locali: [], lancio, argomenti: [], comandi: [], opzioniIgnote: prima, cartella };
    const aggiungi = (p) => {
      if (eIndirizzo(catalogo, p)) out.indirizzi.push(eDiGithub(catalogo, p) ? `github.com/${p.split('/')[0].toLowerCase()}` : autoreDi(p));
      else if (DA_CARTELLA.test(p) || LOCALE.test(p)) { out.progetto = true; out.locali.push(p); }
      else out.nomi.push(nomeDi(catalogo, p));
    };
    let daOpzione = false;
    const subVisto = String(resto[i - 1] || '').toLowerCase();
    const condaLike = /^(?:conda|mamba|micromamba)$/.test(prog);
    let remotoVisto = false;
    let fine = !!sue && resto.slice(0, i).includes('--');
    for (; i < resto.length; i++) {
      const p = resto[i];
      if (!fine && p === '--') { fine = true; continue; }
      if (!fine && p.startsWith('-') && p.length > 1) {
        const [nome, ...v] = p.split('=');
        if (lancio && (PACCHETTO_DEL_LANCIO.has(nome) || (nome === '-p' && (catalogo === 'npm')))) {
          daOpzione = daOpzione || nome !== '--with' && nome !== '--with-editable';
          for (const q of (v.length ? v.join('=') : prossimo()).split(',')) if (q) aggiungi(q);
          continue;
        }
        if (lancio && catalogo === 'npm' && (nome === '-c' || nome === '--call' || nome === '--shell-mode')) {
          if (nome !== '--shell-mode') out.comandi.push(v.length ? v.join('=') : prossimo());
          daOpzione = true;
          continue;
        }
        if (eCartella(prog, nome)) { out.cartella = v.length ? v.join('=') : prossimo(); continue; }
        // Il canale di conda: uno di quelli di sempre resta il catalogo, un altro (o un indirizzo) è chi lo tiene.
        if (condaLike && (nome === '-c' || nome === '--channel')) {
          const ch = v.length ? v.join('=') : String(resto[++i] || '');
          if (INDIRIZZO.test(ch)) out.registro = autoreDi(ch) || ch;
          else if (!CANALI_DI_SERIE.has(ch.toLowerCase())) out.registro = `anaconda.org/${ch.toLowerCase()}`;
          continue;
        }
        // `-e` è il progetto modificabile solo per pip e uv: per winget, brew e gli altri è «nome esatto».
        const delProgetto = PROGETTO.has(nome) && (catalogo === 'pypi' || !SOLO_PIP.has(nome));
        const cambiaRegistro = eRegistro(prog, nome);
        const conValore = prendeValore(prog, nome) || cambiaRegistro || delProgetto;
        const valore = v.length ? v.join('=') : conValore ? prossimo() : null;
        if (valore && catalogo === 'npm' && !cambiaRegistro && eAncheUnPacchetto(prog, nome, valore, conValore, v.length > 0, sicura(nome))) aggiungi(valore);
        if (!sicura(nome) && !cambiaRegistro && !delProgetto && !(prog === 'winget' && /^(?:--id|--name|-q|--query)$/.test(nome))) out.opzioniIgnote = true;
        if (cambiaRegistro && valore != null && !(prog === 'winget' && /^(?:winget|msstore)$/i.test(valore))) {
          out.registro = autoreDi(valore) || String(valore);
        }
        if (delProgetto) {
          if (valore != null && INDIRIZZO.test(valore)) out.indirizzi.push(autoreDi(valore));
          else { out.progetto = true; if (valore) out.locali.push(valore); }
        }
        if (prog === 'winget' && (nome === '--id' || nome === '--name' || nome === '-q' || nome === '--query') && valore) out.nomi.push(valore);
        continue;
      }
      // `flatpak install flathub org.gimp.GIMP`: la prima parola senza punti è il remoto da cui si prende.
      if (prog === 'flatpak' && !remotoVisto && !INDIRIZZO.test(p) && !p.includes('.')) {
        remotoVisto = true;
        if (!CANALI_DI_SERIE.has(p.toLowerCase())) out.registro = `flatpak:${p.toLowerCase()}`;
        continue;
      }
      // `npx pacchetto argomenti…`: da lui in poi è il comando lanciato; se il pacchetto l'ha già detto un'opzione, solo quello.
      if (lancio) {
        if (!daOpzione) aggiungi(p);
        out.argomenti = resto.slice(i);
        break;
      }
      if (INDIRIZZO.test(p) || LOCALE.test(p) || p === '.') aggiungi(p);
      else if (catalogo === 'npm') aggiungi(p);
      else if (catalogo === 'brew' && /^[\w-]+\/[\w-]+\/[\w@.+-]+$/.test(p) && !/^homebrew\//i.test(p)) out.indirizzi.push(`github.com/${p.split('/')[0].toLowerCase()}`);
      else if (catalogo === 'brew' && subVisto === 'tap' && /^[\w-]+\/[\w-]+$/.test(p)) { if (!/^homebrew\//i.test(p)) out.indirizzi.push(`github.com/${p.split('/')[0].toLowerCase()}`); }
      else if (catalogo === 'go') out.indirizzi.push(autoreDi(`https://${p.split('@')[0]}`) || p);
      else out.nomi.push(nomeDi(catalogo, p));
    }
    if (sfasato) for (const p of resto.slice(0, i + 1).flatMap((x) => [x, ...(/^-[^=]*=(.+)$/.exec(x) || []).slice(1)])) if (eIndirizzo(catalogo, p)) aggiungi(p);
    if (diviso) out.opzioniIgnote = true;
    // Senza nomi né indirizzi `install` mette le dipendenze del progetto (npm install, pip install -r, uv sync).
    if (!out.nomi.length && !out.indirizzi.length && !out.registro && !lancio) out.progetto = true;
    return out;
  }

  Object.assign(P, { installazione, leggiGestore, lanciaDaQui, cartellaDelGestore, somigliaA, noto, autoreDi, usaPacchettiNoti, CATALOGO_DEI_GESTORI: CATALOGO });
})(typeof globalThis !== 'undefined' ? globalThis : self);
