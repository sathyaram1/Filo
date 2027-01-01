# Sicurezza di Filo

Questo documento spiega **come Filo protegge i tuoi dati e il tuo account**.
È scritto per due tipi di lettore:

- se sei un **utente** (alpha tester), la sezione "In breve" ti dice cosa
  succede ai tuoi dati in parole semplici;
- se sei uno **sviluppatore** o vuoi controllare il progetto, le sezioni
  tecniche descrivono le scelte di design e perché le abbiamo fatte.

Filo è un browser AI-native: gira sul tuo computer (app Electron) e in futuro
su telefono e altri dispositivi, condividendo lo stesso account. Proprio
perché tocca dati sensibili — cronologia, appunti, e in prospettiva un gestore
password — la sicurezza è un requisito di design, non un'aggiunta successiva.

> **Stato:** Filo è in **alpha test**. Alcune delle misure descritte qui sono
> già attive, altre sono progettate ma non ancora implementate. Ogni sezione
> indica il suo stato con ✅ (attivo), 🔜 (progettato, in arrivo) o 💭 (deciso
> ma rimandato). Questo documento è la fonte di verità: viene aggiornato man
> mano che le misure entrano in funzione.

---

## In breve (per chi usa Filo)

- **L'accesso è facoltativo.** Filo funziona anche senza account: crea da sé
  un'identità anonima per la tua installazione, ed è su quella che poggiano
  il tuo posto e la sua chiave. Se vuoi, puoi accedere con Google: non creiamo né
  conserviamo password, e 2FA e recupero li gestisce Google (§1).
- **Le tue credenziali restano sul tuo dispositivo**, cifrate dal sistema
  operativo: l'accesso Google, l'identità anonima e la chiave personale dei
  modelli. Non vengono mai mandate alle pagine web che visiti (§2, §3).
- **Memorie, appunti e cronologia sono salvati solo sul tuo dispositivo**, e
  i server di Filo non li ricevono. Ai modelli invece arrivano: quando Filo
  usa un modello gli manda quello che serve per rispondere, per esempio le
  conversazioni, le memorie, gli appunti, il testo delle pagine e dei
  documenti che legge, quello che stampa il terminale, lo screenshot della
  pagina su cui ti guida l'Aiuto. Quei messaggi vanno a OpenRouter e al
  fornitore che serve il modello (§4).
- **Alcuni servizi esterni ricevono pezzi della tua navigazione**: Google Safe
  Browsing un frammento dell'impronta degli indirizzi che apri, non gli
  indirizzi, e i registri dei domini il nome dei siti che sembrano sospetti
  (`src/main/services/safebrowse/net.js`); il motore di ricerca dell'agente
  le ricerche che formula (`src/main/services/webSearch.js`); il servizio di
  icone di Google il nome dei siti che la home ti suggerisce
  (`src/pages/dashboard/dashboard.js`). L'elenco intero sta nel documento
  sulla privacy (`transparency/privacy.md`, «Gli altri servizi»).
- **Il server di Filo riceve** i feedback che mandi, l'identità anonima
  dell'installazione con il suo posto (pseudonimo e quanto spende in una
  settimana, mai per cosa), i voti della bacheca, il nome del sito su cui usi
  l'Aiuto e, se partecipi al red team, i tuoi tentativi. Se accedi con Google,
  il servizio di accesso tiene email e nome (§6).
- **I feedback che invii** (testo, indirizzo della pagina, allegati) partono
  cifrati per l'owner del progetto. Li leggono lui, gli agenti che lavorano
  la segnalazione e i giudici automatici, cioè dei modelli che la
  classificano. Non includere in un feedback informazioni che non vuoi
  condividere (§6).
- **Quando l'Aiuto ti guida su un sito**, i passi che fai restano sul tuo
  computer: per ora Filo non li raccoglie e non li manda a nessuno (vedi §8).
- **Trasparenza:** questa pagina dice come Filo protegge i tuoi dati e cosa
  esce dal tuo computer. L'elenco completo di cosa raccogliamo, campo per
  campo, sta nel documento sulla privacy (`transparency/privacy.md`, lo stesso
  della pagina Trasparenza dentro Filo). Se qualcosa cambia, cambia anche qui.

---

## 1. Identità e accesso (account)

**Stato: ✅ (attivo)**

Per usare Filo non serve un account. Al primo bisogno Filo crea da sé
un'**identità anonima per la tua installazione**: un account Firebase senza
email né password, su cui poggiano il tuo posto e la sua chiave
(`src/main/auth/anon-auth.js`).

L'accesso con **"Accedi con Google"** (Google OAuth 2.0) è facoltativo. Se lo
fai, Filo collega l'account Google all'identità della tua installazione, così
posto e chiave restano dove sono. Se quell'account è già collegato a
un'altra installazione, per esempio su un secondo computer, l'accesso riesce
lo stesso, ma le due installazioni restano due identità distinte
(`src/main/auth/google-auth.js`).

Perché l'accesso passa da Google:

- Non gestiamo password: niente database di password da proteggere, niente
  reset, niente furti di credenziali lato nostro.
- Google fornisce già autenticazione a due fattori e recupero account.
- Un unico account potrà valere su tutti i dispositivi (oggi desktop; in
  futuro telefono, TV…), che è il modello "una super-app per tutti i tuoi
  dispositivi" verso cui Filo va.

### Come avviene il login (flusso tecnico)

Filo è un'app **desktop**, e le app desktop hanno regole OAuth diverse da un
sito web. Seguiamo lo standard **RFC 8252 ("OAuth 2.0 for Native Apps")**:

- **Authorization Code Flow con PKCE** (Proof Key for Code Exchange). Le app
  native non possono custodire un "client secret": quello che Google dà ai
  client desktop sta dentro l'app e non è un segreto, quindi non ci contiamo.
  A proteggere il login è PKCE, che lega la richiesta alla risposta tramite
  un segreto generato al volo (`code_verifier`), impedendo l'intercettazione
  del codice di autorizzazione (`src/main/auth/pkce.js`,
  `src/main/auth/config.js`).
- **Consenso in una scheda di Filo, non in una webview incorporata (#1123).**
  Filo è un browser completo: la schermata di login Google si apre in una
  scheda normale, la stessa in cui apriresti accounts.google.com a mano, con
  lo user agent di sempre. Così l'accesso a Google vale anche per YouTube,
  Gmail e Drive nelle schede. Se Google rifiuta l'accesso lì dentro («browser
  non sicuro», `disallowed_useragent`, una sua pagina d'errore), Filo lo
  riconosce, chiude la scheda e apre lo stesso indirizzo nel browser di
  sistema: l'accesso a Filo riesce lo stesso. Il controllo di Google non si
  aggira.
- **Redirect su loopback locale** (`http://127.0.0.1:<porta>`): Filo apre un
  micro-server temporaneo solo su `127.0.0.1` per ricevere il codice di
  autorizzazione, poi lo chiude. Niente di questo è esposto in rete
  (`src/main/auth/google-auth.js`). Il micro-server ascolta solo la risposta
  che porta il codice casuale (`state`) creato per quell'accesso. Un altro
  programma del computer che gli scrive riceve un rifiuto, e l'accesso continua.

---

## 2. Dove vengono salvati i token di accesso

**Stato: ✅ (attivo)**

Dopo il login, Filo conserva i token che dimostrano la tua identità. **Non**
li mettiamo in un file di testo o in `localStorage` (sarebbero leggibili da
qualsiasi programma sul computer). Usiamo invece **`safeStorage` di Electron**,
che cifra i dati con le API del sistema operativo
(`src/main/auth/token-store.js`). Allo stesso modo, ognuna nel suo file,
stanno cifrate l'identità anonima dell'installazione
(`src/main/auth/anon-auth.js`) e la chiave personale dei modelli che ricevi
quando riscatti un invito (`src/main/auth/wallet-store.js`).

- **Windows:** DPAPI (legata al tuo account utente Windows)
- **macOS:** Keychain
- **Linux:** KWallet su KDE; sugli altri desktop, sway, i3 e Hyprland
  compresi, il portachiavi del sistema attraverso libsecret
  (`src/main/portachiavi.js`, scelta in `src/main/main.js`)

Senza un portachiavi Filo non scrive niente di tutto questo su disco: l'accesso
resta solo in memoria e vale fino alla chiusura di Filo
(`src/main/auth/token-store.js`). Filo te lo dice appena accedi, e dove può
spiega cosa installare; nel menu dell'account compare «Accesso valido fino
alla chiusura di Filo» (`src/main/services/handlers/auth.js`,
`src/renderer/shell.js`).

Non implementiamo crittografia "fatta in casa": ci appoggiamo ai meccanismi
del sistema operativo, che sono quelli che proteggono già le altre credenziali
della tua macchina.

---

## 3. Isolamento: i token non toccano mai le pagine web

**Stato: ✅ per i token; 🔜 per il resto del canale fra le pagine e Filo, che
stiamo restringendo**

Filo è un browser, quindi carica siti web di terze parti. Una pagina web
**non deve mai poter leggere** i tuoi token o i tuoi dati di Filo. Per questo:

- L'autenticazione e i token vivono **solo nel processo principale** (il
  "cervello" dell'app, in Node.js), mai nel contesto delle pagine web
  (`src/main/auth/`).
- Le pagine web esterne girano con `contextIsolation` attivo e senza accesso a
  Node (`src/main/tabs.js`), e comunicano con Filo attraverso il preload
  (`src/preload/page-preload.js`). Quel canale non consegna i token, e le
  funzioni che leggono e gestiscono i feedback rispondono solo alle pagine di
  Filo (`src/main/services/handlers/origine.js`).

Cosa un sito possa chiedere a Filo attraverso quel canale, oltre a questo, lo
stiamo ancora restringendo: finché il lavoro è aperto, questa sezione promette
solo quello che c'è scritto qui sopra.

---

## 4. I tuoi dati personali (memorie, appunti, cronologia)

**Stato: ✅ salvati solo sul tuo dispositivo; 💭 sincronizzazione cifrata fra
dispositivi, rimandata**

Le "memorie" che Filo raccoglie su di te, gli appunti copiati e la cronologia
sono i dati **più sensibili** che l'app tocca. La nostra posizione:

- **Oggi sono salvati solo sul tuo dispositivo.** Non c'è sincronizzazione, e
  i server di Filo non li ricevono.
- **Ai modelli invece arrivano.** Filo funziona con modelli linguistici, e
  quando ne usa uno gli manda quello che serve per rispondere: le memorie
  (`src/shared/filoMemory.js`, `renderMemoryForPrompt`), gli appunti e i
  titoli delle schede aperte nel messaggio della home
  (`src/shared/constants.js`), il testo delle pagine su cui lavori (l'elenco
  funzione per funzione sta in `transparency/privacy.md`, «I modelli»), i
  candidati di una ricerca fra i tuoi documenti
  (`src/main/services/documentiIndice.js`), il testo delle schede che chiudi,
  per il riassunto con cui la cronologia le ritrova
  (`src/main/services/handlers.js`, `enrichArchivedTab`). Quei messaggi vanno
  a OpenRouter, che li passa al fornitore che serve il modello
  (`src/main/services/providers/openrouter.js`). Cosa ne fanno lo dicono le
  loro condizioni: questo documento non promette niente al posto loro.
- **Quando attiveremo il multi-dispositivo** (telefono, TV…), il principio
  guida sarà la **cifratura end-to-end**: i dati verranno cifrati sul tuo
  dispositivo prima di partire, e i nostri server custodiranno solo blocchi
  cifrati che **non siamo in grado di leggere**. La chiave non lascia i tuoi
  dispositivi.

Questa è una scelta deliberata: preferiamo *non poter* vedere i tuoi dati
piuttosto che chiederti di fidarti che non li guardiamo.

---

## 5. Gestore password (futuro)

**Stato: 💭 (rimandato, con un vincolo di design fissato fin da ora)**

Un gestore password integrato è nei piani, ma non sarà nell'alpha iniziale.
Quando lo costruiremo, sarà **zero-knowledge** per design:

- La chiave che cifra il tuo "caveau" di password deriva da un **segreto che
  controlli tu** (es. una master password), **non** dalla tua sessione Google.
- Conseguenza: anche chi gestisce i server di Filo (cioè noi) **non può
  decifrare** le tue password. Identità (Google) e chiave del caveau restano
  due cose separate.

Fissiamo questo vincolo fin d'ora — account ≠ chiave del caveau — proprio per
non incastrarci in un'architettura insicura più avanti.

---

## 6. I dati che raccogliamo: i feedback

**Stato: ✅ (attivo)**

Filo permette di inviare feedback (col tasto destro, da qualsiasi pagina). Un
feedback contiene:

- il **testo** che scrivi;
- eventuali **screenshot** e file che alleghi;
- l'**URL** e il titolo della pagina da cui scrivi, lo **user agent** (per
  riprodurre il bug) e un **identificativo del dispositivo** (`clientId`, un
  codice casuale dell'installazione);
- un **titolo breve**, che un modello scrive partendo dal testo.

Testo, indirizzo della pagina, identificativo e allegati partono **cifrati**
con una chiave che apre solo l'owner del progetto; se la cifratura non è
disponibile, il feedback non parte (`src/shared/feedback.js`, `submit`).
Accanto viaggiano l'impronta dell'identificativo (`clientIdHash`), che serve a
riconoscere i tuoi feedback senza decifrarli, e, se questa copia di Filo ha un
posto, il suo pseudonimo, che lega la segnalazione al posto senza dire chi
sei. Restano in chiaro anche il titolo breve, il titolo della
pagina, lo user agent e i nomi dei file allegati. "In chiaro" vuol dire non
cifrato, non pubblico: chi può leggere il documento lo dicono le regole del
§7.

Il feedback parte da una funzione del server (`feedbackSubmit`), con l'identità
anonima dell'installazione. Insieme viaggia un'impronta del computer
(`src/main/services/identitaMacchina.js`): il codice che il sistema operativo
gli dà resta sul computer, ne parte solo l'hash. Accanto al feedback il server
tiene le impronte del computer e dell'indirizzo IP, rifatte con un segreto che
sta solo lì; l'indirizzo in chiaro non lo scrive e non lo manda a nessuno.

Questi dati vengono salvati su Google Firebase (Firestore + Storage) e ci
servono solo per correggere bug e migliorare l'app. Oltre alle persone il
testo lo leggono i **giudici automatici**, modelli scelti fra quelli ammessi
dalla politica sui modelli, che decidono se un feedback è legittimo, spam o un
attacco (`FEEDBACK-STATES.md`, `transparency/models.md`), e gli **agenti** che
lavorano la segnalazione. **Non includere in un feedback dati che non vuoi
condividere.**

Filo stesso, quando si accorge di non saper fare una cosa che gli chiedi o
che qualcosa non ha funzionato, può mandare da solo una segnalazione
generica: senza le tue parole e senza l'indirizzo della pagina, con un avviso
che ti lascia annullarla. Si spegne in Sicurezza, «Segnalazione automatica dei
problemi» (`src/shared/autoFeedback.js`).

### Cos'altro riceve il server di Filo

I feedback non sono l'unica cosa che arriva al server. Ci sono anche:

- l'**identità anonima** dell'installazione (§1) e il suo **posto**:
  pseudonimo, impronta della chiave e quanto spende in una settimana, mai per
  cosa (`src/main/services/handlers/wallet.js`, regole `wallet-accounts` in
  `firestore.rules`);
- i **voti** e le richieste di riapertura che lasci sulla bacheca
  (`firestore.rules`, `feedback-public`; la riapertura passa dal server, nella
  funzione `bachecaRiapri`);
- se partecipi al **red team**, i tuoi tentativi
  (`src/main/services/handlers/redteam.js`);
- se accedi con Google, **email e nome** dell'account, che restano nel
  servizio di accesso di Firebase (`src/main/auth/google-auth.js`);
- quando usi l'Aiuto, il **nome del sito** di cui chiede i percorsi (§8,
  `src/shared/paths.js`).

L'elenco completo, campo per campo, con cosa ne facciamo e per quanto lo
teniamo, sta nel documento sulla privacy (`transparency/privacy.md`).

---

## 7. Permessi: chi può fare cosa sui feedback

**Stato: ✅ per le regole di Firestore (`firestore.rules`), pubblicate e
confrontate col progetto il 22/09/2026. Per gli allegati le regole sono nel
repo (`storage.rules`) e valgono da quando si pubblicano col comando qui sotto.**

Le regole (Firebase Security Rules) dicono:

- **Chiunque** può **inviare** un nuovo feedback (in forma anonima). Non serve
  loggarsi: vogliamo abbassare al massimo l'attrito per ricevere segnalazioni.
  Nel database però non lo scrive l'app: passa dal server, che lo controlla e
  gli dà il numero. Una scrittura diretta viene respinta, e così quella sul
  contatore dei numeri. Chi l'ha mandato può ritirarlo finché non è risolto.
- **Nessuno può LEGGERE i feedback**, a parte chi li gestisce: gli
  amministratori, il server che li lavora e gli agenti autorizzati che
  risolvono le segnalazioni (un elenco a parte, sul server). Quello che invii
  non è consultabile da un altro utente, e nemmeno da chi conoscesse
  l'indirizzo del documento.
- Lo stesso vale per gli **screenshot e i file** che alleghi: non si possono
  elencare e non si aprono conoscendone l'indirizzo. L'unica chiave è il codice
  di scarico che sta nel link, e quel link non esce dalle mani di chi gestisce i
  feedback. Se un codice dovesse scappare si può cambiare, e da quel momento il
  vecchio link non apre più niente.
- Quello che tutti possono vedere è la **bacheca dei miglioramenti**, e sono
  solo i campi pensati per stare lì: il titolo breve di un problema già
  risolto, il testo della segnalazione riscritto dal server alla chiusura
  senza email, nomi e altri dati che identificano qualcuno e con gli errori
  corretti, il suo numero, le date, lo
  stato, la versione in cui è uscito, la frase scritta per chi l'aveva
  segnalato, il premio, i voti e le richieste di riapertura. Non il testo
  com'è arrivato, non l'indirizzo della pagina, non gli screenshot, non le
  note di lavorazione. Quei campi vivono in una raccolta separata, una
  vetrina che riempie chi gestisce i feedback. La raccolta vera resta chiusa.
- **Gli amministratori** (un elenco ristretto di email autorizzate) possono
  **gestire** i feedback: cambiarne lo stato, la priorità, le note, o
  cancellarli. Gli agenti autorizzati possono solo farli avanzare di stato e
  scriverci le note di lavorazione: niente priorità, niente archivio, niente
  cancellazioni. Chi ha il suo posto in Filo, su un feedback altrui, può solo
  aggiungere il proprio voto, con un peso uguale per tutti, o chiedere che un
  problema risolto venga riaperto: la richiesta la scrive il server, insieme
  alla segnalazione collegata, con un tetto al giorno per posto. Un
  account anonimo senza posto non scrive niente sulla bacheca (può solo
  ritirare un voto che porta il suo nome); lo stato lo cambia solo chi gestisce i feedback.
- La lista degli amministratori è una raccolta dedicata sul server: per
  aggiungere un collaboratore basta aggiungere la sua email, senza modificare
  il codice dell'app.
- Gli **allegati** (gli screenshot, cioè il tuo schermo) non sono pubblici.
  Chiunque può caricarne di nuovi insieme a un feedback, anche senza login, ma
  solo come li carica Filo: cifrati, con un nome che non si indovina e senza
  scegliere niente di come si scaricano. Un file qualunque caricato da fuori
  viene rifiutato. Nessuno può sovrascriverli, cancellarli o farsi dare
  l'elenco di quelli che ci sono. Si aprono da una strada sola: il collegamento che nasce insieme
  all'allegato e che vive dentro il tuo feedback. Nemmeno chi riceve le
  segnalazioni ne ha un'altra, ed è voluto — è quello che rende utile ritirare
  quel collegamento se finisce in giro. Prima bastava il nome del deposito, che
  è scritto nel codice, per scaricarli tutti.

C'è una seconda raccolta che si legge senza credenziali, quella dei percorsi
dell'Aiuto, e va detto perché. Per ora non ci entra niente di tuo: la raccolta
dei percorsi è spenta (§8) e i passi delle tue sessioni non escono dal computer.
Quando sarà riaccesa, Filo potrà tenere da parte come l'assistente ti ha aiutato
a fare qualcosa su un sito: il dominio, il percorso della pagina da cui si parte
(senza la parte dopo il punto interrogativo), una riga che riassume l'obiettivo,
riscritta da un modello e scartata se non è generica, i nomi degli elementi
toccati e se la cosa è riuscita. Ogni installazione rilegge i percorsi del sito
che ha davanti, e per questo la lettura è aperta. Lì dentro non ci sarà niente
che dica da quale installazione arriva: nessun identificativo, nessun account,
nemmeno la versione di Filo che l'ha raccolto. Le cose scritte qui sopra saranno
tutte quelle che partono, e non ce ne saranno altre. Quei documenti non li
scriverà il client ma il server, che rifà la pulizia e tiene i limiti di
frequenza.

La sicurezza qui non sta nel nascondere la chiave API di Firebase (che, come in
tutti i progetti Firebase, è pubblica per design e visibile nel client): sta
**interamente nelle regole** descritte sopra, che sono il vero confine.

Da qui segue una cosa che non è ovvia: **aver fatto il login non è un
permesso**. La chiave è pubblica e per entrare basta un account qualunque,
anche uno anonimo creato al momento (è così che nasce l'identità di ogni
installazione, §1), quindi una regola che chiede solo di essere autenticati
lascia passare chiunque, anche chi Filo non l'ha mai installato. Le credenziali
condivise, cioè le chiavi dei servizi AI che Filo usa per conto tuo, le legge
**solo un amministratore**. Le chiavi di default, quelle che fanno funzionare
Filo appena installato, il tuo computer non le scarica: arrivano già dentro
l'applicazione, messe lì quando la versione viene costruita, e si rinnovano
con l'aggiornamento automatico (`src/main/config/default-keys.js`). Chi
riscatta un invito usa invece una chiave dei modelli personale: la crea il
server, l'app la riceve e la conserva cifrata come le credenziali di accesso
(`src/main/auth/wallet-store.js`, vedi §2).

### Le regole cambiano solo quando le pubblichi

Se le regole sono l'unico confine, il confine si sposta quando le regole
arrivano sul progetto Firebase, non quando il file cambia nel repo. Le
pubblica GitHub (regole.yml di filo-security) subito dopo ogni fusione su main
che le tocca: il server lo accende, rimanda il segnale se dopo un'ora non sono
uscite, e alle sei ore apre l'allarme in Gestione; l'orario della corsa fa da
rete. A mano resta il rimedio, da main allineato a origin/main (la guardia
rifiuta un ramo o una modifica non fusa):

```bash
npm run regole:pubblica    # regole e indici di Firestore, regole dello storage, pagina delle approvazioni
```

La guardia sta anche dentro `firebase.json` (predeploy): un `firebase deploy`
lanciato a mano sulle regole, da qualunque cartella, si ferma col motivo.

Finché quel comando non gira, una regola stretta nel repo è una porta ancora
aperta in produzione, e il lavoro sembra finito mentre non lo è.

Gli **indici** viaggiano con le regole nello stesso comando apposta. Una query
che si appoggia a un indice non ancora pubblicato viene rifiutata dal server, e
la funzione che dipende da quella query smette di dare risultati senza che si
rompa niente di visibile: il caso peggiore, perché nessuno se ne accorge.

**L'ordine conta**, e sbagliarlo costa il lavoro due volte. Prima si pubblicano
le regole, poi si ruotano le chiavi dai pannelli dei servizi. Al contrario, le
chiavi nuove finiscono in un documento che chiunque può ancora leggere, e la
rotazione è da rifare da capo.

**Poi vanno ruotati i codici di scarico degli allegati vecchi.** Le regole nuove
negano il `get` sul deposito, quindi un allegato si apre solo col codice che sta
nel suo link. Quel codice è quello che serviva: gli indirizzi degli allegati
stavano dentro i documenti dei feedback, leggibili da chiunque fino a questo
audit, e chi li ha raccolti in quei mesi se li tiene. Ruotare il codice di un
file (Firebase Console → Storage → il file → «Crea nuovo token di download», e
cancella il vecchio) manda in errore i link scappati. Prima serviva a zero,
perché col `get` aperto il file si prendeva lo stesso dall'indirizzo. Vale
soprattutto per gli allegati anteriori al 25 giugno 2026, che non sono cifrati.
Dopo la rotazione i link dentro i documenti dei feedback puntano al codice
vecchio, quindi quei documenti vanno riscritti col link nuovo: è lo stesso
lavoro di migrazione dei documenti storici, e si fa insieme.

---

## 8. I percorsi condivisi dell'Aiuto

**Stato: 💭 — raccolta spenta fino a dopo il lancio.** Per ora i passi delle
tue sessioni non escono dal computer: l'Aiuto non chiede «Ha funzionato?», non
paga nessun modello per ripulirli, e i percorsi che una versione precedente
aveva lasciato in coda si buttano al primo avvio senza spedirli. Per
riaccenderla manca la callable `pathSubmit`, la funzione del server che riceve i
percorsi: oggi l'indirizzo risponde che non esiste. La raccolta si accende e si
spegne da un interruttore solo, e chi scrive `pathSubmit` lo riaccende nello
stesso lavoro. La lettura resta com'è: l'Aiuto chiede i percorsi del sito che ha
davanti e li tratta come contenuto esterno (in fondo a questa sezione). Le
regole non lasciano scrivere nessun client.

Quello che segue descrive la raccolta com'è costruita, cioè come ripartirà.

A raccolta accesa, quando l'Aiuto ti accompagna passo passo su un sito e alla
fine rispondi a «Ha funzionato?», Filo può salvare la traccia di quella
navigazione. Dentro ci sono il dominio, la sezione di partenza, la sequenza di
elementi toccati e una frase che riassume l'obiettivo, scritta da un modello che
vede solo dati programmatici.

Prima di partire, da tutti e tre (elementi toccati, sezione di partenza, frase
dell'obiettivo) vengono cancellati i dati che identificano una persona:
indirizzi email, IBAN, codici fiscali, numeri lunghi, numeri scritti con spazi o
trattini (i telefoni, le carte) e i soprannomi che cominciano con la chiocciola.
Al loro posto resta un segnaposto. La stessa cancellazione si rifà in lettura,
perché nella raccolta ci sono anche documenti nati prima.

Il **nome del sito** invece non si ripulisce, e non si può: è anche l'indirizzo
sotto cui il documento va a finire, quindi riscriverlo vorrebbe dire metterlo
dove nessuno lo cercherà. O esce com'è, o il percorso non si pubblica. Quindi
due difese. La prima: i siti che non sono di nessuno non si raccolgono affatto,
e sono gli indirizzi numerici (il router di casa), i nomi di una parola sola
(`localhost`, e l'host delle pagine interne di Filo, dove l'Aiuto si apre con lo
stesso tasto), i suffissi di rete locale (`.local`, `.lan`, `.intranet`), i nomi
riservati che non esistono e non esisteranno mai su Internet (`.localhost`, cioè
il modo in cui i contenitori chiamano il servizio di prova sulla propria
macchina; `.test`, che è il progetto in lavorazione e spesso porta il nome di un
cliente; `.invalid`, `.example`) e le reti anonime (`.onion`, `.alt`, `.i2p`),
dove il nome del sito è il segreto. Il punto finale della forma assoluta si
toglie prima di guardare, o `localhost.` passerebbe dove `localhost` non passa.
Lì il nome direbbe come si chiama la tua macchina o per chi lavori. Dove non si
raccoglie, l'Aiuto non chiede nemmeno «Ha funzionato?», ed è lo stesso motivo
per cui oggi non lo chiede da nessuna parte: una promessa di condivisione che
non si avvera è peggio del silenzio. La seconda: su tutti gli altri decide il
secondo modello, che il nome del sito ce l'ha davanti insieme al resto e sa che
`mariorossi.github.io` dice di chi è il sito, non cos'è.

Dalla sezione di partenza sparisce anche il **nome utente scritto a lettere**,
quando si capisce da dove sta: dopo una parola che annuncia una persona
(`/utente/`, `/usr/`, `/profilo/`, `/in/`, `/clienti/`) e in testa all'indirizzo
sui siti dove il primo pezzo è sempre un profilo. E anche un pezzo più in là:
moltissimi siti mettono dopo la parola un numero e subito dopo il nome per
esteso della stessa persona, e di `/users/12345/mario-rossi` resta
`/users/[ID]/[ID]`. Quella zona è lunga due pezzi e si chiude al primo che non
ha la forma di un nome, così `/user/mariorossi/comments/abc` tiene «comments».

Dentro quella zona un pezzo **tiene le parole da sezione finché ne trova**, e
dalla prima parola che una sezione non è in poi resta un segnaposto. Serve
perché le sezioni delle aree personali hanno la stessa forma di un cognome:
`fatture-elettroniche` e `rossi-fatture` sono tutte e due due parole attaccate
da un trattino. Chiedere che UNA sola parola fosse da sezione faceva uscire il
cognome che le stava accanto; chiederlo a TUTTE cancellava le sezioni vere,
perché quasi tutte hanno accanto una parola che nella lista non c'è. Con la
regola sulla posizione il nome sta sempre dalla parte del segnaposto: di
`fatture-elettroniche` resta `fatture-[ID]`, di `rossi-fatture` resta `[ID]`, e
`note-spese` resta per intero. Vale anche per il primo pezzo dopo la parola che
annuncia la persona, dove prima c'era un segnaposto e basta: `/utente/ordini` e
`/utente/preferiti` arrivavano a chi legge scritti allo stesso modo.
Di `/u/mario.rossi/ordini/847362`
resta `/u/[ID]/ordini/[NUMERO]`: dice in che punto del sito si parte, che è
l'unica cosa per cui chi riusa un percorso lo legge, e non dice su quale conto.
Un nome utente è spesso lo stesso su più siti, e da solo rimetteva insieme i
percorsi di una persona. Quello che nessuna di queste regole vede lo guarda il
secondo modello, che ha davanti il nome del sito, l'indirizzo e i nomi degli
elementi **come uscirebbero** e scarta tutto il percorso se ci riconosce
qualcuno.

Nel documento **non c'è niente del mittente**: nessun identificativo, e nemmeno
lo user agent, che non serviva a chi legge e bastava — sistema, versione, lingua
— a rimettere insieme i percorsi della stessa installazione.

E non basta: su ogni documento Firestore scrive da sé l'ora di creazione, al
microsecondo, e la rimanda a chiunque legga. Non c'è regola che la tolga. Due
percorsi arrivati su due siti diversi a meno di un secondo l'uno dall'altro
sono della stessa persona nella stessa sessione — la chiave che togliere
l'identificativo doveva eliminare, rifatta con l'orologio. Quindi, a raccolta
accesa, Filo **non spedisce un percorso quando lo fai**: lo tiene sul tuo
computer e lo manda più tardi, a un'ora sorteggiata nelle ventiquattr'ore
successive, uno alla volta.
Due percorsi della stessa sessione partono a ore di distanza, in ordine
qualsiasi, mescolati a quelli di tutti gli altri.

Una cosa da sapere, perché è il prezzo dell'anonimato: **una volta partito**, un
percorso non si può più ritrovare e cancellare, perché non porta niente che dica
chi l'ha fatto. Nessuno può farlo, noi compresi. Si cancella un sito intero,
dalla console, o niente. Prima di partire invece è ancora sul computer di chi
l'ha fatto, per ore, e lì un modo di toglierlo sarebbe possibile: oggi non c'è
e la scelta è dell'owner (segnalata con #584, sesto giro).

È l'unico dato di Filo fatto per attraversare il confine fra utenti: a raccolta
accesa, quello che salvi tu finisce nel prompt dell'Aiuto di un altro. Quindi
valgono due regole insieme.

**In scrittura non scrive nessun client.** Le regole Firestore negano create,
update e delete su `paths` a chiunque. Un percorso entra solo attraverso la
Cloud Function `pathSubmit` del backend di sicurezza (ancora da scrivere: vedi
lo stato in cima a questa sezione), che riapplica la pulizia condivisa e tiene i
limiti di frequenza. Prima bastavano dei vincoli di forma, e
la chiave web di Firebase è pubblica per design: chiunque poteva depositare un
«percorso» per il dominio che voleva, saltando i due modelli che nell'app
ripuliscono i percorsi. Nessuna regola se ne può accorgere, perché quei modelli
girano sulla macchina di chi naviga.

Il contratto della callable, per chi la implementa nel backend:

- accetta anche richieste **senza login**, così il mittente resta anonimo.
  L'identità arriva come `Authorization: Bearer <ID token>` e c'è sempre: è
  quella dell'installazione, l'account anonimo che Filo si crea da sé (lo
  stesso del tuo posto), non il login Google, che è opzionale. Il
  server la verifica. Se per un guasto non arrivasse, restano il `clientId`
  della richiesta e l'IP, ma sono ripieghi: il primo se lo dichiara il
  mittente, il secondo cambia da solo;
- riapplica `sanitizeSubmission` di `src/shared/pathsSafety.js`. È il modulo
  condiviso che il backend incorpora al deploy, e la pulizia deve restare la
  stessa dalle due parti. Una copia scritta a mano diverge in silenzio;
- tiene un **limite di frequenza per identità**, e anche per dominio di
  destinazione. Un attacco rende avvelenando lo stesso dominio molte volte;
- scrive con l'Admin SDK **sotto il dominio**: il documento va in
  `paths/<dominio>/entries/<id>`, non nella collezione piatta `paths`. Il
  dominio è un segmento del percorso e non solo un campo, ed è quello che
  permette a una lettura di chiedere un sito solo invece della raccolta intera
  (vedi sotto). Un documento scritto nella vecchia forma piatta oggi non lo
  legge più nessuno;
- mette lui il `createdAt` (timestamp), **arrotondato al giorno**. La lettura
  ordina per quel campo, e un documento senza quel campo resta invisibile.
  L'arrotondamento è voluto: a chi riusa un percorso serve sapere se è fresco,
  perché i siti cambiano e i selettori invecchiano, e il giorno risponde a
  quella domanda; l'ora risponderebbe a un'altra, che non deve avere risposta.
  Il `clientId` e lo user agent invece **non entrano nel documento**, perché la
  raccolta è leggibile da chiunque e un identificativo stabile lì dentro
  legherebbe fra loro le navigazioni di una stessa installazione;
- risponde `{ result: { saved: true, id } }` oppure `{ result: { saved: false,
  reason } }`. Un rifiuto non è un errore dell'utente e non gli viene mostrato:
  la raccolta è best-effort.

**In lettura si chiede un sito alla volta.** Prima i percorsi stavano tutti
nella stessa collezione con la lettura aperta: una sola query con la chiave web
del repo — che è pubblica per design — li scaricava tutti, e da lì si
rimettevano insieme i percorsi della stessa persona su siti diversi. Chiudere la
scrittura non toccava quella porta. Adesso il dominio è un segmento del percorso
(`paths/<dominio>/entries`), e le regole reggono su tre cose insieme: la vecchia
forma piatta è chiusa in lettura (ci stanno anche i documenti col vecchio
identificativo dentro), l'elenco dei domini raccolti non si ottiene — direbbe da
solo chi frequenta cosa — e una query di gruppo sulle sottocollezioni è negata,
perché in `firestore.rules` non esiste nessun match ricorsivo che la autorizzi.
Aggiungerlo rimetterebbe in piedi il download della raccolta intera.

**In lettura sono contenuto esterno.** I percorsi restano leggibili da chiunque,
perché servono anche all'Aiuto di chi non ha un account. Chi li mette in un
prompt però li ripulisce di nuovo e li chiude fra due marcature, sotto
un'intestazione che dice da dove vengono e che sono dati, non ordini. Il
promemoria in fondo al prompt li cita insieme alla pagina, all'outline e
all'llms.txt del sito. Questo vale anche adesso che la scrittura passa dal
server, perché un percorso mandato in buona fede può contenere il testo di una
pagina ostile.

---

## 9. Aggiornamenti automatici

**Stato: ✅ (attivo)**

Filo si aggiorna da solo: a ogni avvio controlla se c'è una versione più
recente e la scarica (`src/main/updater.js`). Su Windows la installa la volta
dopo che apri Filo, con la barra di avanzamento, oppure in silenzio quando lo
chiudi, se lo scegli in Preferenze → Impostazioni avanzate → «Quando
installarla» (`src/main/aggiornamentoRegole.js`). Su Mac e su Linux prova a
installarla quando chiudi Filo, ma lì l'installazione può fermarsi: in quel
caso Filo te lo dice con una notifica, che spiega come installare la versione
nuova a mano. Su Windows, e su Linux dove può riscrivere il proprio file, Filo
si aggiorna anche mentre non usi il computer: dopo 10 minuti fermo (si cambiano
in Preferenze → Impostazioni avanzate) si chiude, installa la versione nuova
senza mostrare niente e si riapre, con gli stessi controlli sul file scaricato
(`src/main/aggiornamentoDaFermo.js`, `src/main/guardianoAggiornamento.js`). Gli
aggiornamenti vengono pubblicati come release ufficiali del progetto. Puoi
disattivare gli
aggiornamenti automatici dalle impostazioni (Preferenze → Impostazioni
avanzate → «Installa gli aggiornamenti da solo»), o chiedendolo a Filo, se
preferisci controllarli a mano. Filo continua a controllare e ti avvisa
quando c'è una versione nuova, che si installa solo quando premi «Installa».

---

## Come segnalare un problema di sicurezza

Della sicurezza di Filo si occupa il maintainer del progetto, **Sathyaram
Pontillo**. Le segnalazioni arrivano a lui.

Se pensi di aver trovato una vulnerabilità, **non scriverla in pubblico**, per
esempio in una issue o in un commento su GitHub. Questi canali restano privati:

- l'**email** a Sathyaram Pontillo,
  [hello@filo.red](mailto:hello@filo.red);
- la **segnalazione privata di GitHub**, dalla scheda Security del repository
  («Report a vulnerability»):
  [github.com/sathyaram1/Filo/security/advisories/new](https://github.com/sathyaram1/Filo/security/advisories/new);
- dall'app, il **canale dei feedback**: il testo parte cifrato (§6).

Scrivi cosa hai trovato, come si riproduce e su quale versione di Filo.
Trattiamo le segnalazioni di sicurezza con priorità. La correzione però si
scrive sul repository pubblico, e lì si legge qualche ora prima che arrivi a
chi usa Filo. È uno dei punti deboli descritti in `transparency/security.md`.

---

*Ultimo aggiornamento: 2026-10-23. Questo documento evolve insieme all'app;
le voci 🔜 e 💭 verranno aggiornate a ✅ quando le misure entrano in funzione.*
