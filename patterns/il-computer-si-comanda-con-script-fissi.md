# Il computer si comanda con script fissi, e i parametri stanno nell'ambiente

[← Tutti i pattern](../PATTERNS.md)

**La regola.** Volume, Bluetooth e Wi-Fi si cambiano con uno script scritto una
volta per piattaforma e lanciato dalla via del terminale (`runCommand`). Lo script
non contiene mai un parametro: lo legge dall'ambiente (`FILO_SIS_*`). Per questo
non è una riga di shell libera e non chiede la modalità terminale; il livello di
ogni comando sta nel registro, come per le altre azioni.

## Il caso (#874)

«Alza il volume al 40%», «spegni il Bluetooth», «collegati alla rete di casa»
obbligavano a uscire da Filo. Il nome di una rete o di un dispositivo però lo
sceglie qualcun altro (il bar sotto casa, chi ha rinominato le cuffie), e la
richiesta era esplicita: un nome con virgolette o caratteri speciali non deve
uscire dal suo parametro.

## Perché l'ambiente e non le virgolette

Mettere un nome dentro uno script con le virgolette giuste vuol dire rifare a mano
le regole di quotatura di tre shell diverse (e di PowerShell 5.1, che nel passare
un argomento a un programma esterno perde le virgolette interne). Nell'ambiente il
valore arriva intero per costruzione:

- **sh** (Linux, Mac): `"$FILO_SIS_RETE"`, sempre fra virgolette doppie. La
  sentinella lo controlla per ogni riferimento.
- **AppleScript** (volume su Mac): `system attribute "FILO_SIS_LIVELLO"`, e lo
  script arriva a `osascript` con un heredoc fra apici, che la shell non espande.
- **PowerShell** (Windows): `$env:FILO_SIS_RETE` passato a codice C#. Il Wi-Fi si
  collega con `wlanapi` (`WlanConnect`), non con `netsh`: così il nome non passa da
  nessuna riga di comando.
- Su Linux il nome non arriva nemmeno alla shell: si passa l'identificativo che
  NetworkManager ha dato alla rete, e un indirizzo controllato per il Bluetooth.

Il nome detto dall'utente («le cuffie Sony») si risolve in JavaScript contro
l'elenco vero (`scegliNome`: maiuscole, accenti, un errore di battitura e le
parole intorno al nome, «le», «la rete di», non contano; due candidati si chiedono). Solo il nome esatto, o l'identificativo, va
al sistema.

## L'uscita non si fa scrivere da fuori

Le righe di Filo cominciano con `FILO:`; quello che un programma stampa arriva con
`| ` davanti. Un nome di rete che contiene `FILO:errore=…` resta un nome. Su
Windows ogni carattere oltre l'ASCII (e la barra rovescia) esce come `\uXXXX`:
la codifica della console non tocca i nomi. Verso il modello i nomi tornano nella
busta `NOMI_DISPOSITIVI`.

## Due cammini, una porta

L'azione della chat (`VOLUME`, `BLUETOOTH`, `WIFI`) e i tasti del riquadro delle
voci della home chiamano la stessa `comanda()`. La differenza sta solo nel
livello: spegnere o staccare ciò che sta servendo (le cuffie, la tastiera, la rete
della chat stessa) chiede conferma quando lo decide il modello, salvo che sia già
così e niente cada; il tasto è già il gesto dell'utente. Il livello legge `_richiestaSistema`, scritta dal main con la
stessa funzione che poi esegue: quello che si conferma è quello che parte. I
comandi vanno uno alla volta (una coda), e quello che cambiano si vede subito
nella home (`dopoComando`), poi la lettura vera lo conferma. Leggere un elenco
(reti, dispositivi) non fa quella coda: un riquadro aperto non deve far aspettare
il gesto dopo, e due letture uguali in volo sono una sola, finché non finisce un
comando che può aver cambiato l'elenco.

## Su Windows il comando lo esegue il PowerShell già acceso (#2394.2)

Un PowerShell nuovo sul PC dell'owner ha preso da solo da 16 a 45 secondi, a ogni
clic, e un tetto di 30 secondi poteva scadere prima di aver provato. Radio,
collegamenti e volume passano dal PowerShell del lettore della home, come gli
elenchi. Le regole, in `comandiNelLettore.js`:

- **Lo script è lo stesso delle due strade.** Arriva su stdin con i parametri a
  parte, che stanno nell'ambiente solo finché gira. Non è incorporato nel lettore:
  la riga di comando di Windows ha un tetto. Il testo lo scrive solo il main.
- **Gira in un runspace suo**: il lettore intanto continua a leggere. Una classe C#
  si compila una volta sola, quindi due sorgenti diversi vogliono due nomi.
- **Mai due volte.** Il lettore scrive «parte» prima di eseguire. Un comando
  partito e rimasto senza esito è «non ha finito in tempo», non si ripete altrove
  («alza il volume» varrebbe doppio). Uno mai partito va a un PowerShell a parte,
  e solo dopo la scadenza oltre la quale il lettore lo rifiuta.
- **Il tempo del comando comincia da «parte»**, non dal clic. Al PowerShell a parte
  si aggiunge il tempo del suo avvio.
- **Il lettore non si spegne sotto un comando** (utente lontano, schermo
  bloccato): si ferma quando ha finito.

Restano in un PowerShell a parte la ricerca dei dispositivi nuovi (fino a un minuto,
terrebbe fermi gli altri comandi) e l'abbinamento (parla mentre gira).

## Il suono: chi suona sono i programmi e le schede (#2406)

L'app Volume della home e la chat («abbassa Spotify», «metti YouTube sulle cuffie»)
passano dalla stessa `comanda()`, con `programma`, `uscita`, `microfono` ed `elenca`.

- **Una lista sola, due mani.** I programmi li legge e li regola il sistema (Core
  Audio, `pactl`); le schede di Filo le regola Filo dentro la pagina, perché per il
  sistema tutte le schede sono un programma solo. Le sessioni di Filo escono
  dall'elenco, al loro posto entrano le schede.
- **L'id lo scrivono i tasti, il nome la chat.** `richiestaDiSistema` toglie gli id
  arrivati col modello: la riga dell'attività nominerebbe un programma e il comando
  ne muoverebbe un altro.
- **Il titolo di una scheda lo scrive il suo sito**: l'esito mette in `trovati` i nomi
  che la richiesta non diceva, e `nomiLetti` li conta fra le cose lette da fuori.
  Un clic nella home scrive il nome nel registro con `nomiDi: 'volume'`
  (`nomiNellAzione` in `filoAccaduti.js`), e il blocco del messaggio dopo lo dichiara
  testo di altri: chi aggiunge un campo con un nome lo mette fra i `CAMPI_NOME`.
- **Il titolo vero lo vede solo la home.** Ogni riga porta anche `alModello`, il nome
  di `nomeDellaScheda()` (di una pagina delicata solo il sito): esiti, frasi, candidati
  e registro usano quello.
- **Un cursore trascinato manda un comando alla volta**, sempre l'ultimo valore,
  marcato `intanto`: si sente mentre si trascina, e nel filo entra solo dove lo si
  lascia.
- **L'annulla lo dice chi ha fatto il cambio** (`annulla` nell'esito), non chi
  disegna la riga: solo lì si sa dov'era l'uscita prima.
- **Un cambio di uscita o microfono sposta solo chi stava su quello di prima**,
  da qualunque strada parta (clic, chat, cuffie appena collegate): lo dice un pezzo
  di shell solo, `LINUX_CAMBIA` in `uscitaAudio.js`.
- **Il volume di una scheda lo muove anche il sito.** Un player che sfuma alla
  pausa non deve riscrivere il livello scelto dall'utente: vale come sua mano solo
  un cambio subito dopo un gesto (`src/preload/volume-scheda.js`).
- **I nomi delle uscite restano di Filo.** Per spostare una scheda Filo apre i nomi
  dei dispositivi a quella pagina per un momento; intanto l'elenco chiesto dal sito
  aspetta (`nomiUscite.js` e `src/preload/nomi-uscite.js`), o li leggerebbe lui.

## I permessi: una frase e il posto dove si concede

Un comando che il sistema rifiuta non fallisce in silenzio: `spiega()` dà la
frase, dove si concede e, quando esiste, la chiave di una pagina delle impostazioni
del sistema. L'indirizzo lo sceglie il main da un elenco fisso (`IMPOSTAZIONI`),
mai chi chiede. I casi noti:

- **Windows**: le radio vogliono «Consenti alle app di controllare le radio»
  (Privacy → Radio); da Windows 11 24H2 le API del Wi-Fi vogliono la posizione.
  Collegare da qui va solo per cuffie e casse (la stessa richiesta del tasto
  «Connetti» al driver audio): gli altri dispositivi Windows li collega da sé.
- **Mac**: il Bluetooth si comanda con `blueutil` (Homebrew), cercato anche in
  `/opt/homebrew/bin` e `/usr/local/bin`, perché un'app aperta dal Finder non ha
  il PATH del Terminale. macOS attribuisce a Filo il permesso del Bluetooth e senza
  `NSBluetoothAlwaysUsageDescription` nel pacchetto chiude il programma.
- **Linux**: `wpctl`, poi `pactl`, poi `amixer`; `bluetoothctl` (più `rfkill`
  per sbloccare); `nmcli`, che può essere negato da polkit.

## Le icone del desktop (#1621)

«Mettile in ordine alfabetico, da sinistra a destra»: Windows sa ordinarle solo a
colonne, con «Disponi automaticamente». Filo le sposta una per una con la stessa
regola degli altri comandi, con qualche punto in più:

- **Lo script legge e sposta, JavaScript decide.** La Shell (l'`IFolderView2` della
  finestra del desktop) dà nomi, posizioni, passo della griglia e l'area dello
  schermo principale nelle stesse coordinate; ordine e griglia sono logica pura,
  provata su Linux. Le posizioni tornano allo script nell'ambiente, a pezzi sotto
  il tetto di una variabile di Windows (`FILO_SIS_POS_0`, `_1`…), e l'uscita si
  legge col suo tetto (`tettoUscita` di `runCommand`), non con quello del modello.
- **Pixel veri.** Lo script chiede a Windows le coordinate senza scala: a 125%
  l'area dello schermo uscirebbe più piccola delle posizioni delle icone.
- **La griglia è quella di Windows.** Con «Allinea alla griglia» le icone stanno
  già su una griglia; le nuove posizioni ne prendono l'allineamento, così
  riaccendendola nessuna salta di casella. Durante lo spostamento «Disponi
  automaticamente» e «Allinea alla griglia» si spengono (la prima rimette tutto in
  colonna, la seconda sposta chi trova la casella ancora occupata); la griglia
  torna com'era, la disposizione automatica resta spenta e l'esito lo dice.
- **«Fatto» lo dice l'ordine riletto (#1617).** Dopo lo spostamento si rilegge il
  desktop e si guarda l'ordine in cui l'occhio legge le icone, casella per casella:
  se non è quello chiesto (un programma come Fences, le pile del Mac, due icone
  nella stessa casella) l'esito è un fallimento detto. Il desktop però è cambiato:
  quel cambio si registra comunque e l'esito dà l'annullo. Fermo del tutto è
  «non spostate»; uno script che si rompe a metà rilegge e registra allo stesso modo.
  La rilettura conferma il piano, non il criterio: un dato che manca diventa in
  silenzio l'ordine per nome. Per questo il Finder, se rifiuta un dato in blocco,
  si interroga voce per voce, e per data o dimensione senza il dato per nessuna
  icona l'esito è «senza-dati», non «fatto».
- **Troppe per lo schermo: niente.** Fuori dallo schermo un'icona non si raggiunge
  più; si rifiuta coi due numeri e la strada (icone piccole).
- **Ogni disposizione è un cambio del filo** (`tipo: 'desktop'`, prima e dopo con
  tutte le posizioni e «Disponi automaticamente»): l'annullo di ANNULLA_CAMBIO e
  del segno sulla bolla rimette ogni icona ancora presente, e rifarlo rimette
  l'ordine. Al modello vanno numeri e frasi di Filo, mai i nomi dei file.
- **Mac (#1617)**: JavaScript for Automation sul Finder, mandato a `osascript` da un
  heredoc fra apici; stesse righe e stessa codifica `\uXXXX` di Windows, l'id è
  l'indirizzo `file://` dell'elemento. La posizione è il centro dell'icona (la
  prima casella comincia mezzo passo dentro l'area) e il Finder non dice il passo:
  si ricava dalle icone, o dalla loro dimensione. «Ordina per» (`arranged by …`) si
  toglie prima di spostare e l'annullo lo rimette col suo valore (`finder` nel
  cambio). Il permesso è quello di Automazione: senza, errore -1743, la frase e il
  tasto che apre le impostazioni; la frase per macOS sta in
  `NSAppleEventsUsageDescription`.
- **Linux** lo dice, con la strada del sistema: ogni ambiente grafico tiene le
  posizioni a modo suo.

## Dove vive

- `src/main/services/comandiSistema.js`: script, costruttori, letture delle uscite,
  frasi, la coda.
- `src/main/services/comandiNelLettore.js`: i comandi dentro il lettore di Windows
  (prove in `tests/unit/comandiNelLettore.test.mjs`; l'ultima usa il PowerShell
  vero, dove c'è).
- `src/main/services/audioSistema.js` (script), `uscitaAudio.js` (l'uscita sulle cuffie
  appena collegate, e i pezzi comuni ai due), `audioElenco.js` (la lista),
  `audioSchede.js` (le schede di Filo), `audioComandi.js` (richieste e nomi): il suono.
- `src/main/services/iconeDesktop.js`: le icone del desktop (prove in
  `tests/unit/iconeDesktop.test.mjs` e `tests/icone-desktop.spec.mjs`).
- `src/main/services/statoSistema.js`: legge anche volume e radio del Wi-Fi.
- `src/pages/dashboard/dashboard-sistema.js`: i comandi nel riquadro delle voci.
- Prove: `tests/unit/comandiSistema.test.mjs` (gli script di Linux e Mac girano
  davvero, con programmi finti), `tests/unit/scriptPowerShell.test.mjs` (quelli
  di Windows), `tests/comandi-sistema.spec.mjs`, le sentinelle di Mac e Linux.

## Gli script di Windows li legge GitHub

Nel contenitore delle routine PowerShell non c'è, e non si scarica: lì
`scriptPowerShell.test.mjs` salta. Gli script (questi, le icone del desktop e il
lettore di `statoSistema.js`) li legge il PowerShell 5.1 di una macchina Windows
di GitHub, che ne compila anche il C#, e per la sola sintassi PowerShell 7 su
Linux:

- a ogni salvataggio del ramo che ne tocca uno, col lavoro «Verifica script
  PowerShell». Chi li scrive guarda l'esito prima di consegnare, con
  `gh run list --workflow verifica-powershell.yml --branch <ramo>`; gli errori,
  con script e riga, sono nelle annotazioni della corsa (`gh run view <numero>`);
- nella prova della fusione: lì un errore la ferma.

Un file nuovo con uno script si aggiunge alla prova e ai percorsi del lavoro: la
sentinella nello stesso file lo pretende.

Nessuna prova dice che i comandi funzionino su un Windows, un Mac o un Linux
veri: gli script si leggono e si compilano, non si eseguono.
