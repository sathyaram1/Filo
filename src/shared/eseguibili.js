// I file che il sistema ESEGUE con un doppio clic (#588): la lista che decide
// dove mettere attrito su uno scaricamento e sull'apertura.
// Regole, casi limite e frasi: tests/unit/eseguibili.test.mjs.

(function (global) {
  'use strict';

  // La lista è la stessa su ogni sistema: un .exe scaricato su Linux finisce
  // comunque sulla chiavetta di qualcuno, e chiedere solo sulla piattaforma
  // dove il file esegue lascerebbe passare proprio il caso peggiore.
  const ESTENSIONI = [
    // Windows: PATHEXT più i formati che la shell apre eseguendo.
    'exe', 'com', 'scr', 'pif', 'bat', 'cmd', 'msi', 'msp', 'mst',
    'msix', 'msixbundle', 'appx', 'appxbundle', 'cpl', 'msc', 'hta',
    'vbs', 'vbe', 'vb', 'jse', 'wsf', 'wsh', 'ws', 'wsc', 'sct',
    'ps1', 'ps1xml', 'ps2', 'psc1', 'psc2', 'psm1', 'psd1',
    'reg', 'lnk', 'inf', 'scf', 'url', 'chm', 'gadget', 'application', 'jnlp',
    'appref-ms', 'xll', 'library-ms', 'settingcontent-ms', 'diagcab',
    // Al doppio clic connettono il computer a quello di un altro, installano dalla rete o eseguono codice (#588.6).
    'rdp', 'appinstaller', 'vsto', 'search-ms', 'searchconnector-ms', 'accde', 'mde', 'msu', 'website',
    // Temi (ThemeBleed: aperti mandano le credenziali di rete), pacchetti di provisioning, Access con codice (#1311.1).
    'theme', 'themepack', 'deskthemepack', 'ppkg', 'ade', 'adp', 'accda', 'mda',
    // Immagini disco che Windows monta al doppio clic: il programma sta dentro,
    // e il disco montato non porta la marca di file scaricato (#588.1).
    'iso', 'img', 'vhd', 'vhdx', 'vhds',
    // Avvia Windows Sandbox con i comandi e le cartelle scritti nel file (#3781).
    'wsb',
    // Mac: pacchetti, immagini disco, profili di configurazione e script che il Finder lancia.
    'dmg', 'sparseimage', 'pkg', 'mpkg', 'mobileconfig', 'app', 'command', 'tool', 'term', 'terminal', 'workflow', 'action',
    // Collegamenti che il Finder apre come `url` su Windows; .fileloc apre un file del disco (#1311.1).
    'webloc', 'inetloc', 'fileloc', 'vncloc', 'afploc', 'ftploc',
    'scpt', 'scptd', 'applescript', 'prefpane', 'kext', 'osax',
    // Linux: installatori, immagini eseguibili e lanciatori. Snap e Flatpak li installa il centro software al
    // doppio clic, anche dalla rete (.flatpakref, .flatpakrepo) (#1399.4).
    'sh', 'bash', 'zsh', 'csh', 'ksh', 'run', 'appimage', 'deb', 'rpm',
    'snap', 'flatpak', 'flatpakref', 'flatpakrepo',
    'desktop', 'out', 'elf',
    // Interpretati ovunque ci sia l'interprete (su Windows basta il doppio clic).
    'jar', 'js', 'py', 'pyw', 'pyc', 'pyo', 'pyz', 'pyzw',
    'ahk', 'au3', 'rb', 'pl', 'php', 'tcl',
  ];

  const SET = new Set(ESTENSIONI);

  // Aprirle non esegue niente: monta un disco dove i programmi sono a un doppio
  // clic. La frase deve dire questo, o chi legge «è un programma» su un .iso
  // pensa a un errore e prosegue.
  const IMMAGINI_DISCO = new Set(['iso', 'img', 'vhd', 'vhdx', 'vhds', 'dmg', 'sparseimage']);

  function eImmagineDisco(nome) {
    return IMMAGINI_DISCO.has(estensione(nome));
  }

  // Caratteri che cambiano l'ORDINE di lettura senza cambiare il nome vero:
  // `fattura‮txt.exe` si legge «fatturaexe.txt» e resta un eseguibile.
  // Chi decide guarda il nome vero; chi legge deve vedere lo stesso nome.
  const INVISIBILI = /[​-‏؜‪-‮⁦-⁩﻿]/g;

  function nomeVisibile(nome) {
    return String(nome == null ? '' : nome).replace(INVISIBILI, '');
  }

  // Ultima estensione del nome, minuscola e senza punto. Windows ignora punti e
  // spazi in coda (`setup.exe.` e `setup.exe ` aprono lo stesso programma),
  // quindi vanno tolti PRIMA di guardare l'estensione, o il controllo si salta
  // con un carattere.
  function estensione(nome) {
    const s = nomeVero(nome);
    const i = s.lastIndexOf('.');
    if (i <= 0) return '';
    return s.slice(i + 1).toLowerCase();
  }
  // Il nome come lo apre il sistema, a cui si guarda l'estensione: senza segni invisibili, punti e spazi in coda.
  function nomeVero(nome) {
    return nomeVisibile(nome).replace(/[.\s ]+$/, '');
  }

  // Conta l'ULTIMA estensione: `foto.jpg.exe` è un programma, non una foto.
  function eEseguibile(nome) {
    const ext = estensione(nome);
    return !!ext && SET.has(ext);
  }

  // Il sito da cui arriva, come lo si mostra a chi deve decidere: senza `www.`
  // e senza porta. Vuoto se l'indirizzo non è leggibile.
  function sito(url) {
    let s = String(url || '').trim();
    // `blob:https://sito.it/uuid`: l'origine di chi l'ha fabbricato sta dentro
    // l'indirizzo, e senza toglierla il nome del sito si perderebbe proprio
    // dove è il sito a scegliere come consegnare il file (#588).
    if (/^blob:/i.test(s)) s = s.slice(5);
    try {
      const h = new URL(s).hostname.toLowerCase();
      return h.replace(/^www\./, '');
    } catch (_) { return ''; }
  }

  // Da dove arriva un file lo si decide UNA volta, all'inizio dello
  // scaricamento; da lì in poi gira come nome di sito, non come indirizzo.
  // Chi confronta o scrive una frase accetta le due forme, o la stessa regola
  // direbbe due cose diverse a seconda di chi la chiama (#588).
  function comeSito(x) {
    const s = String(x == null ? '' : x).trim();
    if (!s) return '';
    if (/[:/]/.test(s)) return sito(s);
    return /^[a-z0-9.-]+$/i.test(s) ? s.toLowerCase().replace(/^www\./, '') : '';
  }

  // Nel main e nei test lo porta require; nelle pagine lo carica prima un <script>.
  function nomiSito() {
    return global.SN_NOMI_SITO || require('./nomiSito.js');
  }
  // La regola di «stesso sito» (#876). Nella barra e nella pagina Download non c'è: lì i nomi arrivano già decisi dal main.
  function stessoSito() {
    return global.SN_STESSO_SITO || (typeof require === 'function' ? require('./stessoSito.js') : null);
  }
  // Per fidarsi di un programma anche un blog su wordpress.com o un sito su sharepoint.com è di qualcuno: lo stesso
  // giudizio di safebrowse, più severo di quello dei cookie.
  const OSPITI = { tutteLePiattaforme: true };

  // Una voce scritta per i siti fidati: { sito } com'è scritta (`download.mozilla.org` resta lei), { piattaforma } se è
  // un suffisso o una piattaforma che ospita i siti di chiunque (github.io, co.uk), null se non è un sito.
  // Non si allarga al dominio: dl.google.com non vale www.google.com/url, produttore.b-cdn.net non vale gli altri clienti (#876).
  function sitoFidabile(raw) {
    const d = nomiSito().daScritto(raw);
    if (!d) return null;
    if (stessoSito().piattaforma(d, OSPITI)) return { piattaforma: d };
    return { sito: d };
  }

  // Righe scritte a mano nelle impostazioni → i siti che coprono. Tollera l'indirizzo intero incollato; una
  // piattaforma non copre nessuno, nemmeno se è stata salvata prima che la si rifiutasse.
  function normalizzaSiti(righe) {
    const fonte = Array.isArray(righe) ? righe : String(righe || '').split(/[\n,]/);
    const out = [];
    for (const raw of fonte) {
      const v = sitoFidabile(raw);
      if (v && v.sito && !out.includes(v.sito)) out.push(v.sito);
    }
    return out;
  }

  // La casella dei siti fidati: come nomiSito.elencoDaTesto, coi siti ridotti a quello che coprono e le piattaforme
  // fra le righe scartate; `piattaforme` le nomina, per dire perché.
  function elencoFidati(testo) {
    const piattaforme = [];
    const out = nomiSito().elencoDaTesto(testo, (d) => {
      const v = sitoFidabile(d);
      if (v && v.piattaforma && !piattaforme.includes(v.piattaforma)) piattaforme.push(v.piattaforma);
      return v && v.sito ? v.sito : '';
    });
    return { ...out, piattaforme };
  }

  // Una voce copre sé e i nomi sotto di lei dello stesso sito: né `sito.it.evil.com`, né `bob.github.io` per chi ha
  // scritto `alice.github.io`, né un cliente di una piattaforma sotto la voce (`x.s3.<regione>.backblazeb2.com` per
  // `backblazeb2.com`). Un indirizzo che consegna i file di chiunque (Google Drive, archive.org/download/<voce>/…) non lo
  // copre nessuna voce: col percorso, `url` dice anche se il file è di un utente della piattaforma (#1427).
  function fidato(url, elenco) {
    const host = comeSito(url);
    if (!host) return false;
    const S = stessoSito();
    if (S.piattaforma(host, OSPITI) || S.condiviso(url)) return false;
    const s = S.sitoDi(host, OSPITI);
    return !!s && normalizzaSiti(elenco).some((v) => (host === v || host.endsWith(`.${v}`)) && S.sitoDi(v, OSPITI) === s);
  }

  // Chi ha servito il file, se non è il sito del primo indirizzo cliccato: la
  // fiducia vale per l'uno o per l'altro (#588.3), e chi decide deve vedere
  // anche dove il rimando l'ha portato. Un sottodominio è lo stesso sito, come per la fiducia.
  function servitoDa(primo, ultimo) {
    const a = comeSito(primo);
    const b = comeSito(ultimo);
    if (!a || !b || b === a) return '';
    const S = stessoSito();
    return S && S.stessoSito(a, b, OSPITI) ? '' : b;
  }

  // Il sito della pagina dice da dove arriva un file solo se ogni suo riquadro è dello stesso sito: con un riquadro
  // di altri (una pubblicità) il file può venire da lui (#588). `pagina` e `origini` come le dà il browser.
  function riquadriDiAltri(pagina, origini) {
    const p = comeSito(pagina);
    if (!p) return true;
    const S = stessoSito();
    return (Array.isArray(origini) ? origini : []).some((o) => {
      const h = comeSito(o);
      return !(h && (h === p || S.stessoSito(h, p, OSPITI)));
    });
  }

  // Perché una piattaforma non entra fra i fidati, e il sito preciso da scrivere: uno di `esempi` (i siti da cui sono
  // scesi programmi) se ce n'è uno sotto di lei, se no la forma.
  function testoPiattaforma(p, esempi) {
    const N = nomiSito();
    const S = stessoSito();
    const perche = `«${N.leggibile(p)}» raccoglie i siti di chiunque, quindi fidarsi di lui vorrebbe dire fidarsi di tutti.`;
    // Sotto un indirizzo che serve i file di tutti non c'è un sito preciso da proporre.
    if (S.condiviso(p)) return perche;
    const sotto = [];
    let soloCondivisi = false;
    for (const e of Array.isArray(esempi) ? esempi : []) {
      const h = comeSito(e);
      if (!h || !h.endsWith(`.${p}`)) continue;
      // Da un indirizzo che consegna i file di chiunque non si ricava un sito: s3.eu-west-1.amazonaws.com darebbe la regione.
      if (S.piattaforma(h, OSPITI)) { soloCondivisi = true; continue; }
      const s = S.sitoDi(h, OSPITI);
      if (s && !S.piattaforma(s, OSPITI) && !sotto.includes(s)) sotto.push(s);
    }
    // Un programma arrivato da storage.googleapis.com/<secchio>/… non ha un sito preciso: «nome.googleapis.com» porterebbe lì.
    if (!sotto.length && soloCondivisi) return perche;
    const preciso = sotto.length ? sotto.slice(0, 3).map((s) => N.leggibile(s)).join(' o ') : `nome.${N.leggibile(p)}`;
    return `${perche} Scrivi il sito preciso, come ${preciso}.`;
  }

  // Le frasi vivono qui perché le dicono tre superfici diverse (l'avviso della
  // barra, la pagina elenco, il pannello): devono dire la stessa cosa.
  const ETICHETTA = 'Programma';

  // `incerto`: il file non porta la sua origine e la pagina ha riquadri di
  // altri siti, quindi il sito della pagina non basta a dire chi l'ha fatto.
  // `servito`: il sito che ha mandato davvero i byte dopo un rimando; `nome`
  // serve solo all'accordo («servita» per un'immagine disco).
  function provenienza(url, incerto, servito, nome) {
    const s = comeSito(url);
    if (!s) return '';
    const base = incerto ? `da una pagina di ${s} con parti di altri siti` : `da ${s}`;
    const altro = servitoDa(s, servito);
    if (!altro) return base;
    return `${base}, ${eImmagineDisco(nome) ? 'servita' : 'servito'} da ${altro}`;
  }

  function daSito(url, incerto, servito, nome) {
    const p = provenienza(url, incerto, servito, nome);
    return p ? ` ${p}` : '';
  }

  function testoScarica(nome, url, incerto, servito) {
    const da = daSito(url, incerto, servito, nome);
    if (eImmagineDisco(nome)) {
      return `«${nomeVisibile(nome)}» è un'immagine disco${da}. Aperta diventa un disco, e i programmi che contiene partono con un doppio clic. Scaricarla?`;
    }
    return `«${nomeVisibile(nome)}» è un programma${da}. Se lo apri può cambiare il computer. Scaricarlo?`;
  }

  function testoApri(nome, url, incerto, servito) {
    const da = daSito(url, incerto, servito, nome);
    if (eImmagineDisco(nome)) {
      return `«${nomeVisibile(nome)}» è un'immagine disco scaricata${da}. Aperta diventa un disco, e i programmi che contiene partono con un doppio clic. Fallo solo se sai da chi arriva.`;
    }
    return `«${nomeVisibile(nome)}» è un programma scaricato${da}. Aprirlo vuol dire eseguirlo. Fallo solo se sai da chi arriva.`;
  }

  // Lo stesso testo a pezzi per il popup: il nome lo sceglie il sito, e sta nel suo riquadro (#592.7).
  function partiApri(nome, url, incerto, servito) {
    const da = daSito(url, incerto, servito, nome);
    const cosa = eImmagineDisco(nome)
      ? `è un'immagine disco scaricata${da}. Aperta diventa un disco, e i programmi che contiene partono con un doppio clic. Fallo solo se sai da chi arriva.`
      : `è un programma scaricato${da}. Aprirlo vuol dire eseguirlo. Fallo solo se sai da chi arriva.`;
    return ['Il file', { citazione: nomeVisibile(nome) }, cosa];
  }

  // La domanda prima dello scaricamento, a pezzi come quella dell'apertura: il nome nel suo riquadro.
  function partiScarica(nome, url, incerto, servito) {
    const da = daSito(url, incerto, servito, nome);
    const cosa = eImmagineDisco(nome)
      ? `è un'immagine disco${da}. Aperta diventa un disco, e i programmi che contiene partono con un doppio clic. Scaricarla?`
      : `è un programma${da}. Se lo apri può cambiare il computer. Scaricarlo?`;
    return ['Il file', { citazione: nomeVisibile(nome) }, cosa];
  }

  // Un file che una pagina fa partire da sola dopo un altro (#2294): la domanda sul sito sta nella cornice della scheda,
  // la riga chiede del singolo file. `fermati`: quelli arrivati oltre il tetto dell'attesa, che non sono scesi.
  function partiPiuFile(nome, fermati) {
    const n = Math.max(0, Math.floor(Number(fermati) || 0));
    const altri = n ? `Altri ${n} ${n === 1 ? 'l\'ho fermato' : 'li ho fermati'} prima che scendessero. ` : '';
    return ['La pagina sta scaricando più file da sola, senza un tuo clic:', { citazione: nomeVisibile(nome) }, `${altri}Scaricarlo?`];
  }

  const TITOLO_APRI = 'Aprire un programma?';

  function titoloApri(nome) {
    return eImmagineDisco(nome) ? 'Aprire un\'immagine disco?' : TITOLO_APRI;
  }

  global.SN_ESEGUIBILI = {
    ESTENSIONI,
    nomeVisibile,
    nomeVero,
    estensione,
    eEseguibile,
    eImmagineDisco,
    sito,
    comeSito,
    sitoFidabile,
    normalizzaSiti,
    elencoFidati,
    fidato,
    servitoDa,
    riquadriDiAltri,
    testoPiattaforma,
    ETICHETTA,
    provenienza,
    testoScarica,
    testoApri,
    partiApri,
    partiScarica,
    partiPiuFile,
    TITOLO_APRI,
    titoloApri,
  };
})(globalThis);
