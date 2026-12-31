# Macchina a stati dei feedback

Le tabelle stanno nel codice e vincono su questo testo. Lo stato è un campo solo, `status`: nessuno lo ricalcola dai voti dei giudici, o due pagine direbbero cose diverse.

## 2. Gli stati

Lista chiusa in `src/shared/feedbackTransitions.js`, nomi e colori in `src/shared/feedbackStatus.js`.

| stato | cosa vuol dire |
|---|---|
| `unlabeled` | giudizio non completo |
| `suspicious_file` | allegato non ammesso, mai letto dai giudici |
| `attack`, `spam` | sospetto, da confermare |
| `design` | fermo: serve una decisione (§ 5) |
| `aligned` | sicuro, aspetta l'approvazione |
| `todo` | approvato, in coda |
| `working` | in lavorazione |
| `revision_capability` | corretto, da verificare |
| `revision_security` | verificato: controllo di sicurezza se serve (§ 3a), poi fusione |
| `done` | risolto su main, forse non ancora uscito |
| `archived` | visto dall'owner, assorbito, ritirato o da non fare |
| `attack_confirmed`, `spam_confirmed` | confermato dall'owner |

In chiaro esce solo aperto o chiuso. Un attacco risulta aperto: chi l'ha mandato non deve sapersi scoperto.

## 3. Le transizioni

`TRANSITIONS` dice chi può fare ogni passo; il resto è vietato. I giudici (`pipeline`) decidono all'ingresso, l'owner approva, archivia e riapre, le routine lavorano. L'owner non ha una riga verso `done`: «Risolto» percorre i passi delle routine.

- Chi aspetta una risposta dell'owner non gira: una nuova valutazione non lo rimette in coda.
- I permessi li dà `fiducia`, mai il nome del mittente, che chiunque può scrivere.
- Il giro fra verifica e correzione lo decide `decideRound` (`src/shared/verifierRound.js`). Ciò che resta fuori diventa un feedback, aperto dal server. I rilievi interni nascono a priorità 1 a ogni livello: a cominciare lo decide l'ordine del manutentore, o la fila (§ 3c).
- Un lavoro fidato di classe visibile o nascosto ha una verifica sola: corretti i rilievi va in `revision_security`, sul commit corretto. Torna in verifica se il feedback o il biglietto di chi consegna non è fidato, se la classe ricalcolata è irreparabile o non si misura, se chi corregge lascia un rilievo aperto (`--riverifica`) o contesta una prova, se la consegna trova una prova del giro rossa o riparata o un rilievo spiegato in un commit vuoto (`scripts/lib/resta-aperto.mjs`), e se l'owner ha scelto per la classe le verifiche in catena. Dopo una correzione ripresa da un altro (una verifica morta mentre correggeva, una bocciatura del controllo di sicurezza) la verifica è sempre completa (D-61).
- Un conflitto di fusione non è una bocciatura: il ramo si riallinea e torna in verifica. Il server lo scrive in `statusReason: riallineamento` col rientro in `revision_capability`, e il motivo resta finché un verdetto o un cambio di stato lo toglie. Scheda e registro dei worker (`motivo`) dicono «Riallineamento» leggendo quel segno (#532); `blockReason` resta vuoto, perché la pratica non è bloccata.
- Chi l'ha mandato (`mittente`) può ritirarlo finché non è fuso: il server lo porta in `archived` con `statusReason: ritirato_utente` e ferma il lavoro in corso. Da `suspicious_file`, `attack` e `spam` lo stato non cambia, decide l'owner: resta solo il segno (`ritiratoAt` e la nota).

### 3a. Pacchetti, già risolto, piano, motivo del correttore

**Pacchetto.** Unisce più segnalazioni in un lavoro. Lo chiede solo il manutentore, su lavori non iniziati, mai su una 3. Gli originali vanno in `archived` col rimando `unitoIn`: assorbiti, non eliminati. Alla fusione il server chiude prima loro, come risolti, così chi ha segnalato lo sa. Senza fusione restano archiviati: li ripristina l'owner. I pacchetti vecchi hanno la spec nei turni «SPEC DEL PACCHETTO» e le unite in `todo`.

**Già risolto su main.** L'unico passo diretto da `working` a `done`. Il server prova da sé che la fusione citi il feedback e venga dopo nascita e riapertura. Per un doppione vale la fusione dell'originale, per un allarme della suite una arrivata dopo il commit rosso. Quella del lavoro stesso non vale: l'owner l'ha riaperto. Fa eccezione un fuso riaperto dalla risposta a una domanda, che può chiedere ciò che c'è già: il server lo segna in `fusoRiaperto`, e ogni chiusura cancella il segno.

**Verificato e vuoto.** Un lavoro con la verifica passata i cui rami non cambiano più niente rispetto a main si chiude da sé con le sue unite, senza controllo di sicurezza né fusione. Il server lo guarda quando la verifica passa, quando un riallineamento finisce, prima di dare il controllo di sicurezza e nel giro dei lavori fermi. Un confronto fallito non vale come vuoto: il lavoro aspetta e si riprova. Senza il ramo del server in un lavoro server, o con una scelta ancora da avere, resta aperto.

**Controllo di sicurezza non richiesto** (#2508). Un lavoro fidato (feedback, biglietto e registro del ramo) che non tocca zone delicate va dritto alla fusione: il server scrive `non_richiesto` in `livelli.l4`. Sono delicati i file che fermano anche un fidato, le zone dell'irreparabile e la classe `irreparabile`. Il cancello ricontrolla alla fusione, e se la regola non vale più rimanda al controllo. `perche` dice il motivo; un esito vuoto col `perche` è un controllo chiesto e non ancora fatto.

**Piano.** Un lavoro grosso lo consegna prima del codice, per chi riprende.

**Motivo del correttore.** Chi riallinea o riprende dice perché (`leggiMotivoCorrettore`). Dopo un riallineamento la verifica si salta solo se nessun file di codice è riscritto (`giroDopoRiallineamento`); un conflitto risolto lasciando uguale la modifica del ramo non conta. Vale anche per chi applica la risposta del manutentore su un lavoro già passato: rifà la base su main e la verifica guarda solo i file cambiati (#4341), con lo sforzo di ogni verifica e non con quello del riallineamento, perché è codice nuovo; così anche col motivo `altro`. Se il confronto non riesce, o non indica nessun file, la verifica è intera (#2706). Con soli file di servizio riscritti il controllo di sicurezza passato resta valido finché il lavoro è fidato, e il cancello lo ricontrolla; per gli altri si rifà, e così dopo un salto dell'owner (#2508). Sul server non contano nemmeno le copie rigenerate dalle fonti di Filo e il registro del rigioco (`functions/tools/l5-rigioco.json`), se le regole del lavoro sono identiche e il registro porta la loro impronta (D-425); sulle copie rigenerate il sì dell'owner si richiede.

**Pagina di disegno.** Un primo lavoro la consegna prima del codice (`routines/roles/disegno.md`) se cambia qualcosa che l'utente vede o usa in modo nuovo, o nel dubbio: lo decide chi lo prende, e nessuno strumento lo controlla. Con dei commit già sul ramo una pagina consegnata non si riscrive. La ricevono chi riprende e chi verifica, che ha anche gli `scostamenti` dichiarati; chi riallinea no.

### 3b. Il manutentore

Decide le priorità e sblocca i guasti. Non scrive codice e non risponde al posto dell'owner. Il resto in `routines/roles/manutentore.md`.

**Fermo su un guasto suo** (#3706). Battito, segnali degli altri e sveglia non lo accendono. Lo accendono la riprova, dopo un'attesa che cresce a ogni guasto di fila; il canale tornato, se il guasto era del canale e un altro ruolo dopo ha ricevuto il lavoro e l'ha chiuso bene; la decisione del mattino; l'owner. Al terzo guasto di fila dello stesso gruppo la riprova si ferma fino al mattino. Una sessione chiusa bene azzera il conto, il rilascio tardivo di una accesa prima no. Un fermo lungo coi segnali non letti apre subito la domanda del controllo. Attese e soglie: `manutentoreFermo.js` e `manutentoreRegole.js` (filo-security).

**Giri di verifica finiti** (`giriFiniti.js`, filo-security). Il fermo porta solo i rilievi ancora aperti, o quelli corretti e da verificare con la data, e dice cosa manca e quante verifiche venivano dopo un riallineamento. La nota che lo riapre fa ripartire un correttore se restano rilievi aperti, se no la verifica.

### 3c. Priorità e fila

**La scala** dice il posto: 3 emergenza, 2 fila, 1 fuori, 0 catalogo (`POSTI`). Senza priorità vale 1 «da giudicare», non 0: lo 0 è una scelta.

- Una 3 la toglie solo l'owner (`src/shared/prioritaTre.js`).
- I «senza priorità» che il manutentore assegna a ogni giro non contano i bloccati dai giudici (`attack`, `spam`, `suspicious_file` e i confermati): sbloccati senza priorità, ci tornano da soli (`senzaPriorita.js`, filo-security).
- Un allarme di prova rossa nasce senza priorità, e la classe gliela dà il manutentore, che il segnale sveglia. Nasce a 3 fissata (`priorityManual`) solo quello che dice che qualcosa è fermo per gli utenti o riguarda la sicurezza: l'elenco è `A_TRE` in `functions/src/routine/buildAlarm.js` (filo-security).
- Una 3 parte appena entra in coda, anche insieme a un'altra sugli stessi file: un conflitto lo risolve il riallineamento.
- Una 2 senza file probabili va una alla volta per mittente: la seconda aspetta che la prima abbia file nel ramo o nella scheda. Non trattiene chi è fermo, chi ha il ramo che non si legge o un mittente che non si sa (`senzaFile.js`, filo-security).
- Un pacchetto ha i file probabili dei suoi originali, sommati e letti da loro: aspetta chi li occupa. Per un originale senza file aspetta e trattiene come farebbe quello da solo.
- Chi è aspettato (`waitsFor`) sale alla priorità di chi lo aspetta (`src/shared/feedbackAttese.js`). Resta sospesa finché l'aspettato è a 1 `fermo` o chi aspetta non è fidato, e la nota lo dice (#3587); un fermo messo dalla fila per un'attesa non la trattiene.
- `filaDal` non si cancella: chi rientra ritrova il suo posto.
- Un «rosso su main» lo decidono le corse della suite: rosso nell'ultima che ha raggiunto la prova entra in fila (`payload.rossoDaCorsa`), verde nelle ultime va a catalogo. Se le corse non bastano, o la segnalazione chiede altro, decide il giro di lettura.

## 4. Le schede della Gestione

Le decide `manageTabFor`, le azioni `ownerActions` (`src/shared/manageReview.js`). Ogni pagina usa quelle.

- **Ricevuti**: da giudicare.
- **Aspettano**: lavori fermi sull'owner, compresi quelli del server che restano locali (`fermoLocale`).
- **Fila**: gli altri lavori aperti e i `done` non ancora usciti.
- **Risolti**: usciti.
- **Archiviati**: si può solo ripristinare, o si perderebbe la conferma di un attacco.

I lavori server hanno il segno `localOnly`.

### 4c. Chi nasce senza giudici

I fidati e i processi dell'owner con la prova del mittente: i giudici servono per gli estranei. Un processo non fidato chiede prima la fiducia. Un lavoro nato da un feedback non fidato ne aspetta la fusione. La domanda su un rilievo già corretto con la scelta consigliata si chiude col lavoro; se il lavoro non lo chiude, perché la risposta è diversa o il lavoro si archivia, il rilievo non fidato chiede prima la fiducia. Regole in `functions/src/nascita.js` (filo-security).

## 5. I casi di `design`

Il giro automatico si è fermato. Il perché sta in `statusReason` (frasi in `REASON_TEXTS`, `manageReview.js`). I motivi crescono: il codice guardi lo stato, non un elenco.

- **Domanda** (`domandaId`): si risponde lì e riparte il ruolo che si era fermato, dal suo ramo se c'è, con la risposta in mano (`routines/roles/_ripresa.md`); chi correggeva una verifica fermata da una domanda passa la mano a una verifica completa. Una risposta arrivata mentre un altro ci lavora rimanda in verifica il lavoro che stava per passare, e in coda quello che stava per chiudersi come già risolto. Regole in `SPEC-DOMANDE.md` § 3.8; le attese vecchie si migrano con `npm run domande:migra`.
- **Controllo di sicurezza bocciato** (`secaudit`): si elenca in Aspettano. Cosa succede dipende da chi ha chiesto il lavoro (`origine`, che il server calcola in `functions/src/routine/origineDelLavoro.js` e dà anche al controllo, #3430):
  - **chiesto dall'owner**, a catena pulita: qui non si ferma. Bocciato per il solo allargamento del manutentore, la sua prova di tenuta indebolita compresa, prosegue, e il recap lo dice; con un difetto torna in correzione due volte. La terza bocciatura la decide il manutentore, col lavoro fermo in Fila: salta il controllo o lo rimanda con cosa correggere. Se il lavoro tocca le guardie del manutentore o `.github/`, o il manutentore è spento, nasce una domanda all'owner;
  - **nato dal manutentore** o da un suo compito, a catena pulita: arriva subito all'owner solo se il rilievo riguarda i poteri, le letture o la prova di tenuta del manutentore, o se il lavoro tocca le sue guardie. Gli altri rilievi tornano in correzione due volte, poi c'è una domanda all'owner;
  - **altro fidato** a catena pulita, come un difetto trovato da chi lavorava: come il precedente, ma arriva subito all'owner con un sospetto di attacco (`SOSPETTI` in `motiviSecaudit.js` del server, #3978);
  - **non fidato o a catena sporca**: decide l'owner.

  Un dato a forma chiusa in più per il manutentore (`dati_chiusi_al_manutentore`) non è un sospetto: se è il solo motivo, ogni lavoro fidato a catena pulita prosegue (#4388). Decide sempre l'owner se il rilievo l'ha scritto un controllo non fidato, perché chi corregge non lo riceverebbe. Un lavoro fermo su una domanda aperta riparte solo dopo la risposta.
- **Fermo al cancello** (`l5`, il controllo sui file toccati prima di una fusione): decide sempre l'owner. Ci arrivano solo un lavoro non fidato, uno a catena sporca (sul ramo dell'app o su quello del server) e uno che tocca `.github/` di filo-security. Ogni altro lavoro fidato, chiunque l'abbia aperto, si fonde, e i file protetti che tocca vanno nel recap del giorno (#3314).
- **Fiducia** (`fidato`, `chiede_fiducia`): l'owner lo segna fidato, e nello stesso gesto entra in coda. Chi altro ci entra lo dice `entraColSi` (`src/shared/domande.js`, la stessa del server): mai un segnalato come attacco, neanche da un giudice solo.
- **Permesso** (`permesso`): un comando negato, col messaggio del rifiuto riportato da chi lavorava. Uno strumento rimasto senza risposta è un guasto.

Un guasto non porta in `design`: il lavoro resta in coda finché il manutentore, se acceso, lo sblocca.

## 6. Il lock di lavorazione

È il permesso che dà il server, tenuto vivo dal battito. `working` lo mostra soltanto. Se GitHub non dà la punta del ramo, nemmeno ritentando, il biglietto non nasce: la sessione riceve il lavoro dopo, e il suo torna libero (#3883). Se non la dà quando si aprono una verifica o un controllo di sicurezza, il lavoro non si apre, perché il verdetto verrebbe rifiutato alla fine: torna in coda dopo cinque minuti, senza guasto (#3933).

### 6a. Gli arenati

Senza permesso vivo e col ramo fermo da un'ora, il lavoro torna in coda. Alla terza volta esce dal giro: un guasto ripetuto brucerebbe crediti. Non conta la volta in cui si sono fermate insieme tutte le sessioni dell'account (`functions/src/routine/accountFermo.js`, #3875). Se è fidato e il manutentore è acceso si ferma come un guasto, che lo sveglia; se no va in `design`, motivo `arenato`, con una domanda all'owner. Vale anche per le fusioni che escono dal giro (#3881, `functions/src/routine/arenati.js`). Un fidato già in `design` lo rimette in moto lo sblocco del manutentore: alla fusione se i controlli valgono ancora per la punta del ramo, se no in lavorazione, e la domanda si chiude. Il battito prova che la sessione è viva, non che lavora: quaranta minuti misurati senza segni di lavoro valgono come arenato. Se GitHub non risponde non si tocca niente. Il biglietto della sessione morta si chiude come guasto, tranne quando si è fermato tutto l'account, quando è di più di un giorno o quando il lavoro era già passato ai lavori server: allora niente fermo e niente segnale al manutentore (#2449). Lo stesso recupero (`functions/src/routine/stall.js`) riprende le fusioni mai partite e sblocca chi aspettava una fusione del server dal PC (#3476): chiuso se è già tutto su main, al cancello se è approvato, se no di nuovo in verifica.

## 7. Dove si implementa

### 7a. Server (filo-security)

1. I giudici scrivono lo stato: `functions/src/statusMap.js`.
2. Un fidato segnalato torna `unlabeled`, mai `attack` o `spam`.
3. Il cancello degli allegati corre prima dei giudici, senza modelli: `functions/src/cancelloAllegati.js`.

Il server copia le tabelle dell'app al deploy: un cambio vale solo da lì.

### 7b. App

I file citati sopra; permessi dei client in `firestore.rules`.

## 9. Regole del processo

- **Un cancello automatico che blocca deve avere una via d'uscita, e la via d'uscita è una PERSONA**: è una regola del server, non un muro; un lavoro fidato non aspetta.
- **Un cancello non scatta sul gesto che impone lui**: perdona solo quel gesto, con la stessa regola in ogni cancello.
- **Un controllo vale per il CONTENUTO esaminato, non per l'etichetta.**
- **La via d'uscita non sta dentro la cosa da riparare**: una seconda strada, con la stessa identità e gli stessi controlli.
- **Le cose che aspettano una decisione dell'owner stanno in UN posto**: Ricevuti se c'è da giudicare una segnalazione nuova, Aspettano se è fermo un lavoro, Automazioni se la cosa non ha una pratica.
- **Un mittente nuovo si classifica su DUE assi, da dove viene e quanto ci si fida**: i permessi li dà solo `fiducia`.
- **La priorità dice quanto una cosa conta oggi, non il posto in coda.**
