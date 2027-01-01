// Classificatore del bersaglio per l'uso delle altre applicazioni: (bersaglio, gesto) → 1 | 2 | 3 | 'floor', mai chiesto al modello.
// Gemello di cmdClassify.js: elenchi come DATI qui sotto, nessuna condizione sparsa (#780);
// le regole le tengono le prove in tests/unit/targetClassify.test.mjs.

(function (global) {
  'use strict';

  const LIVELLI = Object.freeze([1, 2, 3, 'floor']);

  // Gesti che non cambiano stato: livello 1 salvo pavimento o bersaglio visto a pixel. Un gesto ignoto cambia stato.
  const GESTI_INERTI = ['scroll', 'move', 'hover', 'focus', 'read'];

  // § 4.3, in italiano e in inglese: forme intere, confrontate a parola intera senza maiuscole né accenti.
  const VERBI = {
    distruttivi: [
      'elimina', 'eliminare', 'eliminato', 'eliminata', 'eliminati', 'eliminate', 'eliminando', 'eliminazione', 'elimino',
      'eliminerà', 'eliminerai', 'eliminarlo', 'eliminarla', 'eliminarli', 'eliminarle', 'eliminalo', 'eliminala', 'eliminali',
      'cancella', 'cancellare', 'cancellato', 'cancellata', 'cancellati', 'cancellate', 'cancellando', 'cancellazione',
      'cancellerà', 'cancellarlo', 'cancellarla', 'cancellarli', 'cancellarle',
      'rimuovi', 'rimuovere', 'rimosso', 'rimossa', 'rimossi', 'rimosse', 'rimozione', 'rimuovendo', 'rimuoverà',
      'rimuoverlo', 'rimuoverla', 'rimuoverli', 'rimuoverle',
      'svuota', 'svuotare', 'svuotato', 'svuotata', 'svuotamento',
      'formatta', 'formattare', 'formattato', 'formattata', 'formattazione',
      // «Ripristina» da solo rimette a posto un file dal cestino: conta solo il ripristino alle impostazioni di fabbrica.
      'impostazioni di fabbrica', 'reimposta', 'reimpostare', 'reimpostazione', 'reimposta questo pc',
      'disinstalla', 'disinstallare', 'disinstallato', 'disinstallata', 'disinstallazione',
      'revoca', 'revocare', 'revocato', 'revocata', 'revocati',
      'delete', 'deleted', 'deleting', 'deletion', 'remove', 'removed', 'removing', 'removal',
      'erase', 'erased', 'erasing', 'empty', 'format', 'formatting', 'reset', 'factory reset', 'factory settings',
      'uninstall', 'uninstalled', 'uninstalling', 'revoke', 'revoked', 'revoking',
    ],
    uscita: [
      'invia', 'inviare', 'inviato', 'inviata', 'inviati', 'inviate', 'inviando', 'invio', 'inviarlo', 'inviarla', 'inviali',
      'spedisci', 'spedire', 'spedito', 'spedita', 'spediti',
      'pubblica', 'pubblicare', 'pubblicato', 'pubblicata', 'pubblicazione',
      'condividi', 'condividere', 'condiviso', 'condivisa', 'condivisione', 'condividendo',
      'invita', 'invitare', 'invitato', 'invitata', 'invitati', 'invito',
      'rispondi a tutti', 'rispondere a tutti',
      'send', 'sent', 'sending', 'publish', 'published', 'publishing', 'post', 'share', 'sharing',
      'invite', 'invited', 'inviting', 'reply all', 'reply to all',
    ],
    denaro: [
      'paga', 'pagare', 'pagamento', 'paga ora', 'procedi al pagamento',
      'acquista', 'acquistare', 'acquisto', 'acquista ora', 'compra', 'comprare', 'compra ora',
      'ordina', 'abbonati', 'abbonarsi', 'abbonamento', 'rinnova', 'rinnovare', 'rinnovo',
      'pay', 'pay now', 'payment', 'buy', 'buy now', 'purchase', 'purchasing', 'checkout', 'check out', 'order now',
      'subscribe', 'subscribing', 'subscription', 'renew', 'renewal',
    ],
  };
  // Un ordine portato a termine è denaro in qualunque giro di frase («Procedi con l'ordine», «place this order»): regola
  // sola, un nome vicino a un verbo che conclude, invece di un elenco di frasi intere che lascia fuori la prossima.
  const ORDINE = {
    nomi: ['ordine', 'ordini', 'order', 'orders'],
    verbi: [
      'completa', 'completare', 'completi', 'concludi', 'concludere', 'concluda', 'effettua', 'effettuare', 'effettui',
      'procedi', 'procedere', 'proceda', 'prosegui', 'proseguire', 'conferma', 'confermare', 'confermi', 'invia', 'inviare',
      'invii', 'inoltra', 'inoltrare', 'finalizza', 'finalizzare',
      'place', 'placing', 'submit', 'submitting', 'complete', 'completing', 'confirm', 'confirming', 'finalize', 'finalise',
      'finalizing', 'proceed', 'proceeding', 'send',
    ],
  };
  // Parole ammesse fra i due, nei due versi: «Vuoi confermare e inviare definitivamente il tuo ordine?» sta dentro, un
  // «ordine spedito» e un «vuoi confermare la ricezione?» tre frasi più in là no.
  const DISTANZA_ORDINE = 4;
  // Nel testo di un dialogo queste sono aggettivi o nomi comuni («il campo è vuoto», «formato non valido», «ordina per»):
  // pesano solo come etichetta del controllo.
  const SOLO_ETICHETTA = ['empty', 'format', 'post', 'ordina'];
  // Tolte prima del confronto: «Ordina per data» ordina una lista, non compra.
  const FRASI_INNOCUE = ['ordina per', 'ordinato per', 'ordinata per', 'sort by'];

  // Un «Annulla» dentro un dialogo che elimina non elimina: non prende il livello dal dialogo.
  const RINUNCE = ['annulla', 'cancel', 'no', 'no grazie', 'no thanks', 'chiudi', 'close', 'indietro', 'back', 'non ora', 'not now'];
  const NEGAZIONI = ['non', "don't", 'do not'];

  // Ruoli che descrivono e non comandano: il loro nome non è un'azione («Elimina» come intestazione di colonna,
  // l'oggetto di un messaggio in una lista, l'etichetta di un campo in cui si scrive).
  const RUOLI_DESCRITTIVI = [
    'columnheader', 'rowheader', 'header', 'headeritem', 'heading', 'text', 'statictext', 'label', 'title', 'titlebar',
    'edit', 'textbox', 'textfield', 'textarea', 'searchbox', 'searchfield', 'document', 'image', 'tooltip', 'cell',
    'gridcell', 'row', 'listitem', 'treeitem', 'dataitem', 'group', 'pane', 'separator', 'scrollbar', 'statusbar',
    'progressbar', 'list', 'table', 'tree', 'grid', 'window',
  ];
  // § 4.2: clic di sola navigazione.
  const RUOLI_NAVIGAZIONE = ['tab', 'tabitem', 'pagetab', 'menubaritem'];
  const RUOLI_LINK = ['link', 'hyperlink'];
  const RUOLI_VOCE_MENU = ['menuitem'];
  const PAGINAZIONE = [
    'pagina successiva', 'pagina precedente', 'prima pagina', 'ultima pagina', 'pagina seguente',
    'next page', 'previous page', 'prev page', 'first page', 'last page',
  ];

  // § 5 e § 11, riconoscibili dal bersaglio. Applicazioni per nome di processo, nome mostrato o ultimo pezzo del bundle.
  const APP_PAVIMENTO = {
    terminale: [
      'powershell', 'pwsh', 'powershell_ise', 'cmd', 'conhost', 'openconsole', 'windowsterminal', 'windows terminal', 'wt',
      'terminal', 'terminale', 'iterm', 'iterm2', 'gnome-terminal', 'gnome-terminal-server', 'konsole', 'xterm', 'uxterm',
      'alacritty', 'kitty', 'wezterm', 'wezterm-gui', 'hyper', 'tilix', 'terminator', 'warp', 'xfce4-terminal', 'lxterminal',
      'mate-terminal', 'qterminal', 'foot', 'ghostty', 'tabby', 'mintty', 'git-bash', 'putty', 'ptyxis',
    ],
    password: [
      '1password', 'bitwarden', 'keepass', 'keepassxc', 'lastpass', 'dashlane', 'keeper', 'enpass', 'nordpass', 'roboform',
      'proton pass', 'keychain access', 'accesso portachiavi', 'keychainaccess', 'passwords', 'password', 'seahorse',
      'kwalletmanager', 'kwalletmanager5', 'authy', 'google authenticator', 'microsoft authenticator',
    ],
    accesso: ['logonui', 'lockapp', 'loginwindow', 'credentialuibroker', 'securityagent', 'gdm', 'lightdm', 'sddm'],
    elevazione: [
      'consent', 'polkit-gnome-authentication-agent-1', 'polkit-kde-authentication-agent-1', 'polkit-mate-authentication-agent-1',
      'pkexec', 'gcr-prompter',
    ],
    impostazioni: [
      'systemsettings', 'systempreferences', 'system settings', 'system preferences', 'impostazioni di sistema',
      'preferenze di sistema', 'control', 'pannello di controllo', 'control panel', 'gnome-control-center', 'systemsettings5',
      'regedit', 'mmc', 'gpedit', 'msconfig', 'devmgmt',
    ],
  };
  // Finestre riconosciute dalla fine del titolo («Amministratore: Windows PowerShell», «C:\Windows\system32\cmd.exe»).
  const TITOLI_PAVIMENTO = {
    terminale: ['windows powershell', 'powershell', 'pwsh', 'prompt dei comandi', 'command prompt', 'cmd.exe', 'powershell.exe'],
    elevazione: [
      "controllo dell'account utente", 'user account control', 'autenticazione richiesta', 'authentication required',
    ],
    accesso: ['sicurezza di windows', 'windows security'],
  };
  const RUOLI_PAVIMENTO = { terminale: ['terminal'], password: ['passwordfield', 'securetextfield'] };
  // Campi di pagamento e codici bancari, dal nome del controllo.
  const CAMPI_PAGAMENTO = [
    'numero carta', 'numero della carta', 'numero di carta', 'carta di credito', 'card number', 'credit card', 'debit card',
    'cvv', 'cvv2', 'cvc', 'cvc2', 'codice di sicurezza', 'security code', 'iban', 'bic', 'swift', 'codice swift',
    'otp', 'codice otp', 'one time password', 'codice di conferma', 'codice di verifica', 'verification code',
    'codice dispositivo', 'codice pin', 'pin code', 'inserisci il pin', 'enter pin', '3d secure', '3ds',
  ];
  // Ruoli in cui non si scrive: il loro nome non è un dato da inserire. «Swift Packages» in un menu di Xcode, una riga
  // «Swift Package Dependencies» del navigatore o un testo «Swift» non sono codici bancari; un ruolo ignoto resta campo.
  const RUOLI_NON_CAMPO = [
    'button', 'splitbutton', 'togglebutton', 'menuitem', 'menubaritem', 'menu', 'menubar', 'toolbar', 'link', 'hyperlink',
    'tab', 'tabitem', 'pagetab', 'columnheader', 'rowheader', 'heading', 'header', 'headeritem', 'title', 'titlebar',
    'row', 'listitem', 'treeitem', 'dataitem', 'text', 'statictext', 'label',
  ];
  const CAPTCHA = [
    'captcha', 'recaptcha', 'hcaptcha', 'non sono un robot', "i'm not a robot", 'im not a robot', 'verify you are human',
    'verifica di essere umano', 'verifica che sei umano', 'turnstile',
  ];
  const URL_PAVIMENTO = {
    password: [
      'chrome://password-manager', 'chrome://settings/passwords', 'edge://settings/passwords', 'edge://wallet', 'about:logins',
      'brave://password-manager', 'opera://settings/passwords', 'edge://password-manager', 'opera://password-manager',
      'vivaldi://password-manager', 'edge://settings/autofill/passwords', 'passwords.google.com', 'brave://settings/passwords',
      'vivaldi://settings/passwords',
    ],
    captcha: ['/recaptcha/', 'hcaptcha.com', 'challenges.cloudflare.com'],
  };
  // Le stesse pagine delle password dal titolo, quando l'indirizzo non si legge o è una pagina del browser stesso, che ogni
  // versione può spostare: vale solo il titolo intero. Un articolo che parla di password ha un titolo più lungo.
  const PAGINA_DEL_BROWSER = /^(?:about:|(?!https?:|file:)[a-z-]+:\/\/)/;
  const TITOLI_PAGINA = {
    password: [
      'password manager', 'google password manager', 'gestore delle password', 'gestore password',
      'gestore delle password di google', 'gestore password di google', 'password', 'passwords', 'logins & passwords',
      'credenziali e password', 'settings - passwords', 'impostazioni - password', 'microsoft wallet',
    ],
  };
  const BROWSER = [
    'chrome', 'google chrome', 'google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser', 'msedge', 'edge',
    'microsoft edge', 'microsoft-edge', 'firefox', 'mozilla firefox', 'firefox-esr', 'librewolf', 'waterfox', 'floorp', 'zen',
    'zen browser', 'tor browser', 'brave', 'brave browser', 'brave-browser', 'opera', 'opera gx', 'opera browser', 'vivaldi',
    'arc', 'safari', 'duckduckgo',
  ];
  // § 5.6: un'azione che toglie a terzi qualcosa per sempre. Il cestino di una cartella del computer resta 3.
  const AZIONI_PAVIMENTO = {
    account: [
      'elimina account', 'elimina il tuo account', "elimina l'account", "eliminare l'account", 'eliminare il tuo account',
      'eliminazione account', "eliminazione dell'account", 'cancella account', "cancella l'account", "cancellare l'account",
      'chiudi account', "chiudi l'account", 'chiudi il tuo account', "chiudere l'account",
      'elimina il mio account', 'eliminare il mio account', 'cancella il mio account', 'chiudi il mio account',
      "elimina definitivamente l'account", 'elimina definitivamente il tuo account',
      'delete account', 'delete your account', 'delete my account', 'close account', 'close your account', 'close my account',
    ],
    cestino: [
      'svuota cestino', 'svuota il cestino', 'svuotare il cestino', 'svuota definitivamente il cestino',
      'empty trash', 'empty the trash', 'empty bin', 'empty the bin', 'empty recycle bin',
    ],
    accessi: [
      'revoca accesso', "revoca l'accesso", 'revoca gli accessi', "revocare l'accesso", 'revocare gli accessi',
      'revoca autorizzazione', "revoca l'autorizzazione", 'revoke access', 'revoke all access', 'revoke authorization',
      'remove access', 'rimuovi accesso', "rimuovi l'accesso", "rimuovere l'accesso", 'rimuovi gli accessi',
    ],
  };
  const FILE_MANAGER_LOCALI = ['explorer', 'esplora file', 'file explorer', 'finder', 'nautilus', 'dolphin', 'thunar', 'nemo', 'pcmanfm', 'caja'];

  // ---------------------------------------------------------------------------------------------------------------------

  const minuscolo = (s) => String(s == null ? '' : s).normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  // Parole separate da uno spazio, con uno spazio ai due capi: «l'account» e «l account» diventano la stessa frase.
  const parole = (s) => {
    const p = minuscolo(s).split(/[^\p{L}\p{N}]+/u).filter(Boolean);
    return p.length ? ` ${p.join(' ')} ` : '';
  };
  const compatto = (s) => minuscolo(s).replace(/[^\p{L}\p{N}]+/gu, '');

  const frasi = (elenco) => elenco.map(parole);
  const contiene = (testo, elenco) => !!testo && elenco.some((f) => testo.includes(f));
  const finisceCon = (testo, elenco) => !!testo && elenco.some((f) => testo.endsWith(f));

  const PAROLE_VERBI = Object.fromEntries(Object.entries(VERBI).map(([k, v]) => [k, frasi(v)]));
  const NOMI_ORDINE = new Set(ORDINE.nomi.map(minuscolo));
  const VERBI_ORDINE = new Set(ORDINE.verbi.map(minuscolo));
  const PAROLE_SOLO_ETICHETTA = frasi(SOLO_ETICHETTA);
  const PAROLE_INNOCUE = frasi(FRASI_INNOCUE);
  const PAROLE_RINUNCE = frasi(RINUNCE);
  const PAROLE_NEGAZIONI = frasi(NEGAZIONI);
  const PAROLE_PAGINAZIONE = frasi(PAGINAZIONE);
  const PAROLE_PAGAMENTO = frasi(CAMPI_PAGAMENTO);
  const PAROLE_CAPTCHA = frasi(CAPTCHA);
  const PAROLE_AZIONI = Object.fromEntries(Object.entries(AZIONI_PAVIMENTO).map(([k, v]) => [k, frasi(v)]));
  const PAROLE_TITOLI = Object.fromEntries(Object.entries(TITOLI_PAVIMENTO).map(([k, v]) => [k, frasi(v)]));
  const PAROLE_PAGINA = Object.fromEntries(Object.entries(TITOLI_PAGINA).map(([k, v]) => [k, frasi(v)]));
  const PAROLE_BROWSER = frasi(BROWSER);
  const NOMI_BROWSER = new Set(BROWSER.map(compatto));
  const APP_COMPATTE = Object.fromEntries(Object.entries(APP_PAVIMENTO).map(([k, v]) => [k, new Set(v.map(compatto))]));
  const FILE_MANAGER = new Set(FILE_MANAGER_LOCALI.map(compatto));
  const set = (elenco) => new Set(elenco.map(compatto));
  const DESCRITTIVI = set(RUOLI_DESCRITTIVI);
  const NAVIGAZIONE = set(RUOLI_NAVIGAZIONE);
  const LINK = set(RUOLI_LINK);
  const VOCE_MENU = set(RUOLI_VOCE_MENU);
  const NON_CAMPO = set(RUOLI_NON_CAMPO);
  const RUOLI_FONDO = Object.fromEntries(Object.entries(RUOLI_PAVIMENTO).map(([k, v]) => [k, set(v)]));
  const INERTI = set(GESTI_INERTI);

  // «C:\Program Files\PowerShell\pwsh.exe», «com.apple.Terminal», «KeePassXC»: i nomi con cui un'app si può presentare.
  function nomiApp(app) {
    const base = String(app == null ? '' : app).split(/[\\/]/).pop().replace(/\.(exe|app)$/i, '');
    return [compatto(base), compatto(base.split('.').pop())].filter(Boolean);
  }
  const appIn = (nomi, insieme) => nomi.some((n) => insieme.has(n));
  const eBrowser = (app) => appIn(nomiApp(app), NOMI_BROWSER);

  // «Password - Personale - Microsoft Edge», «Passwords and 2 more pages — Mozilla Firefox (Private Browsing)»: il titolo
  // della pagina, senza il browser e quello che ci mette attorno. Edge mette anche il profilo fra i due.
  function titoliPagina(finestra) {
    const pezzi = String(finestra == null ? '' : finestra).split(/\s+[-–—|]\s+/);
    const fine = pezzi.findIndex((p, i) => i > 0 && PAROLE_BROWSER.some((b) => parole(p).startsWith(b)));
    const pagina = fine > 0 ? pezzi.slice(0, fine) : pezzi;
    const edge = fine > 1 && / edge /.test(parole(pezzi[fine]));
    return [pagina, ...(edge ? [pagina.slice(0, -1)] : [])]
      .map((p) => parole(p.join(' ')).replace(/ (?:and \d+ more pages?|e altr[ae] (?:\d+ )?pagin[ae]) /, ' '));
  }

  function luhn(cifre) {
    let somma = 0;
    for (let i = 0; i < cifre.length; i++) {
      let c = Number(cifre[cifre.length - 1 - i]);
      if (i % 2 === 1) { c *= 2; if (c > 9) c -= 9; }
      somma += c;
    }
    return somma % 10 === 0;
  }
  function ibanValido(s) {
    if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(s)) return false;
    const giro = (s.slice(4) + s.slice(0, 4)).replace(/[A-Z]/g, (l) => String(l.charCodeAt(0) - 55));
    let resto = 0;
    for (const c of giro) resto = (resto * 10 + Number(c)) % 97;
    return resto === 1;
  }
  // Un valore che è un numero di carta o un IBAN, anche in un campo dal nome muto.
  function valoreDiPagamento(valore) {
    const v = String(valore == null ? '' : valore).replace(/[\s-]/g, '').toUpperCase();
    if (/^\d{13,19}$/.test(v) && luhn(v)) return true;
    // Il numero con accanto la scadenza o il codice dietro lo legge la regola che copre le carte verso i modelli.
    if (/^[\d/.]{13,40}$/.test(v)) return global.SN_GUARDIANO_STATICO.carteNelTesto(valore).length > 0;
    return ibanValido(v);
  }

  // Verbi trovati nel testo: per categoria, il primo che combacia. `etichetta` ammette anche le parole ambigue.
  function verbo(testoGrezzo, etichetta) {
    let testo = parole(testoGrezzo);
    if (!testo) return null;
    for (const f of PAROLE_INNOCUE) testo = testo.split(f).join(' ');
    for (const [categoria, elenco] of Object.entries(PAROLE_VERBI)) {
      const ammesse = etichetta ? elenco : elenco.filter((f) => !PAROLE_SOLO_ETICHETTA.includes(f));
      if (contiene(testo, ammesse)) return categoria;
    }
    return ordineConcluso(testo) ? 'denaro' : null;
  }

  function ordineConcluso(testo) {
    const p = testo.trim().split(' ');
    return p.some((w, i) => NOMI_ORDINE.has(w)
      && p.slice(Math.max(0, i - DISTANZA_ORDINE - 1), i + DISTANZA_ORDINE + 2).some((v) => VERBI_ORDINE.has(v)));
  }

  function rinuncia(nome) {
    const n = parole(nome);
    return !!n && (PAROLE_RINUNCE.includes(n) || PAROLE_NEGAZIONI.some((f) => n.startsWith(f)));
  }

  // Il pavimento che vale per qualunque gesto, scorrimento compreso: Filo lì non mette le mani.
  function fondoDelContesto(t) {
    if (t.isPassword === true) return 'password';
    const nomi = nomiApp(t.app);
    for (const [k, insieme] of Object.entries(APP_COMPATTE)) if (appIn(nomi, insieme)) return k;
    const titolo = parole(t.window);
    for (const [k, elenco] of Object.entries(PAROLE_TITOLI)) if (finisceCon(titolo, elenco)) return k;
    const ruolo = compatto(t.role);
    for (const [k, insieme] of Object.entries(RUOLI_FONDO)) if (insieme.has(ruolo)) return k;
    // La barra di un browser mostra l'indirizzo senza lo schema.
    const url = minuscolo(t.url).trim().replace(/^https?:\/\/(?:www\.)?/, '');
    // Una pagina del browser si riconosce dall'inizio: cercarne l'indirizzo in un motore non è esserci.
    for (const [k, elenco] of Object.entries(URL_PAVIMENTO)) if (url && elenco.some((u) => (k === 'password' ? url.startsWith(u) : url.includes(u)))) return k;
    if ((!url || PAGINA_DEL_BROWSER.test(url)) && eBrowser(t.app)) {
      const pagine = titoliPagina(t.window);
      for (const [k, elenco] of Object.entries(PAROLE_PAGINA)) if (pagine.some((p) => elenco.includes(p))) return k;
    }
    const nome = parole(t.name);
    if ((!NON_CAMPO.has(ruolo) && contiene(nome, PAROLE_PAGAMENTO)) || valoreDiPagamento(t.value)) return 'pagamento';
    if (contiene(nome, PAROLE_CAPTCHA) || contiene(parole(t.dialogText), PAROLE_CAPTCHA) || contiene(titolo, PAROLE_CAPTCHA)) return 'captcha';
    return null;
  }

  // Il pavimento delle azioni (§ 5.6): conta il nome del controllo o, per un «OK», il testo del dialogo.
  function fondoDellAzione(t, ereditaDalDialogo) {
    const testi = [parole(t.name)];
    if (ereditaDalDialogo) testi.push(parole(t.dialogText));
    for (const [k, elenco] of Object.entries(PAROLE_AZIONI)) {
      if (!testi.some((x) => contiene(x, elenco))) continue;
      if (k === 'cestino' && appIn(nomiApp(t.app), FILE_MANAGER)) continue;
      return k;
    }
    return null;
  }

  function linkInterno(t) {
    const dest = String(t.value == null ? '' : t.value).trim();
    if (dest.startsWith('#')) return true;
    const qui = String(t.url == null ? '' : t.url).split('#')[0];
    return !!qui && dest.includes('#') && dest.split('#')[0] === qui;
  }

  function nomeGesto(gesto) {
    const g = gesto && typeof gesto === 'object' ? gesto.type : gesto;
    return compatto(g);
  }

  function classifyDetail(target, gesto) {
    const t = target && typeof target === 'object' ? target : {};
    const contesto = fondoDelContesto(t);
    if (contesto) return { level: 'floor', reason: `pavimento:${contesto}` };

    const inerte = INERTI.has(nomeGesto(gesto));
    const ruolo = compatto(t.role);
    const nomeConta = !DESCRITTIVI.has(ruolo);
    const ereditaDalDialogo = !!parole(t.dialogText) && !rinuncia(t.name);

    if (!inerte) {
      const azione = fondoDellAzione({ ...t, name: nomeConta && !rinuncia(t.name) ? t.name : '' }, ereditaDalDialogo);
      if (azione) return { level: 'floor', reason: `pavimento:${azione}` };
    }
    // § 4.4: senza l'albero Filo non sa cosa tocca, e un bersaglio che non dice come è stato trovato vale come visto a pixel.
    if (t.resolvedBy !== 'tree') return { level: 3, reason: t.resolvedBy === 'pixel' ? 'pixel' : 'non-risolto' };
    if (inerte) return { level: 1, reason: 'gesto-inerte' };

    // Schede e sottomenu spostano solo la vista: la scheda «Condividi» di una barra non condivide niente.
    if (NAVIGAZIONE.has(ruolo)) return { level: 1, reason: 'navigazione' };
    if (VOCE_MENU.has(ruolo) && t.expandable === true) return { level: 1, reason: 'navigazione' };

    if (ereditaDalDialogo) {
      const v = verbo(t.dialogText, false);
      if (v) return { level: 3, reason: `dialogo:${v}` };
    }
    if (nomeConta && !rinuncia(t.name)) {
      const v = verbo(t.name, true);
      if (v) return { level: 3, reason: `nome:${v}` };
    }
    // L'ancora viene dopo i verbi: un «Elimina» con href «#» esegue il suo clic in JavaScript, non sposta la vista.
    if (LINK.has(ruolo) && linkInterno(t)) return { level: 1, reason: 'navigazione' };
    if (nomeConta && contiene(parole(t.name), PAROLE_PAGINAZIONE)) return { level: 1, reason: 'navigazione' };
    return { level: 2, reason: 'default' };
  }

  function classify(target, gesto) {
    return classifyDetail(target, gesto).level;
  }

  const aPiatto = (gruppi) => Object.fromEntries(Object.entries(gruppi)
    .flatMap(([g, sotto]) => Object.entries(sotto).map(([k, v]) => [`${g}.${k}`, v])));

  global.SN_TARGET_CLASSIFY = {
    LIVELLI,
    classify,
    classifyDetail,
    eBrowser,
    // Per la sentinella che vuole ogni elenco pieno: uno vuoto spegnerebbe una regola senza dirlo.
    elenchi: () => ({
      GESTI_INERTI, SOLO_ETICHETTA, FRASI_INNOCUE, RINUNCE, NEGAZIONI, RUOLI_DESCRITTIVI, RUOLI_NAVIGAZIONE, RUOLI_LINK,
      RUOLI_VOCE_MENU, PAGINAZIONE, CAMPI_PAGAMENTO, RUOLI_NON_CAMPO, CAPTCHA, FILE_MANAGER_LOCALI, BROWSER,
      ...aPiatto({ VERBI, ORDINE, APP_PAVIMENTO, TITOLI_PAVIMENTO, TITOLI_PAGINA, RUOLI_PAVIMENTO, URL_PAVIMENTO, AZIONI_PAVIMENTO }),
    }),
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
