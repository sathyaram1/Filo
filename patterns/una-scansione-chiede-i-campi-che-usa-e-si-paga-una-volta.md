# Una scansione chiede i campi che usa, e si paga una volta

[← Tutti i pattern](../PATTERNS.md), dove tiene anche [Una pagina dei più recenti non è «tutto»](una-pagina-dei-piu-recenti-non-e-tutto.md) e [Una lista chiede i campi che mostra, il dettaglio il documento intero](una-lista-chiede-i-campi-che-mostra-il-dettaglio.md)

**La regola.** Chi legge una collezione intera dichiara i campi che gli servono,
chiede al server di contare invece di scaricare per contare, dice a chi lo lancia
quanti documenti ha letto, e non rilegge in un minuto (o in cinque) quello che ha
già in mano.

## Il caso

Gli script di manutenzione dei feedback scaricavano l'intera collezione, documenti
interi, anche quando guardavano tre campi. Un feedback pesa qualche KB — testo
cifrato, note, allegati — e i campi che una decisione di manutenzione legge stanno
in duecento byte. Lanciati due o tre volte nello stesso pomeriggio (prova a secco,
applicazione, controllo) su settecento segnalazioni facevano una raffica: a
settembre 2026 un solo giorno ha fatto il 40% del conto mensile di Firestore, e il
riordino della numerazione del 18/09 è il candidato. Lo stesso pomeriggio, la
configurazione delle routine veniva riletta dal server a ogni invocazione di
dispatch e di verify-local: decine di letture per sessione, per nove sessioni, per
una risposta che cambia quando l'owner tocca un interruttore.

## Le cinque mosse

1. **I campi.** `select` (structuredQuery), `mask.fieldPaths` (REST), `fields:`
   (le liste di `SN_FEEDBACK`). L'elenco dei campi vive accanto alla decisione che
   li legge — `SN_BOARD_ARCHIVE.CAMPI_DECISIONE`, `SN_FEEDBACK.CAMPI_LISTA`,
   `SN_FEEDBACK_PUBLIC_VIEW.CARD_FIELDS` — non copiato nello script: un campo
   nuovo letto dalla decisione e dimenticato nello script arriverebbe sempre
   assente, senza errore.
2. **Il conteggio.** «Quanti sono?» si chiede con `runAggregationQuery`: costa una
   lettura ogni mille documenti, contro una a testa. Se i conti dicono che non c'è
   niente da fare, la scansione non si fa. Se il server non sa contare si torna
   alla scansione **dichiarandolo**, non in silenzio.
3. **Il costo a schermo.** L'ultima riga dice quanti documenti sono stati letti.
   Chi lancia il comando vede il prezzo subito, non in fattura. Ci va TUTTO il
   giro, anche le letture che fa il passo che scrive: un comando che riusa la
   scansione e poi rilegge una riga per ognuna che tocca dichiarava zero mentre
   pagava.
4. **Una volta per giro.** La prova a secco mette da parte quello che ha letto;
   l'applicazione che la segue lo riusa e lo dice. Una prova a secco invece **non**
   riusa niente: chi la lancia vuole vedere il database di adesso.
5. **Il riuso si confronta col presente** (#680.2). La copia si riusa solo se un
   confronto dice che vale ancora; un confronto che manca, fallisce o non sa
   rispondere (il conteggio che il server non dà) vale «non so», e si rilegge. Il
   riordino della numerazione confronta i conteggi e chiede se i numeri che sta per
   dare sono ancora liberi: una segnalazione arrivata dopo la prova a secco si
   prende da sé il primo numero libero, cioè quello che il giro sta per dare a
   un'altra, e un numero doppio non si aggiusta da sé. Poi **ogni scrittura**
   riguarda la sua riga: l'archiviazione scrive solo se lo stato è quello su cui ha
   deciso, il riordino scrive solo sul documento com'era quando l'ha letto
   (`currentDocument.updateTime`). Una riga cambiata nel frattempo si salta e si
   elenca nell'uscita: è una decisione dell'owner da non coprire.

## Quello che il database non sa filtrare

Filtrare lato server abbassa il numero di documenti letti, che è la voce che si
paga. Ma Firestore non indicizza i campi assenti, e un filtro su un campo che non
tutti hanno lascia fuori chi non ce l'ha senza dirlo:

- **«solo quelli senza numero»** (il riordino della numerazione): nessun filtro
  seleziona i documenti a cui manca `seq`. Il rimedio è il conteggio: se i numerati
  sono quanti i totali, non c'è niente da numerare e la collezione non si tocca.
- **«solo i risolti»** (l'archiviazione automatica): l'unico campo in chiaro che
  distingue un chiuso è `statusPublic`, e i documenti più vecchi della sua
  introduzione possono non averlo. Il filtro `statusPublic == closed` si chiede al
  database solo quando due conteggi (tutte, e quelle con `statusPublic`) dicono che
  ce l'hanno tutte (#1335); altrimenti si leggono tutte, e l'uscita lo dice. Un
  taglio silenzioso su una decisione no, un filtro che si è provato completo sì.

## Una copia in una cartella di tutti si difende da sola

La copia vive in `os.tmpdir()`, che su Mac e Linux è di tutti, e il suo nome è
l'impronta di una chiave che chiunque può ricavare. Chi crea quella cartella per
primo deciderebbe due cose: cosa ci troviamo dentro (per le routine sarebbero i
bilanci del giro e l'interruttore che le accende) e dove finisce quello che
scriviamo, se al posto del file lascia un rimando. Quindi:

- la cartella si crea `0700`; se esiste ed è di qualcun altro, o è un rimando, la
  copia non si fa e si rilegge dal server; se è nostra ma aperta (l'ha lasciata
  così una versione di prima) si chiude, invece di smettere di funzionare zitta;
- i file si aprono con `O_NOFOLLOW`, in lettura e in scrittura, e si scartano se
  non sono nostri o sono leggibili da altri;
- su Windows niente di tutto questo serve e `O_NOFOLLOW` non esiste: `%TEMP%` sta
  già dentro il profilo dell'utente. Il ramo di piattaforma è scritto intero.

Una copia rifiutata non è un errore: chi legge torna al server, come quando la
copia è scaduta.

## Dove vive

`scripts/lib/copia-su-file.mjs` (la copia con scadenza),
`scripts/lib/scansione-secco.mjs` (prova a secco → applicazione, una volta sola,
col confronto obbligatorio), `scripts/lib/firma-ora.mjs` (la scrittura, e quando
una scrittura condizionata è stata respinta),
`scripts/lib/config-routine-copia.mjs` (la configurazione delle routine, un
minuto, condivisa fra dispatch e verify-local),
`scripts/lib/firestore-conta.mjs` (il conteggio),
`scripts/lib/letture.mjs` (la riga del costo).

## Il freno guarda la richiesta, non il comando

Un freno che legge il TESTO degli script riconosce delle grafie, e ogni giro ne
trova una nuova che gli passa davanti: l'elenco dei metodi scritto a mano, il
modulo in una variabile che non si chiama `FB`, la sottocartella `lib/`, poi in
un colpo solo `FB?.list…`, il metodo preso dal modulo e chiamato da solo, la
query scritta dentro la richiesta, la chiave prima di `pageSize`, l'indirizzo
messo insieme con un più (#680.1). Tutte producono la STESSA richiesta.

Quindi il freno sta sulla `fetch` (`scripts/lib/freno-letture.cjs`, che l'`.mjs`
riesporta) e ferma, prima che parta, una scansione senza proiezione: una lista
REST di una collezione senza `mask.fieldPaths`, una `:runQuery` senza `select`, un
`batchGet` senza `mask` di più di dieci documenti. Una scelta dei campi vuota vale
come nessuna (il database restituisce il documento intero). Il corpo si legge
comunque sia stato mandato: testo, blocco binario, `Blob`, dentro un oggetto
`Request` già pronto; un corpo che il freno non sa aprire ferma la lettura.

Non è una scansione una lettura che porta via al massimo dieci documenti interi
senza cursore (il massimo di `seq`), ma il conto vale per il **giro**, non per la
richiesta: dieci pagine da dieci avanzate con un filtro sul numero invece del
cursore, o i nomi presi con una proiezione e poi chiesti tutti a gruppi o uno per
uno, sono cento documenti interi, e il pezzo che porta il giro oltre i dieci si
ferma (#1335). Lo stesso documento riletto (il contatore, la configurazione) conta
una volta sola. Qualunque pagina con un cursore (`pageToken`, `startAt`) lo è
subito. Un conteggio, una lettura per nome con la maschera e le scritture passano. Chi sbatte contro il freno
lo scopre alla prima prova a secco, e senza aver pagato niente.

Il freno si installa da sé con `lib/firestore-auth.mjs`, l'unica strada per le
credenziali che la collezione privata vuole, e con `src/shared/feedback.js`
caricato fuori da Electron, comunque lo si nomini (con o senza `.js`, da `require`
o da `import`): le schede pubbliche si leggono senza credenziali. Nell'app il freno
non c'è: lì le liste le chiede la Gestione, con i suoi campi.

Le sentinelle: `tests/unit/letturePerCampi.test.mjs` fa girare davvero uno
strumento in ogni grafia trovata finora sotto il freno, e guarda che si fermi
prima della rete e che la stessa scansione coi campi passi.
`tests/unit/archiviazioneLetture.test.mjs` tiene il conto del passo che scrive;
`tests/unit/archiviazioneConfronto.test.mjs` e
`tests/unit/riusoConfrontatoColPresente.test.mjs` il filtro sulle chiuse e il
confronto col presente; `tests/unit/campiDallePagine.test.mjs` i campi chiesti da
una pagina filo://, che arrivano al main e tornano quelli.
`tests/unit/copiaSuFile.test.mjs` tiene le regole della copia: fresca risponde,
scaduta o illeggibile no, dopo un'applicazione si butta, e quello che qualcun
altro ha preparato nella cartella temporanea non si legge né si riscrive.

Vicino: [Una pagina dei più recenti non è «tutto»](una-pagina-dei-piu-recenti-non-e-tutto.md)
— lì il difetto è l'opposto e la cura si incontra a metà: si leggono tutte le
righe, ma non tutti i campi.
