// Cosa dire quando un comando del computer (volume, Bluetooth, Wi-Fi) non riesce: una frase, e dove si concede quello
// che manca. Non esegue niente: i codici li scrivono gli script di comandiSistema.js e bluetoothNuovi.js.
// Sentinella (ogni codice ha la sua frase): tests/unit/comandiSistema.test.mjs.
'use strict';

const IMPOSTAZIONI = {
  'win-radio': 'ms-settings:privacy-radios',
  'win-aereo': 'ms-settings:network-airplanemode',
  'win-posizione': 'ms-settings:privacy-location',
  'win-bluetooth': 'ms-settings:bluetooth',
  'mac-bluetooth': 'x-apple.systempreferences:com.apple.preference.security?Privacy_Bluetooth',
  'mac-wifi': 'x-apple.systempreferences:com.apple.wifi-settings-extension',
  'mac-registrazione-schermo': 'x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenCapture',
  'mac-automazione': 'x-apple.systempreferences:com.apple.preference.security?Privacy_Automation',
  'mac-microfono': 'x-apple.systempreferences:com.apple.preference.security?Privacy_Microphone',
  'mac-fotocamera': 'x-apple.systempreferences:com.apple.preference.security?Privacy_Camera',
  'win-microfono': 'ms-settings:privacy-microphone',
  'win-fotocamera': 'ms-settings:privacy-webcam',
  'win-wifi': 'ms-settings:network-wifi',
  'win-audio': 'ms-settings:sound',
  'win-energia': 'ms-settings:powersleep',
  'mac-batteria': 'x-apple.systempreferences:com.apple.Battery-Settings.extension',
  'mac-bluetooth-dispositivi': 'x-apple.systempreferences:com.apple.BluetoothSettings',
  'mac-audio': 'x-apple.systempreferences:com.apple.Sound-Settings.extension',
};

// #2096 — il pannello delle impostazioni del sistema per Bluetooth, Wi-Fi e audio. Linux non ha un indirizzo comune a
// tutti i desktop: lì la voce non c'è (chi la mostra chiede pannelliImpostazioni).
const PANNELLI = {
  win32: { bluetooth: 'win-bluetooth', wifi: 'win-wifi', audio: 'win-audio' },
  darwin: { bluetooth: 'mac-bluetooth-dispositivi', wifi: 'mac-wifi', audio: 'mac-audio' },
  linux: {},
};

// Solo per un codice che nessuno script scrive (un RadioAccessStatus nuovo di Windows, per esempio).
const FRASE_RISERVA = 'Il sistema non ha eseguito il comando.';

// Ogni codice d'errore ha la sua frase (cosa è successo, cosa può fare l'utente). Il dettaglio tecnico va nel log.
// `nomi`: l'elenco letto, quando c'è; una frase non dice «nessuno» se l'elenco ha dei nomi (#874.2). `cerca`: la
// ricerca dei dispositivi mai abbinati (#2396), che legge quelli in vista e non gli abbinati.
function spiega(errore, { cosa, piattaforma = process.platform, nome = '', elenca = false, nomi = null, cerca = false } = {}) {
  const pieno = Array.isArray(nomi) && nomi.length > 0;
  const radio = cosa === 'wifi' ? 'il Wi-Fi' : 'il Bluetooth';
  const Radio = cosa === 'wifi' ? 'Il Wi-Fi' : 'Il Bluetooth';
  const oggetto = cosa === 'volume' ? 'il volume' : radio;
  const chi = nome ? `«${nome}»` : 'il dispositivo';
  const Chi = `${chi[0].toUpperCase()}${chi.slice(1)}`;
  const elenco = cosa === 'volume' ? 'le uscite audio e i programmi che suonano' : cerca ? 'i dispositivi in vista' : cosa === 'wifi' ? 'le reti conosciute' : 'i dispositivi abbinati';
  const pannello = (PANNELLI[piattaforma] || {})[cosa === 'volume' ? 'audio' : cosa === 'wifi' ? 'wifi' : 'bluetooth'];
  const dalSistema = pannello ? 'Riprova; se non va ancora, si fa dalle impostazioni del sistema.' : 'Riprova fra qualche secondo.';
  const T = {
    'tempo-comando': elenca || cerca
      ? { frase: `Il sistema non ha finito di leggere ${elenco} in tempo.`, dove: 'Di solito alla seconda prova risponde: riprova fra qualche secondo.' }
      : { frase: `Il sistema non ha finito di cambiare ${oggetto} in tempo: può essere ancora occupato.`, dove: dalSistema, apri: pannello },
    winrt: { frase: `Windows non ha dato a Filo i suoi strumenti per ${elenca || cerca ? `leggere ${elenco}` : `comandare ${oggetto}`}.`, dove: dalSistema, apri: pannello },
    eccezione: { frase: `Windows ha interrotto ${elenca || cerca ? `la lettura di ${elenco}` : `il comando per ${oggetto}`} con un errore.`, dove: dalSistema, apri: pannello },
    compilazione: { frase: `Windows non ha accettato il comando che Filo prepara per ${oggetto}.`, dove: dalSistema, apri: pannello },
    sconosciuto: { frase: `Il sistema ha risposto in un modo che Filo non sa leggere${elenca || cerca ? `, e ${elenco} non sono arrivati` : ''}.`, dove: dalSistema, apri: pannello },
    indirizzo: { frase: `Filo non ha capito l'indirizzo Bluetooth di ${chi}.`, dove: 'Si collega dalle impostazioni Bluetooth del sistema.', apri: pannello },
    comando: { frase: 'Il sistema ha rifiutato il cambio del volume.', dove: 'Si cambia dal menu audio del desktop.' },
    'elenco-parziale': { frase: `Il sistema non ha finito di leggere ${elenco}, e ${nome ? `«${nome}»` : 'quello chiesto'} non era fra quelli arrivati.`, dove: 'Riprova fra qualche secondo.' },
    'accesso-DeniedByUser': {
      frase: 'Windows non lascia a Filo accendere e spegnere le radio.',
      dove: 'Si concede in Impostazioni → Privacy e sicurezza → Radio, con «Consenti alle app di controllare le radio del dispositivo».',
      apri: 'win-radio',
    },
    'accesso-Unspecified': {
      frase: 'Windows non ha detto se Filo può accendere e spegnere le radio.',
      dove: 'Si controlla in Impostazioni → Privacy e sicurezza → Radio, con «Consenti alle app di controllare le radio del dispositivo».',
      apri: 'win-radio',
    },
    'accesso-DeniedBySystem': {
      frase: `Windows adesso non permette di cambiare ${radio}: può essere la modalità aereo o una regola dell'azienda.`,
      dove: 'Si controlla in Impostazioni → Rete e Internet → Modalità aereo.',
      apri: 'win-aereo',
    },
    bloccata: {
      frase: `${Radio} è spento da un interruttore, da un tasto del computer o dalla modalità aereo: si riaccende da lì.`,
      apri: piattaforma === 'win32' ? 'win-aereo' : undefined,
    },
    'nessuna-radio': {
      frase: cosa === 'wifi'
        ? 'Il sistema non vede un Wi-Fi su questo computer.'
        : 'Il sistema non vede un Bluetooth su questo computer (può anche essere fermo il servizio Bluetooth).',
    },
    'non-cambiato': { frase: `${Radio} non ha cambiato stato: il sistema non ha detto perché.` },
    polkit: {
      frase: 'Linux non dà a questo utente il permesso di cambiare la rete.',
      dove: 'Lo concede chi amministra il computer, nelle regole di polkit per NetworkManager; intanto il Wi-Fi si cambia dal menu di rete del desktop.',
    },
    'manca-nmcli': {
      frase: 'Su questo Linux la rete non la gestisce NetworkManager, e Filo comanda il Wi-Fi con nmcli.',
      dove: 'nmcli arriva col pacchetto di NetworkManager della distribuzione (network-manager o NetworkManager).',
    },
    'manca-bluetoothctl': {
      frase: 'Su questo Linux manca bluetoothctl, il comando di BlueZ con cui Filo comanda il Bluetooth.',
      dove: 'Arriva col pacchetto bluez (su alcune distribuzioni bluez-utils).',
    },
    'manca-audio': {
      frase: 'Su questo Linux Filo non trova un modo di cambiare il volume.',
      dove: 'Serve uno fra wpctl, pactl e amixer: arrivano con PipeWire, PulseAudio o alsa-utils.',
    },
    'nessuna-uscita': { frase: 'Il computer non ha un\'uscita audio di cui cambiare il volume, o il sistema non la dice.' },
    // #2406 — uscite, microfono e chi suona.
    'manca-pactl': {
      frase: 'Su questo Linux manca pactl, il comando con cui Filo vede uscite, microfoni e programmi che suonano.',
      dove: 'Arriva col pacchetto pulseaudio-utils (su alcune distribuzioni libpulse).',
    },
    'manca-switchaudio': {
      frase: 'Su Mac uscita e microfono si cambiano con un piccolo programma che qui non c\'è: SwitchAudioSource.',
      dove: 'Si installa con Homebrew, scrivendo nel Terminale: brew install switchaudio-osx. Intanto si cambiano dalle impostazioni Suono del Mac.',
      apri: piattaforma === 'darwin' ? 'mac-audio' : undefined,
    },
    'uscita-non-cambiata': { frase: `L'audio non si è spostato${cosa === 'volume' && nome ? ` (${chi})` : ''}: può essersi appena scollegato qualcosa.`, dove: dalSistema, apri: pannello },
    'programma-muto': { frase: `${nome ? Chi : 'Quel programma'} non sta più suonando: il suo volume si regola quando riparte.` },
    'programma-non-portabile': { frase: `Il sistema non lascia dare a ${nome ? chi : 'questo programma'} un'uscita sua: si può spostare tutto l'audio del computer.` },
    'scheda-non-regolabile': { frase: `${nome ? Chi : 'Quella scheda'} suona in un modo che Filo sa solo zittire, non regolare.` },
    'nessun-programma': {
      frase: nome ? `Fra i programmi e le schede che suonano nessuno si chiama «${nome}».` : pieno ? 'Non si sa quale programma si intende.' : 'Adesso non suona niente.',
    },
    'nessuna-uscita-cosi': { frase: nome ? `Nessuna uscita audio collegata si chiama «${nome}».` : pieno ? 'Quell\'uscita audio non è più collegata.' : 'Il computer non ha uscite audio.' },
    'nessun-microfono': { frase: nome ? `Nessun microfono collegato si chiama «${nome}».` : pieno ? 'Quel microfono non è più collegato.' : 'Il computer non ha microfoni.' },
    'manca-blueutil': {
      frase: 'Su Mac il Bluetooth si comanda con un piccolo programma che qui non c\'è: blueutil.',
      dove: 'Si installa con Homebrew, scrivendo nel Terminale: brew install blueutil. Intanto i dispositivi nuovi si abbinano dalle impostazioni Bluetooth del Mac.',
      apri: piattaforma === 'darwin' ? 'mac-bluetooth-dispositivi' : undefined,
    },
    'permesso-bluetooth': {
      frase: 'macOS non permette a Filo di usare il Bluetooth.',
      dove: 'Si concede in Impostazioni di Sistema → Privacy e sicurezza → Bluetooth, accendendo Filo.',
      apri: 'mac-bluetooth',
    },
    'admin-wifi': {
      frase: 'macOS chiede un amministratore per accendere o spegnere il Wi-Fi.',
      dove: 'Si toglie in Impostazioni di Sistema → Wi-Fi → Avanzate: «Richiedi l\'autorizzazione dell\'amministratore per attivare o disattivare il Wi-Fi».',
      apri: 'mac-wifi',
    },
    posizione: {
      frase: 'Da Windows 11, per leggere le reti Wi-Fi conosciute e collegarsi Filo deve poter usare la posizione.',
      dove: 'Si concede in Impostazioni → Privacy e sicurezza → Posizione: «Servizi di localizzazione» e «Consenti alle app desktop di accedere alla posizione».',
      apri: 'win-posizione',
    },
    'servizio-wlan': {
      frase: 'È fermo il servizio di Windows che gestisce il Wi-Fi (Configurazione automatica WLAN).',
      dove: 'Riparte riavviando il computer, o da services.msc.',
    },
    'non-trovata': { frase: `${nome ? `La rete «${nome}»` : 'Quella rete'} non è più fra quelle che il computer conosce.`, dove: 'Se è in vista la trovi fra le reti nuove dell\'app Wi-Fi della home: un clic, e la password se la chiede.' },
    // #2400 — collegarsi a una rete mai usata.
    'serve-password': { frase: `${nome ? `«${nome}»` : 'Quella rete'} vuole la password.`, dove: 'L\'app Wi-Fi della home si è aperta sul campo della sua password: scrivila lì.' },
    'password-non-valida': { frase: 'Una password del Wi-Fi va da 8 a 63 caratteri.', dove: 'Controlla di averla scritta tutta e riprova.' },
    'nuova-non-collegata': {
      frase: `Il computer non è riuscito a collegarsi a ${nome ? `«${nome}»` : 'quella rete'}: di solito è la password sbagliata, o la rete è troppo lontana.`,
      dove: 'Riprova con la password giusta; la rete non è stata salvata.',
    },
    'rete-non-gestita': {
      frase: `${nome ? `«${nome}»` : 'Quella rete'} chiede un utente e una password aziendali, o usa una protezione vecchia che Filo non configura.`,
      dove: pannello ? 'Ci si collega dalle impostazioni Wi-Fi del sistema.' : 'Ci si collega dal menu di rete del desktop.',
      apri: pannello,
    },
    'non-creata': { frase: `Il sistema non ha accettato la rete nuova ${nome ? `«${nome}»` : ''}.`.replace(/ \.$/, '.'), dove: dalSistema, apri: pannello },
    'radio-spenta': { frase: 'Il Wi-Fi è spento.' },
    tempo: { frase: `Il computer non è riuscito a collegarsi a ${nome ? `«${nome}»` : 'quella rete'}: può essere fuori portata, o la password è cambiata.` },
    'non-collegato': { frase: `Il computer non è riuscito a collegarsi a ${nome ? `«${nome}»` : 'quella rete'}: può essere fuori portata, o la password è cambiata.` },
    'non-audio': {
      frase: 'Su Windows Filo collega da qui cuffie, casse e auricolari. Gli altri dispositivi Windows li collega da sé quando li accendi.',
      dove: 'Altrimenti si collegano da Impostazioni → Bluetooth e dispositivi.',
      apri: 'win-bluetooth',
    },
    rifiutato: { frase: `${Chi} non ha accettato il collegamento: dev'essere acceso e vicino.` },
    'bt-non-collegato': { frase: `${Chi} non si è collegato: dev'essere acceso, vicino e non già collegato a un altro telefono o computer.` },
    'bt-non-scollegato': { frase: `${Chi} risulta ancora collegato.` },
    'bt-non-dimenticato': { frase: `${Chi} risulta ancora abbinato: il sistema non l'ha dimenticato.` },
    'bt-negato': {
      frase: `Windows non lascia dimenticare ${chi} da qui.`,
      dove: 'Si toglie da Impostazioni → Bluetooth e dispositivi → Dispositivi, con «Rimuovi dispositivo».',
      apri: 'win-bluetooth',
    },
    // #2396 — abbinare un dispositivo nuovo.
    'bt-non-abbinato': {
      frase: `${Chi} non si è abbinato: dev'essere acceso, vicino e pronto ad abbinarsi.`,
      dove: 'Di solito si tiene premuto il tasto del Bluetooth finché la luce lampeggia, poi si riprova.',
    },
    'abbina-annullato': { frase: `Abbinamento con ${chi} annullato: il codice non è stato confermato.` },
    'abbina-senza-risposta': { frase: `Il codice per ${chi} non è stato confermato in tempo, e l'abbinamento si è fermato.`, dove: 'Riprova e confermalo quando compare.' },
    'abbina-negato': {
      frase: `${Chi} o il sistema hanno rifiutato l'abbinamento.`,
      dove: pannello ? 'Riprova col dispositivo pronto ad abbinarsi; se non va ancora, si abbina dalle impostazioni Bluetooth del sistema.' : 'Riprova col dispositivo pronto ad abbinarsi.',
      apri: pannello,
    },
    'nessun-nuovo': {
      frase: nome ? `Fra i dispositivi nuovi in vista nessuno si chiama «${nome}».`
        : pieno ? 'Non si sa quale dei dispositivi nuovi si intende.' : 'Il computer non vede dispositivi nuovi pronti ad abbinarsi.',
      dove: 'Mettilo in modalità abbinamento (di solito tenendo premuto il tasto del Bluetooth) e cerca di nuovo.',
    },
    // #2398 — la scelta all'accensione vale per cuffie, casse e impianti: il resto il sistema lo collega da sé.
    'accensione-non-audio': { frase: `${Chi} non suona: quando si accende il computer lo collega da sé, e non c'è niente da scegliere.` },
    'non-dimenticata': { frase: `${nome ? `La rete «${nome}»` : 'Quella rete'} risulta ancora fra quelle conosciute: il sistema non l'ha dimenticata.` },
    'admin-wifi-dimentica': {
      frase: 'macOS chiede un amministratore per dimenticare una rete.',
      dove: 'Si toglie in Impostazioni di Sistema → Wi-Fi → Reti conosciute.',
      apri: 'mac-wifi',
    },
    parametro: { frase: `Filo non sa passare al sistema un nome come ${nome ? `«${nome}»` : 'questo'}: si fa dalle impostazioni del sistema.` },
    'nessun-dispositivo': {
      frase: nome ? `Nessun dispositivo abbinato si chiama «${nome}».`
        : pieno ? 'Non si sa quale dei dispositivi abbinati si intende.' : 'Non ci sono dispositivi Bluetooth abbinati.',
    },
    'nessuna-rete': {
      frase: nome ? `Nessuna rete conosciuta o in vista si chiama «${nome}».`
        : pieno ? 'Non si sa quale delle reti conosciute si intende.' : 'Il computer non conosce nessuna rete Wi-Fi.',
    },
    'storico-perso': { frase: 'Quello storico non si può più rimettere: Filo è stato riaperto dopo la cancellazione.' },
    ambiguo: { frase: nome ? `Più di un nome somiglia a «${nome}»: quale?` : 'Più di un nome è possibile: quale?' },
    occupato: { frase: 'Il sistema sta ancora eseguendo il comando di prima.' },
    'non-supportato': { frase: 'Su questo sistema Filo non sa ancora comandarlo.' },
    prove: { frase: 'Durante le prove automatiche Filo non comanda il computer vero.' },
  };
  const voce = T[errore] || { frase: FRASE_RISERVA };
  const fuori = { errore, frase: voce.frase };
  if (voce.dove) fuori.dove = voce.dove;
  if (voce.apri && IMPOSTAZIONI[voce.apri]) fuori.apri = voce.apri;
  return fuori;
}

// #3234 — quello che di un elenco non si è potuto leggere, e perché: senza, Filo risponde che una rete a 5 GHz non c'è.
function nonLetto(o) {
  const wifi = o.cosa === 'wifi';
  const righe = [];
  const s = o.senzaNome;
  if (s) {
    const come = [s.banda ? `a ${s.banda} GHz` : '', s.segnale != null ? `segnale ${s.segnale}%` : ''].filter(Boolean).join(', ');
    righe.push(`Il computer è collegato a una rete di cui il sistema nasconde il nome${come ? `: adesso ${come}` : ''}.`);
  }
  const PERCHE = {
    posizione: `Windows non le dà senza il permesso della posizione. ${spiega('posizione', { cosa: 'wifi' }).dove}`,
    'posizione-mac': 'macOS nasconde i nomi delle reti in vista alle app senza il permesso della posizione.',
    'radio-spenta': 'il Wi-Fi è spento.',
    'non-date': 'il sistema non le ha date. Riprovando fra qualche secondo possono arrivare.',
  };
  if (o.nonViste) {
    righe.push(`Le reti in vista adesso, col loro segnale e la loro banda, non si sono potute leggere: ${PERCHE[o.nonViste] || PERCHE['non-date']} Se ce n'è una a 5 GHz non si sa: dillo, non dire che non c'è.`);
  } else if ([...o.elenco, ...(Array.isArray(o.nuove) ? o.nuove : [])].some((x) => x.segnale != null && !x.bande)) {
    righe.push('Dove la banda manca, il sistema non l\'ha detta: non si sa quale sia.');
  }
  if (o.parziale) righe.push(`La lettura si è fermata prima della fine: ne può mancare qualcun${wifi ? 'a' : 'o'}.`);
  return righe.map((r) => `\n${r}`).join('');
}

// L'esito col numero e i nomi VERI, per il modello. I nomi di reti e dispositivi li sceglie chi li gestisce: tornano in
// busta, e la frase per un errore si compone senza di loro. Il nome CHIESTO (`chiesto`) sì: senza, la frase dice il falso (#874.2).
function perModello(o) {
  if (o.cosa === 'batteria') return require('./batteria').perModello(o);
  const E = globalThis.SN_ESTERNO;
  const busta = (righe) => E.imbusta({ tipo: 'NOMI_DISPOSITIVI', testo: righe.map((r) => `- ${E.neutralizza(r, { unaRiga: true })}`).join('\n') });
  if (!o.ok) {
    if (o.errore === 'richiesta') return `Non fatto: ${o.frase}. Correggi i parametri e riprova.`;
    const chiesto = typeof o.chiesto === 'string' && o.chiesto.trim() ? E.neutralizza(o.chiesto.trim(), { unaRiga: true }) : '';
    const s = spiega(o.errore, { cosa: o.cosa, nome: chiesto, nomi: Array.isArray(o.candidati) ? o.candidati : null, cerca: o.cerca === true });
    const apri = s.apri ? ' Sotto la tua risposta l\'utente trova il tasto che apre quelle impostazioni: diglielo.' : '';
    const nomi = Array.isArray(o.candidati) && o.candidati.length
      ? `\nI nomi che il sistema conosce:\n${busta(o.candidati)}\nSe uno è quello che l'utente intende, richiama con quel nome; altrimenti chiediglielo.`
      : '';
    const chi = o.dispositivo || o.rete || o.programma || o.uscita || o.microfono;
    const quale = chi ? `\nRiguarda:\n${busta([chi])}` : '';
    const acceso = o.accesoPrima ? ` Prima ho acceso ${o.cosa === 'wifi' ? 'il Wi-Fi' : 'il Bluetooth'}, che era spento.` : '';
    return `Non fatto: ${s.frase}${s.dove ? ` ${s.dove}` : ''}${acceso}${apri} Riporta all'utente queste parole; non riprovare uguale.${quale}${nomi}`;
  }
  if (o.cosa === 'volume') {
    const al = (n) => globalThis.SN_SISTEMA.alPercento(n);
    const Audio = require('./audioComandi');
    const suoni = Audio.perModello(o, busta, al);
    if (suoni) return suoni;
    const prima = Audio.primaEra(o, al);
    const limite = o.limitato ? ' Il numero chiesto era fuori da 0-100: si è fermato al limite, dillo all\'utente.' : '';
    return `Volume del computer ${o.gia ? 'già' : 'ora'} ${al(o.volume)}${o.muto ? ', in muto' : ''}${prima}.${limite}`;
  }
  const radio = o.cosa === 'wifi' ? 'Wi-Fi' : 'Bluetooth';
  if (Array.isArray(o.nuovi)) {
    if (o.spento) return 'Bluetooth spento: per cercare dispositivi nuovi va acceso.';
    if (!o.nuovi.length) return 'Nessun dispositivo nuovo in vista. Per farsi vedere un dispositivo va messo in modalità abbinamento (di solito tenendo premuto il tasto del Bluetooth); poi si cerca di nuovo.';
    const righe = o.nuovi.map((x) => `${x.mostrato || x.nome}${x.mostrato && x.mostrato !== x.nome ? ` (nome vero: ${x.nome})` : ''}`);
    return `Dispositivi Bluetooth nuovi in vista, non ancora abbinati (si abbinano con abbina e il nome):\n${busta(righe)}${o.parziale ? '\nLa ricerca si è fermata prima della fine: ne può mancare qualcuno.' : ''}`;
  }
  if (o.abbinato) {
    const stato = o.collegato === true ? ' e collegato' : o.collegato === false ? ', ma non si è ancora collegato' : '';
    return `Abbinato${stato}:\n${busta([o.mostrato || o.dispositivo])}`;
  }
  if (Array.isArray(o.elenco)) {
    const stato = o.acceso === true ? ` (${radio} acceso)` : o.acceso === false ? ` (${radio} spento)` : '';
    // Il nome mostrato nella home è quello con cui l'utente ne parla; il vero lo aiuta a riconoscerlo (#2395).
    // #3234 — segnale e banda: senza, a «il Wi-Fi è lento» o «ho una rete a 5 GHz?» Filo non sa rispondere.
    const bande = (x) => (Array.isArray(x.bande) && x.bande.length ? `trasmette a ${x.bande.join(' e ')} GHz` : '');
    const radioDi = (x) => [x.segnale != null ? `segnale ${x.segnale}%` : '', bande(x)].filter(Boolean).join(', ');
    const riga = (x) => `${x.mostrato || x.nome}${x.mostrato && x.mostrato !== x.nome ? ` (nome vero: ${x.nome})` : ''}`
      + `${x.collegato === true || x.attiva ? ` (collegato${x.banda ? `, adesso a ${x.banda} GHz` : ''})` : ''}${x.gruppo === 'lontani' ? ' (non in vista)' : ''}`
      + `${radioDi(x) ? ` (${radioDi(x)})` : ''}`
      + `${x.nuova ? (x.protetta ? ' (con password)' : x.sicurezza === 'aperta' ? ' (aperta)' : '') : ''}`;
    // #2400 — le reti nuove in vista: ci si collega col loro nome; quelle con la password la chiedono nell'app Wi-Fi.
    const nuove = Array.isArray(o.nuove) && o.nuove.length
      ? `\nReti nuove in vista, mai usate (ci si collega col loro nome; la password, se serve, l'utente la scrive nell'app Wi-Fi della home):\n${busta(o.nuove.map(riga))}`
      : '';
    const manca = nonLetto(o);
    if (!o.elenco.length) return (o.cosa === 'wifi' ? `Il computer non conosce nessuna rete Wi-Fi${stato}.` : `Nessun dispositivo Bluetooth abbinato${stato}.`) + nuove + manca;
    return `${o.cosa === 'wifi' ? 'Reti Wi-Fi conosciute' : 'Dispositivi Bluetooth abbinati'}${stato}:\n${busta(o.elenco.map(riga))}${nuove}${manca}`;
  }
  if (typeof o.acceso === 'boolean') return `${radio} ${o.acceso ? 'acceso' : 'spento'}.`;
  const nome = o.dispositivo || o.rete;
  const acceso = o.accesoPrima ? ` ${radio} era spento: acceso prima.` : '';
  if (o.accensione !== undefined) {
    const detto = globalThis.SN_CONST.ACCESI_DETTI[o.accensione];
    const nota = o.accensione === 'collega' ? ' (se ne suona già un altro, chiede prima)' : '';
    return `${detto ? `Quando si accende: ${detto}${nota}` : 'Quando si accende vale di nuovo la scelta per tutti i dispositivi (Preferenze)'}:\n${busta([nome])}`;
  }
  if (o.dimenticato) return `Dimenticato: per riusarlo va riabbinato col dispositivo pronto ad abbinarsi (cerca e abbina).\n${busta([nome])}`;
  if (typeof o.preferito === 'boolean') return `${o.preferito ? 'Messo fra i preferiti (in cima all\'elenco nella home)' : 'Tolto dai preferiti'}:\n${busta([nome])}`;
  if (typeof o.rinominato === 'string') {
    return o.rinominato ? `Nella home ora si chiama come chiesto (il nome vero resta sotto):\n${busta([nome, o.rinominato])}`
      : `Nella home torna il nome scelto da Filo:\n${busta([nome])}`;
  }
  if (o.dimenticata) return `Rete dimenticata: per ricollegarsi servirà di nuovo la password. Cancellato anche lo storico di come va.\n${busta([nome])}`;
  if (typeof o.storicoCancellato === 'number') {
    const detto = o.storicoCancellato ? 'Storico cancellato: Filo ricomincia a misurare da zero.' : 'Non c\'era nessuno storico da cancellare.';
    return nome ? `${detto}\n${busta([nome])}` : detto;
  }
  if (typeof o.evitata === 'boolean') return `${o.evitata ? 'Filo non passerà mai da solo a questa rete; a mano ci si collega come prima' : 'Filo può di nuovo passare da solo a questa rete'}:\n${busta([nome])}`;
  if (o.gia) return `Era già così, niente da cambiare:\n${busta([nome])}`;
  if (o.cosa === 'bluetooth') {
    if (o.collegato === null) return `Collegamento chiesto, ma Windows non l'ha ancora confermato: lo vedi nella home fra poco.${acceso}\n${busta([nome])}`;
    const audio = o.audio === true ? ' L\'audio del computer ora esce da qui.'
      : o.audio === false ? ' L\'audio però è rimasto sull\'uscita di prima: si sposta dalle impostazioni audio del sistema.' : '';
    return `${o.collegato ? 'Collegato' : 'Scollegato'}:${acceso}${audio}\n${busta([nome])}`;
  }
  // #2400 — la pagina d'accesso di una rete aperta (albergo, treno) si è aperta in una scheda: lì si entra.
  const portale = o.portale ? ' La rete chiede di entrare da una sua pagina: Filo l\'ha aperta in una scheda, dillo all\'utente.' : '';
  if (!o.confermato) return `Collegamento alla rete chiesto: il sistema non dice ancora a quale rete è collegato, lo vedi nella home fra poco.${acceso}${portale}\n${busta([nome])}`;
  return `Collegato alla rete Wi-Fi:${acceso}${portale}\n${busta([nome])}`;
}

module.exports = { IMPOSTAZIONI, PANNELLI, FRASE_RISERVA, spiega, perModello };
