# Il computer si legge senza permessi e finché serve

[← Tutti i pattern](../PATTERNS.md)

**La regola.** Batteria, rete e Bluetooth si leggono con quello che il sistema dà
a qualunque programma. Un dato che vorrebbe un permesso si omette, non si chiede.
Il lettore gira solo mentre qualcuno guarda, e su Windows è un PowerShell solo
che resta aperto, nascosto, e scrive una riga quando qualcosa cambia.

## Il caso (#873)

Ora, batteria, rete e Bluetooth dovevano vedersi nella home e stare nello STATO
della chat, così «quanta batteria ho?» si risponde senza strumenti. La spec
diceva anche: un dato che richiede un permesso del sistema si omette.

## I permessi stanno dove non te li aspetti

- **Il nome del Wi-Fi.** Da Windows 11 24H2 le API del Wi-Fi (`netsh wlan`,
  `WlanQueryInterface`, `GetConnectedSsid`) vogliono la posizione, e la prima
  chiamata può far comparire la richiesta. Il nome si prende dal gestore delle
  reti (`NetworkListManager`), che è il nome che Windows stesso mostra. Su macOS
  14.4 e seguenti `ipconfig getsummary` scrive `<redacted>`: lì il nome non c'è e
  non compare.
- **Il Bluetooth su Mac.** `system_profiler` e CoreBluetooth passano dal permesso
  del Bluetooth, attribuito a chi li lancia. Si legge solo acceso o spento, dalle
  preferenze di sistema; quali dispositivi sono collegati su Mac non si dice.
- **Su Windows** la radio si legge con `Radio.GetRadiosAsync`, senza
  `RequestAccessAsync`: quella serve a cambiarla, ed è il lavoro dopo.

La sentinella è `tests/unit/statoSistema.test.mjs` (lo script di Windows) più le
due di piattaforma, `macSupport.test.mjs` e `linuxSupport.test.mjs`.

## Perché un lettore che dorme

Un'icona della batteria che scarica la batteria non serve a nessuno. Avviare
PowerShell costa mezzo secondo di processore: ogni pochi secondi, per tutto il
giorno, è un costo vero. Quindi:

- la home in vista chiede ogni 30 secondi, un turno di chat chiede una volta, e
  il lettore si ferma 90 secondi dopo l'ultima richiesta; chi scrive in chat lo
  sveglia mentre scrive, così il turno non aspetta l'avvio a freddo;
- «in vista» lo decide il main, non la pagina, con la stessa regola delle altre
  pagine che leggono a intervalli: scheda attiva di una finestra né ridotta a
  icona né nascosta. Una scheda dietro le altre o in una finestra ridotta per
  Chromium resta `visible`, quindi la sua richiesta riceve lo stato ma non tiene
  sveglio il lettore; quando torna in vista (scheda o finestra), il lettore
  riparte da sé;
- prima di tutto l'utente deve esserci: con lo schermo bloccato o senza un tasto né
  un movimento del mouse da cinque minuti (`powerMonitor`) nessuna pagina tiene
  sveglio il lettore, qualunque cosa sia in vista. È una regola sola per ogni modo
  di non esserci, non un caso per porta; mentre manca si controlla solo la sua
  presenza, e al ritorno il lettore riparte. Un turno di chat legge comunque una
  volta. Nei test lo schermo virtuale non riceve input veri: lì l'inattività del
  sistema non si consulta, e le prove la simulano;
- una home che non mostra niente letto dal computer (batteria, rete e Bluetooth
  nascoste: l'ora la sa la pagina) non chiede e non è fra chi guarda, così
  nemmeno tornando davanti sveglia il lettore;
- un lettore che riparte non consegna la lettura di prima del sonno come
  fresca: chi chiede aspetta la riga nuova, e se non arriva in tempo la chat
  riceve «il computer non ha risposto», non il dato vecchio (la home intanto
  tiene la riga di prima);
- su Windows il PowerShell parte alla prima richiesta, legge ogni due secondi
  con chiamate che non aprono altri processi, scrive solo quando la lettura
  cambia, ed esce da sé se Filo non c'è più (controlla il processo che l'ha
  lanciato), oltre che quando Filo lo ferma;
- staccando il caricatore Windows e macOS avvisano subito (`powerMonitor`):
  l'icona cambia senza aspettare il giro, e una lettura cominciata prima
  dell'avviso (o una riga di Windows scritta prima) non lo smentisce: per
  dieci secondi l'avviso vince, poi torna a decidere la lettura.
- i segnali che non costano niente (l'avviso del caricatore; su Linux la
  batteria letta dai file del kernel mentre si aspetta il ritorno dell'utente)
  valgono finché una home è in vista, anche col lettore addormentato perché
  l'utente è fermo da minuti; a schermo bloccato no, allo sblocco si rilegge;
- ogni lettura fuori dal richiamo della home (un avviso, un turno di chat, la
  rete che cade) passa dal giro, che si spegne da sé: nessun lettore resta
  acceso senza chi lo ferma.

Offline lo dice Chromium (`net.isOnline`), oppure la piattaforma quando nessuna
strada porta fuori: Chromium conta anche gli adattatori virtuali sempre accesi
(Docker, WSL2, Hyper-V, macchine virtuali) e col Wi-Fi staccato direbbe online.
Su Linux e Mac è la rotta predefinita che manca; su Windows nessuna connessione
con Internet o con un gateway (quelle virtuali lato computer non ne hanno). Una
rotta che non si riesce a leggere non dice offline. Wi-Fi o cavo e il nome li
dice la piattaforma.

## Da quanto un programma è fermo si deduce dall'ordine delle finestre (#2407)

Seguire il programma in primo piano vorrebbe un ascoltatore sempre acceso. Usare
una finestra la porta davanti alle altre: basta leggerne l'ordine insieme al
livello della batteria, al più ogni quattro minuti, e chi non si è mosso non è
stato usato (`usoProgrammi.js`). L'elenco resta in memoria, senza titoli. Dove
l'ordine non si sa (Wayland) Filo dice «non lo so»: niente «fermo da», niente
tasto Chiudi sulla riga.

## Uno stato vecchio non si mostra come vero (#2394)

Con la home lasciata a lungo il lettore dormiva e lo stato restava quello di
ore prima: riaperta la home, il Bluetooth acceso da Windows nel frattempo
risultava «spento». Adesso il main dà Bluetooth e Wi-Fi letti più di due giri
fa in `vecchio`, e la home li dice «Leggo lo stato…» senza interruttore finché
la lettura nuova arriva (annunciata anche se uguale a quella di prima).
«Unknown» di Windows vale «non so», non spento, e la regola sta solo in
`AccesoRadio`, che usano il giro e l'elenco. L'acceso letto con l'elenco dei
dispositivi è una lettura vera della radio e rinfresca il main. Il volume
cambiato da Filo e l'avviso del caricatore invece sono ritocchi: non contano
come lettura delle radio (#2394.1).

## Su Windows gli elenchi li legge il lettore già acceso (#2394)

Avviare un PowerShell nuovo per ogni apertura del riquadro costava da solo
decine di secondi sul PC dell'owner. Gli elenchi (dispositivi abbinati, reti
conosciute) si chiedono al PowerShell del lettore, una riga su stdin, e la
risposta torna come riga `{"elenco": …}`; lo script a parte resta la riserva se
il lettore non può. Un PowerShell che non risponde in tempo resta segnato lui
solo, finché non arriva una sua risposta: quello nuovo non eredita il segno.
Le reti conosciute e quelle in vista usano wlanapi, che vuole la posizione:
il lettore le legge solo su richiesta, mai nel suo giro. La home le precarica
(come gli abbinati, all'apertura) solo dopo che una lettura chiesta
dall'utente, aprendo l'app Wi-Fi o il riquadro, è riuscita: così la richiesta
del sistema, se c'è, arriva a un suo gesto e non all'apertura della home
(#2400; su Linux sempre, su Mac mai: `system_profiler` è lento). Il lettore
incorpora solo la parte che legge (`CS_WLAN_ELENCO` in `wifiSistema.js`): gli
script che cambiano qualcosa gli arrivano su stdin, uno per comando (#2394.2,
[Il computer si comanda con script fissi](il-computer-si-comanda-con-script-fissi.md)).
La sentinella è in `tests/unit/statoSistema.test.mjs`.

## Su Windows lo script raccoglie, la scelta la fa il JavaScript (#1114)

Col Wi-Fi collegato la home mostrava il globo: il gestore delle reti, chiamato da
PowerShell, dà l'adattatore di una connessione come Guid, e quel Guid può non
arrivare (una struttura COM che PowerShell non converte). Senza l'adattatore non
si sa se si esce in Wi-Fi o via cavo, e prima un errore lì cancellava tutta la
lettura della rete. Adesso:

- lo script scrive i fatti, ognuno nel suo `try`: gli adattatori accesi (tipo e
  gateway), i profili di connessione di Windows (`NetworkInformation`, legati
  all'adattatore da un Guid vero, col numero IANA: 71 Wi-Fi, 6 Ethernet), quello
  che Windows usa per Internet, e le connessioni del gestore delle reti coi nomi;
- `reteDaWindows` sceglie: vince chi ha Internet, poi chi sa come esce, poi
  quella che Windows usa. Una VPN davanti non nasconde il Wi-Fi sotto;
- il nome viene dal gestore delle reti, per adattatore; se il Guid manca, dal
  nome del profilo di Windows legato all'adattatore (una VPN accesa fa uscire su
  Internet in due); senza nemmeno quello, solo quando una connessione sola esce
  su Internet. Altrimenti niente nome: un nome preso a caso è peggio di nessuno.

La scelta così si prova in `tests/unit/statoSistema.test.mjs` su ogni macchina.
Che lo script si legga e il suo C# compili lo dice GitHub, su Windows:
[Gli script di Windows li legge GitHub](il-computer-si-comanda-con-script-fissi.md#gli-script-di-windows-li-legge-github).

## La riga di Windows è tutta ASCII

Lo script converte ogni carattere oltre l'ASCII in `\uXXXX` prima di scrivere:
la codifica della console non può storpiare il nome di una rete col caffè
accentato. È la stessa famiglia di guasti di
[Un processo esterno scrive nella sua codifica, non nella tua](un-processo-esterno-scrive-nella-sua-codifica-non-nella-tua.md).

## I nomi li sceglie qualcun altro

Il nome di una rete lo sceglie chi la gestisce (il bar sotto casa), quello delle
cuffie chi le produce o le rinomina. Nel prompt stanno nella busta
`NOMI_DISPOSITIVI`, e nella home si scrivono come testo.

## Dove vive

- `src/main/services/statoSistema.js`: i lettori per piattaforma e il giro.
- `src/shared/sistema.js`: le parole, per la home e per lo STATO.
- `src/pages/dashboard/dashboard-sistema.js`: la riga della home.
- `tests/dashboard-sistema.spec.mjs`: la strada vera con un computer finto.

Nessuna prova dice che il lettore funzioni su un Mac o su un Windows veri: lo
script di Windows è stato fatto girare con PowerShell 7 su Linux, dove le API di
Windows non ci sono.
