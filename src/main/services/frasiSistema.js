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
  const elenco = cerca ? 'i dispositivi in vista' : cosa === 'wifi' ? 'le reti conosciute' : 'i dispositivi abbinati';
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
    'non-trovata': { frase: `${nome ? `La rete «${nome}»` : 'Quella rete'} non è fra quelle che il computer conosce: la prima volta ci si collega dalle impostazioni del sistema, con la password.` },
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
      frase: nome ? `Nessuna rete conosciuta si chiama «${nome}».`
        : pieno ? 'Non si sa quale delle reti conosciute si intende.' : 'Il computer non conosce nessuna rete Wi-Fi.',
    },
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

module.exports = { IMPOSTAZIONI, PANNELLI, FRASE_RISERVA, spiega };
