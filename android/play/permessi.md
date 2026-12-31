# I permessi di Filo nel Play Store

L'elenco è quello del pacchetto «play», compreso ciò che aggiungono le librerie: lo confronta una prova
(`ManifestoTest`). Le regole sono quelle lette il 30 dicembre 2026; vedi in fondo quali non si sono potute aprire.

## Controllati uno per uno

| Permesso | A cosa serve, e senza cosa si perde | Si può restringere? | Cosa chiede Google |
|---|---|---|---|
| Casa del telefono (`HOME`, un ruolo) | Filo è la schermata iniziale. Senza, resta un'app come le altre | No, è un ruolo intero | Niente modulo. La descrizione deve dirlo, e lo dice nella prima riga |
| Elenco delle app (`<queries>`, nessun permesso) | Mostrare e aprire le app | Già ristretto: solo quelle con un'icona, le case, i browser, la voce, gli assistenti. `QUERY_ALL_PACKAGES` non c'è | Niente modulo. L'elenco è un dato delicato: è dichiarato nel questionario sui dati |
| Notifiche (`BIND_NOTIFICATION_LISTENER_SERVICE`, sul servizio) | La riga delle notifiche del giorno e, se lo si accende, togliere il suono a quelle che non contano | No: Android le dà tutte o nessuna. Filo toglie da sé codici, banche, pagamenti e salute | Dichiarazione dentro l'app prima della domanda: c'è |
| Uso delle app (`PACKAGE_USAGE_STATS`) | Scegliere le quattro app giuste per l'ora | No | Dichiarazione dentro l'app: c'è. Se la Console chiede un modulo, il testo è sotto |
| Contatti (`READ_CONTACTS`) | Trovare, chiamare e scrivere a una persona dalla barra | No: la scelta di un contatto alla volta non basta a chi cerca mentre si scrive | Un modulo, dal 27 gennaio 2027. Il testo è sotto |
| Fotocamera (`CAMERA`) | Leggere un QR inquadrato con la casa davanti. Nel browser: le videochiamate e le foto che un sito chiede | Già ristretto. QR: due secondi al massimo, con Filo aperto, spento di partenza. Siti: uno alla volta, dopo un sì a quel sito, finché la pagina resta aperta | Dichiarazione dentro l'app: c'è |
| Microfono (`RECORD_AUDIO`) | Dettare nella barra. Nel browser: le chiamate e le registrazioni che un sito chiede | Già ristretto. Dettatura: solo mentre si detta. Siti: uno alla volta, dopo un sì a quel sito, finché la pagina resta aperta | Dichiarazione dentro l'app: c'è |
| Posizione (`ACCESS_COARSE_LOCATION`, `ACCESS_FINE_LOCATION`) | Nel browser: dire a un sito dove sei, per una mappa o una consegna. Senza, i siti chiedono di scrivere l'indirizzo | Già ristretto: solo con Filo aperto, dopo un sì a quel sito. Chi vuole dà ad Android il punto approssimato. In sottofondo (`ACCESS_BACKGROUND_LOCATION`) non c'è | Dichiarazione dentro l'app: c'è. Se la Console chiede un modulo, il testo è sotto |
| Browser del telefono (`BROWSER`, un ruolo) | Aprire in Filo i link toccati nelle altre app | No, è un ruolo intero | Niente modulo |
| Assistente (`ASSISTANT`, un ruolo) | Aprire la barra sopra un'altra app | Già ristretto: lo schermo non lo legge | Niente modulo |
| Avvisi (`POST_NOTIFICATIONS`) | Dire che una risposta è pronta, che Filo sta lavorando in un sito, o che lì gli serve un sì. Col filtro acceso, rimettere nella tendina le notifiche a cui ha tolto il suono, e far suonare quelle che contano | No | Niente |
| Non disturbare (`ACCESS_NOTIFICATION_POLICY`) | «non disturbare fino alle 14» | No | Niente |
| Sveglie (`SET_ALARM`) | Timer e sveglie nell'orologio | No | Niente |
| Promemoria al minuto (`SCHEDULE_EXACT_ALARM`, solo fino ad Android 12) | Far suonare un promemoria all'ora giusta | Già ristretto: dal 13 non c'è | Niente |
| Disinstallare (`REQUEST_DELETE_PACKAGES`) | «Disinstalla» nella pressione lunga di un'app. La conferma la chiede Android | No | Niente |
| Cuffie (`MODIFY_AUDIO_SETTINGS`) | Dettare dalle cuffie Bluetooth | No | Niente |
| Rete (`INTERNET`, `ACCESS_NETWORK_STATE`) | Chiedere al modello, e aspettare la rete | No | Niente |
| Lavori in sottofondo (`WAKE_LOCK`, `RECEIVE_BOOT_COMPLETED`, `FOREGROUND_SERVICE`) | Mandare una domanda rimasta in attesa, rimettere i promemoria dopo un riavvio, e finire un lavoro chiesto in un sito per dieci minuti al più dopo che si esce, con una notifica. Li aggiunge la libreria dei lavori in sottofondo | No | Il modulo sui servizi in primo piano riguarda i loro tipi, e Filo non ne dichiara nessuno |

`DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION` è un permesso interno di Filo: non si chiede a nessuno.

## Tolti dalla versione del Play Store

| Tolto | Perché non regge | Cosa si perde |
|---|---|---|
| Leggere e toccare le altre app (accessibilità) | Google lo vieta a un'app che agisce da sola | Filo non vede né usa le altre app |
| Installare app | Google vieta a un'app di aggiornarsi da sé | Niente: aggiorna il Play Store |
| Tutti i file | Concesso solo a chi gestisce file, fa copie o cerca virus | Bollette e documenti non si trovano dalla barra. Allegarne uno a una domanda resta |
| Foto e video | Concesso solo a chi li mostra o li modifica di mestiere; per gli altri c'è la scelta di Android | Le foto non si trovano dalla barra, e i QR nelle schermate non si leggono da soli. Allegare una foto resta |
| Restare acceso senza risparmio di batteria | Concesso a pochi casi, e Filo non è fra quelli | Un passo in più nelle impostazioni per chi ha un telefono che chiude Filo |
| Calendario | Nessun testo per Google ne dà ancora la ragione | «Sono libero giovedì?» non legge il calendario. Un impegno si prepara e lo salva il calendario |
| Sveglie al minuto da Android 13 (`USE_EXACT_ALARM`) | Concesso solo a sveglie e calendari | Un promemoria può tardare di qualche minuto, e Filo lo dice |

## Testi da incollare

Google li legge in inglese. L'italiano è per chi li incolla.

### READ_CONTACTS

> Filo is a home screen with a single search bar. As the user types a name, Filo finds the matching person and lets them call or write to that person in one tap. This is a core feature of the home screen and it needs the whole address book on the device: a contact picker selects one person at a time and cannot answer while the user is typing. Names, numbers, email addresses and companies are read on the device and are never uploaded as a list. When the user calls or writes to a person with Filo, that person's name and number stay in the conversation, which goes to the AI model (Claude by Anthropic) with the questions asked in the following three days. If the user turns on night learning, which is off by default, the name of a person opened right after a search with no results is sent too. Nothing else from the address book leaves the phone. Filo shows an in-app disclosure before the request, and works without the permission.

Italiano: Filo è una schermata iniziale con una barra sola. Mentre si scrive un nome trova la persona e la chiama o le scrive con un tocco. Serve tutta la rubrica sul telefono, perché la scelta di Android dà una persona alla volta. L'elenco non esce mai. Il nome e il numero di chi si chiama, o a cui si scrive, con Filo restano nel filo e vanno al modello con le domande dei tre giorni dopo; con «Impara di notte» acceso esce il nome di chi si apre dopo una ricerca a vuoto.

### PACKAGE_USAGE_STATS

> Filo shows four apps on the home screen and chooses them by the time of day. To do so it reads which apps are opened and when. The data is stored on the device only. If the user turns on night learning, which is off by default and has its own disclosure, the app opened right after a search with no results is sent to Anthropic to learn the missing word. Filo shows an in-app disclosure before opening the system page, and works without the permission.

Italiano: le quattro app della casa cambiano con l'ora, e per sceglierle Filo legge quali si aprono e quando. Resta sul telefono. Con «Impara di notte» acceso esce l'app aperta dopo una ricerca a vuoto.

### BIND_NOTIFICATION_LISTENER_SERVICE

> Filo collects the day's notifications into one line of its conversation, so the user can find one that was dismissed by mistake. Notification contents are stored on the device. The user can also turn on a filter, off by default, that silences notifications that do not matter: to decide, it sends the app name, the sender, the text and how similar notifications were handled before to the AI model (Claude by Anthropic), and it says so on its own consent screen first. Otherwise a notification leaves the phone only if the user adds it to a question. Codes that Filo recognises are masked, and for banking, payment and health apps only the arrival is recorded and nothing is sent. Filo shows an in-app disclosure before opening the system page, and works without the permission.

Italiano: raccoglie le notifiche in una riga al giorno, sul telefono. Vanno al modello solo con «Togli il rumore dalle notifiche», che parte spento e prima dice cosa manda, o se si porta una notifica in una domanda. Quelle di banche, pagamenti e salute mai.

### CAMERA

> The camera has two uses. 1) It reads a QR code that the user points at while Filo's home screen is open. It turns on for two seconds at most. Images are analysed on the device, never saved and never uploaded. This feature is off by default. 2) Filo includes a web browser. A website can use the camera, for example for a video call or to take a photo to upload, only after the user says yes to that website, and only while its page is open. Those images go to the website, not to Filo. Filo shows an in-app disclosure before the request, and works without the permission.

Italiano: due usi. Legge un QR inquadrato con la casa davanti, due secondi al massimo: quelle immagini non si salvano e non escono. Nel browser la usa un sito, dopo un sì a quel sito e finché la sua pagina è aperta: le immagini vanno al sito, non a Filo.

### RECORD_AUDIO

> The microphone has two uses. 1) Dictation into the bar, started by a tap or a press. The recording is sent to OpenRouter to be transcribed and is deleted from the phone as soon as it becomes text. This feature appears only after the user adds their own OpenRouter key. 2) Filo includes a web browser. A website can use the microphone, for example for a call, only after the user says yes to that website, and only while its page is open. That audio goes to the website, not to Filo. Filo shows an in-app disclosure before the request, and works without the permission.

Italiano: due usi. La dettatura: la registrazione va a OpenRouter per essere trascritta, e dal telefono si cancella appena è testo. Nel browser lo usa un sito, dopo un sì a quel sito e finché la sua pagina è aperta: l'audio va al sito, non a Filo.

### ACCESS_COARSE_LOCATION, ACCESS_FINE_LOCATION

> Filo includes a web browser. When a website asks for the user's location, for example to show a map or find the nearest shop, Filo asks the user first, naming that website. Only after a yes, and only while the page is open, the website receives the location. The user can choose the approximate location instead. Filo does not use the location for itself, does not store it and does not send it to anyone else. It is never read in the background. Filo shows an in-app disclosure before the request, and works without the permission.

Italiano: solo nel browser. Quando un sito chiede dove sei, Filo lo chiede prima a te, col nome del sito: il punto va a quel sito, finché la sua pagina è aperta. Filo non lo usa per sé e non lo conserva.

## Da dove vengono le regole

- Aperte e lette: accesso a tutti i file (<https://developer.android.com/training/data-storage/manage-all-files>), visibilità delle app
  (<https://developer.android.com/training/package-visibility>), batteria (<https://developer.android.com/training/monitoring-device-state/doze-standby>),
  versione minima richiesta (<https://developer.android.com/google/play/requirements/target-sdk>), testi generati dall'IA
  (<https://developer.android.com/distribute/play-policies/ai-generated-content>).
- **Conosciute solo dai riassunti di una ricerca**, perché da dove si costruisce Filo support.google.com è chiuso: contatti e moduli sui permessi
  (<https://support.google.com/googleplay/android-developer/answer/16558241>, <https://support.google.com/googleplay/android-developer/answer/9214102>),
  foto e video (<https://support.google.com/googleplay/android-developer/answer/16935362>), installare app
  (<https://support.google.com/googleplay/android-developer/answer/12085295>), accessibilità
  (<https://support.google.com/googleplay/android-developer/answer/10964491>), dichiarazione dentro l'app
  (<https://support.google.com/googleplay/android-developer/answer/11150561>). Se la Console dice altro, vale la Console.
