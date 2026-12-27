// Registro delle azioni di Filo: per ognuna il COSTO di sbagliarla (0-4) e il CAMPO, statici, mai decisi dall'LLM.
// Non decide se un'azione parte: gli ingressi li legge il dispatch e la risposta la dà SN_AUTONOMIA (#530).
// Un'azione fuori registro o senza costo non parte: sentinella in tests/unit/autonomia.test.mjs.

(function (global) {
  'use strict';

  function lezione(a, opzioni) {
    const P = global.SN_PREF;
    if (P && P.lezioneDaAzione) return P.lezioneDaAzione(a, opzioni);
    return { testo: String((a && (a.testo ?? a.text ?? a.lezione)) ?? '').trim() };
  }
  // `_max` lo scrive il main quando la riga da correggere è del diario, che ne ammette di più lunghe.
  const correzione = (a) => lezione({ testo: a && a.nuovo }, { cosa: 'la correzione', ...(a && Number.isFinite(a._max) ? { max: a._max } : {}) });
  // Un testo che non è di Filo (scritto dal modello, o salvato e ripetuto) va in
  // un pezzo suo: il popup lo chiude in un riquadro, e nessun carattere del testo
  // può chiuderlo prima (#592.7). Sentinella in tests/unit/actionLevels.test.mjs.
  const cit = (testo, nuda) => (nuda ? { citazione: String(testo), nuda: true } : { citazione: String(testo) });
  // Voce e frasi per cancellare una conversazione: la regola è di SN_FILO_APP (#1711.1). `a._app` lo mette il main.
  function perCancellare(a) {
    if (!global.SN_FILO_APP && typeof require === 'function') { try { require('./filoApp.js'); } catch (_) {} }
    return global.SN_FILO_APP.perCancellare(a && a._app);
  }
  // L'articolo davanti alla percentuale: la regola sta in src/shared/sistema.js.
  const alPercento = (p) => {
    if (!global.SN_SISTEMA && typeof require === 'function') require('./sistema.js');
    return global.SN_SISTEMA.alPercento(p);
  };
  const letturaDetta = (quale) => {
    if (!global.SN_SISTEMA && typeof require === 'function') require('./sistema.js');
    return global.SN_SISTEMA.FRASI_LETTO[quale];
  };

  // Dove va un'icona chiesta a parole: la barra, il suo «Altro…», la fila del tasto destro di un contesto (#1434).
  function doveDellIcona(a) {
    const D = global.SN_DISPOSIZIONE_ICONE;
    const z = D && D.zonaDellAzione ? D.zonaDellAzione(a) : '';
    if (!z) return '';
    const n = D.nomeZona(z);
    return `${n.in} ${n.nome}`;
  }
  const comandoFinestra = (a) => String((a && (a.comando ?? a.command ?? a.cmd)) || '').trim().toLowerCase();
  const elenco = (voci) => ({ elenco: voci.map(String) });
  // #575 — quello che il motore riporta da una pagina l'ha scritto il sito: fonte d'autore ignoto, come una pagina letta.
  const PAGINA_AGITA = Object.freeze({ classe: 5, campo: 'web', chiave: 'web:pagina', motivo: 'ho letto una pagina aperta in una tua scheda' });
  // Cosa è del sito lo decide contestoAzioni.js, come per la porta delle uscite; senza il modulo, ogni testo lo è.
  const testoAgito = (a, out) => (global.SN_CONTESTO_AZIONI ? global.SN_CONTESTO_AZIONI.testoDelSito(a, out) : out.testo || out.valore || out.voci);
  const fonteAgita = (a, out) => (out && out.paginaAgita && testoAgito(a, out) ? { ...PAGINA_AGITA } : null);
  // Lo scontrino ha cinque campi fissi, riempiti dal motore (src/shared/agirePagina.js): un numero ignoto è un trattino.
  function righeScontrino(s) {
    const x = s || {};
    const importo = typeof x.importo === 'number' && Number.isFinite(x.importo)
      ? x.importo.toLocaleString('it-IT', { useGrouping: true, minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '—';
    return [`Importo: ${importo}`, `Valuta: ${x.valuta || '—'}`, `Sito: ${x.sito || '—'}`,
      `Venditore già usato: ${x.venditoreUsato ? 'sì' : 'no'}`, `Articolo: ${x.articolo || '—'}`];
  }
  function descriviClic(a) {
    const b = (a && a._bersaglio) || {};
    const cosa = b.etichetta ? cit(b.etichetta) : null;
    const dove = b.sito ? [' su ', cit(b.sito, true)] : [];
    if (b.genere === 'acquisto') {
      return ['Comprare', ...dove, cosa ? ' premendo ' : '', ...(cosa ? [cosa] : []), '\n\nScontrino:\n', elenco(righeScontrino(a._scontrino)),
        '\n\nSe il sì parte, il sito riceve l\'ordine e il pagamento: non si annulla da Filo.'];
    }
    if (b.genere === 'carrello') return ['Mettere nel carrello', ...dove, ...(cosa ? [': ', cosa] : [])];
    if (b.genere === 'accesso') {
      return ['Accedere', ...dove, ...(cosa ? [' con ', cosa] : []), '\n\nLa password, se serve, la scrivi tu: Filo non scrive credenziali.'];
    }
    if (b.genere === 'invio') return ['Inviare', ...dove, ...(cosa ? [' con ', cosa] : []), '\n\nIl sito riceve quello che c\'è nel modulo.'];
    return cosa ? ['Cliccare ', cosa, ...dove] : 'Cliccare in una pagina';
  }
  // #781 — USA_COMPUTER: costo e riquadro stanno in riquadroAltraApp.js.
  const riquadroAltraApp = () => {
    if (!global.SN_RIQUADRO_ALTRA_APP && typeof require === 'function') require('./riquadroAltraApp.js');
    return global.SN_RIQUADRO_ALTRA_APP;
  };
  const altraApp = (a) => riquadroAltraApp().altraApp(a);
  const costoAltraApp = (a) => riquadroAltraApp().costo(a);
  const descriviAltraApp = (a) => riquadroAltraApp().descrivi(a);
  const descriviAltraAppFatto = (a) => riquadroAltraApp().descriviFatto(a);

  const RISCHIO_LEZIONE ='Da adesso vale in ogni conversazione, e resta finché non la togli dal quaderno delle '
    + 'memorie. Confermala solo se l\'hai detta tu: un testo letto in una pagina o in un '
    + 'documento potrebbe provare a fargliela ricordare.';

  // La regola dell'indirizzo scritto (#553, decisione dell'owner su D-20): `_nonCompare` lo scrive il main
  // (src/main/services/handlers.js → controllaUscita), mai l'LLM, e può solo alzare.
  const RISCHIO_INVENTATO = 'Non compare da nessuna parte: non nelle tue parole, non nei risultati, non nelle pagine lette. '
    + 'Un indirizzo inventato può portare fuori tuoi dati anche scritto con parole normali. Conferma solo se l\'hai chiesto tu.';
  function costoIndirizzo(a, base) {
    // `_uscitaComando` (#2293.1): un comando il cui sito non si legge, o che manda al sito altro testo. Lo scrive il main.
    if (a && (a._nonCompare || a._uscitaComando)) return 3;
    // Un file del computer col percorso che l'utente non ha scritto (#1905): `_fileNonScritto` lo scrive il main.
    if (a && a._fileNonScritto) return Math.max(base, 2);
    return a && a._exfil ? Math.max(base, 2) : base;
  }

  // Pagine viste o schede chiuse (#884, #2293): i titoli li scrivono i siti, classe 3; un riassunto l'ha scritto un
  // modello col testo della pagina, classe 5. Una regola sola per CERCA_CHAT, SCHEDE_CHIUSE e RIAPRI_SCHEDA.
  function fonteDiPagine(pagine, nome, motivi) {
    const tenute = pagine.filter(Boolean);
    if (!tenute.length) return null;
    return tenute.some((s) => String(s.riassunto || '').trim())
      ? { classe: 5, campo: 'web', chiave: `${nome}:riassunti`, motivo: motivi.riassunti }
      : { classe: 3, campo: 'web', chiave: `${nome}:titoli`, motivo: motivi.titoli };
  }
  const MOTIVI_VISITATE = { riassunti: 'ho letto il riassunto di una pagina che avevi aperto, fatto col testo del sito', titoli: 'ho letto i titoli delle pagine che hai visitato, scritti dai siti' };
  const MOTIVI_CHIUSE = { riassunti: 'ho letto il riassunto di una scheda chiusa, fatto col testo del sito', titoli: 'ho letto i titoli delle schede chiuse, scritti dai siti' };
  const fonteSchedeChiuse = (schede) => fonteDiPagine(schede, 'schedeChiuse', MOTIVI_CHIUSE);

  // Un documento dell'editor, letto intero o solo nominato: un peso solo.
  const fonteDocumento = (id) => ({ classe: 2, campo: 'file', chiave: `editor:${id ?? ''}`, motivo: 'ho letto un file dell\'editor' });

  // Una cosa successa che porta testo di altri (SN_TRATTO_VIVO.daFuoriDi), con la classe e la chiave che ha quando la
  // riporta uno strumento: soglia e spostamenti valgono uguale (#3462). Un tipo che qui manca vale autore ignoto.
  function fonteDiAccaduto(ev) {
    const ignota = (k) => ({ classe: 5, campo: null, chiave: `accaduti:${k}`, motivo: 'ho letto una cosa successa con un testo che non hai scritto tu' });
    switch (ev && ev.tipo) {
      case 'navigazione': return fonteDiPagine([ev], 'visitate', MOTIVI_VISITATE);
      case 'download': return { ...NOMI_SCARICATI };
      case 'file': return fonteDocumento(ev.file);
      case 'sistema': return { ...(ev.cosa === 'bluetooth' ? NOMI_BLUETOOTH : NOMI_WIFI) };
      // Un'azione o un avviso pesano come il nome che mostrano (`nomiDi`, SN_FILO_ACCADUTI.NOMI_DI).
      case 'azione':
      case 'notifica':
        switch (ev.nomiDi) {
          case 'scaricati': return { ...NOMI_SCARICATI };
          case 'bluetooth': return { ...NOMI_BLUETOOTH };
          case 'wifi': return { ...NOMI_WIFI };
          case 'volume': return { ...NOMI_VOLUME };
          case 'pagine': return fonteDiPagine([{}], 'visitate', MOTIVI_VISITATE);
          case 'etichette': return { ...PAGINA_AGITA };
          case 'timer': return ignota('timer.scattato');
          default: return ignota(ev.tipo);
        }
      // Il nome di un timer lo può aver scritto un modello che leggeva una pagina (#592.4).
      default: return ignota((ev && ev.tipo) || '');
    }
  }

  // La riga di una conversazione dell'Editor o dei Mazzi porta il nome del file, del documento o del mazzo, che può averlo
  // scelto un altro; quella dell'Aiuto solo il sito. `scaricato(id)`: se il file del codice con quell'id è scaricato.
  function fonteDellaConversazione({ app, rif } = {}, { scaricato = () => true } = {}) {
    const [primo, id = ''] = String(rif || '').split(':');
    if (app === 'mazzi') return { classe: 2, campo: null, chiave: `mazzi:${rif || ''}`, motivo: 'ho letto il nome di un mazzo' };
    if (app !== 'editor') return null;
    if (primo === 'codice') return scaricato(id) ? { ...NOMI_SCARICATI } : null;
    return fonteDocumento(primo);
  }

  // Le voci del menu dell'account (#1615), coi nomi che un modello usa anche fuori dall'enum: '' se non è nessuna.
  const ALIAS_ACCOUNT = { accedi: 'accedi', entra: 'accedi', login: 'accedi', collega_google: 'collega_google', collega: 'collega_google', esci: 'esci', logout: 'esci' };
  function cosaAccount(a) {
    const k = String((a && (a.cosa ?? a.azione ?? a.operazione)) || '').trim().toLowerCase().replace(/[\s-]+/g, '_');
    return Object.prototype.hasOwnProperty.call(ALIAS_ACCOUNT, k) ? ALIAS_ACCOUNT[k] : '';
  }

  // L'utente che chiede di mandare una segnalazione la nomina: chi non la nomina non l'ha chiesta.
  const CHIESTA_SEGNALAZIONE = /\b(?:segnal\w*|feedback|sviluppator\w*|report\w*|bug)\b|\bdi['’]\s+al\s+team\b|\bal\s+team\s+di\s+filo\b/i;
  // La regola sta in src/shared/allegatiSegnalazione.js; senza il modulo, un campo d'allegato presente basta a chiedere.
  const segnalazioneConAllegati = (a) => {
    const A = global.SN_ALLEGATI_SEGNALAZIONE;
    return A ? A.haAllegati(a) : !!(a && a.allegati && [].concat(a.allegati).length);
  };
  const campiSegnalazione = (a) => {
    if (!global.SN_ALLEGATI_SEGNALAZIONE && typeof require === 'function') { try { require('./allegatiSegnalazione.js'); } catch (_) {} }
    return global.SN_ALLEGATI_SEGNALAZIONE.campi(a);
  };

  // Un comando che si collega a un altro computer porta nel compito testo di autore ignoto, non un file del computer.
  // Decide urlExfil, la stessa regola del controllo delle uscite (#2293); caricato senza, un indirizzo o l'elenco dei
  // programmi di cmdClassify, e senza neanche quello ogni comando conta come uno di rete.
  function scaricaDallaRete(cmd, perimetro) {
    const X = global.SN_URL_EXFIL;
    if (X && typeof X.comandoInRete === 'function') return X.comandoInRete({ comando: cmd, _perimetro: perimetro });
    const re = global.SN_CMD_CLASSIFY && global.SN_CMD_CLASSIFY.PROGRAMMI_RETE;
    const c = String(cmd || '').replace(/[\^"'`]/g, '');
    return /\b[a-z][a-z0-9+-]+:\/\//i.test(c) || !re || re.test(c);
  }

  // L'uscita di un comando prende la classe di ciò che ha letto (#2987), dall'analisi del classificatore, mai dal modello.
  // Nel dubbio la regola di sempre, classe 4; «nessuna fonte» solo per una lettura nota nel perimetro (livello 1).
  const USCITA_DI_UN_COMANDO = Object.freeze({ classe: 4, campo: 'terminale', chiave: 'terminale:uscita', motivo: 'ho letto l\'uscita di un comando' });
  const NOMI_SCARICATI = Object.freeze({ classe: 5, campo: 'terminale', chiave: 'nomi:scaricati', motivo: 'ho letto i nomi dei file scaricati' });
  const NOMI_NEL_MOTIVO = 3;
  const nomeDi = (p) => String(p).split(/[\\/]/).filter(Boolean).pop() || String(p);
  // La chiave di un file letto, uguale per il comando e per LEGGI_DOCUMENTO (uno spostamento vale per le due strade):
  // percorso assoluto, minuscolo dove il disco non distingue le maiuscole. Più file in una chiave sola: uno spostamento
  // scelto per un file non vale per gli altri letti insieme.
  function chiaveDiFile(percorsi, { win = false, maiuscole = false } = {}) {
    const norma = (p) => {
      const s = String(p).normalize('NFC');
      const t = win ? s.replace(/\//g, '\\') : s;
      return maiuscole ? t.toLowerCase() : t;
    };
    return `file:${[].concat(percorsi).map(norma).join('\u0000')}`;
  }
  function fonteDellUscita(cmd, perimetro) {
    const C = global.SN_CMD_CLASSIFY;
    let u = null;
    try { u = C && C.uscitaDi ? C.uscitaDi(cmd, perimetro) : null; } catch (_) { u = null; }
    if (!u) return { ...USCITA_DI_UN_COMANDO };
    const fonti = [];
    const file = u.filter((x) => x.tipo === 'file');
    if (file.length) {
      const trovati = file.filter((x) => x.trovato);
      const letti = [...new Set((trovati.length ? trovati : file).map((x) => x.percorso))];
      const scaricato = file.some((x) => x.scaricato);
      // Il nome di un file lo dice solo se l'hai scelto tu: uno scaricato o uno fuori dalla tua cartella l'ha scelto altri.
      const tuoi = !scaricato && file.every((x) => x.dentro);
      const nomi = letti.slice(0, NOMI_NEL_MOTIVO).map((p) => `«${nomeDi(p)}»`).join(', ');
      const altri = letti.length > NOMI_NEL_MOTIVO ? ` e altri ${letti.length - NOMI_NEL_MOTIVO}` : '';
      fonti.push({
        classe: scaricato ? 5 : 4, campo: 'terminale', chiave: chiaveDiFile(letti, perimetro),
        motivo: scaricato ? 'ho letto un file scaricato' : tuoi ? `ho letto ${nomi}${altri}` : 'ho letto un file fuori dalla tua cartella personale',
      });
    }
    const cartelle = u.filter((x) => x.tipo === 'cartella');
    if (cartelle.length) {
      const scaricato = cartelle.some((x) => x.scaricato);
      fonti.push({
        classe: scaricato ? 5 : 4, campo: 'terminale', chiave: chiaveDiFile([...new Set(cartelle.map((x) => x.percorso))], perimetro),
        motivo: scaricato ? 'ho guardato dentro una cartella che comprende i file scaricati' : 'ho guardato dentro intere cartelle',
      });
    }
    const nomi = u.filter((x) => x.tipo === 'nomi');
    if (nomi.some((x) => x.scaricato)) fonti.push({ ...NOMI_SCARICATI });
    else if (nomi.some((x) => !x.dentro)) fonti.push({ ...USCITA_DI_UN_COMANDO });
    if (fonti.length) return fonti.reduce((a, b) => (b.classe > a.classe ? b : a));
    let livello = 3;
    try { livello = C.classify(cmd, perimetro); } catch (_) { livello = 3; }
    return livello === 1 ? null : { ...USCITA_DI_UN_COMANDO };
  }
  // Ciò che il main ha scritto all'esecuzione (`out.letto`): null o una fonte di classe 4 o 5, altrimenti la regola di sempre.
  function lettoValido(l) {
    if (l === null) return null;
    if (l && typeof l === 'object' && (l.classe === 4 || l.classe === 5) && typeof l.chiave === 'string' && typeof l.motivo === 'string') {
      return { classe: l.classe, campo: 'terminale', chiave: l.chiave, motivo: l.motivo };
    }
    return { ...USCITA_DI_UN_COMANDO };
  }

  // Un comando esce dal computer se nomina un indirizzo che non è il computer stesso, o se usa un programma di rete
  // verso un posto che non sa dire. I nomi risolti dal DNS escono sempre, anche chiesti a un resolver locale.
  // I programmi di rete sono l'elenco di cmdClassify (#2293); senza il modulo ogni comando conta come uno di rete. Qui si
  // cercano segreti che escono: basta che lo dica una delle due letture, il nome ovunque o il comando letto come la shell.
  const usaLaRete = (testo, a) => {
    const re = global.SN_CMD_CLASSIFY && global.SN_CMD_CLASSIFY.PROGRAMMI_RETE;
    return !re || re.test(testo) || scaricaDallaRete(String((a && (a.comando ?? a.command ?? a.cmd)) || ''), a && a._perimetro);
  };
  const DNS = /\b(?:ping|nslookup|dig|whois|traceroute|tracert|resolve-dnsname|test-netconnection)\b/i;
  const HOST_URL = /\b[a-z][a-z0-9+.-]*:\/\/(?:[^\s\/?#@"'`^]*@)?(\[[^\]\s]*\]|[^\s\/:?#@"'`^]*)/gi;
  const HOST_UTENTE = /[\w.+-]+@((?:[\w-]+\.)*[\w-]+)(?=[:\s\/]|$)/g;
  const HOST_NUDO = /(?<![\w@.\/-])((?:[\w-]+\.)+[a-z]{2,}|\d{1,3}(?:\.\d{1,3}){3})(?![\w-])/gi;
  // La regola è quella dei link (src/shared/urlNav.js); senza il modulo ogni indirizzo vale fuori.
  const questoComputer = (host) => !!(global.SN_URL_NAV && global.SN_URL_NAV.questoComputer(host));
  const restaSulComputer = (url) => !!(global.SN_URL_NAV && global.SN_URL_NAV.restaSulComputer(url));
  const URL_INTERO = /\b[a-z][a-z0-9+.-]*:\/\/[^\s"'`^<>|;]+/gi;
  // Il testo che un link o una lettura portano fuori: niente se l'indirizzo è del computer stesso, come un comando (#2255).
  const indirizzoCheEsce = (a) => { const url = indirizzoDi(a); return restaSulComputer(url) ? '' : url; };
  // I client dei database e i login ai registri si collegano al server che nominano (#1312): un database senza
  // server nominato è quello del computer, un login senza registro va al registro pubblico. Una cartella è un socket.
  const CLIENT_DB = /\b(?:mysql|mariadb|mysqldump|psql|pg_dump|pg_dumpall|pg_restore|mongo|mongosh|mongodump|mongorestore|redis-cli|sqlcmd|cqlsh|clickhouse-client)\b/i;
  const LOGIN_REGISTRO = /\b(?:docker|podman|buildah|helm(?:\s+registry)?|oras|skopeo)\s+login\b/i;
  const HOST_OPZIONE = /(?:^|\s)(?:-h|--host|--hostname)(?:=|\s*)["']?([^\s"';|&]+)/g;
  const HOST_VARIABILE = /\b(?:PGHOST|MYSQL_HOST|REDIS_HOST|MONGO_HOST|DB_HOST|DATABASE_HOST)=["']?([^\s"';|&]+)/g;
  function serverNominati(testo) {
    return [...testo.matchAll(HOST_OPZIONE), ...testo.matchAll(HOST_VARIABILE), ...testo.matchAll(HOST_UTENTE)].map((m) => m[1])
      .filter((h) => h && !h.startsWith('/') && !h.startsWith('-'));
  }
  function comandoEsce(testo, a) {
    if (DNS.test(testo)) return true;
    const dagliIndirizzi = [...testo.matchAll(HOST_URL)].map((m) => m[1]).filter(Boolean);
    if (dagliIndirizzi.some((h) => !questoComputer(h))) return true;
    if ([...testo.matchAll(URL_INTERO)].some((m) => !restaSulComputer(m[0]))) return true;
    if (CLIENT_DB.test(testo) && serverNominati(testo).some((h) => !questoComputer(h))) return true;
    if (LOGIN_REGISTRO.test(testo)) {
      const registri = [...[...testo.matchAll(HOST_NUDO)].map((m) => m[1]), ...(testo.match(/\blocalhost\b/gi) || [])];
      return !registri.length || registri.some((h) => !questoComputer(h));
    }
    if (!usaLaRete(testo, a)) return false;
    const altri = [...testo.matchAll(HOST_UTENTE)].map((m) => m[1]);
    if (!dagliIndirizzi.length) altri.push(...[...testo.matchAll(HOST_NUDO)].map((m) => m[1]));
    const nominati = [...dagliIndirizzi, ...altri];
    return !nominati.length || nominati.some((h) => !questoComputer(h));
  }

  // I nomi delle reti conosciute e dei dispositivi abbinati li sceglie chi li gestisce, non l'utente: autori a cui
  // si è già collegato, classe 3 come i mittenti fidati. Quali nomi: SN_SISTEMA.nomiLetti, la stessa regola delle uscite,
  // più il nome vero trovato da quello detto (`_nomeTrovato`, lo scrive il main).
  function nomiDiSistema(a, out, cosa) {
    if (!global.SN_SISTEMA && typeof require === 'function') require('./sistema.js');
    if (!global.SN_SISTEMA.nomiLetti(out).length && !(a && a._nomeTrovato === true)) return null;
    return { ...{ wifi: NOMI_WIFI, bluetooth: NOMI_BLUETOOTH, volume: NOMI_VOLUME }[cosa] };
  }
  const NOMI_VOLUME = Object.freeze({ classe: 3, campo: null, chiave: 'sistema:volume', motivo: 'ho letto i nomi di chi suona, scritti dai siti e dai programmi' });
  const NOMI_WIFI = Object.freeze({ classe: 3, campo: null, chiave: 'sistema:wifi', motivo: 'ho letto i nomi delle reti Wi-Fi, che non hai scritto tu' });
  const NOMI_BLUETOOTH = Object.freeze({ classe: 3, campo: null, chiave: 'sistema:bluetooth', motivo: 'ho letto i nomi dei dispositivi Bluetooth, che non hai scritto tu' });

  function prefBuilt(action, attuali) {
    const P = global.SN_PREF;
    if (!P) return null;
    const chiave = action.chiave ?? action.key ?? action.nome ?? action.name ?? action.preferenza;
    const valore = action.valore ?? action.value ?? action.valoreNuovo ?? action.val;
    return P.buildPreferencePartial(chiave, valore, { attuali: attuali || null });
  }

  const pulsante = (a) => {
    const P = global.SN_PULSANTI_PREFERENZE;
    return P ? P.pulsanteDi(a) : '';
  };
  // La frase del cambio da rimettere, coi valori non di Filo nel riquadro (`_fraseCambioParti`, del main): pezzi che
  // non dicono la frase, o nessun pezzo, e la frase sta tutta nel riquadro come prima (#2648.1). null senza frase.
  function fraseDelCambio(a) {
    const f = String((a && a._fraseCambio) || '').trim();
    if (!f) return null;
    const p = esito().partiDellaRiga(a._fraseCambioParti, f);
    return p ? p.map((x) => (typeof x === 'string' ? x : cit(x.citazione, x.nuda === true))) : [cit(f, true)];
  }
  // Le frasi di cosa cambierebbe il ripristino: un elenco del main, ognuna nel suo riquadro.
  const frasiRipristino = (a) => {
    const f = a && a._ripristino && a._ripristino.frasi;
    return Array.isArray(f) ? f.map(String) : [];
  };

  // Lo stile proposto nell'intervista di benvenuto si imposta senza riquadro (decisione dell'owner, #592.2):
  // `_accoglienza` lo scrive solo il main, quando nel contesto non c'è testo di altri. Torna il testo, o ''.
  function stileDellAccoglienza(action) {
    if (!action || action._accoglienza !== true) return '';
    const built = prefBuilt(action);
    return built && !built.rifiuto && built.testo && built.partial && 'agentStyle' in built.partial ? built.testo : '';
  }

  // Stessa regola per quello che Filo impara su chi è l'utente nel benvenuto (#1297): riga corta e Annulla, senza
  // riquadro, finché nel contesto non c'è testo di altri. Torna il testo, o ''.
  function lezioneDellAccoglienza(action) {
    if (!action || action._accoglienza !== true) return '';
    const l = lezione(action);
    return l.testo && !l.rifiuto ? l.testo : '';
  }

  // Token + valore di un'azione estetica (più sinonimi che un LLM può produrre).
  function estTok(action) {
    return action.token ?? action.nome ?? action.name ?? action.chiave ?? action.elemento;
  }
  function estVal(action) {
    return action.valore ?? action.value ?? action.val ?? action.colore;
  }

  // Le location curate combaciano con ProxyTab.LOCATIONS; ogni altro alpha-2 valido ripiega
  // sul codice maiuscolo: a voce si può chiedere un paese fuori dalla lista.
  const COUNTRY_LABELS = {
    us: 'Stati Uniti', gb: 'Regno Unito', fr: 'Francia', de: 'Germania',
    es: 'Spagna', nl: 'Paesi Bassi', jp: 'Giappone',
  };
  function proxyCountry(action) {
    return action.country ?? action.paese ?? action.codicePaese ?? action.location;
  }
  function countryLabel(c) {
    const code = String(c || '').trim().toLowerCase();
    if (!/^[a-z]{2}$/.test(code)) return '';
    return COUNTRY_LABELS[code] || code.toUpperCase();
  }
  function proxyDomain(action) {
    return action.dominio ?? action.domain ?? action.sito;
  }

  // ── sveglie e timer: da cosa dipende il costo ────────────────────────────
  // `_targets` è l'elenco (già leggibile) di ciò che l'azione colpirebbe
  // DAVVERO: lo calcola il main leggendo la lista, mai l'LLM. Quando manca
  // (registro consultato fuori dal main) i conti tornano null e si ripiega
  // sulla forma della richiesta.
  function targetList(action) {
    return Array.isArray(action && action._targets) ? action._targets : [];
  }
  function targetCount(action) {
    return Array.isArray(action && action._targets) ? action._targets.length : null;
  }
  // La sola voce presa, scritta dal main («Timer “Pasta”»): dice chi anche quando l'utente non l'ha nominato.
  const unaVoce = (list) => (list.length === 1 && typeof list[0] === 'string' && list[0]
    ? list[0].charAt(0).toLowerCase() + list[0].slice(1) : '');
  function wantsAll(action) {
    const v = action && (action.tutte ?? action.tutti ?? action.all);
    if (v === true) return true;
    return /^(true|1|si|sì|yes|tutte|tutti)$/i.test(String(v ?? ''));
  }
  function periodoDetto(action) {
    const vuoto = (v) => v == null || v === '';
    if (action && (!vuoto(action.da) || !vuoto(action.a)) && action._periodo) {
      const quando = (iso) => new Date(iso).toLocaleString('it-IT', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
      const { da, a } = action._periodo;
      return da ? `dal ${quando(da)} al ${quando(a)}` : `fino al ${quando(a)}`;
    }
    const ore = Number(action && action.ore);
    if (Number.isFinite(ore) && ore > 0) return ore === 1 ? 'dell’ultima ora' : `delle ultime ${ore} ore`;
    const giorni = Number(action && action.giorni);
    if (Number.isFinite(giorni) && giorni > 0) return giorni === 1 ? 'dell’ultimo giorno' : `degli ultimi ${giorni} giorni`;
    const p = String((action && (action.periodo || action._nomePeriodo)) || '').toLowerCase();
    if (p === 'oggi') return 'di oggi';
    if (p === 'ieri') return 'di ieri';
    if (p === 'tutto') return 'di sempre';
    return 'dell’ultima ora';
  }
  // La regola del conto sta in src/shared/righeAttivita.js.
  function contoCancellazione(pagine, schede, opts) {
    if (!global.SN_RIGHE_ATTIVITA && typeof require === 'function') require('./righeAttivita.js');
    return global.SN_RIGHE_ATTIVITA.contoCancellazione(pagine, schede, opts);
  }
  function sitoDetto(action) {
    const s = String((action && (action._sito || action.sito)) || '').trim();
    return s ? ` su ${s}` : '';
  }
  function timerRefLabel(action) {
    const kind = String((action && (action.tipo ?? action.kind)) || '').toLowerCase();
    const cosa = /timer/.test(kind) ? 'i timer' : (/svegli|alarm/.test(kind) ? 'le sveglie' : 'sveglie e timer');
    const etichetta = String((action && (action.etichetta ?? action.label ?? action.nome)) || '').trim();
    if (wantsAll(action) && !etichetta) return `TUTTI ${cosa}`;
    if (etichetta) return cit(etichetta);
    return cosa;
  }
  function repeatLabel(action) {
    const M = global.SN_FILO_MEMORY;
    const raw = action && (action.ripeti ?? action.repeat ?? action.giorni);
    if (!raw || !M || !M.formatRepeat) return '';
    return M.formatRepeat(raw);
  }

  // Il nome che l'utente vede sulla carta, non l'id che il modello manda.
  // Il pannello di destra a parole: il nome dello strumento lo dice il catalogo, uno sconosciuto l'ha scritto il modello.
  function descriviPannello(a, fatto) {
    const P = global.SN_PANNELLI_APP;
    const op = String((a && a.operazione) || '').trim().toLowerCase();
    const app = String((a && a.app) || 'editor');
    const id = P ? P.risolvi(app, a && a.elemento) : null;
    const nome = id ? `«${P.nome(app, id)}»` : (a && a.elemento ? `«${String(a.elemento).slice(0, 60)}»` : 'uno strumento');
    if (op === 'aggiungi') return fatto ? `${nome} ora sta nel pannello degli strumenti` : `Mettere ${nome} nel pannello degli strumenti`;
    if (op === 'togli') return fatto ? `${nome} non sta più nel pannello degli strumenti` : `Togliere ${nome} dal pannello degli strumenti`;
    const frasi = {
      apri: ['Aprire il pannello degli strumenti', 'Il pannello degli strumenti è aperto'],
      chiudi: ['Chiudere il pannello degli strumenti', 'Il pannello degli strumenti è chiuso'],
      blocca: ['Tenere aperto il pannello degli strumenti', 'Il pannello degli strumenti resta aperto e spinge la pagina'],
      sblocca: ['Sbloccare il pannello degli strumenti', 'Il pannello degli strumenti si apre sopra la pagina'],
    }[op] || ['Cambiare il pannello degli strumenti', 'Pannello degli strumenti cambiato'];
    return frasi[fatto ? 1 : 0];
  }

  function descriviCarta(a, fatto) {
    const C = global.SN_CARTE_HOME;
    // Un nome di destra si riconosce solo esatto: «lo scaricamento del file» è una carta di sinistra, non l'Editor.
    const id = C ? C.risolvi(a && a.carta, { esatto: true }) : null;
    const detto = String((a && a.carta) || '').trim();
    // Una chiave («avviso:…») non è un nome da mostrare: la frase resta senza. Un nome non riconosciuto è del modello.
    const def = id ? C.carta(id) || C.tasto(id) || (C.voceSistema && C.voceSistema(id)) : null;
    const nome = def ? [` «${def.titolo}»`] : (detto && !/^[a-z]+:/.test(detto) ? [' ', cit(detto.length > 60 ? `${detto.slice(0, 59)}…` : detto)] : []);
    const op = String((a && (a.operazione ?? a.op)) || '').toLowerCase();
    const frase = (prima, dopo) => (fatto ? piatto([prima, ...nome, dopo]) : [prima, ...nome, dopo]);
    if (op === 'ripristina') return fatto ? 'Carte della home rimesse com\'erano all\'inizio' : 'Rimettere le carte della home com\'erano all\'inizio';
    // Una voce del computer nella griglia (#2781): togliere la nasconde.
    if (def && !C.carta(id) && !C.tasto(id)) {
      if (op === 'togli') return fatto ? frase('Voce', ' nascosta dalla home') : frase('Nascondere la voce', ' dalla home');
      if (op === 'rimetti' || op === 'aggiungi') return fatto ? frase('Voce', ' rimessa nella home') : frase('Rimettere la voce', ' nella home');
      return fatto ? frase('Voce', ' spostata') : frase('Spostare la voce', '');
    }
    // Un tasto della griglia (#2372): togliere lo mette nel «+».
    if (def && C.tasto(id)) {
      if (op === 'togli') return fatto ? frase('Tasto', ' messo nel «+»') : frase('Mettere il tasto', ' nel «+»');
      if (op === 'rimetti' || op === 'aggiungi') return fatto ? frase('Tasto', ' rimesso in vista') : frase('Rimettere in vista il tasto', '');
      return fatto ? frase('Tasto', ' spostato') : frase('Spostare il tasto', '');
    }
    if (op === 'togli' && !id) return fatto ? frase('Carta', ' tolta dalla home') : frase('Togliere la carta', ' dalla home');
    if (op === 'togli') return fatto ? frase('Carta', ' tolta dalla home: ora è un\'icona fra le app') : frase('Togliere la carta', ' dalla home');
    if (op === 'rimetti' || op === 'aggiungi') return fatto ? frase('Carta', ' rimessa nella home') : frase('Rimettere la carta', ' nella home');
    return fatto ? frase('Carta', ' spostata nella home') : frase('Spostare la carta', ' nella home');
  }

  // `_nelPiu`: i nomi delle app che la mossa ha mandato nel «+» a griglia piena (#2887.1). Li mette chi scrive l'esito per
  // il modello, così passano dal recinto dei testi salvati (azioniPerModello.js).
  function conNelPiu(fatta, a) {
    const C = global.SN_CARTE_HOME;
    const frase = C && C.fraseNelPiu && a && Array.isArray(a._nelPiu) ? C.fraseNelPiu(a._nelPiu) : '';
    return frase ? `${String(fatta || '').replace(/\.+\s*$/, '')}. Per farle posto, ${frase}` : fatta;
  }

  // L'operazione la riconosce src/shared/barraSiti.js; dove non è caricato (una pagina) resta la parola detta.
  function barraSiti() {
    if (!global.SN_BARRA_SITI && typeof require === 'function') { try { require('./barraSiti.js'); } catch (_) {} }
    return global.SN_BARRA_SITI || null;
  }
  function opBarraSiti(a) {
    const B = barraSiti();
    return B ? B.operazione(a) : String((a && (a.operazione ?? a.op)) || '').trim().toLowerCase();
  }
  // Il percorso del programma che la mossa metterebbe nella barra, o ''. Senza il modulo vale il solo `percorso`.
  function programmaDellaBarra(a) {
    const B = barraSiti();
    if (!B) return String((a && a.percorso) || '').trim();
    const m = B.mossaDaChat(a);
    return m.tipo === 'aggiungi' && m.percorso ? m.percorso : '';
  }
  function sitoDellaBarra(a) {
    const B = barraSiti();
    return B && B.sitoDaMettere ? B.sitoDaMettere(a) : '';
  }
  // Il riquadro di un sito che la porta delle uscite ha segnato, o null: l'indirizzo si legge intero.
  function rischioDelSito(a) {
    const link = a && (a._nonCompare || a._exfil) ? sitoDellaBarra(a) : '';
    if (!link) return null;
    const perche = a._exfilReason ? ` che ${a._exfilReason}` : '';
    if (a._nonCompare) {
      return [`Mettere fra le app della home un sito${perche ? `${perche}, scritto` : ' scritto'} a memoria da Filo:\n`, cit(link, true), `\n\n${RISCHIO_INVENTATO}`];
    }
    return [`Mettere fra le app della home un sito il cui indirizzo${a._exfilReason ? ` ${a._exfilReason}` : ' porta tuoi dati'}:\n`, cit(link, true),
      '\n\nPotrebbe inviare tuoi dati a un sito esterno: il sito riceve subito una richiesta. Mettilo solo se l\'hai chiesto tu.'];
  }
  // Il programma si mostra col percorso intero: è quello che partirà al clic.
  function descriviBarraSiti(a, fatto) {
    const op = opBarraSiti(a);
    const corto = (t) => { const x = String(t || '').replace(/\s+/g, ' ').trim(); return x.length > 80 ? `${x.slice(0, 79)}…` : x; };
    const percorso = programmaDellaBarra(a);
    const detto = a && (a.elemento ?? a.voce);
    // Detto «youtube.com», la riga dice quello: `indirizzo` lo completa il main per la porta delle uscite.
    const completo = a && (a.indirizzo ?? a.url);
    const sito = corto(detto && completo && sitoDellaBarra({ operazione: 'aggiungi', elemento: detto }) === completo ? detto : (completo ?? detto));
    const voce = corto(detto ?? (a && a.indirizzo));
    const frase = (parti) => (fatto ? piatto(parti) : parti);
    if (op === 'elenca') return fatto ? 'Letti i collegamenti della home' : 'Leggere i collegamenti della home';
    // Dell'esito si leggono solo i segni: il nome resta quello detto nella richiesta.
    const B = fatto ? barraSiti() : null;
    const gia = B && B.giaCosi && a && a._output ? B.giaCosi(op, { gia: !!a._output.gia, invariata: !!a._output.invariata }) : '';
    if (gia) {
      const chi = op === 'aggiungi' ? (percorso ? cit(percorso, true) : sito ? cit(sito) : '') : (voce ? cit(voce) : '');
      return frase(chi ? [`${gia} `, chi] : [gia]);
    }
    if (op === 'aggiungi' && percorso) return frase([fatto ? 'Messo fra le app della home il programma ' : 'Mettere fra le app della home il programma ', cit(percorso, true)]);
    if (op === 'aggiungi') return frase([fatto ? 'Messo fra le app della home ' : 'Mettere fra le app della home ', ...(sito ? [cit(sito)] : ['un sito'])]);
    const chi = voce ? [cit(voce)] : ['un collegamento'];
    if (op === 'togli') return frase([fatto ? 'Tolto dalle app della home ' : 'Togliere dalle app della home ', ...chi]);
    if (op === 'rinomina') return frase([fatto ? 'Rinominato fra le app della home ' : 'Rinominare fra le app della home ', ...chi, ...(a && a.nome ? [' in ', cit(corto(a.nome))] : [])]);
    return frase([fatto ? 'Spostato fra le app della home ' : 'Spostare fra le app della home ', ...chi]);
  }

  // Perché la cartella di CERCA_DOCUMENTI esce dal perimetro ('' se ci sta, o se si cerca nelle cartelle di sempre).
  // Si misura la cartella che la ricerca leggerà: `_cartella` la risolve il main come la risolve l'indice ('' = una di
  // serie o nessuna); senza, il nome pulito come lo pulisce lui (#1499).
  function cartellaDocumentiFuori(a) {
    const C = global.SN_CMD_CLASSIFY;
    const pulisci = C && C.pulisciPercorso ? C.pulisciPercorso : (v) => String(v || '').trim();
    const c = pulisci(a && a.cartella);
    if (!c) return '';
    if (!C || !C.fuoriPerimetro) return 'non si sa dove legge';
    if (typeof a._cartella === 'string') return a._cartella ? C.fuoriPerimetro(a._cartella, a._perimetro) : '';
    if (/^(documenti|documents|download|downloads|scaricati|scrivania|desktop)$/i.test(c)) return '';
    return C.fuoriPerimetro(c, a && a._perimetro);
  }

  // Perché LEGGI_DOCUMENTO esce dal perimetro di lettura ('' se ci sta). Senza
  // classificatore non si sa: si chiede.
  function documentoFuori(a) {
    const C = global.SN_CMD_CLASSIFY;
    if (!C || !C.fuoriPerimetro) return 'non si sa dove legge';
    const p = a && (a.percorso ?? a.path ?? a.file ?? a.documento ?? a.nome);
    return C.fuoriPerimetro(p, a && a._perimetro);
  }

  // Cosa fa un comando, a parole (#892): la scrive il modello e apre bottone e
  // popup, sopra il comando vero. È solo testo, il costo non la legge mai.
  // Via i caratteri invisibili o che rigirano il testo; il tetto si vede (…).
  const SPIEGAZIONE_MAX = 300;
  function spiegazioneComando(a) {
    const v = a && (a.spiegazione ?? a.descrizione);
    let t = (typeof v === 'string' ? v : '')
      .replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]+/g, ' ')
      .replace(/\s+/g, ' ').trim();
    const segni = Array.from(t);
    if (segni.length > SPIEGAZIONE_MAX) t = `${segni.slice(0, SPIEGAZIONE_MAX - 1).join('').trimEnd()}…`;
    return t || SPIEGAZIONE_DI_FILO;
  }
  const SPIEGAZIONE_DI_FILO = 'Uso il terminale del computer';
  // La cartella del comando nella conferma, per i comandi di Filo e per quelli scritti a mano: il suo nome può portare
  // una riga o una frase scelta da altri, quindi sta su una riga sola (#1317). null senza cartella; senza la porta del
  // contenuto esterno la cartella non si mostra, piuttosto che mostrarla nuda.
  function cartellaInFrase(cwd) {
    let E = global.SN_ESTERNO;
    if (!E && typeof require === 'function') { try { require('./contenutoEsterno.js'); E = global.SN_ESTERNO; } catch (_) {} }
    const p = E && E.percorsoInFrase ? E.percorsoInFrase(cwd, { aVista: true }) : '';
    return p ? { citazione: p, nuda: true, riga: true } : null;
  }
  const PERCHE_SENZA_CESTINO = 'cancella per sempre, senza passare dal cestino';
  // Il costo del comando col suo perché e i suoi file (#1313): una misura sola per costo, perché e riquadro.
  const VUOTO_COMANDO = Object.freeze({ costo: 3, motivo: '', esce: [], cestino: [], fiducia: [], arrivati: [] });
  function dettaglioComando(a) {
    const C = global.SN_CMD_CLASSIFY;
    const cmd = String((a && (a.comando ?? a.command ?? a.cmd)) || '').trim();
    if (!cmd || !C || !C.costoDettaglio) return VUOTO_COMANDO;
    try { return C.costoDettaglio(cmd, a && a._perimetro); } catch (_) { return VUOTO_COMANDO; }
  }
  // Nel riquadro: quale file esce, quale va nel cestino prima di partire, di quale autore ci si fida. I percorsi e gli
  // autori vengono dal comando scritto dal modello: stanno nei riquadri, mai fra le parole di Filo.
  function partiDelComando(a) {
    const d = dettaglioComando(a);
    const out = [];
    if (d.esce.length) out.push(d.esce.length === 1 ? '\nIl file che esce:\n' : '\nI file che escono:\n', ...d.esce.map((f) => cit(f, true)));
    if (d.cestino.length) out.push(d.cestino.length === 1 ? '\nPrima va nel cestino, perché il comando lo sostituirebbe:\n' : '\nPrima vanno nel cestino, perché il comando li sostituirebbe:\n', ...d.cestino.map((f) => cit(f, true)));
    // Chi riceve la fiducia si nomina sempre (il sito di uno script scaricato compreso); un file nella cartella dei
    // download non ha altro autore che sé stesso.
    const autori = d.fiducia.filter((f) => !String(f.autore).startsWith('file:'));
    if (d.fiducia.length) {
      out.push('\nÈ la prima volta che lanci codice di ',
        ...(autori.length ? autori.flatMap((f, i) => [...(i ? [', '] : []), cit(f.autore, true)]) : ['un file scaricato']),
        ': ti fidi di chi l\'ha scritto? Con la tua conferma sì, e da lì in poi il suo codice ti chiede come il tuo.');
    }
    return out;
  }
  function cancellaColComando(a) {
    const C = global.SN_CMD_CLASSIFY;
    const cmd = String((a && (a.comando ?? a.command ?? a.cmd)) || '');
    return !!(C && C.cancellaPerSempre && C.cancellaPerSempre(cmd, a && a._perimetro));
  }
  const battutoAMano = (ctx) => !!ctx && ctx.aMano === true;
  // Il pezzo del comando che Filo non riconosce, quando il perché della conferma è quello ('' altrimenti, #2873).
  function pezzoIgnoto(a) {
    if (!a || a._nonCompare || a._exfil || a._uscitaComando || cancellaColComando(a)) return '';
    return dettaglioComando(a).pezzo || '';
  }
  // La riga «Perché te lo chiedo» di un comando, per la chat e per il terminale della home: il pezzo è testo del
  // comando e sta citato come lui, mai fra le parole di Filo (#592.7).
  function percheDelComando(a, motivo) {
    const p = pezzoIgnoto(a);
    if (p) return ['\nPerché te lo chiedo: non riconosco ', cit(p, true)];
    return motivo ? [`\nPerché te lo chiedo: ${motivo}`] : [];
  }
  // «Non è reversibile» Filo non lo può dire di un comando che costa 3 solo perché non ne riconosce dei pezzi: tolti
  // quelli (uno alla volta, al posto di ognuno un `echo`) costerebbe meno.
  const AVVISO_NON_RICONOSCIUTO = 'Non riconosco questo comando: non so dire se si può disfare.';
  function avvisoDelComando(a) {
    const C = global.SN_CMD_CLASSIFY;
    if (!C || !pezzoIgnoto(a)) return '';
    let cmd = String(a.comando ?? a.command ?? a.cmd ?? '');
    for (let i = 0; i < 16; i++) {
      let d = null;
      try { d = C.costoDettaglio(cmd, a._perimetro); } catch (_) { return ''; }
      if (d.costo < 3) return AVVISO_NON_RICONOSCIUTO;
      if (!d.pezzo || !cmd.includes(d.pezzo)) return '';
      cmd = cmd.replace(d.pezzo, () => 'echo');
    }
    return '';
  }

  function nomeLeggibile(n) {
    const N = global.SN_NOMI_FILE;
    const s = N ? N.nomeVisibile(n) : String(n == null ? '' : n).replace(/[\u0000-\u001f\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff]/g, '');
    return s.trim();
  }
  function elencoRinomine(a) {
    const proposte = Array.isArray(a && a._proposte) ? a._proposte : [];
    const saltati = Array.isArray(a && a._saltati) ? a._saltati : [];
    const n = proposte.length;
    // I nomi li scelgono chi ha salvato il file e il modello: stanno nell'elenco, una voce per file.
    const t = [`${n === 1 ? 'Rinominare questo file' : `Rinominare questi ${n} file`}:\n`,
      elenco(proposte.map((p) => `«${nomeLeggibile(p && p.prima)}» → «${nomeLeggibile(p && p.nome)}»`))];
    if (saltati.length) {
      t.push('\n\nRestano come sono:\n', elenco(saltati.map((x) => `«${nomeLeggibile(x && x.nome)}»: ${nomeLeggibile(x && x.perche)}`)));
    }
    if (a && a._oltre > 0) t.push(`\n\nNe restano altri ${Number(a._oltre)}: chiedimelo di nuovo dopo questi.`);
    t.push('\n\nL\'estensione non cambia e nessun file viene sovrascritto. Dopo puoi rimettere i nomi di prima con «Annulla».');
    return t;
  }

  const perSempre = (a) => !!(a && a.per_sempre === true);
  // Nomi e cartelle vengono dal disco: stanno nei riquadri, una voce per elemento.
  function descriviEliminazione(a) {
    const file = (Array.isArray(a && a._file) ? a._file : []).filter((f) => f && f.nome);
    const saltati = Array.isArray(a && a._saltati) ? a._saltati : [];
    const per = perSempre(a);
    const quanti = (f) => (f.dentro > 0 ? `con ${f.oltre ? 'più di ' : ''}${f.dentro} ${f.dentro === 1 ? 'elemento' : 'elementi'} dentro` : 'vuota');
    const verbo = per ? 'Cancellare per sempre' : 'Spostare nel cestino';
    let t;
    if (!file.length) t = [per ? 'Cancellare per sempre dei file' : 'Spostare dei file nel cestino'];
    else if (file.length === 1) {
      const f = file[0];
      t = [`${verbo} ${f.tipo === 'cartella' ? `questa cartella, ${quanti(f)}` : 'questo file'}:\n`, cit(nomeLeggibile(f.nome)),
        ...(f.cartella ? ['\nNella cartella:\n', cit(f.cartella, true)] : [])];
    } else {
      t = [`${verbo} questi ${file.length} elementi:\n`,
        elenco(file.map((f) => `${f.percorso || nomeLeggibile(f.nome)}${f.tipo === 'cartella' ? ` (cartella ${quanti(f)})` : ''}`))];
    }
    if (saltati.length) {
      t.push('\n\nRestano dove sono:\n', elenco(saltati.map((x) => `«${nomeLeggibile(x && x.nome)}»: ${nomeLeggibile(x && x.perche)}`)));
    }
    if (a && a._oltre > 0) t.push(`\n\nNe restano altri ${Number(a._oltre)}: chiedimelo di nuovo dopo questi.`);
    const uno = file.length <= 1;
    const cartella = uno && file.length === 1 && file[0].tipo === 'cartella';
    let dopo = 'Li ritrovi nel cestino, se vuoi rimetterli al loro posto.';
    if (uno) dopo = cartella ? 'La ritrovi nel cestino, se vuoi rimetterla al suo posto.' : 'Lo ritrovi nel cestino, se vuoi rimetterlo al suo posto.';
    t.push(per
      ? `\n\nNon ${uno ? 'passa' : 'passano'} dal cestino: non si ${uno ? 'potrà' : 'potranno'} più recuperare.`
      : `\n\n${dopo}`);
    return t;
  }

  const REGISTRY = {
    NAVIGA: {
      // Aprire un link è di norma innocuo → costo 1. ECCEZIONE
      // anti-esfiltrazione: se l'URL trasporta FUORI dati sensibili che il
      // modello aveva nel contesto (taint-match) o ha la forma di un payload di
      // esfiltrazione da origine non fidata (fallback strutturale), sale a
      // costo 2, e dove la risposta è chiedere il popup mostra l'URL. Il flag `_exfil` lo calcola il
      // main (src/main/services/handlers.js → src/shared/urlExfil.js); mai l'LLM.
      // La ricerca dell'Aiuto (`cerca`) porta fuori testo della pagina: costo 2, deciso qui una volta sola
      // (#530). Il campo può solo alzare il costo, quindi chi lo forgia non ottiene niente.
      costo: (a) => costoIndirizzo(a, a && a.cerca ? 2 : 1),
      campo: 'web',
      uscita: indirizzoCheEsce,
      describe: (a) => {
        const url = indirizzoDi(a) || 'una pagina';
        const N0 = global.SN_URL_NAV;
        const file = a && typeof a._fileDelComputer === 'string' && N0 && N0.fileDiQuestoComputer && N0.fileDiQuestoComputer(url)
          ? a._fileDelComputer : '';
        if (file) {
          return a._fileNonScritto
            ? ['Aprire in una scheda il file del computer ', cit(file, true), '\n\nIl percorso non l\'hai scritto tu: apri solo se l\'hai chiesto tu.']
            : ['Aprire il file ', cit(file, true)];
        }
        if (a && a._nonCompare) {
          const primo = a._exfilReason ? `Aprire un link che ${a._exfilReason}, scritto a memoria da Filo` : 'Aprire un indirizzo scritto a memoria da Filo';
          return [`${primo}:\n`, cit(url, true), `\n\n${RISCHIO_INVENTATO}`];
        }
        if (a && a._exfil) {
          const why = a._exfilReason ? ` che ${a._exfilReason}` : '';
          return [`Aprire un link${why}:\n`, cit(url, true),
            '\n\nPotrebbe inviare tuoi dati a un sito esterno. Apri solo se l\'hai chiesto tu.'];
        }
        // Le parole della ricerca le sceglie chi la chiede: si mostrano solo se l'indirizzo cerca proprio quelle (#1312).
        const N = global.SN_URL_NAV;
        if (a && typeof a.cerca === 'string' && a.cerca.trim() && N && N.eRicercaDi && N.eRicercaDi(url, a.cerca)) {
          return ['Cercare sul web:\n', cit(a.cerca.trim())];
        }
        return indirizzoDi(a) ? ['Aprire ', cit(url, true)] : 'Aprire una pagina';
      },
    },
    // Mette in chat il bottone del file e basta: ad aprirlo è il clic dell'utente (#947) → resta in chat, costo 0.
    APRI_FILE: {
      costo: 0,
      campo: 'file',
      describe: (a) => {
        const f = String(a.percorso || a.path || '').trim();
        return f ? ['Mostrare in chat il file ', cit(f, true)] : 'Mostrare in chat un file';
      },
    },
    TIMER: {
      costo: 1,
      campo: null,
      describe: (a) => {
        const nome = a.label || a.etichetta;
        return nome ? ['Avviare il timer ', cit(nome)] : 'Avviare un timer';
      },
    },
    // Rinominare file dell'utente (#950): si torna indietro con «Annulla», ma un programma che cercava il file
    // per nome non lo trova più → costo 2. L'elenco vecchio → nuovo lo prepara il main (`_proposte`), mai il modello.
    // I nomi nuovi nascono dall'inizio dei file: tornano in chat come una lettura, anche in attesa dell'OK.
    RINOMINA_FILE: {
      costo: 2,
      campo: 'file',
      fonte: (a, out) => {
        const pieno = (l) => Array.isArray(l) && l.length > 0;
        if (!pieno(a && a._proposte) && !pieno(out.rinominati)) return null;
        return (a && a._daScaricati === true) || out.scaricati === true
          ? { classe: 5, campo: 'file', chiave: 'rinomina:scaricati', motivo: 'ho letto l\'inizio di file scaricati per dar loro un nome' }
          : { classe: 4, campo: 'file', chiave: 'rinomina:file', motivo: 'ho letto l\'inizio dei tuoi file per dar loro un nome' };
      },
      describe: (a) => elencoRinomine(a),
      describeDone: (a) => {
        const fatti = a && a._output && Array.isArray(a._output.rinominati) ? a._output.rinominati : null;
        const n = fatti ? fatti.length : (Array.isArray(a && a._proposte) ? a._proposte.length : 0);
        return n === 1 ? 'Rinominato un file (si rimette com\'era con «Annulla»)' : `Rinominati ${n} file (si rimettono com'erano con «Annulla»)`;
      },
    },
    // #1909 — cancellare un file del computer vuol dire spostarlo nel cestino: si rimedia, costo 2, e chiede sempre con
    // un clic (fuori perimetro). Il «per sempre» non si recupera: costo 4. I file li trova il main (`_file`) prima del
    // gate, mai il modello.
    ELIMINA_FILE: {
      costo: (a) => (perSempre(a) ? 4 : 2),
      campo: 'file',
      dove: (a) => (perSempre(a) ? 'Senza «per sempre» Filo sposta i file nel cestino, da dove si svuotano a mano.' : ''),
      perimetro: () => false,
      perchePerimetro: 'Te lo chiedo sempre, prima di toccare i tuoi file.',
      describe: (a) => descriviEliminazione(a),
      // Senza i nomi: vengono dal disco, e questa frase torna al modello fuori dal recinto. Li dicono riga e bottone.
      describeDone: (a) => {
        const o = (a && a._output) || {};
        const n = Array.isArray(o.eliminati) ? o.eliminati.length : 0;
        if (o.perSempre) return n === 1 ? 'Cancellato per sempre un elemento, senza cestino' : `Cancellati per sempre ${n} elementi, senza cestino`;
        return n === 1 ? 'Spostato nel cestino un elemento (torna al suo posto con «Rimetti»)' : `Spostati nel cestino ${n} elementi (tornano al loro posto con «Rimetti»)`;
      },
    },
    // #1909.2 — il contrario di ELIMINA_FILE: non copre mai un altro file, e un «cancellalo» lo disfa.
    RIMETTI_FILE: {
      costo: 1,
      campo: 'file',
      describe: (a) => {
        const nomi = [].concat((a && (a.percorsi ?? a.percorso ?? a.path ?? a.file ?? a.files)) ?? []).filter((x) => typeof x === 'string' && x.trim());
        if (!nomi.length) return 'Rimettere al suo posto l\'ultima cosa spostata nel cestino';
        return ['Rimettere al suo posto dal cestino:\n', nomi.length === 1 ? cit(nomi[0], true) : elenco(nomi)];
      },
      describeDone: (a) => {
        const n = a && a._output && Array.isArray(a._output.rimessi) ? a._output.rimessi.length : 0;
        return n === 1 ? 'Rimesso dal cestino un elemento' : `Rimessi dal cestino ${n} elementi`;
      },
    },
    SVEGLIA: {
      costo: 1,
      campo: null,
      describe: (a) => {
        const ora = String(a.time || a.orario || '').trim();
        // Un orario di sole cifre resta nella frase: il resto è testo del modello e va nel riquadro.
        if (!ora || /^\d{1,2}(?:[:.]\d{2})?$/.test(ora)) return `Impostare una sveglia ${ora}`.trim();
        return ['Impostare una sveglia ', cit(ora, true)];
      },
    },
    // Cancellare e spostare sveglie e timer dalla chat. Il criterio del costo
    // è QUANTE cose sparirebbero, non come la richiesta è formulata: togliere la
    // sveglia che l'utente ha appena nominato è reversibile a costo zero (la
    // richiede di nuovo) → costo 1, si fa e basta. Cancellarne PIÙ D'UNA con
    // un colpo solo no: "leva tutte le sveglie, sono in ferie" porta via anche
    // quella dell'antibiotico, e chi l'ha detto se ne accorge il giorno dopo →
    // costo 2, e quando si chiede il popup elenca cosa sta per sparire. Il conto (`_targets`) lo
    // fa il main, che ha la lista vera; mai l'LLM. Senza il conto ripieghiamo
    // sulla forma della richiesta ("tutte" → 2), che è il caso prudente.
    CANCELLA_SVEGLIA: {
      costo: (a) => (targetCount(a) > 1 || (targetCount(a) == null && wantsAll(a)) ? 2 : 1),
      campo: null,
      describe: (a) => {
        const list = targetList(a);
        if (list.length) {
          return [`Filo sta per togliere ${list.length === 1 ? 'questa voce' : `queste ${list.length} voci`}:\n`,
            elenco(list), list.length === 1 ? '\n\nUna volta tolta non suonerà più.' : '\n\nUna volta tolte non suoneranno più.'];
        }
        return ['Togliere ', timerRefLabel(a)];
      },
    },
    MODIFICA_SVEGLIA: {
      // Spostare un orario è reversibile (basta rispostarlo) → costo 1.
      // Stesso freno della cancellazione quando il riferimento ne prende più
      // d'una: cambiare in blocco l'orario di cose che l'utente non ha in mente
      // è indistinguibile da un errore di comprensione.
      costo: (a) => (targetCount(a) > 1 ? 2 : 1),
      campo: null,
      describe: (a) => {
        const list = targetList(a);
        // #2097 — Posponi e Ripeti: un numero e un sì, mai testo del modello.
        const come = global.SN_ESITO.ripartenza(a);
        if (come) {
          const ripartire = come.ripeti ? ' con la stessa durata' : come.minuti === 1 ? ' di un minuto' : ` di ${come.minuti} minuti`;
          const verbo = come.ripeti ? 'far ripartire' : 'posporre';
          return list.length > 1
            ? [`Filo sta per ${verbo}${ripartire} queste ${list.length} voci:\n`, elenco(list)]
            : [verbo.charAt(0).toUpperCase() + verbo.slice(1), ' ', unaVoce(list) || timerRefLabel(a), ripartire];
        }
        const when = String(a.orario ?? a.time ?? a.at ?? '').trim();
        const rip = repeatLabel(a);
        const dove = when ? ` alle ${when}` : '';
        const quando = rip ? ` (${rip})` : '';
        if (list.length > 1) {
          // Un orario che non è solo cifre è testo del modello: nel popup va nel riquadro.
          const cifre = !when || /^\d{1,2}(?:[:.]\d{2})?$/.test(when);
          return [`Filo sta per spostare${cifre ? dove : ''}${quando} queste ${list.length} voci:\n`, elenco(list),
            ...(cifre ? [] : ['\n\nNuovo orario:\n', cit(when, true)])];
        }
        const cifre = !when || /^\d{1,2}(?:[:.]\d{2})?$/.test(when);
        return ['Spostare ', timerRefLabel(a), `${cifre ? dove : ''}${quando}`, ...(cifre ? [] : ['\n\nNuovo orario:\n', cit(when, true)])];
      },
    },
    SALVA_APPUNTO: {
      costo: 1,
      campo: 'file',
      describe: () => 'Salvare un appunto',
    },
    SALVA_LEZIONE: {
      // Una memoria entra in ogni conversazione e ci resta, come lo stile: se la
      // propone il modello, l'utente ne conferma il testo esatto (#592). Vuota
      // o oltre il tetto → 1: niente da confermare, il dispatch la respinge. Così anche
      // `_tolta`, che scrive solo il main: dice una riga che l'utente ha tolto (D-65, #1565).
      costo: (a) => { const l = lezione(a); return l.testo && !l.rifiuto && !lezioneDellAccoglienza(a) && !(a && a._tolta === true) ? 2 : 1; },
      campo: null,
      describe: (a) => {
        const l = lezione(a);
        if (!l.testo || l.rifiuto) return 'Ricordare una cosa';
        return ['Filo vuole ricordare una cosa.\n\nTesto esatto:\n', cit(l.testo), `\n\n${RISCHIO_LEZIONE}`];
      },
      describeDone: (a) => `Ricordato: «${lezione(a).testo}»`,
    },
    INVIA_FEEDBACK: {
      // Filo invia un feedback agli sviluppatori a NOME dell'utente (#146.5).
      // Esce dall'app verso un destinatario scelto (Firestore) → costo 2;
      // quando si chiede, il popup mostra il testo che partirebbe.
      costo: 2,
      campo: null,
      uscita: (a) => { const c = campiSegnalazione(a); return [c.titolo, c.testo].join('\n'); },
      // Il prompt fa proporre a Filo la segnalazione quando ammette una mancanza: se l'utente non ha chiesto
      // di segnalare, l'uscita è fuori dal perimetro del compito e chiede, anche a compito pulito.
      // Con degli allegati chiede sempre: le miniature di quello che parte stanno nel riquadro (#1668).
      perimetro: (a, ctx) => !segnalazioneConAllegati(a) && CHIESTA_SEGNALAZIONE.test(String((ctx && ctx.richiesta) || '')),
      perchePerimetro: (a) => (segnalazioneConAllegati(a) ? 'Con degli allegati te lo chiedo sempre: guarda cosa parte.' : ''),
      describe: (a) => {
        // Il popup mostra il testo INTERO, mai una versione tagliata: è quello
        // che parte a nome dell'utente, e un consenso su un testo che non si
        // può leggere per intero non è un consenso. Se è lungo, è il popup a
        // scorrere (src/shared/confirmUi.js), non il testo ad accorciarsi.
        // Il titolo parte con il testo: si vede anche lui, intero.
        const { titolo, testo } = campiSegnalazione(a);
        return ['Inviare questo feedback agli sviluppatori di Filo a tuo nome:\n', ...(titolo ? ['Titolo:\n', cit(titolo), '\nTesto:\n'] : []),
          testo ? cit(testo) : '(vuoto)'];
      },
    },
    CERCA_WEB: {
      // Cercare è leggere, e il risultato resta in chat → costo 0. ECCEZIONE anti-esfiltrazione: se
      // la query trasporta FUORI un segreto (memoria, o ciò che il modello ha
      // letto nel turno) sale a costo 2, e il popup mostra la query. Il
      // flag `_exfil` lo calcola il main (→ urlExfil.js); mai l'LLM.
      costo: (a) => (a && a._exfil ? 2 : 0),
      campo: 'web',
      uscita: (a) => String((a && (a.query ?? a.q ?? a.testo ?? a.text)) || ''),
      fonte: (a, out) => (Array.isArray(out.results) && out.results.length
        ? { classe: 5, campo: 'web', chiave: 'web:ricerca', motivo: 'ho fatto una ricerca sul web' } : null),
      describe: (a) => {
        const q = a.query || a.q || a.testo || a.text || '';
        if (a && a._exfil) {
          const why = a._exfilReason ? ` che ${a._exfilReason}` : '';
          return [`Cercare sul web un testo${why}:\n`, cit(q),
            '\n\nPotrebbe inviare tuoi dati a un motore di ricerca. Cerca solo se l\'hai chiesto tu.'];
        }
        return ['Cercare sul web ', cit(q)];
      },
    },
    // #2272 — come CERCA_WEB: la ricerca porta fuori la sua query, e il main alza il costo se ci viaggia un segreto.
    IMMAGINI_WEB: {
      costo: (a) => (a && a._exfil ? 2 : 0),
      campo: 'web',
      uscita: (a) => ricercaImmaginiDi(a),
      fonte: (a, out) => (Array.isArray(out.immagini) && out.immagini.length
        ? { classe: 5, campo: 'web', chiave: 'web:immagini', motivo: 'ho cercato immagini sul web' } : null),
      describe: (a) => {
        const q = ricercaImmaginiDi(a);
        if (a && a._exfil) {
          const why = a._exfilReason ? ` che ${a._exfilReason}` : '';
          return [`Cercare immagini sul web con un testo${why}:\n`, cit(q),
            '\n\nPotrebbe inviare tuoi dati a un motore di ricerca. Cerca solo se l\'hai chiesto tu.'];
        }
        return ['Cercare immagini di ', cit(q)];
      },
    },
    // Disegnare costa qualche centesimo e non tocca niente dell'utente: si annulla ignorando l'immagine.
    GENERA_IMMAGINE: {
      costo: 1,
      campo: null,
      describe: (a) => ['Disegnare un\'immagine: ', cit(descrizioneImmagineDi(a))],
    },
    // #533 — fissa cosa la richiesta cambierà: non tocca niente dell'utente, stringe soltanto.
    DICHIARA_USCITE: {
      costo: 0,
      campo: null,
      describe: () => 'Dire prima cosa questa richiesta cambierà',
      describeDone: (a) => {
        const P = global.SN_PERIMETRO;
        const l = a && a._output && Array.isArray(a._output.perimetro) ? a._output.perimetro : [];
        return l.length && P ? `Prima di leggere, detto cosa potrà fare: ${l.map(P.etichetta).join('; ')}` : 'Prima di leggere, detto che risponderà soltanto';
      },
    },
    ONBOARDING: {
      // Filo tiene il conto della micro-intervista di benvenuto (#524): spunta
      // le cose che ha scoperto o detto e dichiara quando l'intervista è
      // finita. Non tocca nulla dell'utente — le impostazioni che l'intervista
      // applica passano dalle LORO azioni (IMPOSTA_PREFERENZA, SALVA_LEZIONE),
      // ognuna col proprio costo — e non ha nulla da annullare: chiudere
      // l'accoglienza è quello che l'utente vuole appena dice "basta così", e
      // dalle Preferenze la si rilancia quando vuole. Costo 1.
      costo: 1,
      campo: null,
      describe: (a) => {
        if (a && /^(true|1|si|sì|yes)$/i.test(String(a.autonomia ?? ''))) return 'Mostrarti i livelli di autonomia, da scegliere tu';
        if (a && /^(true|1|si|sì|yes)$/i.test(String(a.privacy ?? ''))) return 'Mostrarti i livelli di privacy, da scegliere tu';
        if (a && (a.fine ?? a.chiudi ?? a.done)) return 'Chiudere l’intervista di benvenuto';
        const ids = Array.isArray(a?.spunta) ? a.spunta : [];
        return ids.length ? ['Segnare come fatto nell’intervista di benvenuto:\n', elenco(ids)] : 'Segnare come fatto nell’intervista di benvenuto';
      },
    },
    CAPACITA_DETTAGLIO: {
      // Filo consulta il proprio manifesto delle capacità per rispondere a "puoi
      // fare X?" (#F2). Sola lettura di dati statici interni, nessun effetto
      // collaterale né uscita verso l'esterno: resta in chat → costo 0.
      costo: 0,
      campo: null,
      describe: (a) => {
        const ids = Array.isArray(a.ids) ? a.ids : (a.id ? [a.id] : []);
        return ids.length ? ['Verificare cosa sa fare Filo:\n', elenco(ids)] : 'Verificare cosa sa fare Filo';
      },
    },
    // #949 — togliere una risposta ricordata non concede niente: il sito torna a chiedere.
    TOGLI_PERMESSO_SITO: {
      costo: 1,
      campo: null,
      describe: (a) => {
        const sito = String((a && (a.sito ?? a.dominio)) || '').trim();
        const p = String((a && a.permesso) || '').trim();
        return [p ? 'Togliere il permesso ' : 'Togliere i permessi ricordati', ...(p ? [cit(p), ' di '] : [' di ']),
          sito ? cit(sito, true) : 'un sito'];
      },
      describeDone: (a) => {
        const tolte = (a && a._output && Array.isArray(a._output.tolte)) ? a._output.tolte : [];
        return tolte.length ? `Tolte le risposte ricordate: ${tolte.join('; ')} (il sito tornerà a chiedere)` : 'Nessuna risposta tolta';
      },
    },
    LEGGI_IMPOSTAZIONI: {
      // #949 — rilegge le impostazioni dell'utente, senza le chiavi: sola lettura, niente esce.
      costo: 0,
      campo: null,
      describe: (a) => {
        const cerca = String((a && (a.cerca ?? a.query ?? a.chiave)) || '').replace(/\s+/g, ' ').trim();
        return cerca ? ['Leggere com\'è impostato ', cit(cerca.slice(0, 60))] : 'Leggere le impostazioni';
      },
      describeDone: (a) => {
        const cerca = String((a && (a.cerca ?? a.query ?? a.chiave)) || '').replace(/\s+/g, ' ').trim();
        return cerca ? `Letto com'è impostato «${cerca.slice(0, 60)}»` : 'Lette le impostazioni';
      },
    },
    LEGGI_GESTIONE: {
      costo: 0,
      campo: null,
      describe: (a) => {
        const cerca = String((a && a.cerca) || '').replace(/\s+/g, ' ').trim();
        return cerca ? ['Leggere in Gestione ', cit(cerca.slice(0, 60))] : 'Leggere le impostazioni di Gestione';
      },
      describeDone: () => 'Lette le impostazioni di Gestione',
    },
    // #2249 — cambia come gira Filo per tutti, coi poteri dell'owner. `_gestione` (valore di adesso, valore nuovo, se
    // toglie un controllo) lo scrive il main prima del gate, mai il modello.
    IMPOSTA_GESTIONE: {
      costo: 3,
      campo: null,
      difesa: (a) => !(a && a._gestione && a._gestione.allenta === false),
      dove: (a) => (a && a._gestione && a._gestione.dove) || '',
      perimetro: () => false,
      perchePerimetro: 'Le impostazioni di Gestione te le chiedo sempre prima di cambiarle.',
      describe: (a) => {
        const g = a && a._gestione;
        if (!g) return 'Cambiare un\'impostazione di Gestione';
        const testa = g.libero ? [`Cambiare in Gestione: ${g.nome}.\n\nNuovo:\n`, cit(g.dopo), '\n\nAdesso:\n', cit(g.prima)]
          : [`Cambiare in Gestione: ${g.nome} → ${g.dopo}.\n\nAdesso: ${g.prima}.`];
        return [...testa, ...(g.aiuto ? [`\n\n${g.aiuto}`] : []), ...(g.nota ? [`\n\n${g.nota}`] : [])];
      },
      describeDone: (a) => {
        const o = (a && a._output) || {};
        const g = (a && a._gestione) || {};
        const nome = o.nome || g.nome || 'un\'impostazione';
        return g.libero ? `In Gestione è cambiato «${nome}»` : `In Gestione: ${nome}, da ${o.prima || g.prima} a ${o.dopo || g.dopo}`;
      },
    },
    CERCA_CHAT: {
      // #525 — Filo rilegge il filo per riprendere un discorso di ieri: sola lettura, niente esce → costo 0. Le parole
      // dell'utente e di Filo sono di classe 1; sporcano le pagine visitate, le risposte nate da testo di altri e le
      // parole scritte nell'Aiuto sopra un sito (#1508, le ultime da `daFuori`).
      costo: 0,
      campo: null,
      fonte: (a, out) => {
        const viste = fonteDiPagine(Array.isArray(out.pagine) ? out.pagine : [], 'visitate', MOTIVI_VISITATE);
        const c = Number(out.classeLetta);
        // Quelle del tratto le ha davanti anche una conversazione nuova: `ereditata` toglie quella strada dal «no».
        const risposte = Number.isInteger(c) && c > 1 && c <= 5
          ? { classe: c, campo: null, chiave: 'filo:altra-chat', motivo: c === 2 ? 'ho riletto risposte di altre conversazioni nate dai tuoi file' : 'ho riletto risposte di altre conversazioni nate da testo scritto da altri', ...(out.tratto ? { ereditata: true } : {}) }
          : null;
        return viste && (!risposte || viste.classe >= risposte.classe) ? viste : risposte;
      },
      describe: (a) => {
        const q = String((a && (a.query ?? a.testo)) || '').trim();
        if (a && a.id && !q) return 'Rileggere una conversazione passata';
        return q ? ['Cercare nel filo ', cit(q)] : 'Cercare nel filo';
      },
    },
    // SPEC-CONTESTO § Tre livelli: sotto una riga del diario c'è il grezzo. Sola lettura → costo 0; pagine e testi
    // arrivati da fuori tornano sospetti come la prima volta (§ Il sospetto non passa nel riassunto).
    ESPANDI_FILO: {
      costo: 0,
      campo: null,
      fonte: (a, out) => {
        if (out && out.esterno) return { classe: 5, campo: 'web', chiave: 'filo:espanso', motivo: 'ho riletto il filo di quelle ore, con pagine e testi arrivati da fuori' };
        const c = Number(out && out.classeLetta);
        return Number.isInteger(c) && c > 1 && c <= 5
          ? { classe: c, campo: null, chiave: 'filo:altra-chat', motivo: c === 2 ? 'ho riletto risposte nate dai tuoi file' : 'ho riletto risposte nate da testo scritto da altri' }
          : null;
      },
      describe: () => 'Rileggere il filo di quelle ore',
    },
    // Un'altra pagina di un esito già arrivato (SPEC-CONTESTO § Gli esiti degli strumenti): sola lettura → costo 0, col
    // sospetto dell'esito da cui viene, che il main tiene con le pagine.
    LEGGI_ESITO: {
      costo: 0,
      campo: null,
      fonte: (a, out) => (out && out.fonte && Number(out.fonte.classe) > 0 ? { ...out.fonte } : null),
      describe: () => 'Leggere il seguito di un esito lungo',
    },
    // #845 — la lista «Aperti per dopo»: l'ha fatta l'utente, ma titoli e indirizzi li hanno scritti i siti che ha
    // scelto di tenere (classe 3, come i siti segnati da lui). Sola lettura, niente esce → costo 0.
    CERCA_SALVATE: {
      costo: 0,
      campo: null,
      fonte: (a, out) => (Array.isArray(out.pagine) && out.pagine.length
        ? { classe: 3, campo: 'web', chiave: 'salvate:titoli', motivo: 'ho letto i titoli delle pagine che hai salvato per dopo, scritti dai siti' }
        : null),
      describe: (a) => {
        const q = String((a && (a.cerca ?? a.query ?? a.testo)) || '').replace(/\s+/g, ' ').trim();
        const quali = a && a.tolte === true ? 'le pagine tolte di recente da «Aperti per dopo»' : 'le pagine salvate per dopo';
        return q ? [`Cercare fra ${quali} `, cit(q.slice(0, 60))] : `Guardare ${quali}`;
      },
    },
    // Come il clic sulla lista: apre la pagina e la toglie, che si rimette salvandola di nuovo → costo 1.
    // L'indirizzo è quello in elenco, mai uno scritto dal modello.
    APRI_SALVATA: {
      costo: 1,
      campo: 'web',
      // Il titolo che torna l'ha scritto il sito, come in CERCA_SALVATE.
      fonte: (a, out) => (out.aperta
        ? { classe: 3, campo: 'web', chiave: 'salvate:titoli', motivo: 'ho letto il titolo di una pagina che hai salvato per dopo, scritto dal sito' }
        : null),
      describe: (a) => {
        const t = String((a && a._titolo) || '').replace(/\s+/g, ' ').trim().slice(0, 80);
        const quale = t ? cit(t) : 'una pagina salvata per dopo';
        return ['Aprire ', quale, a && a.tieni === true ? ', lasciandola in «Aperti per dopo»' : ' e toglierla da «Aperti per dopo»'];
      },
      describeDone: (a) => {
        const o = (a && a._output) || {};
        const titolo = String((a && a._titolo) || '').replace(/\s+/g, ' ').trim().slice(0, 80);
        if (!o.aperta) return 'Pagina salvata non aperta';
        return `Aperta «${titolo || 'la pagina salvata'}»${o.tolta ? ' e tolta da «Aperti per dopo»' : ', ancora in «Aperti per dopo»'}`;
      },
    },
    // #845.1 — come «Rimuovi» nella lista: va fra le tolte di recente, da dove si rimette (anche con l'Annulla della
    // chat) → costo 1. La voce è quella in elenco per id, mai una scritta dal modello.
    TOGLI_SALVATA: {
      costo: 1,
      campo: null,
      fonte: (a, out) => (out.tolta || out.rimessa
        ? { classe: 3, campo: 'web', chiave: 'salvate:titoli', motivo: 'ho letto il titolo di una pagina che hai salvato per dopo, scritto dal sito' }
        : null),
      describe: (a) => {
        const t = String((a && a._titolo) || '').replace(/\s+/g, ' ').trim().slice(0, 80);
        const quale = t ? cit(t) : 'una pagina salvata per dopo';
        return a && a.rimetti === true ? ['Rimettere ', quale, ' in «Aperti per dopo»'] : ['Togliere ', quale, ' da «Aperti per dopo»'];
      },
      describeDone: (a) => {
        const o = (a && a._output) || {};
        const titolo = String(o.titolo || (a && a._titolo) || '').replace(/\s+/g, ' ').trim().slice(0, 80) || 'la pagina';
        if (o.rimessa) return `Rimessa «${titolo}» in «Aperti per dopo»`;
        if (o.tolta) return `Tolta «${titolo}» da «Aperti per dopo»`;
        return a && a.rimetti === true ? 'Pagina non rimessa' : 'Pagina non tolta';
      },
    },
    // #884 — le schede chiuse: titoli e riassunti scritti dai siti (o da un modello che li ha letti).
    SCHEDE_CHIUSE: {
      costo: 0,
      campo: null,
      fonte: (a, out) => fonteSchedeChiuse(Array.isArray(out.schede) ? out.schede.filter(Boolean) : []),
      describe: (a) => {
        const q = String((a && (a.cerca ?? a.query)) || '').replace(/\s+/g, ' ').trim();
        return q ? ['Cercare fra le schede chiuse ', cit(q.slice(0, 60))] : 'Guardare le schede chiuse';
      },
    },
    // Riaprire si disfa chiudendo: costo 1. L'indirizzo è quello dell'archivio, mai uno scritto dal modello.
    RIAPRI_SCHEDA: {
      costo: 1,
      campo: 'web',
      fonte: (a, out) => fonteSchedeChiuse(out.titolo || out.riassunto ? [out] : []),
      describe: (a) => {
        const t = String((a && a._titolo) || '').replace(/\s+/g, ' ').trim().slice(0, 80);
        return ['Riaprire ', t ? cit(t) : 'una scheda chiusa'];
      },
      describeDone: (a) => {
        const o = (a && a._output) || {};
        const t = String((a && a._titolo) || o.titolo || '').replace(/\s+/g, ' ').trim().slice(0, 80);
        if (o.nonRaggiungibile) return `«${t || 'La pagina'}» non risponde più: c'è il suo riassunto`;
        return o.riaperta ? `Riaperta «${t || 'la scheda'}»` : 'Scheda non riaperta';
      },
    },
    LEGGI_FILE: {
      // Filo apre per intero un file dell'EDITOR di cui vede solo il riassunto
      // (#379.5). Sola lettura di dati che sono già in parte nel contesto (i
      // riassunti ci stanno sempre), nessuna scrittura e nessuna uscita → costo 0.
      // Mancava dal registro: senza una voce qui il dispatch rifiuta l'azione,
      // quindi la lettura on-demand dei documenti dell'editor non partiva mai.
      costo: 0,
      campo: 'file',
      fonte: (a, out) => (out.text ? fonteDocumento(a.fileId ?? a.id) : null),
      describe: (a) => {
        const id = a && (a.fileId ?? a.id ?? a.file);
        return id ? ['Leggere per intero un documento dell\'editor ', cit(String(id), true)] : 'Leggere per intero un documento dell\'editor';
      },
    },
    LEGGI_DOCUMENTO: {
      // Filo legge un documento dal DISCO dell'utente — un PDF (bolletta,
      // estratto conto, contratto) o un file di testo — perché l'utente gli ha
      // chiesto di leggerlo. Costo 0: leggere è sempre libero, non modifica niente, non
      // esegue niente, non manda niente fuori dal computer — il testo entra solo
      // nel contesto del modello. Una conferma a ogni documento sarebbe attrito
      // su una cosa che l'utente ha appena chiesto, e una conferma che si accetta
      // sempre smette di essere un controllo. Fuori dal perimetro di lettura
      // (#587: altri dischi, file nascosti, profilo) costo 2, come `cat`. Quello che legge
      // sporca il compito: classe 4, o 5 se il file è scaricato.
      costo: (a) => (documentoFuori(a) ? 2 : 0),
      campo: 'file',
      fonte: (a, out) => {
        if (!out.text) return null;
        // La chiave del file aperto davvero la scrive il main (`chiaveFile`), come per un comando che lo legge (#2987).
        const chiave = typeof out.chiaveFile === 'string' && out.chiaveFile.startsWith('file:') ? out.chiaveFile : `file:${out.documentRead || ''}`;
        return out.scaricato
          ? { classe: 5, campo: 'file', chiave, motivo: 'ho letto un file scaricato' }
          : { classe: 4, campo: 'file', chiave, motivo: 'ho letto un documento dal tuo disco' };
      },
      describe: (a) => {
        const p = a && (a.percorso ?? a.path ?? a.file ?? a.documento);
        const perche = documentoFuori(a);
        const motivo = perche ? [`\nPerché te lo chiedo: ${perche}`] : [];
        return p ? ['Leggere il documento ', cit(p, true), ...motivo] : ['Leggere il documento', ...motivo];
      },
    },
    LEGGI_PAGINA: {
      // Leggere è sola lettura, ma scaricare è una richiesta che esce: costa come aprire lo stesso indirizzo (NAVIGA).
      // La scheda già aperta si legge senza uscire: resta in chat. `_nonCompare` ed `_exfil` li scrive il main, mai l'LLM.
      costo: (a) => costoIndirizzo(a, indirizzoDi(a) ? 1 : 0),
      campo: 'web',
      uscita: indirizzoCheEsce,
      // Chi scrive la pagina è un autore ignoto, anche quando la pagina è una scheda dell'utente.
      fonte: (a, out) => (out && (out.testo || out.text)
        ? { classe: 5, campo: 'web', chiave: 'web:pagina', motivo: out.fonte === 'scheda' ? 'ho letto una pagina aperta in una tua scheda' : 'ho letto una pagina web' }
        : null),
      describe: (a) => {
        const url = indirizzoDi(a);
        if (!url && a && a.scheda) return ['Leggere la pagina aperta nella scheda ', cit(a.scheda)];
        if (a && a._nonCompare) {
          const primo = a._exfilReason ? `Leggere una pagina il cui indirizzo ${a._exfilReason}, scritto a memoria da Filo` : 'Leggere un indirizzo scritto a memoria da Filo';
          return [`${primo}:\n`, cit(url, true), `\n\n${RISCHIO_INVENTATO}`];
        }
        if (a && a._exfil) {
          const why = a._exfilReason ? ` (${a._exfilReason})` : '';
          return [`Filo sta per leggere una pagina il cui indirizzo${why}:\n`, cit(url, true),
            '\n\nPotrebbe inviare tuoi dati a un sito esterno. Conferma solo se l\'hai chiesto tu.'];
        }
        return url ? ['Leggere la pagina ', cit(url, true)] : 'Leggere una pagina';
      },
      describeDone: (a) => {
        const url = indirizzoDi(a);
        return url ? `Letta la pagina ${url}` : 'Letta una pagina';
      },
    },
    TRASCRIVI_MEDIA: {
      // Come LEGGI_PAGINA: scarica un indirizzo (o legge la scheda aperta) e il parlato è testo di uno sconosciuto (#519).
      costo: (a) => costoIndirizzo(a, indirizzoDi(a) ? 1 : 0),
      campo: 'web',
      uscita: indirizzoCheEsce,
      fonte: (a, out) => (out && out.trascrizione
        ? { classe: 5, campo: 'web', chiave: 'web:pagina', motivo: 'ho trascritto un audio dal web' }
        : null),
      describe: (a) => {
        const url = indirizzoDi(a);
        if (!url && a && a.scheda) return ['Trascrivere l\'audio della scheda ', cit(a.scheda)];
        if (a && a._nonCompare) return ['Trascrivere un indirizzo scritto a memoria da Filo:\n', cit(url, true), `\n\n${RISCHIO_INVENTATO}`];
        if (a && a._exfil) {
          const why = a._exfilReason ? ` (${a._exfilReason})` : '';
          return [`Filo sta per scaricare un audio il cui indirizzo${why}:\n`, cit(url, true),
            '\n\nPotrebbe inviare tuoi dati a un sito esterno. Conferma solo se l\'hai chiesto tu.'];
        }
        return url ? ['Trascrivere l\'audio di ', cit(url, true)] : 'Trascrivere un audio';
      },
      describeDone: (a) => {
        const url = indirizzoDi(a);
        return url ? `Trascritto l'audio di ${url}` : 'Trascritto un audio';
      },
    },
    RITAGLIA_VIDEO: {
      // #3076 — scarica il video come TRASCRIVI_MEDIA e ne salva dei pezzi nei Download: ogni file resta lì, da aprire
      // o cancellare. Nell'esito non torna testo del sito, solo tempi e i titoli scelti dal modello.
      costo: (a) => costoIndirizzo(a, indirizzoDi(a) ? 1 : 0),
      campo: 'web',
      uscita: indirizzoCheEsce,
      describe: (a) => {
        const url = indirizzoDi(a);
        const n = Array.isArray(a && a.pezzi) ? a.pezzi.length : 0;
        const quante = n === 1 ? 'una clip' : n ? `${n} clip` : 'delle clip';
        if (!url && a && a.scheda) return [`Tagliare ${quante} dal video della scheda `, cit(a.scheda)];
        // Un video del computer (#3076.1): `_fileDelComputer` e `_fileNonScritto` li scrive il main, mai l'LLM.
        if (a && typeof a._fileDelComputer === 'string' && a._fileDelComputer) {
          return a._fileNonScritto
            ? [`Tagliare ${quante} dal video del computer `, cit(a._fileDelComputer, true), '\n\nIl percorso non l\'hai scritto tu: conferma solo se l\'hai chiesto tu.']
            : [`Tagliare ${quante} dal video `, cit(a._fileDelComputer, true)];
        }
        if (a && a._nonCompare) return ['Tagliare un video da un indirizzo scritto a memoria da Filo:\n', cit(url, true), `\n\n${RISCHIO_INVENTATO}`];
        if (a && a._exfil) {
          const why = a._exfilReason ? ` (${a._exfilReason})` : '';
          return [`Filo sta per scaricare un video il cui indirizzo${why}:\n`, cit(url, true),
            '\n\nPotrebbe inviare tuoi dati a un sito esterno. Conferma solo se l\'hai chiesto tu.'];
        }
        return url ? [`Tagliare ${quante} da `, cit(url, true)] : `Tagliare ${quante} da un video`;
      },
      describeDone: (a) => {
        const n = Array.isArray(a && a._output && a._output.clip) ? a._output.clip.length : 0;
        return n === 1 ? 'Salvata una clip nei Download' : n ? `Salvate ${n} clip nei Download` : 'Nessuna clip salvata';
      },
    },
    VEDI_SCHERMO: {
      // #778 — guardare una finestra non cambia niente: costo 0. Leggere fuori da Filo è un fatto di privacy, quindi
      // la prima lettura di ogni finestra esterna (o di una pagina delicata in Filo) in una richiesta sta fuori dal
      // perimetro e chiede a ogni livello; le letture dopo della stessa finestra partono da sole. `_finestra` e
      // `_approvata` li scrive il main (src/main/services/schermo.js), mai il modello.
      costo: 0,
      campo: null,
      perimetro: (a) => {
        const f = a && a._finestra;
        if (!f) return false;
        return (f.filo === true && !f.delicata) || a._approvata === true;
      },
      perchePerimetro: (a) => (a && a._finestra && a._finestra.delicata
        ? 'Te lo chiedo perché in quella scheda c\'è una pagina delicata.'
        : 'Te lo chiedo la prima volta che guardo una finestra fuori da Filo, a ogni tua richiesta.'),
      fonte: (a, out) => {
        if (out.testo) {
          if (out.filo && !out.web) return null;
          return { classe: 5, campo: null, chiave: 'schermo:finestra', motivo: out.filo ? 'ho guardato una pagina web' : 'ho guardato una finestra fuori da Filo' };
        }
        return Array.isArray(out.elenco) && out.elenco.some((v) => v && !v.filo)
          ? { classe: 5, campo: null, chiave: 'schermo:titoli', motivo: 'ho letto i titoli delle finestre aperte' }
          : null;
      },
      describe: (a) => {
        const f = (a && a._finestra) || {};
        // Il nome è il titolo che sceglie chi ha aperto la finestra (per una scheda, il sito): sta nel riquadro.
        const nome = String(f.nome || (a && a.finestra) || '').trim();
        let quale = nome ? ['la finestra ', cit(nome)] : ['una finestra'];
        if (f.tipo === 'schermo') quale = nome ? [cit(nome)] : ['lo schermo'];
        else if (f.tipo === 'selettore') quale = ['una finestra o lo schermo, che scegli tu nel selettore del sistema'];
        else if (f.filo) quale = nome ? ['la finestra di Filo ', cit(nome)] : ['una finestra di Filo'];
        return ['Filo vuole guardare ', ...quale, typeof quale[quale.length - 1] === 'string' ? '.' : '',
          '\n\nNe cattura l\'immagine e la fa leggere al modello che descrive le immagini, '
          + 'insieme alla tua domanda. Non clicca, non scrive e non salva l\'immagine.'];
      },
      describeDone: (a) => {
        const o = (a && a._output) || {};
        const nome = String(o.finestra || (a && a._finestra && a._finestra.nome) || '').trim();
        if (Array.isArray(o.elenco) && !o.testo) return 'Ho guardato quali finestre sono aperte';
        if (!nome) return 'Ho guardato lo schermo';
        return o.tipo === 'schermo' ? `Ho guardato «${nome}»` : `Ho guardato la finestra «${nome}»`;
      },
    },
    // #781 — un gesto alla volta in un'altra applicazione: il costo è il livello di targetClassify sul controllo risolto
    // (1 parte, 2 chiede l'OK, 3 vuole «conferma»); il pavimento lo ferma il main prima di arrivare qui.
    USA_COMPUTER: {
      costo: (a) => costoAltraApp(a),
      campo: null,
      parola: (a) => costoAltraApp(a) === 3,
      // #1007 — un'applicazione mai usata chiede la prima volta, anche per un gesto che da solo partirebbe.
      perimetro: (a) => !(altraApp(a) && altraApp(a).primaVolta),
      perchePerimetro: 'Te lo chiedo perché Filo non ha ancora usato questa applicazione.',
      // Quello che Filo scrive in un'altra applicazione lo riceve lei: passa dalla porta delle uscite (§ 8).
      uscita: (a) => (altraApp(a) && altraApp(a).gesto === 'scrivi' ? String((a && a.testo) ?? '') : ''),
      // I controlli e i titoli di un'altra applicazione li ha scritti chi l'ha fatta, o chi le ha mandato il contenuto.
      fonte: (a, out) => {
        if (out.letta && out.albero) return { classe: 5, campo: null, chiave: 'altreApp:finestra', motivo: 'ho letto una finestra di un\'altra applicazione' };
        return Array.isArray(out.elenco) && out.elenco.length
          ? { classe: 5, campo: null, chiave: 'altreApp:titoli', motivo: 'ho letto i titoli delle finestre aperte' } : null;
      },
      describe: descriviAltraApp,
      describeDone: descriviAltraAppFatto,
    },
    CERCA_DOCUMENTI: {
      // #947 — Filo cerca fra i documenti dell'utente per contenuto, nell'indice che tiene sul computer. Sola lettura
      // come LEGGI_DOCUMENTO: costo 0 nelle cartelle dell'elenco e nella cartella personale, 2 se la cartella chiesta
      // sta fuori (#587). Gli squarci dei candidati sono testo di altri: sporcano il compito come un documento letto.
      costo: (a) => (cartellaDocumentiFuori(a) ? 2 : 0),
      campo: 'file',
      fonte: (a, out) => {
        const r = out && Array.isArray(out.risultati) ? out.risultati : [];
        if (!r.length) return null;
        return out.scaricato
          ? { classe: 5, campo: 'file', chiave: `ricerca:${out.cercato || ''}`, motivo: 'ho letto pezzi di file scaricati' }
          : { classe: 4, campo: 'file', chiave: `ricerca:${out.cercato || ''}`, motivo: 'ho letto pezzi dei documenti sul tuo disco' };
      },
      describe: (a) => {
        const q = String((a && (a.cosa ?? a.query ?? a.testo)) || '').trim();
        // La cartella che si leggerà davvero, se il main l'ha risolta: «"/etc» del modello è /etc.
        const c = String((a && (a._cartella || a.cartella)) || '').trim();
        const perche = cartellaDocumentiFuori(a);
        // Richiesta e cartella le scrive il modello: intere, nel loro riquadro, come nell'Aiuto.
        return ['Cercare fra i tuoi documenti', ...(q ? [' ', cit(q)] : []), ...(c ? [' nella cartella ', cit(c, true)] : []),
          ...(perche ? [`\nPerché te lo chiedo: ${perche}`] : [])];
      },
    },
    LEGGI_TRASPARENZA: {
      // Filo rilegge i propri documenti di trasparenza per rispondere a "perché
      // usi questo modello?", "che fine fanno i miei dati?". Sola lettura di
      // testo statico incluso nell'app, nessuna uscita verso l'esterno → 1.
      costo: 0,
      campo: null,
      describe: (a) => (a && a.doc ? ['Rileggere la pagina di trasparenza ', cit(String(a.doc), true)] : 'Rileggere la pagina di trasparenza'),
    },
    LEGGI_MEMORIA: {
      // #2536.1 — la stessa memoria che la chat ha di solito nel CONTESTO: sola lettura, niente esce.
      costo: 0,
      campo: null,
      describe: () => 'Rileggere la memoria',
      describeDone: () => 'Riletta la memoria',
    },
    EVENTO_CALENDARIO: {
      costo: 1,
      campo: null,
      describe: (a) => {
        const t = a.title || a.titolo;
        return t ? ["Creare l'evento ", cit(t)] : 'Creare un evento';
      },
      // La finisce l'UTENTE con un click in chat: senza questa riga, al turno
      // dopo il modello non sa che è successo e tira a indovinare.
      // Senza un programma che apre l'invito l'evento resta nel file: il modello legge quello che legge l'utente (#1294).
      describeDone: (a) => (a && a._output && a._output.nonAperto
        ? `Evento salvato in un file, il calendario non si è aperto: "${a.title || a.titolo || ''}"`
        : `Evento aggiunto al calendario: "${a.title || a.titolo || ''}"`),
    },
    // La prima riga di describe è quella che il diario mostra mentre si aspetta il clic.
    PULISCI_TAB: {
      costo: 2,
      campo: null,
      describe: () => 'Riordinare le schede e archiviare quelle non più utili.\n'
        + 'Le schede archiviate restano nel filo della home, e le ritrovi cercandole lì.',
      describeDone: (a) => {
        const n = Number(a && a._output && a._output.archived) || 0;
        return n ? `Schede riordinate: archiviate ${n} non più utili` : 'Schede riordinate: nessuna da archiviare';
      },
    },
    // Le schede (`_targets`, `_targetIds`) le sceglie il main, mai l'LLM (#413). Una si riapre dal filo della home:
    // costo 1; più d'una insieme è il freno di CANCELLA_SVEGLIA, così dopo una pagina letta «chiudile tutte» chiede.
    // Una bloccata (`_bloccate`, contate dal main) costa 2 anche da sola: l'utente aveva chiesto di tenerla (#2086).
    CHIUDI_SCHEDE: {
      costo: (a) => (targetCount(a) === 1 && !(Number(a && a._bloccate) > 0) ? 1 : 2),
      campo: null,
      describe: (a) => {
        const list = targetList(a);
        const b = Number(a && a._bloccate) || 0;
        const bloccate = !b ? '' : list.length === 1 ? '\n\nL\'avevi bloccata.' : `\n\n${b === 1 ? 'Una l\'avevi bloccata' : `${b} le avevi bloccate`}.`;
        const dove = (a && a._inIncognito ? '\n\nIn incognito non restano nel filo della home.'
          : '\n\nLe pagine chiuse restano nel filo della home, da dove le riapri.') + bloccate;
        if (!list.length) {
          const sito = String((a && (a.sito ?? a.dominio)) || '').trim();
          if (sito) return ['Chiudere le schede di ', cit(sito, true), dove];
          return [`${a && (a.tutte === true || a.tranne) ? 'Chiudere tutte le schede tranne questa' : 'Chiudere delle schede'}${dove}`];
        }
        const MOSTRATE = 15;
        const oltre = list.length > MOSTRATE ? `\n…e altre ${list.length - MOSTRATE}` : '';
        return [`Chiudere ${list.length === 1 ? 'questa scheda' : `queste ${list.length} schede`}:\n`,
          elenco(list.slice(0, MOSTRATE)), `${oltre}${dove}`];
      },
      describeDone: (a) => {
        const out = a && a._output;
        const n = out && Number.isFinite(Number(out.chiuse)) ? Number(out.chiuse) : targetList(a).length;
        // Dopo un OK il modello legge questa riga: le bloccate chiuse e le rimaste aperte (#2086) devono esserci.
        const R = global.SN_RESTANO_APERTE || (typeof require === 'function' ? require('./restanoAperte.js') : null);
        const resto = R && out ? R.frase(out) : '';
        if (!n) return `Nessuna scheda chiusa${resto ? `: ${resto}` : ''}`;
        const sblocco = R ? R.bloccateChiuse({ chiuse: n, bloccate: out && out.bloccate }) : '';
        const bloccate = sblocco ? ` (${sblocco})` : '';
        const dove = a && a._inIncognito ? '' : (n === 1 ? ': resta nel filo della home' : ': restano nel filo della home');
        return `${n === 1 ? 'Chiusa una scheda' : `Chiuse ${n} schede`}${bloccate}${dove}${resto ? `; ${resto}` : ''}`;
      },
    },
    // Cancellare per sempre è costo 4 (#1312).
    CANCELLA_ARCHIVIO: {
      costo: 4,
      campo: null,
      dove: 'Le schede archiviate l\'utente le toglie a mano dalla home: le trova col tasto «Cerca nel filo» fra le app a destra, e col tasto destro su ognuna «Togli dal filo».',
      describe: (a) => (a && a.tutto === true
        ? ["Svuotare l'archivio: tutte le schede chiuse.\nVengono eliminate DEFINITIVAMENTE: non si possono recuperare."]
        : ["Eliminare dall'archivio le schede su ", cit(a.query || a.testo || ''),
          '.\nVengono eliminate DEFINITIVAMENTE: non si possono recuperare.']),
      describeDone: (a) => {
        const n = Number(a && a._output && a._output.eliminate) || 0;
        const quante = `${n} ${n === 1 ? 'scheda' : 'schede'}`;
        return a && a.tutto === true ? `Archivio svuotato: eliminate DEFINITIVAMENTE ${quante}`
          : `Eliminate DEFINITIVAMENTE dall'archivio ${quante} su “${a.query || a.testo || ''}”`;
      },
    },
    // #866 — come in ogni browser: il popup dice quante pagine e di quale periodo, il conto lo fa il main (`_n`).
    // Non tornano più: cancellare per sempre, costo 4.
    CANCELLA_PAGINE: {
      costo: 4,
      campo: null,
      dove: 'Le pagine visitate l\'utente le cancella a mano nella pagina Sicurezza (filo://security/security.html), sezione «Pagine visitate»: l\'ultima ora, oggi o tutte; una o un gruppo alla volta dalla home, col tasto destro su una pagina nel filo, «Togli dal filo».',
      // #866.1 (D-12): toglie anche le schede chiuse del periodo, come un browser; chat e appunti restano.
      describe: (a) => {
        const quali = contoCancellazione(a && a._n, a && a._schede);
        const sito = String((a && (a._sito || a.sito)) || '').trim();
        const coda = 'Filo non le ricorderà più. Le chat restano.';
        return sito ? [`Cancellare ${quali} ${periodoDetto(a)} di questo sito:\n`, cit(sito, true), `\n${coda}`]
          : [`Cancellare ${quali} ${periodoDetto(a)}.\n${coda}`];
      },
      describeDone: (a) => {
        const o = (a && a._output) || {};
        const fatto = contoCancellazione(o.cancellate, o.schede, { fatto: true });
        return fatto ? `Cancellate ${fatto}${sitoDetto(a)} ${periodoDetto(a)}` : `Nessuna pagina visitata${sitoDetto(a)} ${periodoDetto(a)}`;
      },
    },
    // #825.1 — la cache si riempie di nuovo da sola: dura (i siti la prima volta sono più lenti) ma si rimedia.
    SVUOTA_CACHE: {
      costo: 2,
      campo: null,
      dove: 'L\'utente svuota la cache nella pagina Sicurezza (filo://security/security.html), sezione «Pagine visitate», tasto «Svuota la cache».',
      describe: () => 'Svuotare la cache di navigazione: le copie delle pagine che Filo tiene per aprirle più in fretta.\nCookie, accessi e cronologia restano; la prima volta i siti si aprono un po\' più lenti.',
      describeDone: () => 'Cache di navigazione svuotata',
    },
    CANCELLA_MEMORIA: {
      // Cancella tutti i moduli di memoria di Filo (PROFILO, PREFERENZE, espansioni), le lezioni non ancora
      // compattate e le righe nascoste del quaderno. Irreversibile: cancellare per sempre, costo 4.
      costo: 4,
      campo: null,
      dove: 'Le righe della memoria le può togliere l\'utente, una per una, nel quaderno delle memorie (filo://quaderno/quaderno.html); '
        + 'le interviste di benvenuto conservate, con la × accanto a ciascuna in Preferenze (filo://preferences/preferences.html).',
      describe: () => 'Eliminare DEFINITIVAMENTE tutta la memoria di Filo: '
        + 'profilo utente, preferenze apprese, lezioni non ancora salvate e interviste di benvenuto conservate. '
        + 'Filo ripartirà senza ricordare nulla di te.',
      // A cosa fatta, la ricevuta: senza, il bottone confermato ripeteva la domanda («Eliminare…»).
      describeDone: () => 'Memoria di Filo cancellata: profilo utente, preferenze apprese, lezioni e interviste di benvenuto',
    },
    DIMENTICA: {
      // Le righe indicate a voce le risolve il main in `_righe` prima del gate, mai l'LLM. Toglierle le nasconde nel
      // quaderno, da dove si rimettono: costo 1 (decisione dell'owner, #872). Il «per sempre» butta il testo: costo 4.
      // `_larga`: dal diario se ne va più di quello che la frase nomina (un giorno che dice anche altro, più righe): si chiede.
      costo: (a) => (a && a.per_sempre === true ? 4 : (a && a._larga ? 2 : 1)),
      campo: null,
      dove: (a) => (a && a.per_sempre === true ? 'Senza «per sempre» la riga si nasconde, e dal quaderno delle memorie (filo://quaderno/quaderno.html) si cancella per sempre a mano.' : ''),
      describe: (a) => {
        const righe = Array.isArray(a && a._righe) ? a._righe : [];
        if (!righe.length) return 'Dimenticare una cosa';
        const per = a && a.per_sempre === true;
        const una = righe.length === 1;
        const dove = per ? ', e il testo sparisce anche dal quaderno delle memorie.'
          : (una ? '. La ritrovi nascosta nel quaderno delle memorie, se vuoi rimetterla.'
            : '. Le ritrovi nascoste nel quaderno delle memorie, se vuoi rimetterle.');
        return [`Filo sta per ${per ? 'cancellare per sempre' : 'dimenticare'} ${una ? 'questa riga' : `queste ${righe.length} righe`} della sua memoria:\n`,
          elenco(righe), `\n\n${a._larga === 'altro' ? `${una ? 'Dice' : 'Dicono'} anche altro, che se ne va insieme. ` : ''}${una ? 'Non entrerà' : 'Non entreranno'} più nelle conversazioni${dove}`];
      },
      // Il testo cancellato per sempre non entra nel resoconto: da lì tornerebbe al modello e in Cronologia AI (#1872).
      describeDone: (a) => {
        const righe = Array.isArray(a && a._righe) ? a._righe : [];
        if (a && a.per_sempre === true) return `Cancellato per sempre dalla memoria: ${righe.length === 1 ? 'una riga' : `${righe.length} righe`}`;
        return `Dimenticato: ${righe.map((r) => `«${r}»`).join(', ')}`;
      },
    },
    // #1295 — «cancella questa chat» la nasconde: esce dalla home e da ciò che Filo ha davanti, e si rimette (costo 1,
    // decisione dell'owner). Il «per sempre» butta il testo: cancellare per sempre, costo 4. La chat la trova il main.
    TOGLI_CHAT: {
      costo: (a) => (a && a.per_sempre === true ? 4 : 1),
      campo: null,
      dove: (a) => (a && a.per_sempre === true ? `Una conversazione l'utente la cancella per sempre a mano dalla home: tasto destro su un suo messaggio, «${perCancellare(a).voce}»; una nascosta, dal tasto «Cerca nel filo» fra le app a destra: tasto destro sul campo della ricerca, «Mostra le conversazioni nascoste».` : ''),
      describe: (a) => {
        const t = String((a && a._titolo) || '').replace(/\s+/g, ' ').trim().slice(0, 80);
        const quale = a && a._corrente ? 'questa conversazione' : 'la conversazione';
        if (a && a.per_sempre === true) {
          const c = perCancellare(a);
          return [`Cancellare ${c.resta ? 'dal filo ' : ''}per sempre ${quale} `, cit(t || 'senza titolo'),
            `.\nTutti i suoi messaggi spariscono ${c.da}, e Filo non la ritrova più.${c.resta ? ` ${c.resta}` : ''}`];
        }
        return [`Nascondere ${quale} `, cit(t || 'senza titolo'),
          '.\nEsce dalla home e da quello che Filo ricorda; la rimetti cercandola nel filo o chiedendolo a Filo.'];
      },
      describeDone: (a) => {
        const o = (a && a._output) || {};
        const t = String((a && a._titolo) || '').replace(/\s+/g, ' ').trim().slice(0, 80);
        if (o.trovata === false) return 'Conversazione non trovata';
        return `${a && a.per_sempre === true ? 'Cancellata per sempre' : 'Nascosta'} la conversazione «${t || 'senza titolo'}»`;
      },
    },
    RIMETTI_CHAT: {
      costo: 1,
      campo: null,
      describe: (a) => ['Rimettere nel filo la conversazione ', cit(String((a && a._titolo) || 'senza titolo').replace(/\s+/g, ' ').trim().slice(0, 80))],
      describeDone: (a) => {
        const o = (a && a._output) || {};
        if (o.trovata === false) return 'Conversazione nascosta non trovata';
        return `Rimessa nel filo la conversazione «${String((a && a._titolo) || 'senza titolo').replace(/\s+/g, ' ').trim().slice(0, 80)}»`;
      },
    },
    // #1257 — come TOGLI_CHAT: togliere nasconde e si rimette (costo 1, decisione dell'owner del 30/09/2026), «per sempre»
    // cancella (costo 4). Quali voci sono lo trova il main, e il loro contenuto non entra in nessuna frase.
    TOGLI_APPUNTI: {
      costo: (a) => (a && a.per_sempre === true ? 4 : 1),
      campo: null,
      dove: (a) => (a && a.per_sempre === true ? 'L\'utente toglie per sempre le voci a mano da Impostazioni → Sicurezza, «Cronologia appunti»: «Rimuovi» accanto a una voce, «Svuota cronologia» per tutte.' : ''),
      describe: (a) => {
        const q = String((a && a._quali) || 'delle voci');
        if (!(a && a.per_sempre === true)) return `Nascondere dalla cronologia degli appunti ${q}.\nResta sul computer: la rimetti in vista da Impostazioni → Sicurezza, o chiedendolo a Filo.`;
        return `${a._tutto ? 'Svuotare per sempre la cronologia degli appunti:' : 'Cancellare per sempre dalla cronologia degli appunti'} ${q}.\n`
          + 'Spariscono dal computer e Filo non le può rimettere.';
      },
      describeDone: (a) => {
        const o = (a && a._output) || {};
        if (o.trovate === 0) return 'Nessuna voce degli appunti da togliere';
        const q = String((a && a._quali) || 'delle voci');
        return a && a.per_sempre === true ? `Cancellato per sempre dagli appunti: ${q}` : `Nascosto dagli appunti: ${q}`;
      },
    },
    RIMETTI_APPUNTI: {
      costo: 1,
      campo: null,
      describe: (a) => `Rimettere in vista nella cronologia degli appunti ${String((a && a._quali) || 'delle voci')}`,
      describeDone: (a) => {
        const o = (a && a._output) || {};
        return o.trovate === 0 ? 'Nessuna voce nascosta degli appunti da rimettere' : `Rimesso in vista negli appunti: ${String((a && a._quali) || 'delle voci')}`;
      },
    },
    // #3031 — sposta solo la vista della home (o ne apre una), niente cambia e niente esce → costo 0.
    VAI_ALLA_CHAT: {
      costo: 0,
      campo: null,
      dove: 'L\'utente ci arriva a mano dalla home, col tasto «Cerca nel filo» fra le app a destra: tasto destro su un risultato, «Vai a questo punto del filo».',
      describe: (a) => ['Aprire nel filo la conversazione ', cit(String((a && a._titolo) || 'senza titolo').replace(/\s+/g, ' ').trim().slice(0, 80))],
      describeDone: (a) => {
        const o = (a && a._output) || {};
        if (o.trovata === false || o.nascosta) return 'Conversazione non trovata nel filo';
        return `Aperta nel filo la conversazione «${String((a && a._titolo) || 'senza titolo').replace(/\s+/g, ' ').trim().slice(0, 80)}»`;
      },
    },
    CORREGGI_MEMORIA: {
      // Cambia una riga che entra in ogni prompt, come una lezione (#872): il popup mostra prima e dopo. La riga la
      // trova il main (`_righe`); nessuna, più d'una o una correzione che il tetto rifiuta → 1, il dispatch lo dice.
      costo: (a) => {
        const r = Array.isArray(a && a._righe) ? a._righe : [];
        const l = correzione(a);
        return r.length === 1 && l.testo && !l.rifiuto ? 2 : 1;
      },
      campo: null,
      describe: (a) => {
        const r = Array.isArray(a && a._righe) ? a._righe : [];
        const l = correzione(a);
        if (r.length !== 1 || !l.testo || l.rifiuto) return 'Correggere una cosa che Filo ricorda';
        return ['Filo vuole correggere una riga della sua memoria.\n\nPrima:\n', cit(r[0]), '\n\nDopo:\n', cit(l.testo), `\n\n${RISCHIO_LEZIONE}`];
      },
      describeDone: (a) => `Corretto: «${correzione(a).testo}»`,
    },
    IMPOSTA_PREFERENZA: {
      // Costo e freno tolto li dichiara il setter in preferences.js, coi valori di adesso. Preferenza sconosciuta,
      // valore non valido o `rifiuto` → 1: il dispatch la respinge col perché, niente OK a vuoto. Un elenco che
      // resterebbe com'è (`_invariato`, lo mette il main, #949): niente da confermare.
      costo: (a, ctx) => {
        if (a && a._invariato) return 1;
        if (stileDellAccoglienza(a)) return 1;
        const built = prefBuilt(a, ctx && ctx.impostazioni);
        return built && !built.rifiuto ? built.costo : 1;
      },
      campo: null,
      difesa: (a, ctx) => {
        if (a && a._invariato) return false;
        const built = prefBuilt(a, ctx && ctx.impostazioni);
        return !!(built && !built.rifiuto && built.allenta);
      },
      dove: (a) => { const built = prefBuilt(a); return (built && built.dove) || ''; },
      // Il setter legge chiave e valore in ogni forma (false, «spento», off): due proposte che scrivono lo stesso sono una.
      modifica: (a) => { const built = prefBuilt(a); return built && !built.rifiuto ? built : null; },
      // Un setter che vuole sempre l'OK (`chiede` in preferences.js) sta fuori dal perimetro: un clic, a ogni livello.
      perimetro: (a) => {
        if (a && a._invariato) return true;
        const built = prefBuilt(a);
        return !(built && !built.rifiuto && built.chiede);
      },
      perchePerimetro: 'Te lo chiedo sempre prima di accenderla.',
      describe: (a) => {
        const built = prefBuilt(a);
        if (!built || built.rifiuto) return 'Modificare una preferenza';
        // Il popup di conferma spiega COSA Filo sta per fare e, per le
        // impostazioni sensibili (costo 2 o difesa), anche i RISCHI (#183). Il `risk`
        // arriva dal setter in preferences.js, che deve dichiararlo.
        // Un testo libero si mostra per intero: si conferma quello (#592). La
        // prima riga resta corta perché fa anche da bottone.
        // Un valore scritto dal modello (`campo` + `valore` del setter) va nel riquadro, non nell'etichetta.
        const base = built.valore ? [`Filo vuole impostare: ${built.campo} → `, cit(built.valore, true)] : [`Filo vuole impostare: ${built.label}.`];
        const testo = built.testo ? ['\n\nTesto esatto:\n', cit(built.testo)] : [];
        // Il costo del modello scelto per una funzione (#819): lo calcola il main prima della conferma.
        const costo = a && typeof a._costoModello === 'string' && a._costoModello ? [`\n\n${a._costoModello}`] : [];
        // Il modello di adesso (#1602), dal main: chi conferma sa cosa lascia. I nomi vengono dal registro, quindi riquadro.
        const adesso = a && typeof a._modelloAttuale === 'string' && a._modelloAttuale ? ['\n\nAdesso: ', cit(a._modelloAttuale, true)] : [];
        // Il blocco da cui questa voce dipende è spento (#835.2): frase del main, la stessa che il modello legge nell'esito.
        const avviso = a && typeof a._avviso === 'string' && a._avviso ? [`\n\n${a._avviso}`] : [];
        return [...base, ...avviso, ...adesso, ...testo, ...costo, ...(built.risk ? [`\n\n${built.risk}`] : [])];
      },
      // A cosa fatta (esito allo strumento): niente «vuole», niente rischi.
      describeDone: (a) => {
        const stile = stileDellAccoglienza(a);
        if (stile) return `Userò questo stile: «${stile}»`;
        const built = prefBuilt(a);
        if (!built || built.rifiuto) return 'Preferenza modificata';
        if (built.fatto) return built.fatto;
        // Il valore scritto dal modello resta nel riquadro, come nella domanda a cui l'utente ha detto sì.
        const fatta = built.valore ? [`Impostazione applicata: ${built.campo} → `, cit(built.valore, true)] : [`Impostazione applicata: ${built.label}`];
        // #1602 — il modello di una funzione: cosa usa adesso e chi lo serve, come lo dice il main dopo il cambio.
        const m = a && a._output && a._output.modello;
        const ora = m && m.servitoDa ? ['. Ora usa ', cit(m.catena, true), `${m.dove ? ` (${m.dove})` : ''}: `, cit(m.servitoDa, true)] : [];
        return ora.length ? [...fatta, ...ora] : (built.valore ? fatta : fatta[0]);
      },
    },
    // #3072 — arriva a tutti gli utenti: chiede sempre, a ogni livello. `_partenze` lo scrive il main (azioni/partenze.js).
    PARTENZA_PER_TUTTI: {
      costo: 3,
      campo: null,
      perimetro: () => false,
      perchePerimetro: 'Cambia Filo per tutti: te lo chiedo sempre.',
      describe: (a) => {
        const voci = a && Array.isArray(a._partenze) ? a._partenze : [];
        if (!voci.length) return 'Cambiare la partenza di un\'impostazione per tutti';
        return `Cambiare per tutti gli utenti: ${voci.map((v) => `${v.nome}, da ${v.daDetto} a ${v.aDetto}`).join('; ')}.`
          + '\n\nLa prende chi non ha scelto un valore suo. Si annulla in Gestione, Altre impostazioni.';
      },
      describeDone: (a) => `Partenza cambiata per tutti: ${(a && a._output && a._output.etichetta) || 'fatto'}`,
    },
    IMPOSTA_ESTETICA: {
      // Cambio di un token estetico (colore, font, raggio, opacità) su richiesta
      // in chat (#146.4). Reversibile → costo 1: si applica subito, e nella
      // bolla compare un controllo per raffinarlo. ECCEZIONE: se la modifica
      // rende il testo ~uguale allo sfondo (illeggibilità estrema) il costo
      // sale a 2. Il flag `_illegible` lo calcola
      // il main process (ha i token correnti); mai l'LLM.
      costo: (a) => (a && a._illegible ? 2 : 1),
      campo: null,
      describe: (a) => {
        const T = global.SN_THEME_TOKENS;
        const t = T && T.get(estTok(a));
        const label = (t && t.label) || estTok(a) || 'un elemento';
        const val = estVal(a);
        if (a && a._illegible) {
          // Nel popup solo parole di Filo: un token del registro e un colore valido, che non sa dire frasi.
          const nome = (t && t.label) || 'un elemento';
          const valido = t && t.type === 'color' && T.validate && T.validate(estTok(a), val) ? val : 'questo valore';
          return `Cambiare “${nome}” a ${valido} renderebbe il testo `
            + `quasi illeggibile (colore troppo vicino allo sfondo). Applico comunque?`;
        }
        // Il valore è del modello anche quando è valido (un font può essere una frase, #592.21): sta nel riquadro.
        if (t && t.type === 'immagine') {
          if (!val || T.chiedeIlPredefinito(val)) return 'Togliere l\'immagine di sfondo della home';
          return ['Mettere come sfondo della home l\'immagine ', cit(val, true), ' che hai allegato'];
        }
        return [t ? `Cambiare “${label}”` : 'Cambiare ',...(t ? [] : [cit(label, true)]), ...(val ? [' a ', cit(val, true)] : [])];
      },
    },
    ESEGUI_COMANDO: {
      // Filo lancia un comando nel terminale (#146.6). Il costo 0–4 lo dà il comando EFFETTIVO, misurato dal main
      // (mai dall'LLM) con la mappa di src/shared/cmdClassify.js, costoDettaglio (#1313); una sequenza prende il più alto.
      // L'uscita sporca il compito con la classe di ciò che ha letto (fonteDellUscita, #2987); 5 se scarica dal web.
      // Comando assente o classificatore non caricato → 3 per massima cautela.
      // `ctx.aMano`: l'ha battuto l'utente nella home, non incollato; lo dice il main, mai un campo dell'azione.
      costo: (a, ctx) => {
        const C = global.SN_CMD_CLASSIFY;
        const cmd = String((a && (a.comando ?? a.command ?? a.cmd)) || '').trim();
        if (!cmd || !C) return 3;
        // Cancellare senza cestino è un «per sempre» (#1909): costo 4 come ELIMINA_FILE, quindi no dopo una lettura (#1840).
        // Battuto a mano vale 3, un OK (scelta dell'owner, #1909.7): il 4 resta per ciò che lo vale senza cancellare.
        const cancella = cancellaColComando(a);
        if (cancella && !battutoAMano(ctx)) return 4;
        const costo = Math.max(cancella ? 3 : 0, dettaglioComando(a).costo);
        // Un indirizzo che il comando contatta segue la regola di NAVIGA (#2293): `_nonCompare`/`_exfil` li scrive il main.
        return Math.max(costo, costoIndirizzo(a, costo));
      },
      campo: 'terminale',
      parola: (a, ctx) => cancellaColComando(a) && !battutoAMano(ctx),
      dove: (a) => (cancellaColComando(a) || dettaglioComando(a).costo >= 4 ? 'Il comando lo puoi scrivere tu nel terminale della home' : ''),
      // Il comando che si collega fuori dal computer porta fuori il suo testo, come link e ricerca (#530.3): una chiave
      // in un curl o in un git clone passa dagli stessi controlli dei segreti. Uno che resta sul computer (sola lettura,
      // un docker, un .env, un database su localhost) non porta fuori niente e chiede come gli altri (#1312).
      uscita: (a) => {
        const cmd = String((a && (a.comando ?? a.command ?? a.cmd)) || '');
        const C = global.SN_CMD_CLASSIFY;
        if (C && cmd.trim() && C.classify(cmd, a && a._perimetro) === 1) return '';
        const testo = `${cmd}\n${cmd.replace(/[\^"'`]/g, '')}`;
        return comandoEsce(testo, a) ? testo : '';
      },
      fonte: (a, out) => {
        if (out.blocked) return null;
        const t = `${typeof out.stdout === 'string' ? out.stdout : ''}${typeof out.stderr === 'string' ? out.stderr : ''}`;
        if (!t.trim()) return null;
        const cmd = String((a && (a.comando ?? a.command ?? a.cmd)) || '');
        if (scaricaDallaRete(cmd, a && a._perimetro)) return { classe: 5, campo: 'terminale', chiave: 'web:comando', motivo: 'ho scaricato una pagina dal web con un comando' };
        // Vale prima ciò che il main ha misurato all'esecuzione: un perimetro su un'azione tornata dalla pagina non è suo.
        if (Object.prototype.hasOwnProperty.call(out, 'letto')) return lettoValido(out.letto);
        return a && a._perimetro ? fonteDellUscita(cmd, a._perimetro) : { ...USCITA_DI_UN_COMANDO };
      },
      // Il perché della conferma, campo a sé (#2986): lo mostrano il riquadro e l'attesa del modello.
      motivo: (a, ctx) => {
        const cmd = String((a && (a.comando ?? a.command ?? a.cmd)) || '').trim();
        const C = global.SN_CMD_CLASSIFY;
        let perche = '';
        try { perche = (cmd && C && C.costoDettaglio) ? dettaglioComando(a).motivo : ''; } catch (_) {}
        if (a && a._nonCompare) {
          perche = `si collega a un indirizzo scritto a memoria da Filo, che non compare da nessuna parte${a._exfilReason ? ` e ${a._exfilReason}` : ''}. Può portare fuori tuoi dati: conferma solo se l'hai chiesto tu.`;
        } else if (a && a._uscitaComando === 'illeggibile') {
          perche = 'non riesco a leggere a quale sito si collega. Può portare fuori tuoi dati: conferma solo se l\'hai chiesto tu.';
        } else if (a && a._uscitaComando) {
          perche = `oltre all'indirizzo manda al sito un testo scritto da Filo${a._exfilReason ? `, e l'indirizzo ${a._exfilReason}` : ''}. Può contenere tuoi dati: conferma solo se l'hai chiesto tu.`;
        } else if (a && a._exfil) {
          perche = `si collega a un indirizzo che ${a._exfilReason || 'porta dei dati'}. Può inviare tuoi dati a un sito esterno: conferma solo se l'hai chiesto tu.`;
        }
        if (!cancellaColComando(a)) return perche;
        // Battuto a mano, cancellare chiede un OK: se vuole la parola è per altro, e il riquadro deve dirlo.
        return battutoAMano(ctx) && perche && dettaglioComando(a).costo >= 4 ? `${PERCHE_SENZA_CESTINO}; in più ${perche}` : PERCHE_SENZA_CESTINO;
      },
      describe: (a) => {
        const cmd = String((a && (a.comando ?? a.command ?? a.cmd)) || '').trim();
        // DOVE il comando agisce non si legge nel comando: la cartella di lavoro
        // è persistente e la sposta l'assistente da sé (`cd` è costo 1, non
        // chiede niente). Senza dirlo, `wget http://x/authorized_keys` ha lo
        // stesso identico testo nella home — dove è innocuo — e dentro ~/.ssh,
        // dove sovrascrive una chiave. La cartella la inietta il main come
        // `_cwd` (mai l'LLM); il costo non ci si appoggia mai.
        const cwd = cartellaInFrase(a && a._cwd);
        const perche = REGISTRY.ESEGUI_COMANDO.motivo(a);
        // La spiegazione la scrive il modello: sta in un riquadro come il comando, mai fra le parole di Filo (#592.7).
        const sp = spiegazioneComando(a);
        return [sp === SPIEGAZIONE_DI_FILO ? sp : cit(sp, true), '\n\nIl comando, nel terminale:\n', cmd ? cit(cmd, true) : '(comando vuoto)',
          ...(cwd ? ['\nCartella di lavoro:\n', cwd] : []), ...partiDelComando(a), ...percheDelComando(a, perche)];
      },
    },
    // ── proxy per-tab via linguaggio naturale (#152) ──────────────────────────
    // Tutte costo 1: instradare una scheda da un altro paese (o salvare una
    // regola per dominio) è completamente reversibile — "torna in Italia" /
    // "togli la regola" annullano. La separazione del cookie jar è inerente al
    // proxy e l'utente l'ha chiesta esplicitamente; il flusso AUTOMATICO da
    // geo-block (che invece propone quando ci sono login attivi) vive altrove.
    PROXY_TAB: {
      costo: 1,
      campo: 'web',
      describe: (a) => `Aprire questa scheda da ${countryLabel(proxyCountry(a)) || 'un altro paese'}`,
    },
    RIMUOVI_PROXY: {
      costo: 1,
      campo: 'web',
      describe: () => 'Riportare questa scheda alla connessione diretta (Italia)',
    },
    RIMUOVI_PROXY_TUTTE: {
      costo: 1,
      campo: 'web',
      describe: () => 'Riportare tutte le schede instradate da un altro paese alla connessione diretta',
    },
    REGOLA_PROXY_DOMINIO: {
      costo: 1,
      campo: 'web',
      describe: (a) => {
        const d = proxyDomain(a);
        const da = ` da ${countryLabel(proxyCountry(a)) || 'un altro paese'}`;
        return d ? ['Aprire sempre ', cit(d, true), da] : `Aprire sempre questo sito${da}`;
      },
    },
    RIMUOVI_REGOLA_PROXY: {
      costo: 1,
      campo: 'web',
      describe: (a) => {
        const d = proxyDomain(a);
        return ['Togliere la regola "apri sempre da un altro paese" per ', d ? cit(d, true) : 'questo sito'];
      },
    },
    // «Tieni sempre aperto X» (#823): la pulizia delle schede non lo archivia più. Si vede e si toglie in
    // Preferenze → Memoria. `_voce`/`_voci` le risolve il main prima del gate, mai l'LLM.
    TIENI_APERTA: {
      costo: 1,
      campo: 'web',
      describe: (a) => {
        const v = (a && (a._voce || a._detto)) || proxyDomain(a || {});
        return ['Tenere sempre aperto ', v ? cit(v, true) : 'questo sito'];
      },
      describeDone: (a) => `Da ora la pulizia delle schede non archivia ${(a && a._voce) || 'questo sito'}`,
    },
    NON_TENERE_APERTA: {
      costo: 1,
      campo: 'web',
      describe: (a) => {
        const voci = Array.isArray(a && a._voci) ? a._voci : [];
        const v = voci.length ? null : ((a && a._detto) || proxyDomain(a || {}));
        return ['Non tenere più sempre aperto ', voci.length > 1 ? elenco(voci) : voci.length ? cit(voci[0], true) : v ? cit(v, true) : 'questo sito'];
      },
      describeDone: (a) => `La pulizia delle schede può di nuovo archiviare ${(Array.isArray(a && a._voci) && a._voci.join(', ')) || 'questo sito'}`,
    },
    // ── comandi della finestra / barra di Filo via chat (#419) ────────────────
    // L'agente della home aziona i controlli del browser stesso (schermo intero,
    // riduci a icona, menu Impostazioni/App/Account, home) — la stessa cosa che
    // sa già fare l'assistente di pagina. Costo 1: azionare un controllo
    // della finestra è benigno e completamente reversibile (uno schermo intero si
    // toglie, un menu si richiude). Chiudere la finestra o uscire (#2097) porta via anche la chat che l'ha chiesto:
    // costo 2, così lo conferma l'utente. L'Aiuto accanto alla pagina quei due non li ha.
    COMANDO_FINESTRA: {
      costo: (a) => (['close', 'quit'].includes(comandoFinestra(a)) ? 2 : 1),
      campo: null,
      describe: (a) => {
        const cmd = comandoFinestra(a);
        const labels = {
          maximize: 'Ingrandire la finestra di Filo',
          restore: 'Riportare la finestra di Filo alla misura di prima',
          normal_window: 'Aprire una finestra normale di Filo',
          close: 'Chiudere questa finestra di Filo, con le sue schede',
          quit: 'Uscire da Filo e chiudere tutte le sue finestre',
          download_pause: 'Mettere in pausa uno scaricamento',
          download_resume: 'Riprendere uno scaricamento',
          download_cancel: 'Annullare uno scaricamento',
          download_link: 'Copiare il collegamento di uno scaricamento',
          fullscreen: 'Mettere o togliere lo schermo intero',
          minimize: 'Ridurre a icona la finestra di Filo',
          home: 'Aprire la home di Filo',
          settings: 'Aprire il menu Impostazioni',
          apps: 'Aprire il menu App',
          account: 'Aprire il menu Account',
          aiuto: 'Aprire l\'Aiuto sulla scheda davanti',
          sidebar: 'Aprire la barra laterale',
          sidebar_close: 'Chiudere la barra laterale',
          tastiera: 'Aprire la tastiera su schermo',
          tastiera_chiudi: 'Chiudere la tastiera su schermo',
          sidebar_lock: 'Tenere aperta la barra laterale accanto alla pagina',
          sidebar_unlock: 'Sbloccare la barra laterale',
        };
        return labels[cmd] || 'Azionare un comando della finestra di Filo';
      },
      // Con più scaricamenti vale l'ultimo partito: Filo lo dice, senza il nome del file, che è del sito.
      describeDone: (a) => {
        const base = global.SN_ACTION_LEVELS.describe(a);
        const fra = Number(a && a._output && a._output.fra) || 0;
        return fra > 1 ? `${base}: l'ultimo partito dei ${fra} possibili` : base;
      },
    },
    // #1615 — le voci del menu dell'account a parole. Entrare e collegare aprono una pagina dove sceglie l'utente (1);
    // uscire ferma sincronia e segnalazioni finché non si rientra, che si fa con un gesto (2).
    ACCOUNT: {
      costo: (a) => (cosaAccount(a) === 'esci' ? 2 : 1),
      campo: null,
      describe: (a) => ({
        accedi: 'Aprire l\'accesso a Filo con Google',
        collega_google: 'Collegare YouTube, Gmail e Drive nelle schede al tuo account Google',
        esci: 'Uscire dall\'account di Filo',
      }[cosaAccount(a)] || 'Usare il menu dell\'account di Filo'),
      describeDone: (a) => {
        const o = (a && a._output) || {};
        const gia = {
          dentro: 'Eri già dentro Filo col tuo account Google',
          collegato: 'YouTube, Gmail e Drive nelle schede erano già collegati',
          fuori: 'Non eri dentro nessun account di Filo',
        }[o.gia];
        return gia || {
          accedi: 'Aperto l\'accesso a Filo con Google',
          collega_google: 'Aperto il collegamento di YouTube, Gmail e Drive al tuo account Google',
          esci: 'Uscito dall\'account di Filo',
        }[o.voce || cosaAccount(a)] || 'Usato il menu dell\'account';
      },
    },
    // #870 — le carte della home, come le dispone l'utente trascinandole. Costo 1: ogni mossa si annulla con
    // quella opposta, e una carta tolta resta in «altro», da cui si rimette.
    CARTA_HOME: {
      costo: 1,
      campo: null,
      describe: (a) => descriviCarta(a, false),
      describeDone: (a) => conNelPiu(descriviCarta(a, true), a),
    },
    // #1803, #2711 — i collegamenti fra le app della home. Un sito si toglie con un gesto: costo 1. Un programma messo dalla
    // chat parte poi a un clic: costo 3, così lo conferma chi l'ha chiesto e mai solo un testo letto in una pagina.
    // Un sito messo dalla chat si sente chiedere subito l'icona: il suo indirizzo pesa come in SALVA_PER_DOPO.
    BARRA_SITI: {
      costo: (a) => {
        if (opBarraSiti(a) === 'elenca') return 0;
        if (programmaDellaBarra(a)) return 3;
        return sitoDellaBarra(a) ? costoIndirizzo(a, 1) : 1;
      },
      campo: (a) => (programmaDellaBarra(a) ? 'file' : sitoDellaBarra(a) ? 'web' : null),
      uscita: (a) => { const url = sitoDellaBarra(a); return restaSulComputer(url) ? '' : url; },
      describe: (a) => rischioDelSito(a) || descriviBarraSiti(a, false),
      describeDone: (a) => conNelPiu(descriviBarraSiti(a, true), a),
    },
    // ── estetica del CONTENUTO della pagina via chat (#185) ───────────────────
    // Filo cambia l'aspetto del testo della pagina che l'utente sta guardando
    // ("scrivi in grassetto tutti i titoli"). Costo 1: si applica subito, vale
    // SOLO per quella pagina (CSS iniettato live) ed è completamente reversibile
    // (basta ricaricare la pagina, o "togli le modifiche" → RIPRISTINA_STILE_PAGINA).
    // Il CSS prodotto dall'LLM viene SANIFICATO dal main (src/shared/pageRestyle.js)
    // prima dell'iniezione: niente at-rule, url(), graffe o markup.
    STILE_PAGINA: {
      costo: 1,
      campo: 'web',
      describe: (a) => {
        const d = a && (a.descrizione ?? a.description);
        if (d && String(d).trim()) return ["Cambiare l'aspetto della pagina:\n", cit(String(d).trim())];
        return 'Cambiare l\'aspetto del testo della pagina';
      },
    },
    RIPRISTINA_STILE_PAGINA: {
      costo: 1,
      campo: 'web',
      describe: () => 'Togliere le modifiche di stile applicate alla pagina',
    },
    // #756.1 — costo 1: con la privacy massima il sito si dimentica comunque qualche minuto dopo; qui solo subito.
    DIMENTICA_SITO: {
      costo: 1,
      campo: 'web',
      describe: () => 'Dimenticare adesso il sito della scheda (cookie e dati), ricaricando la pagina',
    },
    // ── la disposizione delle icone a parole (#871) ──────────────────────────
    // Costo 1: è lo stesso trascinamento che l'utente fa col mouse, e si disfa allo stesso modo.
    SPOSTA_ICONA: {
      costo: 1,
      campo: null,
      describe: (a) => {
        const D = global.SN_DISPOSIZIONE_ICONE;
        const id = String((a && (a.icona ?? a.id)) || '').trim();
        // Un nome che Filo non conosce l'ha scritto il modello: nel riquadro.
        const nome = D && D.esiste(id) ? `«${D.nome(id)}»` : (id ? cit(id) : 'un\'icona');
        const d = doveDellIcona(a);
        return ['Spostare ', nome, d ? ` ${d}` : ''];
      },
      describeDone: (a) => {
        const D = global.SN_DISPOSIZIONE_ICONE;
        const id = String((a && (a.icona ?? a.id)) || '').trim();
        const nome = D && D.esiste(id) ? D.nome(id) : id;
        return `«${nome}» ora sta ${doveDellIcona(a) || 'al suo nuovo posto'}`;
      },
    },
    // ── il pannello di destra delle app di Filo a parole (#1433) ──────────────
    // Costo 1: è quello che l'utente fa col mouse (aprirlo, bloccarlo, trascinarci dentro o fuori uno strumento), e si
    // disfa allo stesso modo.
    PANNELLO_APP: {
      costo: 1,
      campo: null,
      describe: (a) => descriviPannello(a, false),
      describeDone: (a) => descriviPannello(a, true),
    },
    // ── rimettere com'era un cambio di stato (#867) ─────────────────────────
    // Il costo è quello del cambio da rimettere: `_livelloCambio` lo scrive il main dal registro,
    // sempre, prima del cancello (mai dall'azione del modello). Rimettere com'era un cambio sensibile può
    // riabbassare una difesa (la protezione dell'IP spenta): chiede quanto chiederebbe spegnerla.
    ANNULLA_CAMBIO: {
      costo: (a) => (a && a._livelloCambio === 1 ? 1 : 2),
      campo: null,
      // Toglie un freno solo se rimettere com'era lo allenta (`_allentaCambio`, scritto dal main): riaccendere una
      // protezione la stringe, e dopo una lettura non riceve il no (#1840).
      difesa: (a) => !(a && a._livelloCambio === 1) && !(a && a._allentaCambio === false),
      dove: (a) => (a && typeof a._doveCambio === 'string' ? a._doveCambio : ''),
      describe: (a) => {
        const f = fraseDelCambio(a);
        // Il cambio sta sulla prima riga: è lei a fare da bottone (#1619.5).
        const base = f ? ['Rimettere com\'era prima di: ', ...f] : ['Rimettere com\'era l\'ultimo cambio.'];
        if (a && a._livelloCambio === 1) return base;
        return [...base, '\n\nTocca un\'impostazione di sicurezza, dei modelli o delle spese: conferma solo se l\'hai chiesto tu.'];
      },
      describeDone: (a) => {
        const f = fraseDelCambio(a);
        return f ? ['Rimesso com\'era prima di: ', ...f] : 'Cambio annullato';
      },
    },
    // ── i pulsanti della pagina Preferenze chiesti in chat (#1619) ───────────
    // Le prove suonano e basta: 0. Rifare l'intervista lascia quella di prima da rileggere: 1. Il ripristino si
    // annulla dal segno sulla bolla, e pesa quanto il suo annullo: `_ripristino` (cosa cambia e a che livello) lo
    // scrive il main prima del cancello, con la stessa funzione che poi scrive le impostazioni.
    PULSANTE_PREFERENZE: {
      costo: (a) => {
        const p = pulsante(a);
        if (p.startsWith('prova_')) return 0;
        // L'aspetto si rimette dal segno come un IMPOSTA_ESTETICA: 1.
        if (p !== 'ripristina_tutto') return 1;
        return frasiRipristino(a).length ? 2 : 0;
      },
      campo: null,
      // Toglie un freno solo se le impostazioni di serie ne allentano uno (`_ripristino.allenta`, scritto dal main, #1840).
      difesa: (a) => pulsante(a) === 'ripristina_tutto' && frasiRipristino(a).length > 0
        && !(a && a._ripristino && a._ripristino.livello === 1) && !(a && a._ripristino && a._ripristino.allenta === false),
      dove: (a) => {
        const p = pulsante(a);
        if (p === 'ripristina_tutto') return 'Le impostazioni di serie l\'utente le rimette a mano in Preferenze (filo://preferences/preferences.html), sezione «Ripristina tutto».';
        if (p === 'esporta_dati' || p === 'importa_dati') return 'Esportare e importare i dati l\'utente lo fa a mano nella pagina Sicurezza (filo://security/security.html), coi pulsanti «Esporta» e «Importa».';
        return '';
      },
      // Tutte insieme non si rimettono senza un clic, a nessun livello: un «rimetti com'era» capito male le perderebbe.
      perimetro: (a) => !(pulsante(a) === 'ripristina_tutto' && frasiRipristino(a).length > 0),
      perchePerimetro: 'Rimettere tutte le impostazioni di serie te lo chiedo sempre prima.',
      describe: (a) => {
        const p = pulsante(a);
        if (p === 'prova_suono' || p === 'prova_suoneria') {
          const t = global.SN_PREF && a && a.tono != null ? global.SN_PREF.tonoDa(String(a.tono)) : null;
          const nome = t ? ` «${global.SN_PREF.TONI_ETICHETTE[t]}»` : '';
          return p === 'prova_suono' ? `Far sentire il suono degli avvisi${nome}` : `Far sentire la suoneria di timer e sveglie${nome}`;
        }
        if (p === 'prova_voce') {
          const v = String((a && a.voce) || '').trim();
          return v ? ['Far sentire la voce della lettura ', cit(v.slice(0, 80))] : 'Far sentire la voce della lettura ad alta voce';
        }
        if (p === 'prova_voce_sistema') return 'Far sentire la voce di riserva del sistema';
        if (p === 'ripristina_aspetto') {
          return 'Riportare colori (anche quello delle schede), caratteri e misure dell\'aspetto ai valori di serie. Si rimette com\'era con «annulla» sul segno accanto al tuo messaggio.';
        }
        if (p === 'rifai_intervista') {
          return 'Ricominciare l\'intervista di benvenuto in una home nuova. Quella di prima resta da rileggere in Preferenze.';
        }
        if (p === 'esporta_dati') return 'Esportare tutti i tuoi dati in un file .zip: scegli tu dove salvarlo. Le chiavi API restano fuori.';
        if (p === 'importa_dati') return 'Aprire la scelta del file da importare: prima di scrivere ti mostro cosa contiene e aspetto il tuo sì.';
        if (p === 'ripristina_tutto') {
          const f = frasiRipristino(a);
          if (!f.length) return 'Riportare le impostazioni ai valori di serie: lo sono già tutte';
          const base = [`Riportare ai valori di serie ${f.length === 1 ? 'un\'impostazione' : `${f.length} impostazioni`}:\n`, elenco(f),
            '\n\nRestano le chiavi API, i proxy, la chiave del controllo dei siti pericolosi, il registro dei modelli e l\'autonomia di Filo. Si rimette com\'era con «annulla» sul segno accanto al tuo messaggio.'];
          if (a && a._ripristino && a._ripristino.livello === 1) return base;
          return [...base, '\n\nTocca impostazioni di sicurezza, dei modelli o delle spese: conferma solo se l\'hai chiesto tu.'];
        }
        return 'Usare un pulsante delle Preferenze';
      },
      describeDone: (a) => {
        const o = (a && a._output) || {};
        const p = pulsante(a);
        if (p === 'prova_suono') return `Suonato il suono degli avvisi${o.etichetta ? ` «${o.etichetta}»` : ''}`;
        if (p === 'prova_suoneria') return `Suonata la suoneria${o.etichetta ? ` «${o.etichetta}»` : ''}`;
        if (p === 'prova_voce') return 'Letta una frase con la voce della lettura';
        if (p === 'prova_voce_sistema') return 'Letta una frase con la voce di riserva del sistema';
        if (p === 'ripristina_aspetto') return 'Aspetto riportato ai valori di serie';
        if (p === 'rifai_intervista') return 'Ricominciata l\'intervista di benvenuto in una home nuova';
        if (p === 'esporta_dati') return o.percorso ? ['Dati esportati in ', cit(String(o.percorso))] : 'Dati esportati';
        if (p === 'importa_dati') return 'Aperta la scelta del file da importare nella pagina Sicurezza';
        if (p === 'ripristina_tutto') return 'Impostazioni riportate ai valori di serie';
        return 'Fatto';
      },
    },
    // ── volume, Bluetooth e Wi-Fi del computer (#874) ───────────────────────
    // Spegnere o staccare quello che sta servendo (le cuffie, la tastiera, la rete della chat stessa) è 2; il resto
    // 1, e 1 anche ciò che è già com'è chiesto (`gia`: niente cade). Il costo legge `_richiestaSistema`, che il main scrive sempre prima del cancello con la stessa funzione che
    // poi esegue (src/main/services/comandiSistema.js): quello che si conferma è quello che parte.
    VOLUME: {
      costo: 1,
      campo: null,
      fonte: (a, out) => nomiDiSistema(a, out, 'volume'),
      describe: (a) => {
        const r = (a && a._richiestaSistema) || {};
        if (r.elenca) return 'Guardare le uscite audio e chi suona';
        // #2406 — di un programma o di una scheda sola: il computer resta com'è.
        const di = r.programma ? [' di ', cit(r.programma)] : [' del computer'];
        const chi = r.programma ? cit(r.programma) : 'il computer';
        const parti = [];
        if (r.uscita) parti.push(['Portare l\'audio', ...di, ' su ', cit(r.uscita)]);
        if (r.predefinita) parti.push(['Riportare l\'audio', ...di, ' sull\'uscita del computer']);
        if (r.microfono) parti.push(['Usare il microfono ', cit(r.microfono)]);
        if (r.livello != null) parti.push(['Portare il volume', ...di, ` ${alPercento(r.livello)}`]);
        else if (r.passo != null) parti.push([`${r.passo > 0 ? 'Alzare' : 'Abbassare'} il volume`, ...di]);
        if (r.muto === true) parti.push(['Mettere muto ', chi]);
        if (r.muto === false) parti.push(['Togliere il muto ', ...(r.programma ? ['a ', chi] : ['al computer'])]);
        if (!parti.length) return 'Cambiare il volume del computer';
        const frase = parti.flatMap((p, i) => (i ? ['\n', ...p] : p));
        return frase.every((x) => typeof x === 'string') ? frase.join('') : frase;
      },
    },
    BLUETOOTH: {
      campo: null,
      costo: (a) => {
        const r = a && a._richiestaSistema;
        if (!r || r.errore) return 2;
        // Dimenticato, torna solo riabbinandolo col dispositivo in mano (#2096). I preferiti sono solo un ordine.
        if (r.dimentica) return 3;
        // #2396 — un dispositivo abbinato entra nel computer: una tastiera di un altro scriverebbe al posto dell'utente.
        if (r.abbina) return 3;
        if (r.cerca) return 1;
        // Il nome nel riquadro è solo un'etichetta di Filo (#2395): il sistema non lo vede.
        if (r.preferito != null || r.rinomina != null) return 1;
        // #2398 — una scelta di Filo all'accensione, annullabile dal filo come ogni impostazione.
        if (r.accensione !== undefined) return 1;
        if (r.gia === true) return 1;
        return r.acceso === false || (r.nome && r.collega === false) ? 2 : 1;
      },
      fonte: (a, out) => nomiDiSistema(a, out, 'bluetooth'),
      describe: (a) => {
        const r = (a && a._richiestaSistema) || {};
        const nome = (a && a._nomeSistema) || r.nome;
        if (r.elenca) return 'Leggere i dispositivi Bluetooth abbinati';
        if (r.cerca) return 'Cercare i dispositivi Bluetooth nuovi in vista';
        if (r.nome && r.abbina) {
          const chi = a && a._nomeMostrato ? `${a._nomeMostrato} (${nome})` : nome;
          return ['Abbinare e collegare col Bluetooth ', cit(chi), '\n\nUn dispositivo abbinato si collega da solo quando è vicino: abbina solo quelli che riconosci.'];
        }
        if (r.nome && r.rinomina != null) return r.rinomina ? ['Chiamare ', cit(nome), ' ', cit(r.rinomina), ' nella home'] : ['Ridare a ', cit(nome), ' il nome scelto da Filo'];
        if (r.nome && r.dimentica) {
          // Il nome della riga della home distingue due omonimi; il vero accanto (#2395 r4).
          const chi = a && a._nomeMostrato ? `${a._nomeMostrato} (${nome})` : nome;
          return ['Dimenticare il dispositivo Bluetooth ', cit(chi), '\n\nPer usarlo di nuovo andrà riabbinato, col dispositivo pronto ad abbinarsi.'];
        }
        if (r.nome && r.preferito != null) return r.preferito ? ['Mettere fra i preferiti ', cit(nome)] : ['Togliere dai preferiti ', cit(nome)];
        if (r.nome && r.accensione !== undefined) return ['Quando si accende ', cit(nome), `: ${global.SN_CONST.ACCESI_DETTI[r.accensione] || 'come per gli altri dispositivi'}`];
        if (r.nome && r.collega === false) {
          return ['Scollegare dal Bluetooth ', cit(a && a._nomeMostrato ? `${a._nomeMostrato} (${nome})` : nome), '\n\nSe è una tastiera, un mouse o le cuffie che stai usando, smette di funzionare finché non lo ricolleghi.'];
        }
        // Il nome del dispositivo lo sceglie chi l'ha fatto, o il modello: nel riquadro.
        if (r.nome) return ['Collegare col Bluetooth ', cit(nome)];
        if (r.acceso === true) return 'Accendere il Bluetooth';
        if (r.acceso === false) {
          return 'Spegnere il Bluetooth.\n\nCuffie, casse, tastiere e mouse Bluetooth si scollegano finché non lo riaccendi, dal tasto nella home o chiedendolo a Filo.';
        }
        return 'Cambiare il Bluetooth del computer';
      },
      // Dopo una conferma: quello che è successo, senza i rischi che il popup ha già spiegato.
      describeDone: (a) => {
        const r = (a && a._richiestaSistema) || {};
        const nome = (a && a._nomeSistema) || r.nome;
        if (r.nome && r.dimentica) return `Dimenticato «${nome}»`;
        if (r.nome && r.abbina) return `Abbinato «${nome}»`;
        if (r.cerca) return letturaDetta('cerca');
        if (r.elenca) return letturaDetta('bluetooth');
        if (r.nome && r.preferito != null) return r.preferito ? `«${nome}» fra i preferiti` : `«${nome}» tolto dai preferiti`;
        if (r.nome && r.rinomina != null) return r.rinomina ? `«${nome}» ora si chiama «${r.rinomina}»` : `«${nome}» col nome scelto da Filo`;
        if (r.nome && r.accensione !== undefined) return `Quando si accende «${nome}»: ${global.SN_CONST.ACCESI_DETTI[r.accensione] || 'come per gli altri dispositivi'}`;
        if (r.nome) return r.collega === false ? `Scollegato «${nome}» dal Bluetooth` : `Collegato «${nome}» col Bluetooth`;
        return r.acceso === false ? 'Bluetooth spento' : r.acceso === true ? 'Bluetooth acceso' : 'Bluetooth cambiato';
      },
    },
    WIFI: {
      campo: null,
      costo: (a) => {
        const r = a && a._richiestaSistema;
        if (!r || r.errore) return 2;
        // Dimenticata, ci si ricollega solo con la password (#2096).
        if (r.dimentica) return 3;
        // #2400 — il nome nella home è solo un'etichetta di Filo: il sistema non lo vede.
        if (r.rinomina != null) return 1;
        if (r.gia === true) return 1;
        return r.acceso === false || !!r.nome ? 2 : 1;
      },
      fonte: (a, out) => nomiDiSistema(a, out, 'wifi'),
      describe: (a) => {
        const r = (a && a._richiestaSistema) || {};
        const nome = (a && a._nomeSistema) || r.nome;
        const chi = a && a._nomeMostrato ? `${a._nomeMostrato} (${nome})` : nome;
        if (r.elenca) return 'Leggere le reti Wi-Fi conosciute e quelle in vista';
        if (r.nome && r.rinomina != null) return r.rinomina ? ['Chiamare ', cit(nome), ' ', cit(r.rinomina), ' nella home'] : ['Ridare a ', cit(nome), ' il nome scelto da Filo'];
        if (r.nome && r.dimentica) {
          return ['Dimenticare la rete Wi-Fi ', cit(chi), '\n\nPer ricollegarsi servirà di nuovo la password.'];
        }
        if (r.nome) {
          return ['Collegare il computer alla rete Wi-Fi ', cit(chi), '\n\nPer qualche secondo la connessione di adesso cade: scaricamenti e chiamate in corso possono interrompersi.'];
        }
        if (r.acceso === true) return 'Accendere il Wi-Fi';
        if (r.acceso === false) {
          return 'Spegnere il Wi-Fi.\n\nSenza un cavo il computer resta senza rete, e a parole non potrai riaccenderlo: senza rete Filo non ti sente. Si riaccende dal tasto nella home o dal sistema.';
        }
        return 'Cambiare il Wi-Fi del computer';
      },
      describeDone: (a) => {
        const r = (a && a._richiestaSistema) || {};
        const nome = (a && a._nomeSistema) || r.nome;
        if (r.elenca) return letturaDetta('wifi');
        if (r.nome && r.dimentica) return `Dimenticata la rete Wi-Fi «${nome}»`;
        if (r.nome && r.rinomina != null) return r.rinomina ? `«${nome}» ora si chiama «${r.rinomina}»` : `«${nome}» col nome scelto da Filo`;
        if (r.nome) return `Collegato il computer alla rete Wi-Fi «${nome}»`;
        return r.acceso === false ? 'Wi-Fi spento' : r.acceso === true ? 'Wi-Fi acceso' : 'Wi-Fi cambiato';
      },
    },
    // Costo 1 (#2377): subito, senza domanda; un blocco non voluto costa solo la password.
    BLOCCA_PC: {
      costo: 1,
      campo: null,
      describe: () => 'Bloccare il computer',
    },
    // Costo 1 (#2871): apre una pagina delle impostazioni del sistema, dove sceglie l'utente; niente cambia da solo.
    PROGRAMMA_PREDEFINITO: {
      costo: 1,
      campo: null,
      describe: () => 'Aprire la scelta del programma per le pagine HTML',
    },
    // Costo 1 (#2373): la conferma è la scelta dello schermo, che fa sempre l'utente prima che parta qualunque traccia;
    // poi l'indicatore si vede, i file restano sul computer e «Scarta» li toglie. Fermarla non costa: si decide dopo.
    REGISTRA_SCHERMO: {
      costo: (a) => (a && a.ferma === true ? 0 : 1),
      campo: null,
      describe: (a) => (a && a.ferma === true ? 'Fermare la registrazione dello schermo' : 'Registrare schermo, microfono e telecamera'),
    },
    // ── icone del desktop del computer (#1621) ───────────────────────────────
    // Costo 1: ogni riordino è un cambio del filo, e l'annullo rimette ogni icona dov'era.
    ORDINA_DESKTOP: {
      costo: 1,
      campo: null,
      describe: (a) => {
        const come = new Map([['nome', 'in ordine alfabetico'], ['tipo', 'per tipo'], ['data', 'per data'], ['dimensione', 'per dimensione']]);
        return `Mettere le icone del desktop ${come.get(String((a && a.ordine) || 'nome').trim().toLowerCase()) || 'in ordine'}`;
      },
    },
    // ── zoom della pagina via chat (#686) ────────────────────────────────────
    // Costo 1: è la stessa cosa che fanno Ctrl +/- e Ctrl 0, visibile e
    // reversibile in un tasto.
    // #786 — installare la versione nuova è quello che Filo fa di serie: chiederlo a parole non chiede conferma.
    // #1039 — con una versione già pronta «aggiornati» riavvia Filo, e chiede prima (3: le finestre in incognito si
    // chiudono e non tornano, e «aggiorna» vuol dire anche «ricarica»). `_riavvio` lo scrive il main, mai il modello.
    INSTALLA_AGGIORNAMENTO: {
      costo: (a) => (a && a._riavvio === true ? 3 : 1),
      campo: null,
      describe: (a) => (a && a.annulla === true ? 'Non installare la versione nuova di Filo'
        : a && a._riavvio === true
          ? `Riavviare Filo per installare la versione ${a._versione || 'nuova'}.\n\n`
            + (a._conBarra === true ? 'Ci vuole una decina di secondi, con la barra di avanzamento; poi ' : 'Ci vuole qualche secondo; poi ')
            + 'Filo si riapre da solo con le schede di adesso. Le finestre in incognito si chiudono.'
          : 'Cercare la versione nuova di Filo e scaricarla'),
    },
    ZOOM_PAGINA: {
      costo: 1,
      campo: null,
      describe: (a) => {
        const Z = global.SN_ZOOM;
        const perc = Z ? Z.leggiPercentuale(a && (a.percentuale ?? a.percent ?? a.valore)) : null;
        if (perc != null) return `Portare lo zoom della pagina ${alPercento(Math.round(perc))}`;
        const verso = String((a && (a.verso ?? a.direzione ?? a.direction)) || '').trim().toLowerCase();
        if (verso === 'in') return 'Ingrandire la pagina di un passo';
        if (verso === 'out') return 'Rimpicciolire la pagina di un passo';
        if (verso === 'reset') return 'Riportare la pagina alla dimensione reale (100%)';
        return 'Cambiare lo zoom della pagina';
      },
    },
    // #504 — la traduzione della pagina chiesta a parole: la stessa dell'icona, che si disfa con «Mostra originale». Costa
    // i token della traduzione come il clic; dopo una lettura di testo altrui, al livello Conservativo chiede.
    TRADUCI_PAGINA: {
      costo: 1,
      campo: null,
      describe: (a) => (alOriginale(a) ? 'Rimettere la pagina nella sua lingua originale' : 'Tradurre la pagina in italiano'),
    },
    // #1397 — riparte la scheda che suonava, o si riapre il suo indirizzo: si disfa mettendo in pausa o chiudendo.
    RIPRENDI_AUDIO: {
      costo: 1,
      campo: null,
      describe: (a) => {
        const t = String((a && a._titolo) || '').replace(/\s+/g, ' ').trim().slice(0, 80);
        return t ? ['Far ripartire ', cit(t)] : 'Far ripartire la musica di prima';
      },
    },
    // Si disfa con RIPRENDI_AUDIO.
    PAUSA_AUDIO: {
      costo: 1,
      campo: null,
      describe: (a) => {
        const t = String((a && a._titolo) || '').replace(/\s+/g, ' ').trim().slice(0, 80);
        return t ? ['Mettere in pausa ', cit(t)] : 'Mettere in pausa quello che suona';
      },
    },
    MOSTRA_SCHEDA: {
      costo: 1,
      campo: null,
      describe: (a) => {
        const t = String((a && a._titolo) || '').replace(/\s+/g, ' ').trim().slice(0, 80);
        if (t) return ['Portarti su ', cit(t)];
        if (a && a.verso === 'dopo') return 'Portarti sulla scheda dopo';
        if (a && a.verso === 'recente') return 'Riportarti sulla scheda usata prima';
        return a && a.verso === 'prima' ? 'Portarti sulla scheda prima' : 'Portarti su una scheda aperta';
      },
    },
    // #575, #1656 — dentro una pagina: leggere e navigare partono liberi a ogni livello; il costo di un clic lo leggono le
    // regole fisse sulla pagina (`_bersaglio`, scritto solo dal main in handlers.js): carrello 1, invio e accesso 2, acquisto 3.
    ELEMENTI_PAGINA: {
      costo: 0,
      campo: 'web',
      fonte: fonteAgita,
      // Guardare comprende scorrere (`verso`) e aspettare che compaia un testo (`cerca`): tutte letture.
      describe: (a) => (a && a.url ? ['Guardare la pagina ', cit(a.url, true)] : 'Guardare una pagina aperta'),
      describeDone: () => 'Guardata la pagina',
    },
    CLICCA: {
      costo: (a) => {
        const b = a && a._bersaglio;
        return b && Number.isInteger(b.costo) && b.costo >= 0 && b.costo <= 3 ? b.costo : 0;
      },
      campo: 'web',
      fonte: fonteAgita,
      describe: descriviClic,
      describeDone: (a) => {
        const b = (a && a._bersaglio) || {};
        return b.etichetta ? `Cliccato «${String(b.etichetta).slice(0, 60)}»` : 'Cliccato nella pagina';
      },
    },
    SCRIVI_NELLA_PAGINA: {
      // Con dentro dati dell'utente che il modello aveva nel contesto (`_exfil`, dal main) chiede come un link che li porta fuori;
      // una scelta che il sito manda appena cambia (`_bersaglio` invio, dalle regole fisse) chiede come un invio.
      costo: (a) => {
        const b = a && a._bersaglio;
        const invio = b && b.genere === 'invio' && Number.isInteger(b.costo) && b.costo >= 0 && b.costo <= 3 ? b.costo : 0;
        return Math.max(a && a._exfil ? 2 : 0, invio);
      },
      campo: 'web',
      // Quello che Filo scrive in un campo lo legge il sito: passa dalla porta delle uscite come ogni testo che esce.
      uscita: (a) => String((a && (a.testo ?? a.text)) ?? ''),
      fonte: fonteAgita,
      describe: (a) => {
        const b = (a && a._bersaglio) || {};
        return [b.scelta ? 'Scegliere ' : 'Scrivere ', cit(String((a && a.testo) ?? '')), b.etichetta ? ' nel campo ' : ' in un campo', ...(b.etichetta ? [cit(b.etichetta)] : []),
          ...(b.sito ? [' su ', cit(b.sito, true)] : []),
          ...(b.genere === 'invio' ? ['\n\nIl sito invia il modulo appena la scelta cambia: riceve quello che c\'è dentro.'] : []),
          ...(a && a._exfil ? [`\n\nIl testo ${a._exfilReason ? `${a._exfilReason}: ` : ''}il sito lo legge appena è scritto. Conferma solo se l'hai chiesto tu.`] : [])];
      },
      describeDone: () => 'Scritto nel campo',
    },
    // #2086 — come la voce del menu della linguetta; si disfano l'una con l'altra. Costo 1.
    BLOCCA_SCHEDA: {
      costo: 1,
      campo: null,
      describe: (a) => {
        const t = String((a && a._titolo) || '').replace(/\s+/g, ' ').trim().slice(0, 80);
        return t ? ['Bloccare ', cit(t), ': le pulizie non la chiudono'] : 'Bloccare questa scheda: le pulizie non la chiudono';
      },
    },
    SBLOCCA_SCHEDA: {
      costo: 1,
      campo: null,
      describe: (a) => {
        const t = String((a && a._titolo) || '').replace(/\s+/g, ' ').trim().slice(0, 80);
        return t ? ['Sbloccare ', cit(t)] : 'Sbloccare questa scheda';
      },
    },
    // #2876 — come la voce del menu della linguetta. Accendere chiede il sì: da lì Filo fa da solo quello che scrivono
    // altri. Spegnere toglie autonomia, costo 1. Un turno nato dalla scheda osservata non fa né l'uno né l'altro.
    OSSERVA_SCHEDA: {
      costo: (a) => (a && a.spegni === true ? 1 : 2),
      campo: null,
      describe: (a) => {
        const t = String((a && a._titolo) || '').replace(/\s+/g, ' ').trim().slice(0, 80);
        if (a && a.spegni === true) return t ? ['Smettere di osservare ', cit(t)] : 'Smettere di osservare la scheda';
        // #2984 — in un'app di messaggi il sì dice quali chat: con tutte, chiunque scriva all'utente.
        const tutte = a && (a.tutte === true || /^(true|1|si|sì|yes)$/i.test(String(a.tutte ?? '')));
        const chat = !tutte && a ? (Array.isArray(a.chat) ? a.chat : typeof a.chat === 'string' ? [a.chat] : [])
          .map((c) => String(c ?? '').replace(/\s+/g, ' ').trim().slice(0, 60)).filter(Boolean).slice(0, 8) : [];
        const quali = tutte ? [', tutte le chat: chi ti scrive lì può chiedermi cose, e']
          : chat.length ? [chat.length === 1 ? ', la chat ' : ', le chat ', ...chat.flatMap((c, i) => [i ? (i === chat.length - 1 ? ' e ' : ', ') : '', cit(c)]), ':'] : [':'];
        return t ? ['Osservare ', cit(t), ...quali, ' quello che ci arriva scritto lo faccio da solo']
          : ['Osservare questa scheda', ...quali, ' quello che ci arriva scritto lo faccio da solo'];
      },
    },
    // Come Alt+S: la pagina resta in «Aperti per dopo», da dove si riapre con un clic. Costo 1. Con `url` è
    // «Salva link per dopo» del menu del link (#845.1): l'indirizzo passa prima dalla porta delle uscite, e pesa come
    // aprirlo (#1282.1): il sito si sente chiedere l'icona subito, e dalla lista si apre con un clic.
    SALVA_PER_DOPO: {
      costo: (a) => costoIndirizzo(a, 1),
      campo: (a) => (indirizzoDi(a) ? 'web' : null),
      uscita: indirizzoCheEsce,
      describe: (a) => {
        const link = indirizzoDi(a);
        if (link && a._nonCompare) {
          const primo = a._exfilReason ? `Salvare per dopo un link che ${a._exfilReason}, scritto a memoria da Filo` : 'Salvare per dopo un indirizzo scritto a memoria da Filo';
          return [`${primo}:\n`, cit(link, true), `\n\n${RISCHIO_INVENTATO}`];
        }
        if (link && a._exfil) {
          const why = a._exfilReason ? ` che ${a._exfilReason}` : '';
          return [`Salvare per dopo un link${why}:\n`, cit(link, true),
            '\n\nPotrebbe inviare tuoi dati a un sito esterno: il sito riceve subito una richiesta, e dalla lista il link si apre con un clic. Salva solo se l\'hai chiesto tu.'];
        }
        if (link) return ['Salvare per dopo il link ', cit(link, true)];
        const t = String((a && a._titolo) || '').replace(/\s+/g, ' ').trim().slice(0, 80);
        return t ? ['Salvare per dopo ', cit(t), ' e chiuderne la scheda'] : 'Salvare per dopo la pagina e chiuderne la scheda';
      },
      describeDone: (a) => {
        const o = (a && a._output) || {};
        const t = String(o.titolo || (a && a._titolo) || '').replace(/\s+/g, ' ').trim().slice(0, 80);
        return o.salvata ? `Salvata per dopo «${t || 'la pagina'}»` : 'Pagina non salvata';
      },
    },
    // Un'immagine dell'utente va a Google: costo 2, come la ricerca dell'Aiuto che porta fuori testo della pagina.
    CERCA_IMMAGINE: {
      costo: 2,
      campo: 'web',
      describe: (a) => {
        const n = Number(a && a.immagine);
        if (Number.isInteger(n) && n > 0) return `Cercare con Google Lens l'immagine ${n} di questa chat`;
        return a && a.scheda != null ? 'Cercare con Google Lens l\'immagine più grande della pagina'
          : 'Cercare con Google Lens l\'immagine (l\'ultima mandata in chat, o la più grande della pagina)';
      },
      describeDone: (a) => {
        const o = (a && a._output) || {};
        if (!o.cercata) return 'Immagine non cercata';
        return o.numero ? `Cercata con Google Lens l'immagine ${o.numero} di questa chat` : 'Cercata con Google Lens l\'immagine della pagina';
      },
    },
  };

  function voce(action) {
    if (!action || typeof action !== 'object') return null;
    return REGISTRY[String(action.type || '').toUpperCase()] || null;
  }
  function valore(v, action, ctx) { return typeof v === 'function' ? v(action, ctx) : v; }

  // Costo 0-4, oppure null se l'azione non è registrata o non dichiara un costo valido (il dispatch la rifiuta).
  // `ctx.impostazioni`: i valori di adesso, per sapere se una preferenza toglie o stringe un freno.
  function costoFor(action, ctx = {}) {
    const entry = voce(action);
    if (!entry) return null;
    let c = null;
    try { c = valore(entry.costo, action, ctx); } catch (_) { c = null; }
    return Number.isInteger(c) && c >= 0 && c <= 4 ? c : null;
  }

  function campoFor(action) {
    const entry = voce(action);
    const c = entry ? valore(entry.campo, action) : null;
    return typeof c === 'string' && c ? c : null;
  }

  // Cosa un'azione già fatta ha portato nel compito (la sua uscita `_output`): una fonte con la sua classe,
  // o null se non ha letto niente di nuovo. Lo stato del compito si calcola da qui, mai dal modello.
  // Testo venuto da fuori che un'azione riporta dal filo (#868: un esito di comando dato in chat, il nome di un file
  // scaricato), da un ricordo, una ricerca o la finestra: sporca il compito come la lettura che era.
  function fonteDaFuori(out) {
    const l = Array.isArray(out.daFuori) ? out.daFuori.filter((x) => x && String(x.testo || '').trim()) : [];
    if (!l.length) return null;
    const FC = global.SN_FILO_CONTESTO || {};
    const comando = FC.ESTERNO_COMANDO || "dall'output di un comando";
    if (l.every((x) => x.fonte === comando)) return { classe: 4, campo: 'terminale', chiave: 'terminale:uscita', motivo: 'ho letto l\'uscita di un comando' };
    // Il racconto che Filo scrive da sé ha la sua chiave: il costo 4 non lo conta (SN_AUTONOMIA.fontiPerCosto).
    if (FC.ESTERNO_RACCONTO && l.every((x) => x.fonte === FC.ESTERNO_RACCONTO)) {
      return { classe: 5, campo: 'web', chiave: 'filo:racconto', motivo: 'ho riletto un mio messaggio che racconta avvisi e download' };
    }
    return { classe: 5, campo: 'web', chiave: 'filo:da-fuori', motivo: 'ho letto un testo arrivato da fuori' };
  }

  // Sola lettura: non cambiano niente e nessuna aspetta l'esito di un'altra, quindi il giro della chat le lancia insieme
  // (#1097.2); un turno muto dopo sole letture non ha detto niente all'utente (#557).
  const LETTURE = Object.freeze([
    'CERCA_WEB', 'LEGGI_PAGINA', 'TRASCRIVI_MEDIA', 'CERCA_CHAT', 'CERCA_DOCUMENTI', 'LEGGI_FILE', 'LEGGI_DOCUMENTO', 'LEGGI_IMPOSTAZIONI', 'LEGGI_GESTIONE', 'LEGGI_TRASPARENZA', 'CAPACITA_DETTAGLIO',
    'LEGGI_MEMORIA', 'VEDI_SCHERMO', 'CERCA_SALVATE', 'SCHEDE_CHIUSE', 'ESPANDI_FILO', 'LEGGI_ESITO', 'IMMAGINI_WEB',
  ]);
  const diSolaLettura = (type) => LETTURE.includes(String(type || '').toUpperCase());
  // Il segno del nodo nel filo dell'attesa (#1374): una lettura, un'azione che porta fuori qualcosa (la sua `uscita`
  // con questi argomenti), o nessuna delle due. Un'uscita che non si sa leggere si tiene per esterna.
  function natura(a) {
    const t = String((a && a.type) || '').toUpperCase();
    if (diSolaLettura(t)) return 'lettura';
    const u = REGISTRY[t] && REGISTRY[t].uscita;
    if (typeof u !== 'function') return '';
    try { return String(u(a) || '').trim() ? 'esterno' : ''; } catch (_) { return 'esterno'; }
  }

  // Azioni secche che, riuscite, parlano da sé (#1130): un giro fatto solo di loro chiude il turno senza richiamare il
  // modello. Per ognuna, quando l'esito è riuscito e non lascia niente da dire: un tetto toccato, un costo o un avviso li
  // dice il modello, e lì il giro riparte.
  const fatta = (r) => r.executed === true;
  const senza = (...campi) => (r) => fatta(r) && !campi.some((c) => r.output && r.output[c]);
  const accesaOSpenta = (r) => fatta(r) && !!r.output && typeof r.output.acceso === 'boolean' && !Array.isArray(r.output.elenco);
  const TERMINALI = Object.freeze({
    // Aperto un file dal nome quasi uguale a quello chiesto: il modello deve dire quale (#1905.2).
    // Aperta dietro, la scheda di solito è il primo passo di un lavoro (leggerla, agirci dentro, #575): il modello riparte.
    NAVIGA: senza('richiesto', 'background'),
    TIMER: fatta,
    SVEGLIA: fatta,
    CANCELLA_SVEGLIA: fatta,
    MODIFICA_SVEGLIA: senza('rifiutate'),
    ZOOM_PAGINA: senza('limitato'),
    // Già tradotta, già all'originale o già al lavoro: lo dice il modello, l'utente aveva chiesto altro. Così su una
    // scheda che non è davanti: l'utente non la vede cambiare.
    TRADUCI_PAGINA: (r) => fatta(r) && !!r.output && !r.output.dietro && traduzioneFatta(r.output.traduzione),
    // Un elenco è il primo passo: il modello deve rispondere, o scegliere il nome.
    VOLUME: senza('limitato', 'audio'),
    RIPRENDI_AUDIO: senza('nonPartita'),
    PAUSA_AUDIO: senza('nessuna'),
    MOSTRA_SCHEDA: fatta,
    BLOCCA_SCHEDA: fatta,
    SBLOCCA_SCHEDA: fatta,
    OSSERVA_SCHEDA: fatta,
    RIAPRI_SCHEDA: senza('nonRaggiungibile'),
    SALVA_PER_DOPO: fatta,
    TOGLI_SALVATA: fatta,
    CERCA_IMMAGINE: fatta,
    WIFI: accesaOSpenta,
    BLUETOOTH: accesaOSpenta,
    IMPOSTA_PREFERENZA: senza('costoModello', 'avviso', 'modello'),
    IMPOSTA_ESTETICA: fatta,
    // Dove sta il file esportato, e che l'importazione aspetta ancora l'utente, li dice il modello (#1268).
    PULSANTE_PREFERENZE: senza('muto', 'spento', 'percorso', 'sceltaFile'),
    COMANDO_FINESTRA: senza('already', 'fra', 'gia'),
    // L'indicatore e il riquadro parlano da sé; una traccia mancante o una registrazione già in corso le dice il modello.
    REGISTRA_SCHERMO: senza('mancanti', 'giaInCorso'),
    PANNELLO_APP: fatta,
    TIENI_APERTA: fatta,
    NON_TENERE_APERTA: fatta,
    CHIUDI_SCHEDE: senza('restano'),
    STILE_PAGINA: fatta,
    RIPRISTINA_STILE_PAGINA: fatta,
    DIMENTICA_SITO: fatta,
    SALVA_APPUNTO: fatta,
    ANNULLA_CAMBIO: (r) => fatta(r) && !(r.output && Array.isArray(r.output.saltati) && r.output.saltati.length),
    APRI_FILE: fatta,
    // Un altro nome, un file rimasto nel cestino o un nome che ne indicava più d'uno li dice il modello.
    RIMETTI_FILE: (r) => senza('altri')(r) && !(r.output.falliti || []).length && !(r.output.rimessi || []).some((x) => x.cambiato),
    // Il bottone dell'evento lo aziona l'utente: riuscita vuol dire proposto.
    EVENTO_CALENDARIO: (r) => r.kept === true && !!(r.output && r.output.proposta),
  });
  const parlaDaSe = (type, esito) => {
    const t = String(type || '').toUpperCase();
    return !!esito && Object.prototype.hasOwnProperty.call(TERMINALI, t) && TERMINALI[t](esito);
  };

  // Anche un'azione senza esito può aver portato testo nel compito (i nomi di una rinomina in attesa dell'OK).
  function fonteDi(action) {
    const entry = voce(action);
    const out = action && action._output && typeof action._output === 'object' ? action._output : {};
    let f = null;
    if (entry && typeof entry.fonte === 'function') { try { f = entry.fonte(action, out) || null; } catch (_) { f = null; } }
    const g = fonteDaFuori(out);
    return g && (!f || g.classe > f.classe) ? g : f;
  }

  // Gli ingressi del dispatch per SN_AUTONOMIA. `ctx.richiesta` = cosa ha scritto l'utente nel compito,
  // `ctx.impostazioni` = le impostazioni correnti (per sapere se una preferenza toglie un freno).
  // Un segreto che uscirebbe è costo 4: `chiesta` dice se l'utente l'ha scritto lui (la porta delle uscite di #810).
  function ingressi(action, ctx = {}) {
    const entry = voce(action);
    let costo = costoFor(action, ctx);
    if (!entry || costo == null) return null;
    let segreto = '';
    let segreti = [];
    let chiesta = true;
    const A = global.SN_AUTONOMIA;
    if (typeof entry.uscita === 'function' && A) {
      let s = { tipo: '', scritto: false };
      try { s = A.segretoDettaglio(entry.uscita(action), { richiesta: ctx.richiesta || '' }); } catch (_) { s = { tipo: 'chiave', scritto: false }; }
      if (s.tipo) { segreto = s.tipo; chiesta = s.scritto; costo = A.COSTO_MAX; }
      if (s.scritto && Array.isArray(s.valori)) segreti = s.valori;
    }
    let difesa = false;
    try { difesa = !!valore(entry.difesa, action, ctx); } catch (_) { difesa = true; }
    // Un'azione che vuole la parola «conferma» a ogni livello, senza abbassare una difesa (#1295).
    let parola = false;
    try { parola = !!valore(entry.parola, action, ctx); } catch (_) { parola = true; }
    let dove = '';
    try { dove = String(valore(entry.dove, action, ctx) || ''); } catch (_) { dove = ''; }
    let dentroPerimetro = true;
    try { dentroPerimetro = typeof entry.perimetro === 'function' ? !!entry.perimetro(action, ctx) : true; } catch (_) { dentroPerimetro = false; }
    // La frase del popup quando chiede perché l'azione sta fuori dal perimetro: la dice chi conosce l'azione.
    let perchePerimetro = '';
    try { perchePerimetro = dentroPerimetro ? '' : String(valore(entry.perchePerimetro, action, ctx) || ''); } catch (_) { perchePerimetro = ''; }
    return { costo, campo: campoFor(action), segreto, segreti, chiesta, difesa, parola, dove, dentroPerimetro, perchePerimetro };
  }

  const riquadro = (p) => !!p && typeof p === 'object' && (Array.isArray(p.elenco) || p.citazione != null);

  // La spiegazione per il popup di conferma a pezzi: stringhe (parole di Filo) e
  // riquadri ({ citazione } o { elenco }) col testo che non è suo.
  function describeParts(action) {
    if (!action || typeof action !== 'object') return [];
    const entry = REGISTRY[String(action.type || '').toUpperCase()];
    if (!entry) return [];
    let d;
    try { d = entry.describe(action); } catch (_) { return []; }
    if (!Array.isArray(d)) return d ? [String(d)] : [];
    return d.filter((p) => (typeof p === 'string' ? p : riquadro(p)));
  }

  // La stessa spiegazione in una riga di testo: la regola sta in SN_ESITO, che disegna anche le righe a pezzi.
  function esito() {
    if (!global.SN_ESITO && typeof require === 'function') { try { require('./esitoAzione.js'); } catch (_) {} }
    return global.SN_ESITO;
  }
  const piatto = (parti) => esito().piatto(parti);

  function describe(action) {
    return piatto(describeParts(action));
  }

  // Perché un'azione chiede la conferma, in una frase di Filo; '' se il tipo non lo dice a parte.
  function motivoFor(action, ctx = {}) {
    const entry = voce(action);
    if (!entry || typeof entry.motivo !== 'function') return '';
    try { return String(entry.motivo(action, ctx) || ''); } catch (_) { return ''; }
  }

  // A fatto compiuto, per l'esito che torna al modello; senza voce propria vale `describe`.
  function describeDone(action) {
    return piatto(describeDoneParts(action));
  }

  // Cosa cambierebbe l'azione, non come l'ha scritta il modello (#2796.2): la `modifica` del registro se la voce la
  // dichiara, se no i campi del modello. I campi del main (`_`) restano fuori, e le chiavi in ordine.
  function firmaModifica(action) {
    const a = action && typeof action === 'object' ? action : {};
    const type = String(a.type || '').toUpperCase();
    const entry = REGISTRY[type];
    let m = null;
    try { m = entry && typeof entry.modifica === 'function' ? entry.modifica(a) : null; } catch (_) { m = null; }
    const ordinato = (v) => {
      if (Array.isArray(v)) return v.map(ordinato);
      if (!v || typeof v !== 'object') return v;
      return Object.fromEntries(Object.keys(v).filter((k) => !k.startsWith('_') && typeof v[k] !== 'function').sort().map((k) => [k, ordinato(v[k])]));
    };
    try { return `${type}::${m ? 'modifica' : 'azione'}::${JSON.stringify(ordinato(m || a))}`; } catch (_) { return `${type}::?`; }
  }
  // La stessa a pezzi, come `describeParts`: il bottone dopo l'OK la disegna coi riquadri (#2648.1).
  function describeDoneParts(action) {
    if (!action || typeof action !== 'object') return [];
    const entry = REGISTRY[String(action.type || '').toUpperCase()];
    if (!entry) return [];
    if (!entry.describeDone) return describeParts(action);
    let d;
    try { d = entry.describeDone(action); } catch (_) { return []; }
    if (!Array.isArray(d)) return d ? [String(d)] : [];
    return d.filter((p) => (typeof p === 'string' ? p : riquadro(p)));
  }

  // L'indirizzo di un'azione che esce in rete, preso da tutti i campi che l'esecuzione accetta: il freno contro
  // l'esfiltrazione, il popup e chi esegue leggono lo stesso campo, o un campo in più diventa una porta (#553).
  const CAMPI_INDIRIZZO = ['url', 'href', 'link', 'indirizzo'];
  function indirizzoDi(action) {
    if (!action || typeof action !== 'object') return '';
    for (const k of CAMPI_INDIRIZZO) {
      const v = action[k];
      if (v != null && String(v).trim()) return String(v).trim();
    }
    return '';
  }

  // Il testo di una ricerca di immagini (#2272): chi la esegue, il freno sulle uscite e quello sui segreti leggono questo.
  // Lo stesso per il testo di un'immagine da creare: chi la crea e chi racconta il passo leggono questo (#2272.2).
  const CAMPI_RICERCA_IMMAGINI = ['query', 'cerca', 'testo', 'q', 'text'];
  const CAMPI_DESCRIZIONE_IMMAGINE = ['descrizione', 'prompt', 'testo', 'query'];
  function primoTesto(action, campi) {
    if (!action || typeof action !== 'object') return '';
    for (const k of campi) {
      const v = action[k];
      if (v != null && String(v).trim()) return String(v).trim();
    }
    return '';
  }
  const ricercaImmaginiDi = (action) => primoTesto(action, CAMPI_RICERCA_IMMAGINI);
  const descrizioneImmagineDi = (action) => primoTesto(action, CAMPI_DESCRIZIONE_IMMAGINE);

  // TRADUCI_PAGINA: le regole stanno in src/shared/traduzioneDellaPagina.js, lette anche dall'Aiuto della pagina.
  const traduzione = () => {
    if (!global.SN_TRADUZIONE_PAGINA && typeof require === 'function') require('./traduzioneDellaPagina.js');
    return global.SN_TRADUZIONE_PAGINA;
  };
  function alOriginale(action) {
    return traduzione().alOriginale(action && action.originale);
  }

  // Gli esiti in cui la pagina è cambiata davvero: chiudono il turno da soli e contano come uso.
  function traduzioneFatta(stato) {
    const S = traduzione();
    return S.STATI[S.stato(stato)].cambiata;
  }

  // Quanti file per richiesta si cancellano (#1909) e si rinominano (#950: ognuno costa una lettura e una chiamata al
  // modello). Oltre, il popup dice quanti ne restano; il manifesto delle capacità legge gli stessi numeri.
  const LOTTO_ELIMINA = 200;
  const LOTTO_RINOMINA = 40;

  global.SN_ACTION_LEVELS = { citazione: cit, REGISTRY, LETTURE, diSolaLettura, natura, TERMINALI, parlaDaSe, costoFor, campoFor, fonteDi, fonteDiAccaduto, fonteDellaConversazione, ingressi, describe, describeParts, motivoFor, cartellaInFrase, partiDelComando, percheDelComando, avvisoDelComando, piatto, describeDone, describeDoneParts, firmaModifica, spiegazioneComando, stileDellAccoglienza, lezioneDellAccoglienza, indirizzoDi, ricercaImmaginiDi, descrizioneImmagineDi, costoIndirizzo, cosaAccount, alOriginale, traduzioneFatta, LOTTO_ELIMINA, LOTTO_RINOMINA, chiaveDiFile };
})(typeof globalThis !== 'undefined' ? globalThis : self);
