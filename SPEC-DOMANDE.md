# Domande all'owner, fiducia e lavoro che si organizza da solo

Specifica decisa con l'owner l'08–09/10/2026; compiti e urgenze (§ 6) il 12/10;
gestione del lavoro (§ 4.3–4.8) il 13/10; guasti, segnalazioni e addetto
comunicazioni il 23/10.
È il riferimento per i feedback che la realizzano: chi ne lavora uno legge la
sezione che gli tocca, non tutto il file.

## 0. Perché

I limiti del piano non sono più il collo di bottiglia. Lo sono due cose:

- **L'attenzione dell'owner.** Ogni lavoro produce un report con decine di
  domande, ogni domanda vive in un posto diverso (chat, pagine HTML, Ricevuti,
  note), le risposte si copiano a mano, e da ogni report nascono altre
  conversazioni. Ogni salto fra un posto e l'altro è una distrazione.
- **Il portatile dell'owner.** Si spegne quando lo sposta e rallenta con dieci
  sessioni che fanno prove. Una sessione persa butta crediti in avvii a freddo.

La soluzione è invertire i ruoli. Gli agenti organizzano e fanno il lavoro;
l'owner dà il giudizio, da **un posto solo** dentro Filo, quando può.

Principio cardine: la **bitter lesson**. Un agente generico capace, con buone
prove e permessi imposti dal server, al posto di meccanismi scritti a mano per
ogni caso.

Regole che valgono per tutta la specifica:

1. **Nessun agente accetta un blocco di sicurezza**, di nessun livello. Lo decide
   l'owner, oppure la fiducia calcolata dal server (§ 1.5): mai il giudizio di
   un agente.
2. **Meno domande, raggruppate.** Una domanda che una decisione già presa
   risolve non arriva all'owner (§ 3.6).
3. **Niente scadenze automatiche.** Una domanda senza risposta resta aperta.
   Conta la priorità.
4. **Permessi minimi.** Ogni ruolo ha solo le operazioni che il suo compito
   richiede (§ 5).
5. **Quello che l'owner approva lo deve poter vedere senza fidarsi di un
   agente**: l'azione di un pulsante si legge dai dati, non dal testo di chi
   chiede (§ 3.3); un blocco di sicurezza si approva leggendo il testo
   originale, non un riassunto (§ 2.2).

## 1. Fiducia

### 1.1 Due livelli soli

Feedback, domande, note, compiti, biglietti e rami portano l'elenco delle loro
**radici** (§ 1.8): i testi esterni da cui discendono. Il campo `fiducia`
(`fidato` o `non_fidato`) ne è la conseguenza: **fidato** se ogni radice è
timbrata dall'owner, elenco vuoto compreso. Radici e fiducia le calcola e le
scrive **solo il server**.

Nasce **senza radici** ciò che viene da:

- **l'owner**: un feedback scritto da lui, una sua risposta;
- **un biglietto pulito** (§ 1.2);
- **il server**: allarmi, istanze dei compiti ricorrenti scritti dall'owner.

Un feedback di un utente, o uno che Filo apre per conto di un utente, è lui
stesso una radice; ogni cosa scritta da un biglietto con radici le eredita.
Resta non fidato finché l'owner non timbra la radice dopo averne letto il testo
originale (§ 1.8).

Il mittente (`clientId`) resta, ma serve **solo alle statistiche** (§ 10). Non dà
più nessun permesso.

### 1.2 Biglietti che si sporcano

Ogni sessione che lavora, in cloud o in locale, ha un **biglietto** del server.
Il biglietto nasce con le radici del lavoro da cui nasce (nessuna se è
fidato) e **accumula** le radici di quello che il server gli consegna:

- il testo di un feedback, di una domanda o di una nota: le loro radici (il
  server li decifra: sa cosa consegna). Una nota scritta da un biglietto sporco
  porta le radici di quel biglietto (qui sotto), quindi una conversazione
  scritta da biglietti puliti non aggiunge niente. Vale per tutto ciò che il
  fascicolo porta insieme al lavoro:
  le domande del feedback (note per gli agenti, provvisorie), le istruzioni di
  un compito, il rapporto dell'istanza prima di un ricorrente (che porta le
  radici di chi l'ha scritto);
- la posta: `posta:<id>`;
- le pagine web che il server cerca per un compito (§ 5.1): `web:<indirizzo>`;
- registri ed elenchi (il registro delle decisioni, l'elenco delle domande):
  le radici delle sole voci non fidate che stampano. Dallo strumento del PC
  quelle voci escono senza testo, se non si chiede il contrario: il server
  non le manda, e la sessione resta pulita (#2983);
- un ramo: le radici dei biglietti che l'hanno scritto.

Una radice non si perde leggendo: si toglie solo col timbro dell'owner
(§ 1.8). Il biglietto è **pulito** quando tutte le sue radici sono timbrate;
un timbro dato dopo lo ripulisce anche a sessione aperta. Quello che un
biglietto scrive prende le radici che il biglietto ha **in quel momento**.
Ogni riga dello sporco registrato sul biglietto («letta D-181») porta le
radici che quella lettura ha aggiunto.

Vale anche per ogni **nota** della conversazione di un feedback (#1919):
consegne delle routine, note delle sessioni locali, allarmi. Il server, quando
ne scrive una da un biglietto pulito o da sé, aggiunge l'impronta del turno a
`noteFidate`; le note dell'owner (i suoi turni) sono fidate, tranne quelle che
il server scrive come sue risposte per chi non è fidato (la chiave
owner-non-fidato, una sessione sporca): di quelle l'impronta va nel campo col
prefisso `!`, e valgono non fidate. Chi legge un
feedback si sporca solo per il testo non fidato: quello del feedback, se non è
fidato, e le note non fidate, dette col loro numero. Una nota senza impronta
(anche una scritta prima del campo, o riscritta dopo) vale non fidata.
Una sessione locale che scrive la nota da sé la fa segnare con l'op
`notaFidata` del biglietto locale: il server la segna solo da un biglietto
aperto e pulito, e solo per l'ultimo turno non dell'owner.
Una sessione che legge un feedback attraverso il server conta solo la fiducia
delle note, non il segno `scrittoSporco` (#1919.3). Una nota scritta da una
sessione segna il feedback solo se entra davvero: un passaggio respinto o un
testo già presente non lo segnano. La nota del manutentore nasce fidata (D-297);
quella della chiave owner-non-fidato no.
Le routine, a cui la conversazione la consegna il server, restano sul segno
`scrittoSporco`, anche quando leggono i testi dal cloud (compito di gestione
del lavoro, manutentore) (chi ha scritto da sporco tramite il server): con le
note senza impronta non fidate, ogni lavoro già avviato nascerebbe sporco. Ogni
voce del segno porta le radici di chi l'ha scritta (#1918; senza, `legacy` se
scritta prima della migrazione, `ignota` dopo), e il segno cade quando sono
tutte timbrate (§ 1.8). Una sessione che legge note non fidate per impronta non
sa da dove vengono: ne prende la radice del solo biglietto, che il cartellino
mostra coi numeri delle note.

Quello che non passa dal server (pagine web, file fuori dal repo) il server non
lo vede:

- **in cloud:** gli ambienti dei lavori fidati hanno la rete limitata al repo
  e ai pacchetti, e le loro sessioni partono senza gli strumenti web propri
  della sessione: la ricerca web la fa il fornitore del modello, fuori dal
  contenitore, e la rete limitata non la ferma;
- **in cloud, l'ambiente dei riservati** (§ 5.1) ha una regola sola: l'unica
  uscita è il server. Il clone e i pacchetti li prepara l'ambiente prima che
  la sessione parta; da lì la rete arriva al server e, in sola lettura, al
  repo. La sessione parte senza strumenti web propri, senza permesso di
  scrittura su GitHub e senza salvataggio automatico, che spingerebbe il ramo
  sul repo pubblico a ogni modifica. Quello che produce lo consegna al server
  come dati. Un canale che non passa dal server resta chiuso, anche uno nuovo.
  È l'unico ambiente a cui il server consegna testo riservato (§ 5.1);
- **in cloud, l'ambiente a rete aperta** (#2013, decisione dell'owner del
  01/11: «filo compiti», separato dalle sue sedi e senza i suoi segreti) ha
  la rete aperta, quindi il server non sa cosa entra: i suoi biglietti
  nascono sporchi per costruzione e prendono solo i compiti a cui lo sporco
  non toglie niente (§ 5.2). Mai un lavoro su un feedback, nemmeno la
  verifica o il controllo di sicurezza, mai un lavoro server, mai testo
  riservato, compresa la domanda di fine turno del manutentore;
- **in locale:** un gancio sporca il biglietto dopo ogni strumento, tranne un
  elenco chiuso di quelli che non portano dentro niente da fuori (la shell, le
  ricerche nel disco, le scritture, i sotto-agenti locali, i compiti); uno
  strumento nuovo sporca finché qualcuno non lo mette nell'elenco. Un file
  letto sporca solo fuori dal repo. Uno strumento che apre un canale da cui il
  testo arriva dopo, senza passare da uno strumento (un sotto-agente che gira
  nel cloud, un artefatto pubblicato che riceve commenti), sporca quando parte.
  Ogni sporco locale porta la sua radice: `web:<indirizzo>` per una pagina o
  una ricerca, `file:<percorso>` per un file fuori dal repo, `mcp:<server>`
  per uno strumento MCP, `esterno:<motivo>` per quello che la sessione
  dichiara a mano. Il gancio non conta sulla sessione, che un testo malevolo
  può ingannare; col server giù lo sporco resta annotato accanto al biglietto,
  che intanto vale sporco, e parte alla prossima occasione. Il resto (un
  comando di shell che scarica qualcosa) lo dichiara la sessione
  (`biglietto.mjs sporca "motivo"`), e prende una radice del solo biglietto.
  Gli strumenti che stampano feedback, domande o compiti dicono al server
  **cosa** hanno letto, mai le radici: il server le legge sui documenti (il
  testo, e la conversazione se l'ha scritta un biglietto sporco), e con tutto
  fidato non sporca. È un limite accettato: in locale c'è l'owner.

Le sessioni locali prendono il biglietto all'avvio (hook), come le routine.
Alla fine (hook) chiudono il biglietto se è sporco; uno pulito resta, perché la
sessione si può riprendere senza nascere sporca. Quelli fermi da più di 30
giorni, o di sessioni morte senza l'hook di fine, li chiude l'avvio di una
sessione successiva. Se il biglietto nasce pulito lo decide la sessione, e
può prenderne uno nuovo quando vuole: limite accettato dall'owner (D-263),
scritto in docs/ROUTINE-AUTH-SPEC.md § 7.

### 1.3 Unire senza sporcare: la delega

Chi riordina la coda legge testo di utenti, quindi è sporco. Se scrivesse lui il
feedback unito, il risultato sarebbe non fidato anche quando i genitori sono
tutti fidati. Quindi non lo scrive: chiede al server un **biglietto di
unione**, che porta solo dati strutturati, cioè il ruolo `unisci` e i numeri
dei feedback, senza testo. Il biglietto di unione:

- nasce pulito;
- legge i genitori dal server, e si sporca se uno di loro è non fidato;
- scrive il feedback unito con `genitori`.

Il figlio porta l'unione delle radici dei genitori (§ 1.8): è fidato se e solo
se lo sono tutti. Lo stesso schema vale
ogni volta che un agente sporco deve far nascere qualcosa che può restare
fidato: passa numeri e ruoli, mai testo.

Dal #2270 le unioni hanno una strada sola, il pacchetto del manutentore, che
segue lo stesso schema senza un biglietto in mezzo: il manutentore passa solo i
numeri, il server scrive il testo (numeri e titoli) e fa nascere il pacchetto
coi `genitori`, fidato solo se lo sono tutti; gli originali diventano `archived`
col rimando `unitoIn` e chi lavora riceve nel fascicolo tutto quello che
portavano (FEEDBACK-STATES.md § 3a). `coda.unione`, `unisci.genitori` e
`unisci.scrivi` (il compito d'unione del #1153) rispondono solo col motivo.

### 1.4 Le parole dell'owner

Una risposta dell'owner è un **turno a sé**, scritto col suo token e
riconoscibile dal server. Questo non pulisce niente. Un agente che legge la
risposta insieme a una domanda non fidata resta sporco, e quello che scrive
nasce non fidato.

Serve a una cosa sola: chi legge sa quali parole sono certamente dell'owner. Le
azioni che chiedono il suo consenso (approvare, segnare fidato) le applica il
server solo da un turno dell'owner, mai da un testo che dice «l'owner ha
detto».

### 1.5 La fiducia decide L5

- **Lavoro fidato:** tutti i biglietti che hanno scritto sul ramo (primo
  lavoro, correzioni, riallineamenti) hanno, al cancello, ogni radice
  timbrata, e il feedback è fidato. Non conta lo sporco della domanda di fine turno della gestione del
  lavoro, che arriva quando il biglietto non scrive più sul ramo (§ 5.4). In
  questo caso **L5 non si applica**: il blocco si registra in
  Automazioni, non ferma. L'owner non legge il codice e non saprebbe
  distinguere un blocco giusto da uno sbagliato meglio della catena pulita.
- **Lavoro non fidato:** L5 si applica come oggi. L'owner approva in Ricevuti,
  leggendo il testo originale dell'utente (§ 2.2), e può chiedere un parere a
  una sessione.

Sparisce `mergePreapproved` («fondi senza chiedermelo»). Il suo posto lo
prende «segna fidato», che vale prima del lavoro, non a lavoro fatto.

La verifica cieca (secaudit) resta su tutto: costa poco, e un buco di sicurezza
lo può scrivere anche un agente pulito.

### 1.6 Cos'altro cambia con la fiducia

- **Lavori server.** Un lavoro che tocca filo-security, le regole del database o
  i segreti dev'essere fidato (§ 7). Se un feedback non fidato ne ha bisogno,
  il worker si ferma e il feedback va in Ricevuti come «chiede di diventare
  fidato».
- **Giudici alla nascita (L2):** restano per i soli non fidati.
- **Ordine della coda:** fiducia e figli sono gradini dell'urgenza dentro la
  casella di priorità e fase (§ 6.3): prima i fidati, poi i principali prima
  dei figli, poi l'età. I rami in revisione non hanno più la precedenza
  assoluta (#1451). Coi compiti (#1196) spariscono anche lo spareggio
  provvisorio e l'ordine per ruolo (`REVIEW_RANK`): decide l'urgenza (§ 6.3),
  quindi un feedback iniziato passa davanti a uno nuovo solo con un gradino di
  priorità in più, e la priorità 3 passa sopra tutto tranne smistamento e
  risposta delle domande (§ 6.3, #2702). Il controllo di sicurezza
  di un ramo finito non aspetta a nessuna priorità (#1451); gli altri lavori
  aspettano solo chi li supera sia in priorità sia in urgenza (filo-security
  `functions/src/routine/select.js`, `ordinaLavori`).

### 1.7 Dati

- `radici: [radice…]` su feedback, domande, compiti, biglietti e su ogni turno
  delle note scritto da un biglietto; `fiducia` accanto, ricalcolata dal
  server a ogni timbro. Le scrive solo l'Admin SDK; le regole le vietano ai
  client.
- `radiciTimbrate/{radice}`: `{ timbrata: true, quando }`, scritto solo da
  `ownerFiducia` (§ 1.8), che nella stessa transazione cambia il segno
  `routine-state/radici-timbri`. Un biglietto tiene in `timbriVisti` i timbri
  letti col segno di allora, e finché il segno non cambia rilegge solo le
  radici nuove (#2852); quando cambia le rilegge tutte insieme, in una
  richiesta sola (#2852.1). Lo stesso documento tiene i nomi delle radici
  nascoste e le letture del cartellino; quelli senza timbro di radici che
  nessuno porta più (biglietti locali chiusi esclusi) li toglie ogni notte
  `potaturaTimbri`.
- `riservato` su feedback, domande, compiti e biglietti (§ 5.1), scritto come
  `fiducia`.
- `genitori: [id…]` sul feedback derivato.
- `scrittoDa: [{biglietto, radici}]` sul ramo di lavoro, per il § 1.5: la
  fiducia del ramo si calcola al cancello coi timbri di quel momento. Accanto `dichiarati`: i commit che i
  biglietti puliti hanno dichiarato spingendoli (#1362). Un commit fra l'ultimo sha controllato (non quello
  di un'emissione, che fotografa la punta senza sapere chi l'ha spinta) e la punta che nessuno di loro ha
  dichiarato è un buco, e il lavoro non è fidato. Ogni commit di una sessione locale si dichiara col
  biglietto della sessione che l'ha fatto, anche se lo spinge un'altra. Chi riscrive (un rebase) o toglie
  commit visti su origin li dichiara insieme alle copie: una copia vale solo se l'originale l'aveva
  dichiarato un biglietto pulito, e un riscritto che nessuno di loro ha dichiarato è buco. Chi ha fatto un
  commit lo dice la traccia che la copia scrive alla sua nascita (`scripts/lib/spinte.mjs`): un commit
  senza traccia è arrivato da fuori, e uno che porta il lavoro di un'altra sessione o di un commit arrivato
  da fuori (uno squash, un cherry-pick anche con conflitto) non lo dichiara chi spinge.
- `noteFidate: [impronta… | !impronta…]` sul feedback (§ 1.2; `!` = turno
  dell'owner registrato per chi non è fidato): lo SHA-256 esadecimale del
  turno sotto il suo marcatore, righe-allegato comprese, a capo in `\n` e senza
  spazi ai bordi. Lo calcola `improntaDelTurnoAggiunto` di
  `src/shared/feedbackThread.js` (note di prima e di dopo la scrittura) e lo
  legge `fiduciaDelleNote`; il server ne tiene uno specchio, con la prova che
  dia le stesse impronte del modulo dell'app (incorporarlo col bake lo
  renderebbe una fonte protetta). I casi fissati (impronte, fiducia e motivo)
  stanno in `tests/fixtures/fiducia-note-casi.json`, provati dalle due parti.
  Scritto come `fiducia`.
- **Migrazione (#1148):** fidati i feedback con mittente provato (`senderProof`
  admin o server, prefisso owner/local) e quelli con `mergePreapproved`; tutti
  gli altri non fidati, `routine:residuo` compreso. I rami già in lavorazione
  restano sotto L5 finché non si chiudono.
- **Migrazione delle radici (#1918):** ogni cosa non fidata riceve le sue
  radici. Un feedback di un utente nato dal 24/10/2026 ha `feedback:<id>`;
  tutto il resto (domande, note, feedback e biglietti senza provenienza, e i
  feedback degli utenti arrivati prima, che l'owner ha già letto) ha
  `legacy`. Ciò che discende da un feedback (il suo derivato, una domanda
  che lo nomina, il compito di quella domanda, un biglietto o la sua
  conversazione) prende in più le radici di quel feedback, seguendo la catena
  delle origini (una domanda nata da un'altra domanda o da un compito, il
  biglietto che smista o esegue): il testo di un utente dal 24/10 resta da
  timbrare anche lì. I turni delle note scritti
  prima non hanno radici: valgono `legacy`, anche dopo che lo stato del giro
  si azzera; uno senza radici scritto dopo vale `ignota`. La lancia l'owner
  (`npm run radici:migra`, a secco, poi `-- --dal-vero`); il timbro su
  `legacy` lo dà in Gestione.

### 1.8 Radici e timbro

Una **radice** è un testo esterno, scritto con tipo e valore:

| radice | cosa |
|---|---|
| `feedback:<id>` | il testo di un feedback, per l'id del documento: mai il numero (#N), che lo sceglie il client che lo manda, e due testi con lo stesso numero sarebbero una radice sola (D-317, D-324). Il cartellino mostra il numero accanto |
| `web:<indirizzo>` | una pagina o una ricerca web |
| `posta:<id>` | un messaggio di posta |
| `file:<percorso>` | un file fuori dal repo |
| `mcp:<server>` | uno strumento MCP |
| `esterno:<motivo>` | uno sporco dichiarato a mano dalla sessione |
| `legacy` | nato prima delle radici, senza provenienza (§ 1.7) |
| `ignota` | provenienza che il server non sa nominare (una rete aperta, un ramo col buco, radici oltre il tetto): nessun timbro la toglie |

Le regole del calcolo, tutte sul server:

- **Lettura:** il biglietto aggiunge alle sue le radici di ciò che legge.
- **Nascita:** il biglietto nasce con le radici di ciò che riceverà (il
  feedback, la sua conversazione, il ramo, il compito, la domanda): una
  regola sola per ogni motivo di nascita. Un motivo che non le sa dire
  prende la radice del solo biglietto, e il cartellino dice quale.
- **Scrittura:** ciò che il biglietto scrive porta le radici che il biglietto
  ha in quel momento; un figlio con più genitori (§ 1.3) porta l'unione delle
  loro radici.
- **Fiducia:** fidato se e solo se ogni radice è timbrata. Una radice non
  timbrata basta a tenere non fidato chi la porta.
- **Timbro:** l'owner timbra una **radice**, una volta, dopo averne letto il
  testo originale (per `legacy` decide in blocco). Il server ricalcola la
  fiducia di tutto ciò che porta quella radice, anche nato prima del timbro:
  feedback, domande, note, compiti, biglietti aperti. Togliere il timbro
  ricalcola allo stesso modo.
- **Una lettura, una radice:** una pagina, un file, uno strumento o la posta
  cambiano dopo il timbro, il testo di un utente no. Le radici dichiarate da
  una sessione e quella del solo biglietto valgono per QUELLA lettura (il
  biglietto e l'istante): il timbro copre il testo letto allora, e una lettura
  dello stesso indirizzo dopo il timbro è una radice nuova.
- **Il timbro tolto raggiunge chi ha letto:** chi legge testo fidato per
  timbri (un feedback, una domanda, un compito, una conversazione scritta da
  un biglietto fidato per timbri) ne prende le radici senza sporcarsi
  (`radici.ereditate` in filo-security); il sì dell'owner su quel testo
  (`fidataDallOwner`, le radici superate) non ne lascia. Così togliere un
  timbro rende non fidato anche chi l'aveva letto, e ciò che ha scritto dopo.
  Chi eredita `ignota`, da sola o accanto a radici timbrate, si sporca: anche
  la sessione locale che dichiara di aver letto solo testo fidato.

Il timbro lo dà solo `ownerFiducia`, dal clic dell'owner in Gestione (§ 1.4):
`segna` e `togli` prendono una radice, e il tasto sta su feedback e domande.
«Segna fidato» su un feedback timbra il suo testo (`feedback:<id>`) e le radici
solo sue. Un derivato (#N.k) che porta la radice di #N non la timbra: è il
testo di #N. Una sessione che dichiara di aver letto «#N» prende le radici di
tutti i feedback con quel numero. Se ne restano altre (non `ignota`), il sì dell'owner fa fidato quel
feedback e le lascia scritte in `radiciSuperate`, senza timbrarle per gli altri.
Una radice senza un ricalcolo che la trovi non esiste: chi abbassa la fiducia di
un documento che ha radici gliene aggiunge una.
Non esiste un comando da riga di comando, di proposito. Il cartellino accanto
a «Segna fidato» mostra le radici di quella cosa, ognuna con la sua fonte: se
nessuna è testo di un utente si timbra senza leggere, altrimenti si legge
quel testo. Una radice del solo biglietto (una lettura che non ha saputo dire
da dove viene; il server la segna `sessione` sul cartellino, che non ne rilegge
la forma) mostra cosa ha letto quella sessione,
come il server l'ha annotato quando si è sporcata. Su una domanda il
cartellino c'è anche da fidata, se lo è per timbri dati: il timbro si toglie
da dove si è messo.

Chi scrive con un biglietto ne prende fiducia e radici con una regola sola
(`radici.diChiScrive` in filo-security): un biglietto locale chiuso non vale
più pulito ma tiene le sue radici; uno sparito, o non fidato senza radici, vale
`ignota`. Un feedback che una sessione locale apre non la prende mai, nemmeno
accanto ad altre radici:
al suo posto è radice di sé, perché l'owner ne legge il testo prima di timbrarlo
(#3143), e chi lo apre dalla sessione locale sa subito com'è nato e se «Segna
fidato» lo potrà fare fidato. Lo stesso per il figlio di un genitore che porta
`ignota`, e per una nota o un cambio di stato scritti su un feedback che c'è
già: lì la radice è del feedback e nuova a ogni scrittura, così «Segna fidato»
la timbra e un timbro dato prima al suo testo non copre la nota (#3161). Ciò che il server
scrive da solo a partire da un feedback (le domande di servizio, quella dopo
tre guasti uguali) porta le radici di quel feedback. Il manutentore scrive da
fidato (D-297); da sporco, o dalla chiave owner-non-fidato, una domanda o un
compito porta una radice sua, che l'owner timbra dopo averla letta, e una nota
le radici del biglietto (quella della chiave, una sua). Quando il suo biglietto
si sporca, ciò che aveva scritto da fidato torna non fidato con le radici del
biglietto (#2337): un timbro su un'altra radice non lo rifà fidato.

## 2. Gestione: un posto solo per tutto Filo

### 2.1 Sezioni

La pagina Gestione (`src/pages/manage/`) passa da una barra piatta di 10 schede a
una **barra di sezioni**, ciascuna con le sue schede:

| Sezione | Schede | Quando |
|---|---|---|
| **Domande** | Da rispondere · In lavorazione · Risposte automatiche · Archivio | adesso |
| **Feedback** | Ricevuti · In coda · Aspettano · Risolti · Archiviati · Statistiche · Red Team | adesso (spostate) |
| **Routine** | Automazioni · Crediti · Gestione del lavoro · Log · Compiti · Compiti ricorrenti | adesso (spostate più le nuove) |
| **Utenti** | Inviti e utenti (la pagina che era `credits/owner.html`) | spostata (#1414) |
| **Impostazioni predefinite** | Modelli predefiniti, poi tutte le impostazioni predefinite di Filo | spostata (#1414); i Modelli di supporto restano in Automazioni (#1110) |
| **Statistiche d'uso** | — | lavoro a parte |

- Si apre su Domande se c'è una domanda bloccante, su Ricevuti se c'è un blocco
  di sicurezza, altrimenti sull'ultima sezione usata.
- Ogni sezione ha un contatore.
- Le schede esistenti si spostano senza essere rifatte.

### 2.2 Ricevuti: solo i blocchi di sicurezza

In Ricevuti stanno **solo i giudizi di sicurezza**, non quelli di prodotto. Lì
l'owner deve leggere il **testo originale** dell'utente, non il riassunto di un
agente che potrebbe essere stato ingannato. Ci finiscono, per livello:

- **L1–L2:** i nuovi non ancora giudicati, i sospetti, gli attacchi, lo spam;
- **L3:** un worker che giudica il feedback un attacco o spam, o che chiede di
  renderlo fidato perché il lavoro ha bisogno del server;
- **L4:** i blocchi della verifica cieca (secaudit);
- **L5:** i blocchi di fusione dei lavori non fidati.

Le decisioni di prodotto di L3 («decisione da prendere») **non** vanno in
Ricevuti: stanno solo in Domande. Il feedback resta nella coda, con un segno
che dice che aspetta una domanda (§ 3.8).

In testa alla colonna, cinque pulsanti **L1 L2 L3 L4 L5**:

- premuto uno, si vedono solo i feedback fermi a quel livello;
- se ne premono più insieme, si vedono quelli fermi a uno qualunque dei livelli;
- tutti spenti, si vede tutto.

Ogni pulsante porta il suo conteggio.

Chi risolve, corregge o verifica può segnare un feedback come attacco o spam
(#1358, motivo `worker`, Ricevuti L3): è lo stesso giudizio dei giudici, dato
da chi ha letto il feedback da vicino.

## 3. Domande

### 3.1 Cos'è una domanda

Un documento a sé (collezione `domande`), cifrato come i feedback, leggibile
dall'owner e dal server. Campi:

- `titolo`: al più 10 parole. Non è esaustivo: dice di cosa si parla.
- `contesto`: quanto basta per decidere senza aprire altro.
- `problema`: cosa succede in pratica. Per un buco, cosa fa un attaccante; per
  una funzione, cosa vede l'utente.
- `opzioni`: almeno due, ognuna con testo, pro, contro e `azione`
  strutturata (§ 3.3). Un'opzione sola non è una domanda: è un feedback, o una
  nota. Un resoconto senza niente da decidere (§ 4.8) non è una domanda: va nel
  rapporto settimanale o nelle note del feedback. Fa eccezione la domanda che
  il server apre al terzo guasto uguale (§ 3.8): un'opzione sola, perché non
  arriva all'owner e la smista il compito della § 3.5 (#1790), e il «da fare».
- `tipo` (#2229): `da_fare` per un passo che solo l'owner può fare (quali,
  in fondo all'elenco chiuso qui sotto); assente, o `da_decidere`, per una domanda. Un «da fare» sta
  nella stessa lista delle domande, col segno «da fare» accanto a «da
  decidere», e il contatore di Gestione lo conta a parte. `problema` sono i
  passi e dove si fanno, obbligatorio (un «da fare» senza, o coi soli spazi,
  si rifiuta col campo, #2229.3), `contesto` perché serve, i collegamenti il
  lavoro che aspetta. Ha una o due opzioni senza pro, contro né consiglio: la prima è il
  pulsante «Fatto», la seconda, facoltativa, «Non lo faccio»; il nome lo dà la
  posizione, l'azione lo segue (`riprendi` o `attendi` sul lavoro che aspetta,
  `archivia`, o `nessuna` quando non aspetta niente, ammessa solo qui). Senza
  consiglio «applica il consiglio» non lo segna mai fatto, e un principio del
  registro non lo chiude (§ 3.5). Chiunque scopra un passo così lo apre come
  «da fare», non lo scrive nel testo o nelle note di un feedback.
- Nelle azioni `feedbackId`, e nei collegamenti di tipo `feedback` l'`id`, può
  essere il numero col cancelletto (`#1736`, `#831.2`), nella forma che
  leggono le attese (`SN_FB_ATTESE.normalizzaNumero`, l'unica: `#1736.0` vale
  `#1736`): il server lo traduce nell'id all'ingresso
  (`SN_DOMANDE.traduciNumeri`), per i biglietti come per la chiave del
  manutentore e quella owner-non-fidato, e rifiuta col numero quello che non
  esiste. Una domanda salvata porta sempre l'id. Ogni strada che apre domande
  passa dalla stessa sequenza di nascita sul server (numeri, peso del blocco,
  legame, `blocca`; dopo la scrittura riga provvisoria e smistamento).
- `consiglio`: l'opzione che sceglierebbe chi chiede, e perché.
- `priorita`: `bloccante`, `importante`, `quando_puoi`.
- `origine` e `collegamenti`: feedback, rami, compiti, altre domande.
- `notePerAgenti`: testo privato per chi riprenderà la domanda (§ 3.2).
- `gruppo`: il tema, per il raggruppamento.
- `blocca` (#1577): una domanda legata a un feedback (un'opzione `riprendi`
  o `attendi` lo riprende, #1965) dice se lo ferma; lo decide chi la apre, e col biglietto senza
  si rifiuta. Blocca se andare avanti con la consigliata, e poi l'owner sceglie
  altro, lascia un danno che un altro giro non rimedia, o se serve un fatto che
  sa solo l'owner; nel dubbio blocca. Le materie sono quelle dell'elenco chiuso
  qui sotto.
  Una bloccante aperta toglie il feedback alla coda (`todo` o in revisione):
  il server ne scrive l'id in `domandeBloccanti` sul feedback, che in Gestione
  sta fra quelli che aspettano col segno «aspetta D-n»; alla risposta riparte
  con la decisione in `payload.decisioni`. Una non bloccante non ferma: il
  lavoro va avanti con la consigliata, scritta come decisione provvisoria
  nella conversazione (`payload.provvisorie` per chi viene dopo, verifica
  compresa: ognuna col numero, la riga della provvisoria e il testo che legge
  l'owner, mai le note per gli agenti; #1931). Chi chiede col biglietto non
  apre una seconda domanda viva sullo stesso feedback con lo stesso titolo,
  o quasi (normalizzato, parole significative in comune almeno all'80%, anche
  contro il titolo di chi chiedeva prima dello smistamento): il server la
  rifiuta con `domanda_doppia` e il numero di quella aperta. Non conta quella
  che una fermata supera, né le domande che compone il server. Una risposta
  diversa dalla provvisoria riporta in coda anche un fuso (`done` → `todo`);
  la stessa, senza parole in più, su un fuso risponde «non serviva». Una
  risposta che arriva mentre il lavoro è in coda, in mano a qualcuno o in
  verifica non sposta lo stato: la decisione si accoda e la prende il giro
  dopo. Il derivato di un `[2i?]`, che il lavoro corregge intanto con la
  consigliata, nasce con la sua domanda che non blocca e aspetta il lavoro in
  coda: la fusione del lavoro lo chiude. La consigliata data prima della
  fusione lo lascia chiudere («si chiude quando quel lavoro si fonde»);
  un'altra scelta, o parole in più, lo fa partire dopo la fusione
  (FEEDBACK-STATES.md § 4c, #1202.2). Un lavoro già passato, al controllo di sicurezza, torna in verifica
  con la risposta (sicurezza e fusione non leggono le decisioni), salvo la
  stessa scelta della provvisoria. Un lavoro che l'owner ha archiviato dopo
  la nascita della domanda resta archiviato: la risposta si scrive nella sua
  conversazione e non lo riapre; una domanda nata su un lavoro già chiuso lo
  riapre. Finché una bloccante è aperta la fusione non parte. Una fermata
  (§ 3.8) blocca da sé. La domanda di un rilievo col `?` non porta `blocca`:
  se il lavoro si ferma lo decidono livello e segno (`decisioneFerma`), e
  `--record-verifier` la rifiuta (#1202.2). `legata`, `provvisoria` e `nataSuChiuso` le scrive il
  server.
- **L'elenco chiuso** (#3412, decisione dell'owner del 18/12/2026). Sta solo
  qui: ruoli e CLAUDE.md rimandano a questa voce, non la copiano. All'owner
  arriva solo una domanda che tocca:
  - soldi (una spesa sua: un abbonamento, un servizio a pagamento, i crediti
    degli utenti);
  - dati degli utenti e privacy;
  - sicurezza, segreti e permessi;
  - terzi e account: siti, servizi esterni, licenze, credenziali;
  - un modello o un fornitore fuori dalla politica sui modelli: un modello
    stretto non elencato, un fornitore nuovo;
  - la direzione del prodotto: cosa fare o non fare, non come farlo;
  - un fatto che sa solo l'owner.

  «Tocca» ha il criterio di `blocca`: scegliere male lascia un danno che un
  altro giro non rimedia. Un riquadro che mostra dei prezzi non tocca i soldi.
  Una domanda che mescola le due cose tocca l'elenco: meno chiamate al
  modello, ma un testo cancellato che il modello vede ancora (D-427), resta
  dell'owner. Nel dubbio su sicurezza, soldi e dati decide l'owner, e lo stesso
  in ogni dubbio su una domanda non fidata; negli altri dubbi decide l'agente.

  Tutto il resto lo decide l'agente col consiglio, senza chiedere:
  l'interfaccia; la sola ottimizzazione, un compromesso fra risorse tecniche in
  cui ogni opzione dà lo stesso risultato all'utente (memoria contro tempo,
  durata delle prove, spazio su disco, banda, numero di chiamate, quota degli
  agenti; D-339); le scelte tecniche; un modello dentro la politica; il
  processo. Chi lavora scrive la scelta in una riga nel report; una domanda
  nata lo stesso la chiude lo smistamento (§ 3.5, passo 4).

  Un «da fare» arriva all'owner solo se chiede le sue mani: un segreto,
  un'impostazione di GitHub o di Firebase, una prova dal suo PC, un gesto di
  fiducia o di approvazione. Un passo che può fare un agente o una sessione
  locale, come impostare un modello predefinito, è un lavoro: lo smistamento lo
  passa a un feedback (§ 3.5, passo 1).
- `destinatario`: l'owner. Le domande di guasto non arrivano a nessuno: le
  smista il compito «Gestisci la domanda» (§ 3.5).
- `soloOwner`: sulle domande dell'addetto comunicazioni (§ 4.1), che nessun
  compito legge.
- `fiducia`: § 1.
- `principio`: la regola generale che la risposta stabilisce (§ 3.6), la
  scrive il compito della § 3.5; `conPrincipio` in chiaro la fa trovare al
  registro.
- `stato`: `in_smistamento` (appena nata: la sta smistando il compito della
  § 3.5, e in Gestione sta fra quelle in lavorazione, non fra quelle da
  rispondere), `aperta`, `in_lavorazione`, `chiusa`, `superata`.
- `smistamento`: `'fallito'` quando il compito della § 3.5 non è riuscito a
  smistarla in tre tentativi e la domanda è uscita com'era (in Gestione il
  segno «non riscritta»). Lo scrive il server.
- `principioContestato`: su una domanda chiusa, il suo principio che l'owner
  ha contestato riaprendo una risposta automatica che lo usava (§ 3.6). Lo
  scrive il server, e lo toglie quando l'owner risponde alla domanda riaperta.
- `provvisoria`: su una domanda che non ferma, l'opzione con cui il lavoro è
  già andato avanti. La riscrittura del compito della § 3.5 può cambiare il
  consiglio ma non lei: la indica col campo `provvisoria` del file, o il server
  la ritrova per azione e testo e rifiuta se non ci riesce.
- `conversazione`: i turni, con autore (owner o biglietto) e ora.
- `creataIl` e `modificataIl`: la seconda è l'ultima volta che un agente ha
  aggiunto un turno o cambiato qualcosa.

Il formato per l'owner è quello del report delle 102 domande: contesto,
problema in pratica, opzioni con pro e contro, scelta consigliata. Nessun nome
di file o di funzione nel testo per l'owner. Prima di scriverla si applica
`.claude/skills/unslop/SKILL.md`. La validazione comune, quella dello script e
del server, rifiuta e dice quale campo: un titolo oltre le 10 parole, meno di
due opzioni, un'opzione senza pro o senza contro (anche «nessuno»), e nei
campi per l'owner un nome di file di codice o una lineetta; `notePerAgenti`
resta libero. Quello che il compito della § 3.5 pubblica per l'owner è più
corto ancora: da 2 a 4 opzioni, contesto al più 5 righe, problema al più 3,
pro, contro e motivo del consiglio di una riga (una riga sono 140 caratteri).

### 3.2 Note per gli agenti

Chi chiede ha di solito già esplorato:

- i punti del codice;
- le cause;
- le strade scartate;
- cosa serve per applicare ciascuna opzione.

Lo scrive in `notePerAgenti`. Nella pagina sono **chiuse** in fondo alla
domanda: l'owner le apre solo se vuole. Chi riprende la domanda le legge e non
riesplora da capo.

Le note di una domanda non fidata sporcano chi le riceve, a ogni ripresa del
lavoro che ne ha la decisione (#2078). Su una domanda **aperta o chiusa e non
fidata** (#2982) stanno quindi aperte sopra i tasti, con «Segna fidata»: l'owner
le legge e le dà fiducia (callable `ownerDomande`, op `fiducia`, solo col token
admin: né una sessione né la chiave owner-non-fidato). «Togli fiducia» la riporta
indietro e lascia il segno `fiduciaToltaDallOwner`: finché c'è, nessun timbro la
rialza (né il ricalcolo di un timbro né il giro delle vive), la riga del perché
dice che l'ha tolta lui e il rimedio di #2982 non la elenca; la ridà solo il suo
«Segna fidata». Un turno non fidato dopo la ricalcola come sempre.

Ogni scrittura di un biglietto su una domanda le lascia le radici del biglietto
(#2982): una non fidata dice perché in una riga accanto a «Non fidata»
(`motivoNonFidata`, composta dal server). Una viva con tutte le radici
timbrate torna fidata da sola (giro del pacemaker, elenco della Gestione) solo
col segno `radiciIntere`: lo mette la nascita, e ogni scritto su una domanda
fidata o già intera; prima di #2982 più strade abbassavano la fiducia senza
scrivere le radici di chi scriveva, e una vecchia senza segno torna fidata solo
col gesto dell'owner. Una voce del registro fidata per la conferma
dell'owner arriva a un pulito senza il titolo di chi l'ha scritta, e non gli
lascia radici: la regola è una, `archivio.letturaDelPrincipio`. La riga
«attuata da #N» della revisione la scrive il server e non abbassa la fiducia. Il
rimedio di #2982 («Segna fidate queste N») elenca una domanda abbassata da un
biglietto solo se la prima sporcatura di quel biglietto porta radici di principi
confermati e ogni altra sua radice è di una voce del registro: un feedback, una
pagina, una sessione, una radice ignota o una sporcatura senza radici, anche
dopo, la lasciano fuori. Chi ha letto principi del registro non confermati sta
a parte, fuori dal gesto in blocco: si segna da sola. La nascita del biglietto di
un lavoro server prevede questo sporco come il ritiro, e lo stesso per le
provvisorie: un lavoro che resterebbe locale non accende una sessione.

«Segna fidata» copre anche quello che la risposta ha scritto sui lavori (#2235):
la risposta di una domanda non fidata, o data dalla chiave owner-non-fidato o
da una sessione, sporca la conversazione del lavoro, e un lavoro server con un
biglietto sporco resta locale. Quando una risposta così scrive su un lavoro
server fidato e aperto, il server apre subito un «da fare» legato al lavoro,
«Conferma la risposta a D-n», che non lo ferma: il suo «Fatto», premuto dalla
finestra (mai da una sessione o dalla chiave), segna fidata D-n e il lavoro
riparte da solo. Si chiude da sé quando l'owner segna fidata D-n dalle Domande
o dichiara fidato il contenuto del lavoro. Il motivo «resta locale» porta la
causa (quale risposta, da quale chiave o biglietto) sulle schede del
manutentore e in `leggi`.

Stanno nel documento della domanda, sul server: non in un feedback (una domanda
non è sempre una cosa da fare) e non nel repo pubblico. Se il lavoro esiste già,
la domanda ha un feedback o un ramo nei `collegamenti`, e le note puntano lì.

### 3.3 Azioni strutturate

Ogni opzione ha un'`azione` fatta di **dati**: un tipo fra quelli ammessi più i
suoi parametri. Il pulsante mostra un'etichetta generata dalla pagina a partire
dall'azione («Priorità di #813: 1 → 3», «Archivia #902», «Riprendi #1073 con
questa scelta»), non il testo scritto dall'agente. Un agente sporco può mentire
nel testo dell'opzione, ma non sull'effetto del pulsante.

Tipi ammessi:

- `riprendi` (il feedback torna `todo` e la decisione arriva al worker in
  `payload.decisioni`, come oggi);
- `priorita`;
- `archivia`;
- `automazione` (accendi o spegni una voce);
- `ambito` (approva un ambito nuovo, § 5.3);
- `attendi` (il feedback fermo aspetta il feedback indicato, che ne corregge
  la causa: quando quello si fonde, il server anticipa l'istanza della
  gestione del lavoro, che controlla e riprende, § 4.3, tranne mentre è
  ferma su un guasto suo: docs/SPEC-MANUTENTORE.md § 7);
- `esperimento` (approva un esperimento della gestione del lavoro oltre il suo
  budget, § 4.8);
- `cancella_rami` (cancella i rami elencati nell'azione, § 4.7);
- `invia_mail` (il server manda la mail: destinatario, oggetto, testo, e i
  solleciti con il loro testo e dopo quanti giorni lavorativi. Un sollecito
  parte solo se nella stessa conversazione non è arrivata risposta. L'owner
  può correggere il testo prima di approvare, e il testo corretto è suo);
- `compito` (l'opzione richiede lavoro: nasce il compito della § 3.5);
- `migrazione_fila` (il sì alla migrazione delle priorità nella fila,
  SPEC-FILA § 4: il server lo registra e sveglia il manutentore, che la fa a
  lotti; solo dal gesto dell'owner nella finestra).

Le azioni di sicurezza non stanno qui: si fanno in Ricevuti (§ 2.2). Nemmeno
l'affidare un lavoro ai lavori server: un feedback fidato col segno dei lavori
server ci va da sé, uno non fidato aspetta in Ricevuti che l'owner lo segni
(§ 3.8, #1576). Il tipo `approva_locale` non c'è più.

### 3.4 Rispondere

1. **Scegliere un'opzione.** Il server applica l'azione, senza agenti, e le
   parole scritte partono con lei. Se è `compito`, nasce il compito della § 3.5.
2. **Scrivere.** Le parole senza una scelta non applicano nessuna azione, da
   nessuna strada (script e Gestione, anche su una domanda di un'attesa):
   restano parole e nasce il compito della § 3.5 (decisione dell'owner del
   29/10 su D-186, #1598). L'azione parte solo con la scelta: `--scelta N` o il
   pulsante dell'opzione, che porta con sé le parole già scritte. Se il lavoro
   riparte o cambia attesa senza la scelta (la casella di risposta del
   feedback, un'altra attesa), la domanda diventa superata e le sue parole
   entrano nella conversazione del feedback come risposta a quella domanda,
   col loro segno di fiducia: per qualunque strada riparta, chi riprende le
   legge.
3. **Applicare il consiglio**, su una domanda sola o su tutte quelle
   selezionate.

«Riprendi #N con questa scelta», scelto o applicato col consiglio, rimette in
coda #N solo se è fermo ad aspettare l'owner (`design`), e scrive la ripresa
sul ramo del lavoro, così chi lo prende riparte da lì (#1482). Se #N non è
fermo lo stato non cambia: la decisione si scrive nella sua conversazione,
accodata come per le non bloccanti, e l'esito dice «#N non era fermo: è
<stato>, la decisione resta accodata». Una risposta a una domanda non
bloccante di un feedback fermo su un'altra domanda, bloccante, non lo fa
ripartire: la decisione si accoda e la bloccante resta aperta (#1577.2).
4. **Discuterne.** Il pulsante copia una riga sola («Discutiamo la domanda
   D-123») da incollare in una sessione locale. La sessione legge la domanda con
   `domanda.mjs mostra` e risponde con `domanda.mjs rispondi`: `--scelta N` per
   l'opzione decisa (riprendere compreso), `--testo` da solo per una risposta a
   parole (punto 2). Lo script dice cosa il server ha applicato. In entrambi i
   casi la risposta vale come dell'owner (§ 3.6, «Risposte registrate da una
   sessione»). Se l'owner ha
   salvato in Automazioni la parola d'ordine `owner-non-fidato` (#2070), sopra
   la riga va «Parola d'ordine: <parola>», per la sessione dal telefono: la
   parola resta nel main, cifrata, e la copia il main, mai la pagina. Lo stesso
   fa la voce del tasto destro.
5. **Letto**, sui resoconti senza opzioni nati prima di #1790: la domanda si
   chiude, senza agenti. Di nuovi non ne nascono (§ 3.1).

### 3.5 I compiti «Gestisci la domanda» e «Gestisci la risposta»

Due compiti stanno fra le domande e l'owner: uno alla nascita, uno alla
risposta.

#### «Gestisci la domanda» (#1790)

Decisioni dell'owner del 29/10. Prima, metà delle domande aperte le aveva
composte il server incollando pezzi, e l'altra metà erano guasti che non
chiedevano niente: l'owner le apriva, non le capiva e le chiudeva senza
rispondere.

- **Nascita.** Il server lo apre alla nascita di ogni domanda destinata
  all'owner, da qualunque strada: la fermata di un worker, una domanda non
  bloccante su una consegna, `domanda.mjs chiedi` con biglietto di routine o
  locale, il terzo guasto uguale (§ 3.8). Stesso meccanismo di «Gestisci la
  risposta» qui sotto: `compiti/C-n` di tipo `smistamento`, ruolo
  `smistamento`, Opus a sforzo alto, tre tentativi, puntatore alla domanda, le
  reti del pacemaker (una domanda `in_smistamento` senza il suo compito lo
  riceve, un compito orfano si chiude superato).
- **Non lo apre** sulle domande dell'addetto comunicazioni (`soloOwner`,
  § 4.1): nessun compito le legge, e arrivano all'owner come le scrive lui.
- **Stato `in_smistamento`.** La domanda non sta fra quelle da rispondere (in
  Gestione ha la sua scheda). Il feedback legato resta fermo come
  sempre se la domanda blocca, o va avanti con la provvisoria se non blocca.
  L'owner non aspetta lo smistamento (#2702): dalla finestra o dalla sua
  chiave risponde come a un'aperta, la risposta vale e il compito di
  smistamento si chiude superato; una sessione resta rifiutata
  (`in_smistamento`). Archiviarla, da chiunque, chiude subito anche lo
  smistamento (#2702.1); una domanda uscita dallo smistamento per un'altra
  strada perde il compito al primo giro della rete, senza l'attesa della
  nascita.
- **Urgenza.** Sopra ogni casella delle fasi, anche la 3 (§ 6.3), e a
  sessioni piene il posto si libera per lui (§ 6.3, «Il posto per lo
  smistamento e la risposta»).
- **Fascicolo.** La domanda intera, note per gli agenti comprese; il feedback
  d'origine con conversazione e note (di uno riservato il testo arriva solo
  nell'ambiente dei riservati, e segna il biglietto; fuori ne escono numero,
  stato, motivo, priorità e fiducia, col segno `riservato`: § 5.1, #1928.5);
  `vive`, le altre domande vive
  (`in_smistamento`, `aperta`, `in_lavorazione`) sullo stesso feedback
  d'origine, provvisorie comprese (#1928): dalla più recente, al più 20, con
  `viveAltre` il numero di quelle rimaste fuori; ognuna con `id`, `stato`,
  `titolo`, `contesto`, `problema`, `opzioni`, `consiglio`, `blocca`,
  `provvisoria`, mai le note per gli agenti; senza feedback d'origine il campo
  non c'è. Se il feedback d'origine è un figlio da decidere, ci sono anche le
  vive delle sue sorelle: gli altri figli aperti dello stesso lavoro che
  chiedono una decisione, nati nello stesso giro e con lo stesso «in
  correzione» (#2814.2), ognuna col numero della sorella in `sorella`. Il testo di una viva riservata arriva solo nell'ambiente dei
  riservati, e segna il biglietto (§ 5.1, #1928.2); fuori ne escono `id`,
  `stato`, `blocca` e `provvisoria`, col segno `riservata`. Il registro dei principi come per il compito della risposta (fuori
  dall'ambiente dei riservati è `assente`, e il passo 3 si salta).
  `primaIlManutentore` (#3478): `perche` (`principio`, `rilievo` o vuoto),
  `principi` (solo i numeri, anche fuori dai riservati) e `vietata`, cioè
  perché il manutentore non può riceverla. Il compito
  legge testo scritto da altri: è non fidato, e quello che scrive nasce non
  fidato.
- **Scrive per l'owner, non per il lavoro** (#2783). Un biglietto sporco
  abbassa la `fiducia` della domanda (quella che vede l'owner e il registro),
  non la `fiduciaLavoro`, la fiducia di ciò che della domanda arriva a chi
  lavora il feedback: nel lavoro le sue parole non entrano. Nel feedback fermo
  guasto e Ricevuti scrivono una riga del server coi numeri, e resoconto e
  perché restano nel turno della domanda; il doppione porta nelle note di D-k
  il testo di chi chiedeva, non il perché; la risposta automatica scrive scelta
  e principio senza parole, e il lavoro prende la fiducia del principio. Una
  riscrittura che tiene le scelte di chi chiedeva (stesse opzioni con le stesse
  azioni nello stesso ordine, provvisoria compresa; con due azioni uguali
  l'ordine lo dichiara `stesseScelte`) conserva il testo originale in
  `perIlLavoro`: chi lavora riceve quello, con la scelta dell'owner per indice,
  e il compito della risposta legge lo stesso. Una che cambia le scelte arriva
  a chi lavora com'è, e abbassa anche la `fiduciaLavoro`. Senza il campo,
  `fiduciaLavoro` vale `fiducia`; togliere la fiducia a una domanda le toglie
  tutte e due.
- **Cosa fa, in ordine** (`routines/roles/smistamento.md`):
  1. **Un guasto o un difetto di uno strumento** (dal gruppo «guasto: …» o dal
     contenuto: spinta rifiutata, permesso negato, clone che non parte,
     strumento vecchio rispetto al server, biglietto sporco) lo tratta lui:
     apre o riusa il feedback del difetto (chiave: nome dello strumento più la
     prima riga del rifiuto; cerca fra gli aperti prima di aprirne uno), mette
     al feedback fermo l'attesa su quello (#903) e lo riprende: torna in coda,
     trattenuto dall'attesa, e riparte da solo alla fusione. La domanda si
     chiude con `esito.smistata = 'guasto'` e un resoconto di tre righe nel
     suo turno; il feedback fermo riceve la riga del server col numero del
     difetto e della domanda. Se il guasto chiede davvero l'owner (una fiducia
     da dare, un permesso da scrivere, una chiave da sostituire) il feedback va
     nei Ricevuti con la richiesta giusta (il rombo azzurro per la fiducia, il
     segno «chiede un permesso» per il resto), e la domanda si chiude lo
     stesso (`esito.smistata = 'ricevuti'`). All'owner non arriva mai una
     domanda di guasto. Quella del controllo sul manutentore non passa di
     qui: va diretta all'owner (docs/SPEC-MANUTENTORE.md § 7). Lo stesso quella
     del terzo no di fila del controllo automatico dei comandi (#3331).
     Un **«da fare»** che può fare un agente o una sessione locale (§ 3.1) si
     chiude allo stesso modo, con la stessa operazione `guasto` (#3412): il
     feedback aperto o riusato è quello che fa il passo, il lavoro fermo lo
     aspetta. Uno che non fermava niente si chiude senza attesa.
  2. **Un doppione** (#1928). Se una delle `vive` chiede all'owner la stessa
     scelta, anche con altre parole, la domanda si chiude su quella: il
     controllo dei titoli alla nascita (§ 3.1, `domanda_doppia`) non vede due
     domande che dicono la stessa cosa con parole diverse, né una nata da
     un'altra porta. Il server rifiuta se D-k è questa stessa domanda, non è
     viva o non sta sullo stesso feedback d'origine. Altrimenti, in una sola
     transazione: questa si chiude (`chiusa`, `esito = { ok: true, smistata:
     'doppione', doppioneDi: 'D-k' }`, il testo dello smistamento nella sua
     conversazione); il suo testo intero (titolo, contesto, problema, opzioni,
     consiglio, note per gli agenti) si aggiunge alle note per gli agenti di
     D-k, col numero, così chi riprende dopo la risposta lo legge, e D-k ne
     prende la fiducia; nella conversazione del feedback una riga dice «D-n
     chiusa come doppione di D-k» (scritta subito dopo la transazione: è una
     scrittura del feedback a sé). Se questa fermava il lavoro e D-k no, il
     lavoro aspetta D-k: D-k diventa bloccante (`blocca`, la provvisoria non
     vale più), prende il posto di questa fra le `domandeBloccanti` del
     feedback (e in `domandaId`, se il feedback nominava questa), e la
     risposta a D-k lo libera come libera una bloccante. Per questo il server
     rifiuta anche una D-k che il lavoro non potrebbe aspettare: una già
     risposta (`in_lavorazione`) o una senza un'opzione che riprende il
     lavoro. Le note di D-k oltre il loro tetto non si tagliano: il server
     rifiuta col numero. Davanti a ogni rifiuto lo smistamento va avanti coi
     passi dopo, e se la pubblica (passo 6) nomina D-k.
     D-k può stare anche su una sorella da decidere (#2814.2): ogni «?» di un
     giro nasce col suo figlio, perché due scelte diverse non viaggino su un
     lavoro solo, e la stessa scelta detta con altre parole da due critiche si
     chiude qui. Allora il lavoro di questa non passa a D-k: il server lo
     archivia (si ritrova, non si cancella), con la riga «D-n chiusa come
     doppione di D-k, che sta su #N.k». Se quel figlio non si può archiviare
     (un ramo, o uno stato da cui la routine non archivia) il server rifiuta, e
     non si chiude niente.
  3. **Il registro risponde.** Se il principio di una domanda chiusa copre il
     caso, risponde lui: l'opzione che il principio indica, e un testo che
     cita il principio e la domanda da cui viene. La domanda si chiude con
     `esito.automatica = true` (§ 3.6).
  4. **Fuori dall'elenco chiuso** (#3412). Se la domanda non tocca l'elenco
     della § 3.1, la chiude col consiglio di chi chiedeva; se un consiglio
     manca, con l'opzione che consiglierebbe lui. È una risposta automatica
     senza principio (`esito.fuoriElenco = true`, `esito.scelta`), col motivo
     fisso «fuori dall'elenco chiuso» e una riga per l'owner (140 caratteri). Il
     server rifiuta un «da fare», una domanda che non è per l'owner (un guasto,
     una dell'addetto comunicazioni), un'opzione che la domanda non ha o
     diversa dal consiglio, una mail o un gesto dell'owner, un'opzione che
     toglie una priorità 3. Che tocchi o no l'elenco lo giudica il compito, il
     server no: per questo sceglie solo il consiglio, e l'owner riapre. Il
     lavoro che riparte tiene la sua fiducia, perché nel feedback entra solo la
     riga del server.
  5. **Risponde il manutentore** (#3478). Vale per una domanda che il passo 4
     non ha chiuso, col principio di
     una chiusa già sul tema (la stessa regola che conta i principi nella
     rilettura del lunedì, sul titolo di chi chiedeva e su quello riscritto),
     e per una nata da un rilievo della verifica; senza nessuno dei due, solo
     se chi smista nomina il `principio` che la riguarda, e il server controlla
     che sia scritto, fidato e non contestato. La domanda si chiude con
     `esito.smistata = 'manutentore'`. Se ferma il lavoro, questo torna in coda
     col fermo di processo e riparte con la nota del manutentore, sotto la
     quale il server rimette la domanda; se non lo ferma, resta la consigliata.
     Il fermo porta l'elenco delle domande che aspettano (`domande`): con più
     d'una serve una nota sola che le nomina tutte, e la risposta dell'owner a
     un'altra domanda dello stesso lavoro non lo toglie, salvo che l'abbia
     aperta il manutentore e il fermo ne aspetti una sola.
     Al manutentore va il testo di chi chiedeva, nel segnale
     `domanda_processo`; le parole di chi smista restano nella domanda.
     All'owner arriva lo stesso, e il server scrive perché in `versoOwner`,
     quando chi smista dichiara che tocca una scelta sua (`tocca`: `dati`,
     `sicurezza`, `gusto`, `prodotto`, `spesa`), o quando il manutentore non
     può riceverla: spento, testo o lavoro non fidati (#2337), riservata (non
     col segno messo da lui), «da fare», composta dal server, aperta da lui,
     un'opzione che applica solo l'owner, lavoro nei Ricevuti o già fermo per
     altro (un guasto, i giri finiti), nessun lavoro. Senza uno dei
     due motivi `pubblica` si rifiuta (`smistamento_prima_il_manutentore`).
  6. **Decide l'owner.** Riscrive la domanda nella forma per l'owner (§ 3.1:
     titolo al più 10 parole, contesto al più 5 righe, problema al più 3, da 2
     a 4 opzioni con pro e contro di una riga e l'azione, consiglio con un
     motivo di una riga, unslop) e la pubblica: stato `aperta`. Se chi ha
     chiesto ha scritto un'opzione sola, aggiunge quelle che il caso ammette
     («Archivia il feedback», «Tenere com'è» per un rilievo esterno, «Rimanda a
     dopo il lancio») senza inventare azioni che chi riprende non può
     eseguire. Priorità, gruppo, collegamenti e `blocca` restano di chi ha
     chiesto, e il suo testo resta intero nelle note per gli agenti: chi
     riprende dopo la risposta legge il problema vero (#1579, punto 1).
- **Operazioni** (intento `smistamento` del canale, `domanda.mjs smista` col
  biglietto): `mostra` (il fascicolo), `guasto` (`chiave`, `titolo`, `testo`,
  `resoconto`), `ricevuti` (`richiesta`: `fiducia` o `permesso`, `testo`),
  `doppione` (`di`: la domanda viva, `testo`), `automatica` (`scelta`, `principio`: la domanda chiusa, `testo`), `consiglio` (`testo`, e `scelta` solo se la domanda non ha un consiglio), `manutentore` (`testo`, `principio` facoltativo), `pubblica`
  (`domanda`, controllata con la validazione comune e la forma per l'owner; `provvisoria`, `stesseScelte`, `tocca`; la
  risposta dice `allineata`).
  Ognuna tranne `mostra` chiude il compito.
- **Tentativi.** Un biglietto che finisce senza nessuna di queste rimette
  il compito in attesa; al terzo la domanda esce com'è fra quelle da
  rispondere, con `smistamento: 'fallito'`. Niente resta nascosto. È anche la
  rete per un guasto che colpisce il compito stesso: un compito che non può
  girare non trattiene una domanda per sempre. Esce com'è, col segno, anche
  quando nessun agente la prende: a routine spente al giro dopo del
  pacemaker, a routine accese dopo 12 ore senza un biglietto vivo, contate
  da quando il compito aspetta (nascita o ultimo biglietto chiuso). Anche
  quando il suo compito non riesce a nascere, dopo 12 ore dall'ultimo cambio.
- **Biglietto morto** (#2762). A ogni giro la rete dello smistamento, e
  quella della risposta, chiudono i biglietti dei loro compiti che il canale
  rifiuterebbe (rilasciati, mai ritirati nella finestra, semaforo caduto o
  d'altri, legati senza la loro riga) e rimettono il compito in attesa, senza
  aspettare il controllo orario dei compiti. Ogni biglietto chiuso così è un
  tentativo.
- **Migrazione.** Un'operazione del server idempotente (`smista_aperte`),
  lanciata una volta dal pacemaker dopo il deploy, apre il compito per ogni
  domanda oggi `aperta`, destinata all'owner e senza turni dell'owner in
  conversazione.
- **Il manutentore riceve, non smista**: nel suo contesto
  (`npm run manutentore -- contesto`) c'è una riga per ogni domanda aperta o
  in smistamento che ferma un feedback del suo ordine (numero, titolo, da
  quando). Non passa da lui in persona: gira a orari, e una domanda va
  smistata in minuti.

#### «Gestisci la risposta»

- Un compito senza feedback (§ 6), urgenza 47: passa davanti a tutto tranne i
  feedback a priorità 3.
- Lo lavora **Opus col repo**: una decisione capita male costa più di qualunque
  risparmio sul modello.
- Il biglietto nasce con la fiducia della domanda (§ 1.2).
- Non lavora le domande dell'addetto comunicazioni: una risposta scritta su
  una di quelle (o l'opzione che chiederebbe il compito) chiude la domanda e
  resta lì per l'addetto stesso (§ 4.1), senza compito (#2001).
- Legge la domanda con conversazione e note, i collegamenti e il registro
  delle decisioni, e poi fa una o più di queste cose:
  - apre o aggiorna feedback;
  - riprende il feedback d'origine;
  - scrive un **chiarimento**: aggiunge un turno, e la domanda torna `aperta`
    come mini-conversazione;
  - apre una domanda nuova;
  - scrive il principio (§ 3.6);
  - aggiorna `notePerAgenti`.

Come funziona oggi (#1152):

- **Nascita.** La risposta presa (in lavorazione) fa nascere il compito
  `risposta` (`compiti/C-n`, uno aperto per domanda, puntatore `dq:<id>`; quello dello smistamento ha `ds:<id>`) con
  la fiducia della domanda dopo il turno dell'owner, e la domanda lo nomina in
  `esito.compito.id`. Il pacemaker tiene la rete: una domanda in lavorazione
  senza il suo compito lo riceve (le risposte di prima di #1152 comprese), un
  compito la cui domanda non lo aspetta più si chiude `superato`.
- **Biglietto.** La coda dà i compiti di risposta con la loro urgenza e
  li conta come una priorità 3: non aspettano nessuno, e li passa solo chi ha
  urgenza più alta (gli altri compiti senza feedback non hanno priorità,
  § 6.3). Né il giro su un solo feedback né la chiave dei lavori
  server li prendono. Il semaforo è sul compito (`compito:C-n`); il biglietto
  ha il ruolo `risposta` e l'ambito `lavoro` (§ 5.2: le sue operazioni sulla
  domanda sono quelle del ruolo), nasce pulito solo con compito e domanda
  fidati e la chiave a rete limitata, e la domanda non fidata lo sporca prima
  che il testo esca.
- **Fascicolo.** La domanda intera (conversazione coi turni dell'owner, i suoi
  allegati aperti dal server, `notePerAgenti`), numero, stato e priorità dei
  feedback che nomina. Il registro (§ 3.6) è testo di altre domande, cioè
  riservato (§ 5.1): arriva solo a un biglietto della chiave con `ambiente:
  'riservati'`, e da pulito con i soli principi fidati.
- **Operazioni** (intento `risposta` del canale, `domanda.mjs` col biglietto):
  `mostra`, `chiarimento` (turno `chiarimento`, la domanda torna `aperta` e
  il compito è fatto), `note`, `principio`, `azione`, `chiudi` (resoconto per
  l'owner e principio, la domanda si chiude). Chiarimento e chiusura si
  rifiutano se l'owner ha scritto dopo l'ultima lettura (`domanda_cambiata`).
  `azione` applica solo `riprendi`, `priorita`, `archivia` e `attendi`
  (#1965: una risposta che chiede un'attesa non finisce in un chiarimento), e
  solo sui feedback che la domanda nomina; il feedback atteso da `attendi` è
  uno qualunque, per numero, e il server lo valida come le attese di
  Gestione. Mai un'azione di consenso. `azione` non
  chiude la domanda, nemmeno quando riprende o archivia il lavoro che la
  domanda ferma: quel lavoro esce dall'attesa per la risposta stessa, non per
  un'altra strada (§ 3.4 punto 2), e la domanda resta in lavorazione e
  affidata al compito fino a `chiarimento` o `chiudi`; il lavoro riparte con
  `chiudi` (#2128). Un'azione che non riesce non la tiene. Nel feedback
  ripreso il turno dell'owner porta le sue parole lette dalla domanda; la nota
  del compito resta testo d'agente. Feedback e domande che il compito apre
  restano scritti nella conversazione della sua domanda.
- **Tentativi.** Un biglietto che finisce senza chiarire né chiudere rimette
  il compito in attesa; al terzo la domanda torna `aperta` all'owner, con un
  turno del server che lo dice.

### 3.6 Registro, raggruppamento, risposte automatiche

- **Principio.** Ogni domanda chiusa porta, quando c'è, la regola generale che
  la risposta stabilisce («zero fiducia nei crediti dichiarati dal client»).
- **Il registro** sono le domande chiuse col loro principio, interrogabili con
  `domanda.mjs`. Nessun file a parte.
- **Prima di chiedere**, un agente cerca nel registro
  (`domanda.mjs registro <parole>`, che cerca fra i principi delle domande
  chiuse; il registro è riservato, § 5.1, e a un biglietto che non lo può
  leggere arriva `assente` col perché). Se un principio risponde, lo applica e
  lo cita.
- **Risposte automatiche.** Le scrive il compito «Gestisci la domanda» alla
  nascita (§ 3.5, passi 3 e 4), non una revisione quotidiana: `esito.automatica`
  le porta nella scheda «Risposte automatiche». L'owner può riaprirle: la
  riapertura rimette la domanda fra quelle da rispondere e segna il principio
  come da rivedere (`principioContestato` sulla domanda da cui viene), così il
  compito non lo riusa finché l'owner non risponde. Una fuori dall'elenco
  (`esito.fuoriElenco`) non ha un principio da contestare: la riapertura la
  segna in `riapertaDa` (`fuoriElenco`, `il`, `rispostaIl`), e il recap del
  manutentore conta quante ne sono state date e quante riaperte, il dato che
  dice se l'elenco è giusto. Un'opzione con un'azione
  che esce (`invia_mail`) non si applica da una risposta automatica: la
  sceglie solo l'owner (§ 1.4), che legge la mail prima che parta.
- **Revisione quotidiana** (§ 4). Lavora sulle domande per l'owner, tranne
  quelle dell'addetto comunicazioni (§ 4.1). Il compito:
  - raggruppa le domande aperte;
  - assorbe in una domanda sola quelle che sono casi dello stesso problema e
    propone il ripensamento del sistema (le assorbite diventano `superata`,
    legate nei due sensi a quella che le assorbe). L'owner riapre
    un'assorbita come una risposta automatica: torna da rispondere, esce
    dall'elenco di quella che la assorbiva e la revisione non ce la riassorbe.
    Una domanda che ferma un lavoro non si assorbe, perché solo la sua
    risposta lo riprende: si raggruppa con le altre del suo caso;
  - rivede le priorità;
  - legge i lavori fusi dall'ultima revisione (lo stesso riassunto dei
    feedback che usa il manutentore) e chiude le domande, aperte o in
    lavorazione, che quelle fusioni attuano, col principio e il numero del
    lavoro; dove il riassunto non basta, legge il feedback. Una decisione
    presa in chat e già fusa non deve restare aperta (è successo a D-250).
    Le fusioni arrivano con `fusioni.elenco` (#2006): quelle dopo l'ultima
    lettura di un'istanza che ha consegnato il rapporto (la prima volta,
    l'ultima settimana), ognuna col riassunto del manutentore (titolo,
    stato, ultimo aggiornamento) e le domande aperte o in lavorazione
    collegate, per origine, collegamenti, azioni, fermo, perché gli
    aggiornamenti le nominano, perché il lavoro fuso è nato mentre si lavorava
    il feedback che la domanda ferma o da cui è nata (l'origine che il server
    scrive col biglietto, #2149.1), o perché titolo, testo o aggiornamenti del
    lavoro nominano quel feedback (#2149: D-266 ferma #2101, e #2105 che la
    attua nomina solo #2101). Il feedback intero (`feedback.leggi`) di un
    lavoro fuso porta anche gli aggiornamenti, cioè cosa ha fatto: la
    revisione decide su quello, non sulla sola richiesta, e chi li ha
    scritti da sporco sporca anche lei. La chiusura è `domande.chiudi`, col
    resoconto, il principio quando c'è e il numero del lavoro, che il server
    vuole fuso e collegato alla domanda; non chiude una domanda che ferma un
    altro lavoro, una risposta che si sta applicando, né una provvisoria (la
    consigliata vale finché l'owner non sceglie, anche a lavoro fuso;
    l'elenco la segna `provvisoria`). Di queste due, quando la revisione la
    dà per attuata, il server scrive nella domanda, coi soli dati, quale
    lavoro fuso la attua e perché la scelta resta all'owner, una volta per
    lavoro: lui risponde in un clic. La riga la compone il server da un
    modello fisso coi soli numeri (un pezzo fuori forma la rifiuta, testo
    libero non ne entra), quindi non abbassa la fiducia (#2982):
    anche da un biglietto sporco il giudizio «questo lavoro la attua» arriva
    fidato, perché sotto c'è un lavoro fuso collegato che il server controlla
    e la scelta resta all'owner. La chiusura invece porta testo dell'agente e
    la fiducia del suo biglietto. Una risposta, per qualunque strada
    (finestra, consiglio, principio, compito), che sceglie la provvisoria su
    un lavoro già fuso non lo rimette in coda, e il suo esito dice «non
    serviva» invece del pulsante scelto. Alla prima lettura arrivano anche i
    lavori fusi prima che le chiusure segnassero l'ora della fusione, datati
    dal loro ultimo aggiornamento. Le chiuse così vanno fra le «Risposte
    automatiche», con «attuata da #n», e l'owner le riapre: la riapertura
    toglie il principio che la chiusura aveva scritto.
    Nel dubbio la domanda resta aperta e lo dice il rapporto, che elenca le
    chiuse col lavoro che le ha attuate.
- **Risposte registrate da una sessione** (decisione dell'owner del 01/11,
  #2007). Una risposta che una sessione locale registra con `domanda.mjs
  rispondi` vale come dell'owner: viene dalla chat, che usa solo lui. Con
  `--scelta` il server applica l'opzione; col solo testo «Gestisci la
  risposta» la tratta come le sue (applica, chiude, scrive il principio) e non
  gli chiede di confermarla. Il mittente resta distinto (owner, sessione,
  automatica): `SN_DOMANDE.mittenteRisposta` lo legge dal turno, e la domanda
  porta `registrataDa: 'sessione'` con `rispostaDaSessione` quando l'ultima
  parola che la chiude è della sessione (una risposta dell'owner dalla
  finestra toglie il segno). In Gestione la
  scheda e la conversazione la segnano «registrata da una sessione» (nella
  conversazione il turno è «Tu», col segno al posto di quello della fiducia).
  L'owner la annulla da Gestione → Domande con «Riapri», come riapre una
  risposta automatica: la domanda torna aperta e l'azione applicata si disfa
  dove si può (una ripresa si richiude, una priorità torna quella di prima);
  quello che resta il server lo dice nel `resoconto` della riapertura, che la
  pagina mostra accanto alla conferma.

### 3.7 Ordine

Prima `bloccante`, poi `importante`, poi `quando_puoi`. Dentro ciascuna, per
gruppo e poi per età. Un gruppo si apre come un blocco solo.

### 3.8 Cosa diventa domanda fra le attese di oggi

| Oggi | Dove va |
|---|---|
| `design` + `clarify`/`decisione` | la domanda che scrive chi si ferma, con almeno due opzioni (`riprendi` e un'altra): il server non ne compone più, e una fermata senza domanda si rifiuta alla consegna, per ogni motivo tranne `locale` (#1790). La segnalazione in markdown (`--segnala`) non c'è più |
| `design` + `locale` | nessuna domanda per il codice del server: un lavoro fidato prende il segno dei lavori server e lo fa la loro routine (#1253); uno non fidato va in Ricevuti L3 come richiesta di renderlo fidato (motivo `fidato`), e «Segna fidato» lo rimette in coda. Diventa domanda solo ciò che chiede il suo PC o un suo passo (una prova sulla sua macchina, segreti, automazioni GitHub), scritta da chi si ferma (#1358) |
| guasto (#1781) | nessuna domanda e nessuna fermata: chi ci cade lo dichiara nel rilascio (`--guasto "<gruppo>: <il messaggio esatto>"`, il gruppo fisso `guasto: <la cosa rotta>`), e il feedback torna in coda sul suo ramo con la nota del guasto, fermo finché il manutentore non lo sblocca (SPEC-MANUTENTORE § 7; a manutentore spento il fermo non c'è) (in verifica o al controllo di sicurezza resta dov'è, con la nota). Al terzo guasto uguale di seguito sullo stesso feedback nasce UNA domanda col conteggio, con un'opzione sola, che il compito della § 3.5 smista come guasto (feedback del difetto, attesa). Conta il guasto di chiunque ci lavori, e un esito consegnato in mezzo azzera la fila. Una consegna `design` + `guasto` si rifiuta. Una richiesta all'owner (fiducia, permesso, chiave) va in Ricevuti con la richiesta giusta, mai in una domanda |
| `design` + `attesa_chiusa`, `loop`, `arenato`; `aligned` + `origine_chiusa`/`origine_mancante` | sono fermate del server, non di chi lavora: rimesse in coda girerebbero senza fine (altri giri di correzione, altri arenamenti). Il server apre la domanda di servizio coi fatti e le due strade (riprendi, archivia), che non arriva all'owner così: la riscrive il compito della § 3.5 (#1790). Una fermata di chi lavora rimasta senza domanda viva (da un'altra porta: pipeline, migrazione) torna invece in coda con una nota che dice perché |
| `design` + `secaudit`, `l5`, `fidato`; attacchi, spam (anche segnati dal worker, L3), sospetti | Ricevuti, e nessun altro |

Il feedback in attesa resta `design` (o `aligned`) col suo motivo e prende
`domandaId`: la macchina a stati non cambia. Per l'owner, però, un `design` con una domanda
aperta si vede nella scheda **In coda**, col segno «aspetta una domanda» che
porta alla domanda, e non in Ricevuti. Il dettaglio di come nasce, si risponde e
si migra sta in FEEDBACK-STATES.md §5.

## 4. Compiti ricorrenti, pubblicazione, gestione del lavoro

### 4.1 Compiti ricorrenti

Un compito ricorrente lo scrive l'owner (quindi è fidato): un testo di
istruzioni, una cadenza, un ambito, un'urgenza, un modello e uno sforzo.
All'ora giusta il server ne crea un'istanza: un compito fidato (§ 6) con
`nonPrimaDi`. L'orchestratore lo prende come ogni altro lavoro. Un'istanza non
ancora iniziata quando nasce la successiva si chiude come «superata»: le
istanze non si accumulano.

Un ricorrente lavora con un'istanza alla volta, qualunque porta l'abbia fatta
nascere. Se all'ora giusta una sua istanza è al lavoro, la cadenza salta quel
giro: vale quella al lavoro, come per «Avvia adesso», che in quel caso
rifiuta. Un'istanza nata da un'altra porta (la gestione del lavoro, la risposta
che anticipa l'addetto comunicazioni) aspetta in coda che quella al lavoro
chiuda: la coda non dà mai due istanze dello stesso ricorrente insieme.

Un ruolo generico `compito` esegue il testo del ricorrente. I permessi li dà
l'ambito, non il ruolo. I testi dei ricorrenti stanno nel repo privato del
server (§ 9), non in questa spec.

Ogni istanza chiude con un **rapporto**: cosa ha fatto, cosa ha trovato, da
dove deve ripartire la prossima. Resta legato al ricorrente: l'istanza
successiva lo riceve col biglietto, con la fiducia che aveva. Resta quello
dell'istanza nata per ultima: il rapporto di una più vecchia che chiude dopo
non lo sostituisce. È così che
l'audit sa da quale commit ripartire e la potatura quanti rami sono nuovi.
Riordino e potatura lo scrivono anche nel taccuino della gestione del lavoro
(§ 4.3). Un ricorrente che segue cose lunghe settimane ha anche un
**taccuino** suo sul server, come la gestione del lavoro: oggi l'addetto
comunicazioni, con le opportunità e le loro pratiche.

**L'addetto comunicazioni** è un compito solo con due ambiti in fila (§ 5.1):
prima `opportunita` cerca sul web, poi il server consegna la casella e da lì
vale `posta`, che non esce più. Quello che l'istanza scrive dopo la casella (il
rapporto, la parte del taccuino) è figlio della casella: l'istanza successiva
lo riceve insieme alla casella, non col biglietto. Uno spunto arrivato per mail
non si cerca: diventa una domanda per l'owner.

Le sue domande sono solo per l'owner (`soloOwner`, § 3.1), e nessun altro
compito le legge: né la revisione, né «Gestisci la risposta», né la gestione
del lavoro, che delle sue istanze vede solo i numeri (costo, durata, esito),
non sessioni, registri, taccuino o rapporti. Per la stessa ragione le sue
segnalazioni libere, le sue domande di guasto e le sue risposte alla domanda
di fine turno vanno all'owner, `soloOwner` come le altre sue domande, e non
alla gestione del lavoro (§ 4.3, § 5.4).
Una risposta scritta dell'owner
su una di quelle anticipa l'istanza dell'addetto, che la riceve insieme alla
casella. La mail resta
fra l'addetto comunicazioni e l'owner.

| Quando (ora italiana) | Compito | Ambito | Urgenza | Modello iniziale | Sforzo iniziale |
|---|---|---|---|---|---|
| ogni giorno | revisione delle domande (§ 3.6) | `domande` | 30 | Opus | `high` |
| ogni giorno | addetto comunicazioni: incentivi, crediti, programmi sul web; poi la casella di Filo | `opportunita`, poi `posta` | 30 | Opus | `high` |
| ogni giorno | gestione del lavoro (§ 4.3) | `gestione_lavoro` | 45 | Opus | `high` |
| lunedì | riordino della coda (§ 6.6) | `coda` | 45 | Opus; Haiku da provare (rischia i 100k token) | `high` |
| lunedì | potatura dei rami (§ 4.7) | `rami` | 5 | Opus; Haiku da provare | `high` |
| domenica | audit di sicurezza | `audit` | 45 | Opus | `high` |
| lunedì | suite completa: riporta verde (§ 4.2, #2501) | `audit` | 45 | Opus | `high` |

Lo sforzo parte da `high`, come nelle fasi di un feedback dopo il primo lavoro
(§ 6.4), perché nessun ricorrente costruisce codice da zero. Modello e sforzo si
vedono e si cambiano su ciascuno, in Routine → Compiti ricorrenti. La gestione
del lavoro (§ 4.3) può lanciare riordino e potatura anche fuori cadenza.

Com'è fatto dal #1153:

- il server semina ogni ricorrente della tabella una volta, coi testi di
  `ruoli/` del suo repo, anche quello aggiunto dopo la prima semina (#2501); da
  lì un ricorrente si cambia, si spegne, si toglie o si aggiunge solo in Routine
  → Compiti ricorrenti, e uno tolto non torna. Le ore della tabella: revisione
  delle domande 07:00, gestione del lavoro 06:00, addetto comunicazioni 09:00,
  riordino lunedì 01:00, potatura lunedì 02:00, suite completa lunedì 03:00,
  audit domenica 00:30;
- nascono spenti la gestione del lavoro e l'addetto comunicazioni, i cui
  strumenti arrivano coi punti 9 e 14 (§ 13): un'istanza senza i suoi strumenti
  spende e basta;
- il pacemaker fa nascere l'istanza quando l'ora è venuta, con `nonPrimaDi` uguale
  a quell'ora; dopo un fermo ne nasce una sola, e la prossima ora si conta da
  adesso. «Avvia adesso» ne fa nascere una subito;
- il rapporto (`rapporto`) chiude l'istanza e resta sul ricorrente, cifrato, con
  la fiducia e il segno riservato del biglietto che lo scrive. Un compito senza
  esito torna in coda; dopo tre tentativi il server lo ferma;
- la domanda di fine turno di un ricorrente è il suo slot (§ 5.4).

### 4.2 Due canali di aggiornamento

- **Veloce** (com'è oggi): una versione ogni sei ore, il commit più nuovo con le
  prove importanti e gli unit verdi (#2501; la suite completa la riporta verde
  un compito settimanale, e a suite verde la versione si segna «stabile»).
- **Stabile** (nuovo): una versione minor il lunedì alle 00:00. Esce solo se non
  c'è nessun feedback di sicurezza a priorità 3 aperto. La domenica l'audit
  apre i suoi rilievi al più a priorità 2 (tetto delle routine, #2713): la 3
  la decide l'owner leggendo il rilievo, e solo allora scatta il freno. Le
  routine hanno le ore che restano fra la sua decisione e il lunedì alle 00:00.
  Se ne resta uno aperto, quella settimana la minor non esce: nessuna domanda,
  lo dice la gestione del lavoro.

L'utente sceglie il canale nelle impostazioni. Il canale stabile è per chi
preferisce un'esperienza più ferma, con le verifiche fatte poco prima.

### 4.3 Gestione del lavoro

> Dal ridisegno del lavoro (SPEC-RIDISEGNO-LAVORO.md, #1680) questo compito diventa il
> **manutentore**: in più decide l'ordine dei feedback, forma i pacchetti e sceglie cosa
> accendere insieme, con tutte le schede in contesto e i rami in corso coi loro file
> (`routines/roles/manutentore.md`, `npm run manutentore -- contesto`). Il resto di questa
> sezione vale ancora dove quella spec non dice altro.

Tre compiti gestiscono il lavoro delle routine: la **gestione del lavoro**, che
decide (fino al 23/10 si chiamava monitoraggio), e il **riordino della coda**
(§ 6.6) e la **potatura dei rami** (§ 4.7), che lavorano per lei. Lo scopo è
uno: fondere più lavoro utile possibile per ogni credito speso, a cominciare
dal più urgente. Decisioni dell'owner del 13/10 e del 23/10.

La gestione del lavoro legge i registri: costi e giri delle routine, fusioni e
tempi, accensioni a vuoto, sessioni, suite, rilasci, esecuzioni in cloud, e
**tutte le domande passate** con le risposte. Dell'addetto comunicazioni vede
solo i numeri (§ 4.1): niente domande, sessioni, registri o taccuino suoi.

- **Il suo contesto è sempre non fidato:** legge testo scritto da chiunque.
  Quindi non scrive codice e non cambia feedback. Apre feedback e domande, e i
  suoi feedback che toccano L5 li approva l'owner (§ 1.5).
- **Lancia riordino e potatura per numeri.** Chiede al server di anticipare
  l'istanza di un ricorrente, al massimo con dei numeri di feedback, mai testo.
  Come per l'unione (§ 1.3), l'istanza nasce fidata e lavora col suo ambito.
- **Riordino e potatura le fanno rapporto:** a fine istanza scrivono nel suo
  taccuino cosa hanno fatto e cosa hanno trovato.
- **Le arrivano i problemi dei worker.** I worker sanno che esiste e le
  segnalano quello che non va: le segnalazioni libere (§ 5.4) vanno a lei, non
  all'owner, tranne quelle dell'addetto comunicazioni, che vanno all'owner
  (§ 4.1). Per ciascuna cerca la causa, apre il feedback della correzione,
  mette il feedback fermo in attesa di quello e lo riprende quando la causa è
  sparita. Quando la segnalazione dice già la causa, il feedback della
  correzione lo fa nascere per numero, come l'unione (§ 1.3): il testo resta
  di chi ha segnalato, con la sua fiducia. Quello che scrive lei nasce non
  fidato.
- **I guasti non passano da lei** (#1790): li smista in minuti il compito
  «Gestisci la domanda» (§ 3.5), che fa lo stesso lavoro (causa, feedback
  della correzione, attesa) e non li manda mai all'owner. A lei arriva, nel
  contesto, una riga per ogni domanda aperta o in smistamento che ferma un
  feedback del suo ordine. Un guasto non anticipa mai l'istanza di chi ci è
  caduto, che cadrebbe di nuovo e ne aprirebbe un altro, in una fila di
  accensioni senza fine. Mentre lei è ferma su un guasto suo, quali
  accensioni restano lo dice docs/SPEC-MANUTENTORE.md § 7.
- **All'owner** arrivano solo le domande di prodotto e le sue, quando dopo
  l'indagine la scelta spetta a lui: soldi, sicurezza, permessi, gusto.
- **Le sue leve:** ritmo e parallelismo (§ 4.5), quando lanciare riordino e
  potatura, indagini ed esperimenti (§ 4.6), la domanda di fine turno dei ruoli
  (§ 5.4), lo spegnimento in emergenza.
- **Non sono sue leve:** la priorità dei feedback, i criteri di verifica, i
  prompt dei ruoli, i blocchi di sicurezza. Può proporre di cambiarli con una
  domanda. Così non può migliorare i suoi indicatori verificando di meno o
  gonfiando le priorità.
- **Spegne in emergenza** routine o account, e riaccende solo quello che ha
  spento lei, mai quello che ha spento l'owner.
- **Taccuino**, persistente sul server: appunti da ricontrollare, ipotesi,
  modifiche in studio, i rapporti di riordino e potatura, i guasti e le
  segnalazioni che segue. Lo legge a ogni accensione.
- **Una sessione al giorno**, che riparte dal taccuino, non un contesto che vive
  per sempre. Un segnale le anticipa l'istanza (docs/SPEC-MANUTENTORE.md § 4):
  una sessione al giorno non basta a un feedback fermo. Ferma su un guasto
  suo, invece, la regola è in docs/SPEC-MANUTENTORE.md § 7. Le indagini lunghe le fanno
  sotto-agenti, e il suo contesto resta piccolo.
- **Segue un problema da vicino:**
  - resta accesa quanto serve; fra due accensioni la cache non resta calda
    (in cloud dura cinque minuti), quindi il battito è ogni 2 ore
    (docs/SPEC-MANUTENTORE.md § 4);
  - per attese più lunghe chiede al server una **sveglia**, che il pacemaker
    rispetta con un tetto suo, separato da quello del lavoro.
- **Chi controlla lei:** il server conta le sue sessioni chiuse bene, non le
  scritture nel taccuino, e quando da troppo non ne vede una apre una domanda
  per l'owner (regola, soglia e stato in docs/SPEC-MANUTENTORE.md § 7).

### 4.4 Cosa minimizzare

La gestione del lavoro non ha un numero da massimizzare: qualunque conteggio si
gonfia, spezzando un lavoro in tre, aprendo ogni ritrovamento a parte o alzando
le priorità. Ha indicatori da tenere bassi, e li usa come indizi, non come
regole.

- **Lavoro a vuoto:** spesa che non finisce in una fusione al primo colpo.
  - accensioni a vuoto e compiti morti;
  - giri di verifica oltre il primo;
  - riallineamenti con main;
  - lavori archiviati dopo averci speso.
- **Contesto inutile:** token letti che al compito non servivano. File interi
  al posto di un pezzo, uscite non filtrate, istruzioni che il ruolo non usa,
  rapporti di sotto-agenti incollati interi. Si giudica caso per caso, leggendo
  le sessioni.
- **Cache freddata:** contesto scritto in cache e non riletto prima che scada.
  Pause più lunghe della durata della cache dentro una sessione, sessioni che
  muoiono subito dopo una scrittura grossa, cambi di modello a metà sessione.

**Vincoli**, che non devono peggiorare: regressioni dopo una fusione, suite
rossa nuova, feedback riaperti.

**Andamento**, da leggere e non da inseguire: le **radici chiuse**. Una radice
è una segnalazione nata fuori dalle routine: dell'owner, di un utente, di una
sessione locale. Figli e derivati non contano come risultato, e il loro costo
si somma a quello della radice da cui vengono. Un'unione di tre radici ne
chiude tre. I feedback che le routine aprono da sole (audit, gestione del
lavoro) contano solo come spesa. Il costo per radice dipende anche da
cosa c'è in coda, quindi da solo non dice se il processo è migliorato: lo
dicono gli esperimenti (§ 4.6).

### 4.5 Ritmo e parallelismo

- La gestione del lavoro scrive una **curva**: quanti lavori insieme (N, § 12.2) in
  base alla quota usata e alle ore che mancano al rinnovo di ciascun account.
  Il server la applica a ogni battito del pacemaker (10 minuti). La
  gestione del lavoro non è sempre accesa, e a pieno ritmo la quota sale di circa
  1,4% l'ora (26/09: 662 $ in 21,5 ore).
- **Niente tetto.** Bruciare una settimana costa solo un po' di efficienza, in
  riallineamenti: il lavoro resta fatto. Il parallelismo giusto è quello che
  fonde di più, non quello che spende di più. Oltre un certo N i conflitti con
  main crescono, e la gestione del lavoro lo misura.
- **Inizio settimana più pieno:** spendere presto sfrutta un rinnovo
  anticipato, se arriva.
- **Fine quota senza compiti morti.** Vicino al limite la curva scende, per
  esempio 4 lavori fino al 95% e poi 1. Il server dà biglietti solo ai compiti
  il cui costo tipico, per fase e ruolo, sta nella quota rimasta. Abbassare N
  non ferma i lavori in corso (§ 12.2).
- Resta la **riserva dell'owner** su A (§ 8.2). Non è un tetto al
  parallelismo: è la quota per le sessioni locali.
- **Senza curva**, perché la gestione del lavoro non è mai partita o la
  curva è scaduta, vale il passo del § 8.2.

### 4.6 Indagini ed esperimenti

- **Indagini.** Quando un indicatore va male, la gestione del lavoro scende nel
  caso:
  un feedback con molti giri di verifica (per esempio 4 o più), una sessione
  con molto contesto inutile, una fila di compiti morti. Un sotto-agente legge
  i motivi (rilievi dei giri, registro della sessione), e l'ipotesi va nel
  taccuino.
- **Esperimenti.** Un'ipotesi si prova rifacendo un lavoro già fatto con una
  cosa cambiata: prompt del ruolo, modello, sforzo, contesto. Un esperimento è
  un compito con ambito `esperimento`:
  - parte da un commit fissato, lo stato di allora, col numero del feedback;
  - porta il testo alternativo scritto dalla gestione del lavoro, quindi non
    fidato;
  - è riservato (§ 5.1): il testo della gestione del lavoro porta con sé
    quello che lei ha letto. Quindi gira nell'ambiente dei riservati (§ 1.2),
    che non può spingere su GitHub, dove i rami sono pubblici: consegna
    l'esito al server, come dati (il diff e il rapporto);
  - non fonde, non apre feedback né domande;
  - non vede il `main` di oggi: in una copia del repo il ref `main` è quello
    attuale, e un esperimento che lo legge falsa il confronto (lab di Haiku,
    12/10);
  - l'esito lo confronta con l'originale un giudice cieco, un compito con
    ambito `giudizio`: riceve i due esiti dal server senza sapere quale sia
    l'esperimento, ed è riservato anch'esso;
  - non ha la segnalazione libera né la domanda di fine turno (§ 5.4): quello
    che segnalerebbe o risponderebbe lo scrive nell'esito, che legge la
    gestione del lavoro.

  Ha meno permessi di un primo lavoro, per questo lo decide la gestione del
  lavoro da sola, dentro il budget (§ 4.8). L'urgenza dell'esperimento e del
  suo giudice è fissa (§ 6.3): la gestione del lavoro non la sceglie.
- **Proposte.** Se un esperimento conferma l'ipotesi, la gestione del lavoro
  apre una domanda con la modifica (a un prompt, ai criteri, a una regola) e le prove.
  La approva l'owner, perché tocca tutti i lavori futuri. Gli sprechi che si
  correggono nel codice diventano feedback.

### 4.7 Potatura dei rami

- **La cancellazione è meccanica.** La fa il server il lunedì alle 05:40, dopo
  l'agente, per regola: un ramo fuso in `main` (nessun commit fuori da `main`),
  fermo da più di 24 ore, che nessun feedback aperto nomina e che è un
  tentativo `worker/*` di un feedback chiuso nato prima della chiusura, oppure
  un `claude/*` di una sessione locale. Toglie anche i tentativi superati: non
  fusi, di un feedback chiuso, nati prima che il suo lavoro arrivasse su `main`
  più di 24 ore fa (nessuno li fonderà più; dispatch dalla cloud non può
  cancellarli, #2518). Prima di cancellarlo ne salva nome e
  sha, così si può ricreare. Per non bloccare la credenziale del cancello
  ne toglie al più 400 a giro (100 al primo), distanziati, e al primo rifiuto
  di GitHub per troppe richieste si ferma: il resto lo conta come rimandato al
  lunedì dopo. L'agente non allunga l'elenco.
- **L'agente controlla che la cancellazione funzioni.** Il server gli passa
  l'esito del suo ultimo giro (quando, tolti, rimandati, guasti): i candidati
  già cancellabili prima di quel giro che restano non superano rimandati più
  guasti, e un giro vecchio di oltre otto giorni vuol dire che non è partito.
  Altrimenti è un feedback.
- **L'agente capisce perché i rami sono lì.** Prima della cancellazione legge
  i candidati e gli altri rami fermi (non fusi, o di feedback chiusi senza
  fusione) e li raggruppa per causa, non uno per uno: il 07/10 erano 617. Per
  ogni causa:
  - un problema del processo (per esempio nessuno cancella il ramo dopo la
    fusione) → un feedback;
  - lavoro non fuso che forse serve → una domanda, con azioni `riprendi` o
    `cancella_rami`.
- Il rapporto va alla gestione del lavoro (§ 4.3).

### 4.8 Budget e rapporto settimanale

- **Budget:** 200 € a settimana per tutta la manutenzione del processo:
  sessioni della gestione del lavoro, indagini, esperimenti, e le pulizie della coda e
  dei rami (riordino e potatura, anche quelle del lunedì). È circa
  il 10% della settimana di un account (§ 8.1). La gestione del lavoro lo divide
  come crede; sforare di poco va bene. Si conta come nei rapporti delle routine.
- **Oltre il budget** chiede con una domanda, azione `esperimento`.
- **Rapporto settimanale:** una domanda, anche senza opzioni se non c'è niente
  da decidere. Contiene:
  - cosa ha fatto: curve, indagini, esperimenti, feedback e domande aperti;
  - l'andamento degli indicatori (§ 4.4) rispetto alle settimane prima;
  - una **stima del risparmio** e quanto è costato lui, per decidere se il
    ruolo serve ancora e con che budget. È una stima con l'incertezza
    dichiarata: dagli esperimenti quando ci sono, altrimenti dal prima e dopo
    di ogni modifica.
- **In mezzo alla settimana** le domande arrivano quando servono, come tutte le
  altre.

## 5. Ambiti: i permessi stanno sul server

### 5.1 Regole

Gli agenti in cloud non hanno credenziali del database. Il biglietto porta un
**ambito**: un elenco chiuso di operazioni che il server accetta.

- **Permessi minimi:** l'ambito contiene solo le operazioni del compito.
- **La triade.** Un ambito non mette mai insieme tutte e tre queste cose:
  - leggere testo non fidato;
  - vedere segreti o dati privati;
  - agire verso l'esterno.
- **La triade segue il testo.** Il testo libero porta con sé quello che ha
  visto chi lo scrive, quindi la triade non si guarda solo sulle operazioni di
  un ambito:
  - un biglietto che riceve dati privati diventa **riservato**. Sono dati
    privati la casella e quello che ne è figlio (§ 4.1), le sessioni e i
    registri, i testi di feedback e domande che non sono del suo lavoro;
  - come lo sporco (§ 1.2), il segno non si toglie e passa a quello che il
    biglietto scrive; numeri, ruoli e dati strutturati non lo portano (§ 1.3);
  - un compito che nasce da testo riservato, o lo riceve, è riservato e per la
    triade vede dati privati. Quindi non agisce verso l'esterno: gira
    nell'ambiente dei riservati (§ 1.2), che esce solo verso il server e non
    può spingere su GitHub, dove i rami sono pubblici, e non fa partire azioni
    che escono (§ 3.6);
  - il segno si prende alla consegna, l'ambiente si sceglie quando la sessione
    parte e non cambia dopo. Quindi **il server consegna testo riservato solo
    a un biglietto che gira già nell'ambiente dei riservati**, e a ogni altro
    lo rifiuta, come rifiuta le ricerche alla posta dopo la casella. Chi lo
    legge per mestiere parte lì: oggi l'addetto comunicazioni, la gestione del
    lavoro, l'audit, la revisione delle domande, «Gestisci la risposta», il
    riordino della coda, la potatura dei rami, la suite completa che torna
    verde, gli esperimenti e il loro giudice (§ 4.6);
    lo smistamento e la risposta (§ 3.5) di una domanda riservata, e il loro
    biglietto prende il segno alla consegna (#2001), come chi riceve il
    registro delle decisioni (§ 3.6), che è testo di altre domande, o il
    testo di una domanda viva riservata sullo stesso lavoro (§ 3.5, #1928.2)
    o di un feedback d'origine riservato (§ 3.5, #1928.5). La domanda del
    terzo guasto (§ 3.8) la compone il server: nasce riservata se lo è il
    feedback su cui nasce o il biglietto che ha scritto il guasto;
    l'unione e i compiti figli (§ 12.2) quando uno dei testi che riceveranno è
    riservato, cosa che il server sa già quando li crea. Le eccezioni sono
    due, tutte e due limiti accettati dall'owner: il lavoro su un feedback,
    qui sotto, e la domanda di fine turno della gestione del lavoro (§ 5.4).
    Un'eccezione nuova non si aggiunge senza una sua decisione.
- **Limite accettato dall'owner (21/10):** un feedback aperto o cambiato da
  un biglietto riservato (l'addetto comunicazioni dalle mail degli utenti, la
  gestione del lavoro, l'audit, «Gestisci la risposta») è testo riservato, ma
  il lavoro su un feedback spinge il suo ramo sul repo pubblico. Quel lavoro
  è un'eccezione alla regola sopra e va come gli altri: per portare fuori dati
  privati da qui vanno ingannati due agenti di fila, chi apre il feedback e
  chi lo lavora. L'owner ha scartato sia la lettura in Ricevuti di quei
  feedback sia i rami su un repo privato: non è un difetto da segnalare.
- **Decisione dell'owner (01/11, #2011):** la chiave `owner-non-fidato` è
  l'owner da una sede cloud che legge testo di chiunque. Ha i poteri del
  manutentore e in più legge le domande per l'owner (tranne quelle
  dell'addetto comunicazioni), risponde, archivia e riapre, col contratto di
  Gestione (`chiaveDomande`). Quello che scrive nasce non fidato; la risposta
  porta il segno della chiave in Gestione, l'owner la può riaprire, e il recap
  del mattino elenca quelle del giorno prima. Fusioni, L5, chiavi,
  interruttori, «segna fidato», abbassare o archiviare una priorità 3 e i
  bilanci restano alla finestra.
- **Nessun ambito** può approvare blocchi di sicurezza, cambiare la fiducia,
  creare ambiti o toccare le chiavi.
- **I segreti** stanno solo nell'ambiente cloud del compito che li usa. Gli
  ambienti li crea l'owner.
- **La casella di posta** la legge e la scrive solo il server: le credenziali
  non arrivano mai a un agente. Chi legge la posta legge testo non fidato, e
  con la password potrebbe anche spedire. L'agente riceve i messaggi come dati
  e propone bozze; il server manda quelle approvate (azione `invia_mail`,
  § 3.3).
- **Due ambiti in fila.** Un compito che deve sia uscire sia leggere dati
  privati li fa in due tempi, con due ambiti: oggi solo l'addetto
  comunicazioni (§ 4.1). Gira dall'inizio nell'ambiente dei riservati
  (§ 1.2), dove l'unica uscita è il server: le ricerche sul web le fa il
  server per lui, come la posta, quindi le vede e le può fermare. Quando
  l'agente chiede la casella, il server passa il biglietto da `opportunita` a
  `posta` prima di consegnarla, e da lì rifiuta ogni ricerca.
  Non si torna indietro.

### 5.2 Gli ambiti iniziali

| Ambito | Può | Non può |
|---|---|---|
| `lavoro` | lavorare il suo feedback, spingere il suo ramo, chiedere la fusione, aprire feedback e domande | tutto il resto |
| `coda` | leggere i feedback **in coda** (non quelli in Ricevuti né quelli fermi per attacco), cambiare priorità, chiedere un biglietto di unione (§ 1.3), archiviare, scrivere nel taccuino della gestione del lavoro | scrivere testi di feedback, cancellare, toccare Ricevuti |
| `unisci` | leggere i genitori indicati, scrivere il figlio, chiudere i genitori col rimando | leggere altro |
| `domande` | leggere le domande per l'owner, tranne quelle dell'addetto comunicazioni, e il registro; leggere i lavori fusi dall'ultima revisione e i loro feedback; raggruppare, cambiare priorità, rispondere coi principi; chiudere le domande che un lavoro fuso attua, col suo numero | rispondere senza un principio; chiudere una domanda senza il lavoro fuso che la attua; cambiare i principi |
| `opportunita` | cercare sul web attraverso il server; leggere la parte del suo taccuino scritta prima della casella e scriverci; aprire domande con bozze di mail, solo per l'owner; chiedere la casella, che passa il biglietto all'ambito `posta` (§ 5.1) | ricevere la casella e quello che ne è figlio (la parte del taccuino scritta dopo, il rapporto dell'istanza prima); mandare mail |
| `posta` | ricevere dal server i messaggi della casella di Filo, con la parte del taccuino scritta dopo la casella e il rapporto dell'istanza prima; tenere il suo taccuino; aprire domande con bozze di mail, solo per l'owner; aprire feedback dalle mail degli utenti | uscire in rete, nemmeno attraverso il server; tornare all'ambito `opportunita`; mandare mail; vedere le credenziali della casella |
| `gestione_lavoro` | leggere registri, sessioni, domande passate, feedback e rami (schede e testi dei feedback da `routineFeedback`, #1785); scrivere le schede dei feedback; il suo taccuino; ricevere le segnalazioni, tranne quelle dell'addetto comunicazioni (§ 4.3), e le righe delle domande che fermano un feedback del suo ordine; far nascere per numero un feedback da una segnalazione; scrivere la curva del parallelismo (§ 4.5); anticipare riordino e potatura; lanciare esperimenti nel budget; cambiare la domanda di fine turno; spegnere, e riaccendere quello che ha spento lei; chiedere una sveglia; aprire domande e feedback | scrivere codice; cambiare feedback, priorità, criteri di verifica, prompt dei ruoli; smistare o rispondere alle domande (lo fa il compito della § 3.5); leggere dell'addetto comunicazioni altro che i numeri (domande, segnalazioni, sessioni, registri, taccuino, rapporti); riaccendere quello che ha spento l'owner |
| `rami` | leggere rami, storia di git e feedback; aprire feedback e domande; scrivere nel taccuino della gestione del lavoro | cancellare rami: lo fa la regola del server (§ 4.7) |
| `audit` | leggere il codice di Filo e del server, i metadati dei feedback aperti e i testi che servono; provare il codice nel contenitore; aprire feedback e domande | spingere rami, chiedere fusioni, cambiare feedback |
| `giro_lettura` | il giro di lettura (SPEC-FILA § 3, #3042): leggere i testi dei feedback da giudicare, scrivere le loro schede, consegnare al server l'esito a scelte fisse e le domande dei fermi | cambiare priorità o archiviare (applica l'esito il manutentore, che legge solo numeri e valori da elenco), aprire feedback, spingere rami |
| `esperimento` | lavorare dal commit indicato nell'ambiente dei riservati (§ 1.2); consegnare l'esito al server, come dati | fondere, aprire feedback o domande, spingere su GitHub, uscire in rete, leggere il `main` di oggi |
| `giudizio` | ricevere dal server l'esito di un esperimento e quello dell'originale, senza sapere quale sia quale; consegnare il verdetto | tutto il resto, uscire in rete compreso |
| `server` | come `lavoro`, più spingere un ramo su filo-security (§ 7) | — solo per biglietti puliti |

L'elenco chiuso delle operazioni e questa tabella vivono come dati in
`src/shared/ambiti.js` (#1153), che il server incorpora al deploy; una sentinella
la confronta con questa tabella. Ogni operazione dice quale gamba della triade
tocca, e una sentinella la controlla su ogni ambito. Un'operazione dell'ambito
che il server non fa ancora (per esempio il taccuino o la curva) è rifiutata col
suo nome, come una fuori ambito; `opportunita`, `posta`, `esperimento` e
`giudizio` non si possono ancora dare a un compito. Le operazioni passano dal
canale (`routine-channel.mjs operazione`, `segnala`, `rapporto`).

L'ambiente dei riservati lo dichiara la chiave della sua routine
(`routine-keys.mjs ambiente <nome> riservati`): i suoi biglietti ricevono solo
compiti, e soltanto loro il testo riservato. Finché nessuna chiave lo dichiara,
i compiti che lo leggono aspettano, e la Gestione lo dice. Il pacemaker conta il
lavoro di ogni account con rete e ambiente delle sue chiavi: un'istanza pronta
accende la routine dei riservati anche a coda vuota, e un feedback non la
accende mai.

L'ambiente a rete aperta (§ 1.2, #2013) lo dichiara allo stesso modo la chiave
(`routine-keys.mjs ambiente <nome> rete_aperta`), e il segno vince su `rete` e
`lavori`: biglietti sempre sporchi, mai una chiave server. Riceve un compito
solo se lo sporco non gli toglie niente: generico (scritto a mano o istanza di
un ricorrente; unione, risposta e smistamento devono poter restare puliti),
già non fidato, non riservato, con un ambito che non vede dati privati (la
rete aperta porta già testo non fidato e un'uscita). Un compito scritto dal
manutentore con la sua chiave o dall'ambiente dei riservati nasce riservato,
perché il testo porta quello che ha letto: resta ai riservati, come i suoi
esperimenti. La accende una voce sua del pacemaker: `routineIdReteAperta` e il
segreto `CC_ROUTINE_FIRE_TOKEN_RETE_APERTA`, che per scelta dell'owner (D-257,
sedi del 03/11/2026) il server non dichiara: finché resta così la voce sta su
`rete_no_token` e la routine parte solo a mano. Spenta da `reteApertaOff`, col suo
tetto `reteApertaTetto` (assente = 1) dentro quello comune delle sessioni, con
la pausa e i freni degli account della sua chiave. Decide dopo le voci server
e prima di A/B, che quando lei può accendere non contano i suoi compiti.
Gestione → Automazioni non la mostra più: il suo posto l'ha preso la voce
riservati (#2069).

La voce riservati (#2069, SPEC-SEDI § 2-3): una routine per account
nell'ambiente «filo ricerca», `routineIdRiservati` e `routineIdRiservatiB` coi
segreti `CC_ROUTINE_FIRE_TOKEN_RISERVATI` e `_B`. Con un id (voce non spenta da
`riservatiOff`, account non escluso) i compiti senza feedback sono suoi: A/B non
li contano e i biglietti delle chiavi normali non li danno; li accende lei,
alternando gli account, con pausa, spenti e crediti come le voci server e il
tetto `riservatiTetto` (assente = 20), anche per le sessioni partite
a mano. La voce del manutentore accende la sua routine invece della normale, e
la sessione prende l'ambiente dei riservati dal legame, qualunque chiave abbia
nel prompt. Senza id, o spenta, tutto va come sopra. Gestione → Automazioni la
mostra (ultima decisione sui compiti, accensioni di oggi, pause di A e B), la
spegne e ne scrive il tetto.

### 5.3 Ambiti nuovi

Un agente che ne ha bisogno apre una domanda con la proposta: le operazioni,
cosa non può, il controllo della triade. L'azione `ambito` la approva, e da lì
vale per tutti i compiti di quel tipo.

### 5.4 Segnalazioni e domanda di fine turno

- **Domanda di fine turno:** si può impostare per **ogni ruolo**, compiti
  compresi, o per tutti insieme, come oggi per le routine. Serve a indagare
  una cosa precisa. Quella scritta dalla gestione del lavoro arriva a tutti i
  ruoli, come quella scritta dall'owner (D-141).
- **La domanda della gestione del lavoro arriva dopo l'ultima scrittura.** È
  testo non fidato e sporca chi la riceve (§ 1.2). Quindi il server la
  consegna solo al rilascio, dopo la consegna dell'esito e il salvataggio del
  ramo; da lì il rilascio non salva più niente e la risposta va al server. Il
  ramo resta scritto da un biglietto pulito e il lavoro resta fidato (§ 1.5).
  Una spinta sul ramo arrivata dopo la consegna della domanda è del biglietto
  sporco: il lavoro diventa non fidato. Dal #2769 (D-343) la domanda di un
  manutentore ancora fidato non sporca chi la riceve, nemmeno quando porta il
  segno riservato: lui prende il solo segno, e la sessione resta aperta.
- **Limite accettato dall'owner (23/10), accanto a quello dei feedback
  (§ 5.1):** la domanda della gestione del lavoro è testo riservato, e chi la
  riceve fuori dall'ambiente dei riservati può ancora scrivere un file che il
  salvataggio automatico spinge sul repo pubblico. Per portare fuori dati privati da qui
  vanno ingannati due agenti di fila, la gestione del lavoro e chi riceve la
  domanda. La posta non c'è, perché dell'addetto comunicazioni la gestione del
  lavoro vede solo i numeri (§ 4.1): da una mail servono tre agenti
  ingannati, l'addetto che ne apre un feedback, la gestione del lavoro che lo
  legge e chi riceve la domanda.
- **Segnalazione libera:** ogni biglietto ha un comando `segnala "testo"` anche
  senza domanda. Serve per un errore avuto, un problema trovato, un permesso
  che mancava. Il server la consegna alla **gestione del lavoro** (§ 4.3), non
  all'owner, con la fiducia del biglietto; quelle dell'addetto comunicazioni
  vanno all'owner (§ 4.1). Lei ne cerca la causa e, se serve,
  apre il feedback della correzione o lo fa nascere dalla segnalazione per
  numero. Una richiesta di permessi la trasforma in una proposta d'ambito
  (§ 5.3), che decide l'owner.
- **Un rosso su main già seguito diventa una nota (#2226).** Se il testo nomina
  file di test (`tests/**/*.test.mjs`, `tests/**/*.spec.mjs`,
  `functions/test/**/*.test.js`) e ognuno è seguito da un feedback aperto su
  un rosso di main, la segnalazione diventa una nota sul più vecchio di quelli.
  Segue un file: un allarme della costruzione per le sue chiavi (senza chiavi
  di file, per un nome fra le parentesi del titolo o per il percorso intero);
  una segnalazione per i file che ha registrato alla nascita (tutti quelli
  nominati se la prima riga dice rosso su main, se no quelli scritti sulla
  riga che lo dice); un altro feedback se scrive il percorso sulla riga che lo
  dice rosso su main. La nota porta il testo intero e chi l'ha vista, e la
  risposta porta `nota: true` col suo numero. Mai quando la nota alzerebbe la
  fiducia di quel feedback, vi porterebbe testo riservato o ne taglierebbe la
  storia: allora si apre come sempre.
- **Gli esperimenti** non hanno né l'una né l'altra: scrivono tutto nell'esito
  (§ 4.6).

Dal #1153 la segnalazione libera è `segnala`, che ogni biglietto delle routine
può fare: un feedback con `tipo: 'segnalazione'`, priorità 0 e la fiducia del
biglietto, finché il punto 9 non la manda alla gestione del lavoro. Conta nel
tetto delle consegne del biglietto, come un feedback aperto. La domanda di
fine turno ha gli slot `tutti`, `orchestrator`, `worker`, uno per ruolo
(`compito` compreso) e `compito:<ricorrente>`; vale il più preciso.

Dal #1961.2 la gestione del lavoro è il manutentore, e la regola del segno vale
anche per lui: nell'ambiente dei riservati (e con la sua chiave o con quella
owner-non-fidato) quello che scrive porta il segno. Una sua nota resta intera
nella conversazione e il lavoro che la riceve diventa riservato, ma lo
riprende una routine normale, che riceve la nota intera: la routine dei
riservati non lavora feedback, e un feedback cambiato da un biglietto
riservato rientra nel limite accettato dall'owner (§ 5.1). Feedback,
domande, compiti e il perché di una sveglia nascono riservati; le novità riscritte, che
arrivano a tutti gli utenti, da lì si rifiutano. La sua domanda di fine turno
la stampa il rilascio, a ramo spedito, e chi la riceve prende lì il segno
riservato; lo sporco solo se lui non è più fidato (D-343, #2769: un dato
privato nella domanda lo possono leggere i lavori dopo nello stesso
contenitore, rischio accettato dall'owner). Cosa salva ogni sua operazione lo dice un elenco chiuso
sul server: un'operazione che non c'è si rifiuta. Il segno che mette lui (sui
lavori che tocca, sui feedback che apre e sui loro figli) non gli toglie la
lettura di quei lavori; un segno d'altra origine, come quello della posta,
resta fuori dalla sua lettura come prima.

## 6. Feedback e compiti

Due oggetti, decisi dall'owner il 12/10:

- **Feedback**: una cosa da fare, segnalata da un utente, da un agente o
  dall'owner. Ha una **priorità** da 0 a 3 e, se è un cambio di codice, il suo
  ciclo: ramo, verifica, controllo cieco, fusione. Non porta un modello.
- **Compito**: una chiamata di un agente. Ha **urgenza**, **modello**,
  **sforzo**, **ambito**, fiducia e, se c'è, il feedback a cui è legato con la
  sua **fase**, o il compito padre se è un figlio (§ 12.2). Il biglietto è un
  tentativo di eseguire un compito: un compito ne può avere più di uno, per
  esempio dopo un arenamento.

### 6.1 Da dove nascono i compiti

**Dalle fasi di un feedback.** Quale compito serve a un feedback lo dice una
funzione sola e pura, dallo stato del feedback: è la scelta del ruolo che il
server fa già oggi. Le fasi sono primo lavoro, verifica, correzione e controllo
cieco. Un feedback che la coda non darebbe a nessuno (attesa di un
altro feedback o del server, domanda che lo blocca, fermo per un guasto o una
domanda di processo col manutentore acceso, unione aperta che lo aspetta) non
ha compito: la funzione chiede alla coda la stessa regola, non ne tiene una
copia (#1196.2). La stessa regola la usano la lista ordinata dall'owner, il
motivo del biglietto chiesto per numero e la riga che dice perché un compito si
è chiuso, che nomina un fermo solo dove la coda lo conta (#1196.3). Gira in due
momenti:

- a ogni modifica del feedback, con un trigger: copre anche le modifiche che
  l'owner fa da Gestione senza passare dal server, e la messa e la tolta del
  fermo;
- ogni 20 minuti nel pacemaker, come rete, con la cadenza del recupero degli
  arenati (#2467: legge tutti i compiti aperti, uno per feedback in coda); se
  resta a metà riparte al giro dopo. Un feedback che ha bisogno di un compito e
  non ce l'ha lo riceve. Un compito aperto il cui feedback è andato avanti si
  chiude come «superato». Segue anche l'interruttore del manutentore e le
  unioni, che non scrivono sui feedback.

Lo stato vero resta sul feedback: il compito lo registra, non decide niente.
Invariante, con sentinella: al massimo un compito di fase aperto per feedback.
I compiti figli, qui sotto, non contano.

**Senza feedback:** le istanze dei ricorrenti (§ 4.1), «Gestisci la risposta»
(§ 3.5), l'unione (§ 1.3), gli esperimenti della gestione del lavoro (§ 4.6),
che rifanno un lavoro già fatto ma non sono una fase del suo feedback, e i
compiti creati a mano dall'owner o da una sessione locale.

**Da un altro compito:** i figli (§ 12.2). Un figlio è legato al compito padre,
non al feedback, e al feedback arriva attraverso il padre. Così un padre di fase
con i suoi figli aperti resta, per l'invariante, un compito solo. I figli
seguono il padre: quando il trigger o il pacemaker ne ricalcola l'urgenza
o lo chiude come «superato», lo stesso vale per i figli ancora aperti.

**Non sono compiti**, perché non chiamano un agente: la fusione (la fa il
server), l'invio di una mail approvata (lo fa il server, § 5.1), il blocco di
sicurezza (diventa una domanda), la segnalazione (va alla gestione del lavoro, § 5.4).

### 6.2 Le fasi di un cambio di codice

- **Primo lavoro.**
- **Verifica.**
- **Correzione:** dopo una risposta dell'owner, o dopo un conflitto con main
  (riallineamento). Da valutare: riprendere una correzione interrotta da dove
  era arrivata, invece di ricominciarla.
- **Controllo cieco.**

### 6.3 Urgenza

Il server dà il biglietto al compito pronto con l'urgenza più alta; a pari
urgenza, al più vecchio.

**Compiti di un feedback.** Ogni casella va dalla priorità del feedback e dalla
fase:

| Fase | p0 | p1 | p2 | p3 |
|---|---|---|---|---|
| Primo lavoro | 0–3 | 5–8 | 20–23 | 50–53 |
| Verifica | 10–13 | 25–28 | 35–38 | 55–58 |
| Correzione | 10–13 | 25–28 | 35–38 | 55–58 |
| Controllo cieco | 15–18 | 30–33 | 40–43 | 60–63 |

Dentro la casella il gradino lo dà la provenienza, al posto degli spareggi di
oggi: +3 fidato, +2 fidato e figlio di un altro feedback, +1 non fidato, +0 non
fidato e figlio. I nipoti contano come figli.

**Compiti senza feedback:**

| Compito | Urgenza |
|---|---|
| Gestisci la domanda (smistamento) | 66 |
| Gestisci la risposta | 65 |
| Gestione del lavoro, audit di sicurezza, riordino della coda, suite completa: riporta verde | 45 |
| Esperimento della gestione del lavoro, e il giudice cieco che ne confronta l'esito (§ 4.6) | 44 |
| Revisione delle domande, addetto comunicazioni | 30 |
| Unione di feedback | 20 |
| Potatura dei rami | 5 |

Cosa garantisce la scala:

- **La priorità 3 passa sopra tutto**, in qualunque fase, compresi i cicli già
  avviati degli altri feedback e i ricorrenti. Un agente già partito finisce il
  suo compito: il 3 prende il primo posto libero. Per ora il 3 vale anche per
  il lavoro sul processo (routine, gestione dei feedback, strumenti): finché non
  ci sono utenti conta più della sicurezza.
- **Smistamento e risposta passano sopra anche il 3** (#2702): stanno fra
  l'owner e il lavoro che una domanda ferma, costano pochi minuti, e a
  sessioni piene di 3 non partivano mai (D-337 ferma dieci ore). Vale la
  tabella, anche per un compito nato con l'urgenza di prima: biglietto ed
  elenco dei compiti in Gestione la chiedono allo stesso posto
  (`urgenzaDelCompito`, #2702.1).
- **Il posto per lo smistamento e la risposta.** Il freno `maxSessions` non si
  supera: il posto lo lascia una sessione. Con la voce riservati che ha tutti i
  compiti, una sessione A/B o server che chiede il biglietto a posti pieni se
  ne va quando c'è un compito sopra le fasi senza un'accensione dei riservati
  in arrivo e la voce riservati si può accendere (`vociPronte.riservati`); al
  giro dopo la voce riservati decide per quei soli compiti prima della server
  e di A/B, e passa il parallelismo N come una 3. Senza la voce riservati i
  compiti li prendono A/B, e la sessione che passa al biglietto dopo prende
  lo smistamento per urgenza.
- **Un compito sopra il 2** (un giro di lettura nasce a 45, #3272) prende il
  primo posto libero sotto N prima dei lavori a 2, della sequenza e della voce
  server: la voce riservati decide per lui subito dopo il giro urgente, senza
  i posti che la voce server promette alla sequenza, e ne accende quanti N e il
  freno lasciano. La sua sessione non cede il posto ai lavori a 2, e una
  sessione su un lavoro a 2 che passa al biglietto dopo lascia il suo posto
  sotto N quando N non ne ha altri. Non passa N: davanti ha solo le 3.
- **Sotto il 3, un feedback iniziato** passa davanti a uno nuovo con un gradino
  di priorità in più, non con due.
- **Fiducia e figli** non scavalcano mai una casella: fra una casella e l'altra
  c'è sempre almeno un numero libero.

La tabella delle fasi vive sul server come dati e si regola lì; l'urgenza dei
ricorrenti si cambia su ciascuno. Quando cambia la priorità di un feedback, il
trigger ricalcola l'urgenza del suo compito aperto.

### 6.4 Modello e sforzo

- Il compito porta modello (gli alias `opus`, `sonnet`, `haiku`, `fable`, che
  seguono da soli l'ultima versione) e sforzo. Il server li manda col biglietto,
  e il gancio dell'orchestratore li impone al lancio, qualunque cosa abbia
  scritto l'orchestratore.
- **Fasi di un feedback:** modello e sforzo per fase, scelti dall'owner in
  Routine → Automazioni. Oggi: primo lavoro Opus `xhigh`, le altre Opus `high`.
- **Compiti senza feedback:** dal ricorrente (§ 4.1) o da chi crea il compito.
  «Gestisci la risposta» resta Opus (§ 3.5), sforzo `high`.
- **Compiti figli** (§ 12.2): modello e sforzo del padre.
- Ogni agente può lanciare sotto-agenti, fino a tre livelli sotto la sessione
  principale, e sceglierne il modello.

Il server manda modello e sforzo col biglietto (#1192), presi dal compito
(#1196), che per le fasi li prende da `config/routines.roleModels` (la scelta
per fase, scrivibile in Automazioni con #1193). Il gancio che li impone è
#1189. `model` ed `effort` sul feedback non li legge più nessuno.

### 6.5 Numerazione e dove si vedono

- I feedback tengono la loro numerazione (#N, #N.k). I compiti ne hanno una
  loro; quelli di un feedback si mostrano come «#N · fase».
- I feedback restano in Gestione → Feedback. I compiti hanno una scheda loro,
  Routine → Compiti: aperti, in corso e storico, con modello, costo ed esito di
  ogni chiamata. L'owner la guarda di rado.

### 6.6 La coda dei feedback

- Unire vuol dire creare un feedback nuovo con `genitori`, per delega (§ 1.3).
- Il riordino del lunedì lavora tutta la coda insieme:
  - unisce i doppioni;
  - archivia gli stantii e i già fatti;
  - rivede le priorità con la scala 3/2/1/0.

  Quelli che aspettano una scelta li segnala alla revisione delle domande. Il
  rapporto va alla gestione del lavoro, che può anche lanciare il riordino
  fuori cadenza (§ 4.3).
- I feedback a bassa priorità che si accumulano sono normali: aspettano i
  crediti (§ 8).
- I lavori `localOnly` di oggi diventano **lavori server**: lavori che hanno
  bisogno di altro oltre al repo pubblico.

## 7. Lavori server dalla cloud

- **Oggi:** l'orchestratore clona solo Filo, e i lavori sul server si fanno in
  locale.
- **Domani:** il biglietto `server` porta con sé un **token GitHub di breve
  durata**. Lo crea il server, da un'applicazione GitHub dedicata («filo-lavori»,
  non il cancello di fusione) installata solo su filo-security, con un solo
  permesso: scrivere i contenuti, su quel repo soltanto.

  Un token di applicazione GitHub dura al massimo un'ora: è un limite di
  GitHub, non una scelta. Per il worker vale **finché il lavoro serve**:
  - ogni git che parla con GitHub passa da un comando fisso del canale
    (`routine-channel.mjs git-server`, #1233), che chiede il token al server:
    il sì o il no si decide lì. In locale il token va solo a quella chiamata,
    nell'URL riscritto; in cloud non si usa, e autentica il proxy della
    sessione, che serve solo i repository agganciati alla routine (#1761). Le
    due strade stanno nella sezione 14 di docs/ROUTINE-AUTH-SPEC.md;
  - il worker non se ne accorge;
  - alla chiusura del biglietto il server revoca il token in corso.

  Rispetto a un token da 24 ore, così un biglietto che si sporca perde l'accesso
  entro l'ora, e uno chiuso subito.

  Il server lo dà solo a un biglietto pulito su un feedback fidato, e non lo
  rinnova a un biglietto che si è sporcato. In locale il worker clona
  filo-security con quel token e spinge il suo ramo; in cloud, dove la rete
  la apre il proxy, quel limite lo tiene git-server chiedendo il sì a ogni
  chiamata.
- **Una routine a parte (#1253).** Dalla cloud il clone passa solo se la routine
  ha filo-security fra i suoi repo: il proxy della sessione vede solo quelli.
  Quindi i lavori server li fa una routine dedicata, con Filo e filo-security
  collegati e la rete limitata:
  - la sua parola d'ordine ha `lavori: server` (`routine-keys.mjs lavori`) e
    riceve i lavori server fidati e, dal #2500, il primo lavoro di ogni
    feedback fidato anche non segnato: se tocca il server, la stessa sessione
    fa app e server; il segno arriva con la prima spinta registrata. Le altre
    chiavi lo ricevono solo se nessuna voce server si può accendere, o se
    dalla chiave server nascerebbe sporco. Le altre chiavi non
    ricevono mai lavoro server, salvo il controllo di sicurezza, che legge il
    diff dal server senza clonare. Lo prende una parola d'ordine normale a
    rete limitata, e il pacemaker lo conta sull'account che ne ha almeno una
    viva, anche accanto a una a rete aperta di un'altra sua routine (#2068);
  - ce n'è una per account (#1426), e il pacemaker le accende con voci sue,
    fuori dall'alternanza della routine normale: A con `routineIdServer` e il
    segreto `CC_ROUTINE_FIRE_TOKEN_SERVER`, B con `routineIdServerB` e
    `CC_ROUTINE_FIRE_TOKEN_SERVER_B`. Una voce senza id o senza segreto non
    esiste, e accende solo con la sua parola d'ordine server (`lavori: server`,
    rete limitata) sul suo account; una parola d'ordine server senza account
    vale per A. Una parola d'ordine server a rete aperta viva sul suo account
    la ferma, e il log del pacemaker la nomina a ogni giro (#1251);
  - accende solo se c'è un lavoro server che nascerebbe pulito. Decide prima
    di A/B, che altrimenti riempirebbero ogni posto, e prende i posti che
    spettano ai lavori server nell'ordine di priorità della coda: a pari
    priorità il server, e un lavoro normale più urgente non lo ferma se A/B non
    possono accendere;
  - fra le due voci sceglie con le regole di A/B, senza tetto giornaliero
    (#996): pausa a chi fallisce o nasce morta, riserva dei crediti, account
    prioritario, alternanza. La pausa di ogni voce, col motivo, si legge in
    Gestione → Automazioni. Una voce si ferma con l'account
    escluso o con la sua esclusione (`accountServerOff`, `accountServerBOff`);
    il tetto delle sessioni è comune.
- **Su `main` di filo-security** scrive solo il cancello di fusione (regola come
  per Filo):
  - una suite su GitHub Actions prova i rami;
  - il server fonde se il feedback è fidato e la suite è verde;
  - un'automazione su `main` fa il deploy con l'identità federata di GitHub verso
    Google Cloud, senza nessuna chiave salvata.

  Nessun agente tiene mai credenziali di deploy.
- **Passi dell'owner, una volta:**
  - creare l'applicazione «filo-lavori»;
  - installare il cancello anche su filo-security, con token ristretti al repo;
  - mettere la regola su `main`;
  - configurare l'identità federata.

## 8. Crediti

I numeri restano dell'owner, in Routine → Crediti.

### 8.1 Misurare

- **Oggi:** alla chiusura del biglietto uno script legge il registro della
  sessione e allega al rilascio i token usati. Non costa niente al modello. Ma
  i biglietti contano solo il 60% circa del consumo vero: mancano
  l'orchestratore e i biglietti morti senza rilascio.
- **Domani: a ogni battito.** Il battito parte già ogni pochi minuti da un
  processo che non è il modello. Si allega il consumo progressivo, letto
  dalla parte nuova del registro: costa millisecondi e zero token. Lo fa anche
  l'orchestratore, che oggi non è contato. Un biglietto morto ha almeno il
  consumo fino all'ultimo battito.
- **La misura vera è la percentuale del piano** (settimanale e cinque ore).
  Claude Code la passa, documentata, solo allo script della **barra di stato**
  (`rate_limits.five_hour` e `rate_limits.seven_day`, con l'ora del rinnovo). Da
  nessun'altra parte.
  - **In locale:** la barra di stato dell'owner salva il dato, e il battito della
    sessione lo manda al server. Basta una sessione aperta per sapere la
    percentuale vera di quell'account.
  - **In cloud:** non è documentato se la barra di stato giri. Va provato con
    una routine di prova. Se gira, il battito delle routine allega la
    percentuale di ciascun account.
  - **Altrimenti:** si stima dai token con la taratura (100% ≈ 2.150 $ a
    settimana per account), e la taratura si corregge ogni volta che arriva una
    lettura vera da una sessione locale sullo stesso account.

  I token servono comunque a ripartire la spesa fra i lavori (quanto costa un
  giro, un ruolo, un feedback).

### 8.2 Decidere

- **Riserva dell'owner:** sull'**account A**, il principale dell'owner, il
  10% resta sempre libero: il pacemaker non ci accende più niente oltre il 90%
  della settimana. Le sessioni locali dell'owner consumano da A: col dato della
  barra di stato entrano nel conto da sole. L'account B può arrivare al 100%.
- **Passo:** lo decide la curva della gestione del lavoro (§ 4.5). Senza curva, ogni
  giorno si spende al massimo il rimasto diviso i giorni che mancano al
  rinnovo.
- **Ordine:** quello della coda, cioè l'urgenza dei compiti (§ 6.3). Il passo
  e la riserva dicono quanto si spende, non cosa viene prima: la priorità 3
  resta sopra le risposte e i ricorrenti.
- **Fine settimana:** nelle ultime 24 ore prima del rinnovo la quota non spesa
  si perderebbe, quindi si apre alle priorità basse (0 e 1).
- **Controllo:** la gestione del lavoro confronta speso e passo, e apre una domanda se
  la quota non basta per le priorità 3.

## 9. Istruzioni dei ruoli: dal repo al server

- Le **istruzioni dei ruoli** (`routines/roles/*.md`), i criteri di verifica e
  le regole sui livelli si spostano in un repo **privato** del server. Il
  biglietto le consegna intere, insieme al resto del contesto del lavoro.
  Vantaggi:
  - una sola fonte (oggi sono in parte nel server, in parte nei file);
  - si cambiano senza fondere su Filo;
  - ogni ruolo riceve solo le sue;
  - chi prepara un attacco non le può studiare.

  Non sono una difesa in sé: la difesa restano i permessi.
- **Restano nel repo pubblico:**
  - `CLAUDE.md`, `filo_filosofia.txt`, `filo_design.txt`;
  - `PATTERNS.md` e `PATTERNS-SICUREZZA.md` con `patterns/`;
  - le spec.

  Descrivono il codice e cambiano insieme al codice, nello stesso commit, e le
  leggono anche le sessioni locali.
- Le decisioni dell'owner sono già sul server (`payload.decisioni`) e diventano
  il registro della § 3.6.

## 10. Mittenti: solo statistica

`clientId` resta con tutti i mittenti, senza più permessi. Il server aggiunge
una classe normalizzata, `mittenteClasse`:

- `owner`;
- `utente`;
- `filo_per_utente`;
- `sessione_locale`;
- `routine`, con il ruolo in `mittenteRuolo`;
- `server`;
- `test`.

Oggi le etichette sono più di venti, scritte senza criterio (`routine:residuo`,
`routine:routine:nice-wozniak`, `verifica-3e`, `agent:gemma-4-31b-it`, …): una
migrazione le mappa. Il codice che decide in base al prefisso
(`isTrustedClient`, i gruppi di `autoApprove`, `nascita.js`) passa a leggere
`fiducia`.

## 11. Dove gira il lavoro

- **In locale quasi niente:** l'owner che risponde in Filo, le discussioni in
  chat, quello che richiede il suo PC.
- **Le prove con Electron** girano nei contenitori delle routine.
- **La cartella padre** (LOCAL.md, report, laboratori) diventa leggibile dalle
  sessioni cloud pulite come repo privato. Si verifica se basta
  `sathyaram1/filo-backup` (privato, backup giornaliero). Restano fuori per
  regola, controllata prima di ogni spinta:
  - i `.env` e ogni file con chiavi;
  - `node_modules`;
  - video e modelli pesanti.

## 12. Orchestratore

> Superato da SPEC-RIDISEGNO-LAVORO.md (#1680): niente orchestratore, il server accende una
> sessione per ogni feedback scelto dal manutentore e la sessione lavora da sé
> (`routines/roles/sessione.md`). Questa sezione resta come storia, e descrive com'è oggi
> finché il server non accende così.
>
> Di § 12.2 resta, in questa forma (#1158): la sessione che lancia e aspetta gira su Haiku
> (il modello delle routine su claude.ai), i worker sui loro modelli; i posti li conta solo
> il server, sui lavori vivi di tutte le sessioni, e abbassarli non chiude niente
> (`functions/test/posti-contati-1158.test.js` del server). Cadono la vita di 4 ore, il tetto K
> per sessione, l'accensione ogni 4 ore e i compiti figli: una sessione tiene un worker, e il
> worker divide il lavoro coi suoi sotto-agenti (fino a tre livelli).
>
> Anche con un worker per sessione, i biglietti di una sessione condividono la fiducia (#1419,
> ROUTINE-AUTH-SPEC § 2, principio 6): uno sporco sporca i fratelli vivi e ne revoca i token
> del server, e la sessione non riceve altri biglietti. Un biglietto chiesto senza sessione
> nasce sporco.

### 12.1 Oggi

- Il pacemaker accende fino a `maxSessions` orchestratori, una sessione cloud
  ciascuno. Ogni orchestratore fa lavorare un worker alla volta, in fila.
- Un orchestratore chiude quando:
  - la coda è vuota;
  - il suo contesto supera il 70%;
  - c'è un guasto o arriva un limite di sessione.
- Il pacemaker ne riaccende un altro dai battiti. Nessun tetto giornaliero
  (#996): un'accensione che claude.ai rifiuta mette l'account in pausa, e
  Gestione → Automazioni ne dice il motivo.
- L'orchestratore gira col modello della routine, oggi Haiku 5.5. La sua
  rilettura del contesto, fra un biglietto e l'altro e mentre veglia il worker,
  non sta nei rapporti dei biglietti (§ 8.1).

### 12.2 Domani

- **Un orchestratore Haiku.** Non legge feedback e non sceglie niente: lancia,
  aspetta e rilascia. Modello e sforzo di ogni worker vengono dal compito, col
  biglietto (§ 6.4).
- **Lavori in parallelo dentro la stessa sessione.** Chiede un biglietto, lancia
  il worker in sottofondo, e ripete finché il server dice di sì.
- **I posti li conta solo il server.** Un biglietto nuovo esce solo se i lavori
  vivi, di tutti gli orchestratori insieme, sono meno di N. L'orchestratore non
  fa conti: chiede, e il server risponde sì o no. Così più orchestratori
  possono convivere e i lavori non superano mai N.
- **N lo decide la curva della gestione del lavoro** (§ 4.5), applicata dal server.
- **Abbassare N** non chiude niente: il server smette di dare biglietti, e i
  lavori in corso finiscono.
- **Vita di 4 ore.** Dopo 4 ore, o col contesto oltre il 70%, l'orchestratore
  smette di chiedere biglietti, aspetta che i suoi worker finiscano e chiude.
- **Il pacemaker** accende un orchestratore nuovo ogni 4 ore, o prima se
  nessun orchestratore vivo sta ancora chiedendo biglietti e ci sono posti
  liberi. Le accensioni scendono a circa 6 al giorno.
- **Un tetto per sessione, K.** Oltre ai posti totali N, un orchestratore non
  tiene più di K worker insieme. K si misura sul contenitore: CPU e memoria con
  le prove Electron in parallelo (il battito misura già la memoria).
  - Con N maggiore di K, il pacemaker accende più orchestratori.
  - K limita anche il danno di un crash: oggi muore un lavoro, domani tutti
    quelli della sessione.

Da sistemare prima dei worker in parallelo:

- **Una copia del repo per worker.** Accesa per il worker singolo (#1182): in
  cloud dispatch lo porta nel clone 1 e la cartella della sessione resta su
  main. Due worker lavorano su rami diversi, ma hanno bisogno
  di due cartelle. Le cartelle di lavoro di git condividono la stessa `.git`:
  scaricare e spingere insieme si contendono i lock dei riferimenti. In più il
  salvataggio automatico passa da tutte le cartelle. Quindi ogni worker ha il
  suo **clone**, con la cache dei pacchetti condivisa, e il salvataggio salva
  solo la cartella di chi ha modificato.
- **Sotto-lavori.** Un worker può lanciare sotto-agenti suoi (fino a tre
  livelli sotto la sessione principale) per il lavoro interno: esplorazioni,
  raccolte, prove. Quando invece un lavoro va diviso in pezzi che contano nei
  posti e hanno un biglietto loro (una revisione grande, per esempio), il worker
  chiede al server dei compiti figli (§ 6), col ruolo e i numeri, mai testo
  libero, come per l'unione (§ 1.3). Ognuno ha il suo biglietto, e
  l'orchestratore li lancia come gli altri, dentro N e K. I figli sono legati
  al padre, non al feedback (§ 6.1), e ne ereditano urgenza, modello e
  sforzo, e la fiducia che il padre ha in quel momento. Il padre aspetta i loro esiti
  dal server.
  Le chiusure a metà e i crash li segue la gestione del lavoro.
- **Le prove** non devono contendersi display virtuali, porte o cartelle: vanno
  provate con 2, 3 e 4 worker insieme.
- **Account:** ogni orchestratore consuma dall'account che lo ha acceso.
  Accende su A solo sotto il 90% (§ 8.2).

## 13. Ordine di lavoro

Ogni punto è un feedback fidato. Finché il § 7 non è fatto, i punti *server* si
lavorano in locale.

1. *server*: biglietti che si sporcano, campo `fiducia`, migrazione, spareggio
   provvisorio (§ 1.6; lo sostituisce l'urgenza al punto 5), L5 decisa dalla
   fiducia, fine di `mergePreapproved`, sessioni cloud dei lavori fidati senza
   strumenti web propri.
2. *server*: collezione `domande`, regole, operazioni, azioni strutturate.
3. App: barra delle sezioni, sezione Domande, Ricevuti coi filtri L1–L5.
4. Le attese di oggi diventano domande (§ 3.8); `domanda.mjs` per tutti.
   Le domande di guasto vanno all'owner fino al punto 9 (dal #1790 non ne
   nascono più: § 3.8).
5. *server*: compiti (§ 6): collezione, funzione delle fasi col trigger e il
   controllo nel pacemaker, urgenza al posto dell'ordine di oggi, biglietto
   legato al compito, modello e sforzo dal compito, segno riservato che segue
   il testo (§ 5.1) e ambiente dei riservati (§ 1.2: uscita solo verso il
   server, senza scrittura su GitHub e senza salvataggio automatico), prima
   di ogni compito che legge testo riservato; app: scheda Routine → Compiti.
   Serve ai punti 6 e 8.
6. Compito «Gestisci la risposta», chiarimenti, «discutiamone», note per gli
   agenti.
7. Registro, revisione quotidiana, risposte automatiche.
8. Compiti ricorrenti, ruolo `compito`, ambiti `coda`/`unisci`/`domande`/
   `gestione_lavoro`/`rami`/`audit`, rapporto che passa all'istanza
   successiva, domanda di fine turno per tutti i ruoli.
9. Gestione del lavoro (§ 4.3–4.8): taccuino, sveglie, controllo della
   gestione del lavoro, segnalazioni e domande di guasto che vanno a lei
   (campo `destinatario`, che manda all'owner i guasti dell'ambiente dei
   riservati; istanza anticipata da un guasto, mai quella di chi l'ha aperto,
   e il fermo su un guasto suo con le accensioni che restano, chat compresa,
   e il controllo sulle sessioni chiuse bene: docs/SPEC-MANUTENTORE.md § 7;
   feedback per numero, azione `attendi`), la sua domanda di fine turno consegnata dopo
   l'ultima scrittura (§ 5.4), lanci per numeri, curva del parallelismo applicata dal
   server, indicatori, ambiti `esperimento` e `giudizio` con l'esito
   consegnato al server, budget, rapporto settimanale,
   potatura per regola sul server, azioni `esperimento` e `cancella_rami`.
10. Crediti (§ 8), dopo la conferma dei numeri.
11. Lavori server dalla cloud (§ 7).
12. Istruzioni dei ruoli sul server (§ 9).
13. Canale stabile (§ 4.2).
14. Addetto comunicazioni: il server legge e scrive la casella con le sue
    credenziali e cerca sul web per il compito, che gira nell'ambiente dei
    riservati, ambiti `opportunita` e `posta` col passaggio dall'uno
    all'altro, azione `invia_mail` coi solleciti, taccuino, domande
    `soloOwner` con le risposte scritte che tornano all'addetto.
15. Mittenti normalizzati (§ 10).
16. Cartella padre per le sessioni cloud (§ 11).
17. Orchestratore Haiku con worker in parallelo (§ 12): chiuso da #1158 nella
    forma del ridisegno, una sessione per lavoro (vedi la nota in testa a § 12).

I punti 1–4 danno già il risultato principale: un posto solo, con le domande
ordinate per priorità e i blocchi di sicurezza letti sul testo originale.
