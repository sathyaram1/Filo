# Il manutentore: far funzionare il sistema, e migliorarlo

Decisioni dell'owner del 31/10/2026 (chat). Rivede SPEC-RIDISEGNO-LAVORO.md § 2
(il manutentore come regista dell'ordine) e sostituisce SPEC-DOMANDE.md § 4.3–4.8
per tutto ciò che riguarda il manutentore; assorbe #1155 (monitoraggio con
taccuino e sveglie). Quelle sezioni restano valide dove questa non dice altro.

## 1. Compito

Il manutentore fa quello che oggi fanno gli sviluppatori che «coordinano gli
agenti»: fa in modo che il sistema di Filo funzioni e che migliori. Non fa i
singoli lavori. Tre facce dello stesso compito:

- **regia**: tiene piena la fila coi giri di lettura e decide quanto in
  parallelo; cosa entra e in che ordine lo decidono la fila e l'agente che
  legge (SPEC-FILA, #3043);
- **pronto soccorso**: un guasto, un deploy rosso, un lavoro che gira a vuoto
  si indagano al primo segnale, e si riaggiusta il lavoro perché prosegua;
- **misura**: ogni cosa sospetta è un'opportunità. Cerca dati nuovi nei
  rapporti, nelle schede e nella spesa (quali strumenti falliscono, quanto
  aspettano i modelli, dove si spende senza fondere), propone e fa esperimenti
  dal vivo, misura cosa hanno portato.

È una **sessione fidata** (decisioni dell'owner #2215.1 e dell'8 novembre,
#2337): non riceve mai testo non fidato, e per questo quello che scrive, note
comprese, non sporca i lavori server, e quello che apre resta fidato. Di un
feedback non fidato il server gli dà solo numero, stato, priorità, mittente e la perizia (classe 1-10, area delle schede, unioni, file del repo)
che un ruolo non fidato, `perizia`, consegna come dati validati. Dei rami dei
worker legge solo i file che su main ci sono già e i nomi di ramo scritti dal
server; il resto si conta. Niente web: il ruolo lo vieta, e il server guarda
gli strumenti nel rapporto della sessione (uno fuori dall'elenco chiuso di
quelli che non leggono fuori, la rete chiamata dalla shell, o un rapporto
assente o senza l'elenco dopo aver scritto, ritira la fiducia a tutto quello
che la sessione ha scritto), anche quando la sessione chiude senza un rilascio
vivo o non chiude affatto. La tenuta la prova
`functions/test/manutentore-tenuta-2337.test.js` di filo-security, che chiama
ogni sua operazione con dati non fidati. Non scrive codice e non fonde. Scrive
ordini che il server applica e apre feedback che le routine lavorano. Dal #2338
(decisione dell'owner dell'08/11) approva L5 e salta un controllo di sicurezza
bocciato sui lavori fidati a catena pulita, solo dal suo biglietto pulito; i
workflow di filo-security, i segreti e le regole dei rami, gli ambienti e i
prompt delle sessioni, le chiavi, i lavori a catena sporca e le sue stesse
guardie (la prova di tenuta e le regole delle sue approvazioni, elenco dei
riservati compreso, #2338.3) restano all'owner.
Una regola sola su chi decide, per le quattro operazioni (L5, L4, `passa`,
bilanci e tetto) e per i loro elenchi: il biglietto pulito del manutentore, mai
un biglietto sporco né una chiave. La nota di un controllo bocciato porta la
fiducia di chi l'ha scritta: scritta da un non fidato, al manutentore arriva il
solo fatto (numero e ramo) e su quel lavoro decide l'owner.

Modello: **Opus** a sforzo high (scelta dell'owner del 4 novembre: Fable
consuma più in fretta il limite settimanale, quello che ferma le routine, e ha
un suo tetto dentro il limite comune).

## 2. La scala delle priorità

La priorità non è più una coda: dice quanto una cosa conta oggi.

| | cosa | chi la mette | come si lavora |
|---|---|---|---|
| **3** | urgentissimo, a prescindere dall'efficienza: buchi di sicurezza attaccabili oggi (non un irrobustimento, né la lacuna di copertura di un filtro già presente: la soglia sta nel prompt del giudice di priorità del server), funzioni che l'owner vuole subito e per cui accetta un riallineamento | owner, giudici (solo a una segnalazione di un utente: un feedback nato da una routine, residuo, rilievo esterno, segnalazione di un worker o pacchetto, esce dal giudice al più a 2, #2710), manutentore (può crearne, **non toglierne**) | parte subito, fuori da ogni ordine, in parallelo salvo sui file di un'altra 3 aperta (FEEDBACK-STATES.md, la scala; #2680) |
| **2** | importante: da mettere presto nell'ordine | manutentore (e owner); il giudice solo per la lacuna di copertura di un filtro con dati privati diretti ai modelli (#2700) | nell'ordine parte come le altre; senza un ordine pronto la coda per urgenza la dà anche a basse chiuse |
| **1** | da fare | manutentore, owner, giudici | parte quando il manutentore la mette nell'ordine |
| **0** | da fare idealmente, rimandato a lungo termine: difetti minori per cui lo sforzo oggi non vale (un difetto grafico fra scroll e zoom, un errore raro senza danni permanenti) | manutentore (e owner) | non entra nell'ordine; ne esistono infiniti, e oggi conta più un'analisi per velocizzare Filo che correggerli |

**L'ordine è l'unica condizione per cominciare** (#2269). Un primo lavoro
nell'ordine parte a qualunque priorità da 0 a 2; fuori dall'ordine parte solo
una 3. Con l'ordine vuoto, o senza lavori che possano partire, il server dà la
coda per urgenza, e solo lì le priorità 0 e 1 restano chiuse fino all'ultimo
giorno prima del rinnovo. Non c'è una rosa delle 2: la stessa scelta si
scriveva tre volte (classe nel taccuino, priorità 2, ordine), e un primo
lavoro a 1 nell'ordine non partiva. I compiti senza feedback stanno nell'ordine
col loro id (`C-12`) accanto ai numeri, e un feedback può aspettare un compito:
l'attesa si scioglie quando il compito chiude. Le sessioni libere (compiti,
sessioni accese a mano) seguono la stessa sequenza del pacemaker: le 3, poi
l'ordine nella sua sequenza, primi lavori e lavori già iniziati insieme, a
qualunque priorità; poi i lavori già iniziati fuori dall'ordine, poi il resto
per urgenza (#2411: un primo lavoro al 5° posto restava dietro ogni verifica
più in basso). La stessa sequenza, senza i feedback che hanno già una
sessione in viaggio, divide i posti fra la voce normale e quella del server, e
decide quando una sessione lascia il posto all'altra voce. Un primo lavoro
dell'ordine fermo da ore porta il perché sulla scheda, come un lavoro in
revisione.

La soglia fra i livelli si muove con la maturità di Filo e con i token
disponibili. Lo decide il manutentore, e lo scrive nel taccuino quando cambia
il criterio.

**Tetti.** I tetti per priorità di oggi (6 lavori a priorità 3 insieme, 4 a
priorità 2) spariscono: li sostituiscono le priorità 3 che partono sempre e il
**parallelismo N** scritto dal manutentore per il resto. Resta un solo freno
d'emergenza dell'owner in Gestione → Automazioni: il massimo di sessioni
insieme (default 20), che il manutentore non può alzare. Restano la pausa
crescente del pacemaker sulle accensioni nate morte e il tetto sulle richieste
al minuto.

**Transizione.** Le centinaia di priorità 2 in coda oggi scendono a 1 in un
colpo. Nessuna segnalazione si perde: cambia solo quante 2 si vedono in
Gestione. Il primo mattino dopo #2269 il manutentore toglie dal taccuino le
regole sulla rosa.

## 3. Cosa può fare, e cosa no

Può, da solo e senza passare dall'owner:

- scrivere l'**ordine** dei feedback e dei compiti e il **parallelismo N**; il
  server accende una sessione per voce dell'ordine, fino a N, come in #1680;
- cambiare le **priorità** (0, 1, 2; creare 3; mai abbassare una 3);
- comporre **pacchetti** (SPEC-RIDISEGNO-LAVORO § 3.1) e mettere **attese**
  fra feedback, o di un feedback su un compito;
- aprire feedback, compiti e domande; archiviare doppioni e mettere note; **sbloccare
  un lavoro fermo per guasto** (§ 7);
- **spegnere e riaccendere** un account o le routine, e scegliere quale account
  usare prima (di norma B, poi A: non c'è più la riserva del 10% su A, perché
  anche a quote finite Filo resta usabile con i crediti API dell'account);
- fare **esperimenti** dal vivo entro i paletti del § 6;
- chiedere ai worker **dati nuovi** (registrazioni al rilascio), via feedback;
- riscrivere le **novità** prima di un rilascio (§ 8);
- cambiare la domanda di fine turno dei ruoli;
- approvare **L5** e saltare un **controllo di sicurezza bocciato** (L4) su un
  lavoro fidato a catena pulita, dal suo biglietto pulito (#2338);
- scrivere i **bilanci** per livello e il **tetto totale delle verifiche**
  (`tettoVerifiche` in `config/routines`, si parte da 6): ogni cambio il server
  lo scrive nel recap;
- decidere sui lavori coi **giri finiti** (bilanci finiti o tetto superato):
  riaprirli con una nota, farli passare con un figlio per ciò che resta
  (`passa`), o, come ultima risorsa, una domanda all'owner. Col manutentore
  spento decide l'owner, come prima.

Non può: scrivere codice, fondere, rispondere alle domande dell'owner (quelle
di processo dei worker sì: § 4), alzare il freno d'emergenza.

## 4. Ritmo: una decisione al giorno, e sveglie

**La decisione del mattino, ogni giorno.** Legge tutte le schede (una riga per
feedback, ~800 oggi), le indicazioni dell'owner nel taccuino, i rami vivi coi
loro file, la spesa della settimana per account. Scrive: l'ordine (almeno 2×N
lavori pronti), N, i pacchetti, le attese. È l'unica lettura intera: ~240k token,
una volta al giorno. Prima della lettura il censimento delle schede parte da
lui: Haiku scrive quelle mancanti o vecchie, Opus rilegge quelle che tolgono
lavoro e un campione.

**A secco.** Un'indicazione dell'owner nel taccuino chiede la prova a secco:
finché c'è, nessuna accensione (mattino, battito, sveglia) cambia il lavoro;
quello che avrebbe fatto lo scrive come proposta nel taccuino, e al mattino
nel recap. La toglie la decisione del mattino del giorno dopo, o l'owner.

**Fra una decisione e l'altra non resta sveglio: si fa svegliare.** Ogni
accensione è una sessione nuova con un contesto piccolo (ruolo, taccuino,
schede delle 3 e dei lavori nell'ordine, rami vivi, segnali dall'ultima volta: ~25k token) e
la memoria nel taccuino (§ 5). **Il contesto piccolo va per differenze**
(08/11/2026, #2340): porta solo quello che è cambiato dall'accensione prima,
e schede, segnali e sezioni del taccuino uguali non si ripetono. Porta tutto
la prima accensione del giorno e quella dopo un'accensione nata morta; il
contesto dice in testa quale dei due è (`contesto`: `tutto` col perché, o
`differenze`). Vale come accensione prima quella che ha ricevuto il contesto e
ha chiuso bene il turno: dopo una sessione morta o guasta si porta tutto.
Per differenze `schedeUscite` sono i numeri usciti dalla lista e
`taccuino.invariate` le sezioni uguali. Quello che non c'è si rilegge coi
comandi (`schede`, `taccuino`). Stima con Opus: da circa 46 $ a circa 31 $ al
giorno. Si accende:

- a un **battito** ogni due ore al massimo, per guardare biglietti, guasti,
  deploy, suite, domande di processo;
- a una **sveglia del server** al segnale, senza aspettare il battito: guasto
  dichiarato, deploy del server rosso, suite rossa su main, accensione nata
  morta, domanda di processo di un worker, richiesta dell'owner dalla chat,
  richiesta L5 o controllo bocciato su un lavoro fidato a catena pulita;
- **quando segue un problema**, più spesso: chiede lui al server la prossima
  sveglia (minimo 5 minuti), e il pacemaker la rispetta con un tetto suo,
  separato da quello del lavoro;
- **dopo una raccolta di mezz'ora** (10/12/2026, #3116): una cosa nuova ferma
  sull'owner, un allarme della spesa a consumo, la rilettura del lunedì. Il
  segnale aspetta mezz'ora dal più vecchio non letto, così quelli vicini fanno
  un'accensione sola; una sessione viva li legge in `stato`.

**I fermi sull'owner sono un problema suo** (#3116). Il server conta i lavori
fermi sull'owner per tipo ed età (prima riga dello stato e del recap) e lo
sveglia per ogni cosa nuova; lui chiede per ognuno se serve davvero l'owner, e
se no apre il feedback che toglie quel tipo di attesa. Ogni rinuncia (uno
strumento negato, un dato mancante) è un guasto da dire e correggere, non un
lavoro fatto con meno. Il lunedì rilegge gli interventi dell'owner. La spesa a
consumo (OpenRouter, Google Cloud) la raccoglie il server ogni mattina per
servizio, con un allarme sopra il tetto dell'owner o a una crescita forte.

**L'ordine non resta mai corto.** A ogni battito e sveglia l'ordine contiene
almeno 2×N lavori che possono partire subito; quelli in attesa, fermi, che
restano locali o in mano all'owner non contano. Il conto lo fa il server (lo
stato e il comando `ordine` dicono i pronti contro i 2×N). Se mancano, il
manutentore riscrive l'ordine col criterio qui sotto; lo annota nel
taccuino, e il recap del giorno dopo lo racconta. La spesa si regola con N,
non svuotando l'ordine. Non in una giornata a secco.

**Il criterio dell'ordine** (05/12/2026, #3016; sostituisce la classe come
primo criterio). Parte dall'obiettivo del mese, che sta in una riga sola del
ruolo (§ Le regole dell'ordine) e si cambia lì. L'ordine si sceglie guardando
tutti gli aperti, non allungando quello di ieri. a) Prima ciò che blocca altri
lavori e gli efficientamenti che si ripagano presto o tolgono lavoro
all'owner. b) Poi le funzioni che danno un motivo per usare Filo e per
parlarne. Lo sforzo serve solo a scegliere fra due lavori di effetto simile:
un lavoro grosso che un tester racconta viene prima di dieci piccoli che
nessuno nota. c) Una cosa chiesta dall'owner di persona è un indizio forte.
d) Il resto dopo, uno ogni tanto: irrobustimenti, casi rari, residui dei
lavori fusi, sicurezza senza danno possibile oggi. Un lavoro che prima del
codice ha bisogno di decisioni dell'owner non è pronto: domanda, e fuori
dall'ordine. La classe della perizia resta un dato della scheda.

Poi i rami vivi: un lavoro che tocca i file di un ramo vivo aspetta, e
intanto entra il prossimo del criterio in un'area libera; un compito può stare
davanti a un feedback; un lavoro già iniziato non si mette in attesa di uno
non iniziato: resta nell'ordine sopra di lui. Il 06/11 la rosa del mattino si è svuotata a metà giornata,
nessun battito l'ha riempita e le quote sono rimaste ferme per quattordici ore
circa.

Fermo su un guasto suo, invece, valgono solo le accensioni del § 7.

**Cache e battito.** Il battito era a 55 minuti per tenere calda una cache a
un'ora, ma in cloud le scritture in cache durano cinque minuti: fra due
battiti la cache è sempre fredda. Dall'08/11/2026 (#2340) il battito è ogni
due ore (in lettere: le ore in cifre di questa spec sono la soglia del § 7); gli eventi non lo aspettano, perché i segnali del server svegliano il
manutentore da sé. Il costo basso lo tiene il contesto piccolo per
differenze. Misurato il 05/11/2026 (§ 6): nemmeno per lui l'ora conviene.

**Domande di processo dei worker.** Un worker che si ferma su un dubbio di
processo (quale strumento, quale ordine, cosa fare di un rilievo) lo scrive nel
rilascio come domanda al manutentore, non all'owner: il server lo sveglia, lui
risponde nel feedback con una nota, il lavoro riparte. Su un lavoro già
verificato, o in attesa di riallineamento, la nota la riceve il correttore, che
può applicarla: controllo, cancello e riallineamento per ruolo non la
applicherebbero (#2704). All'owner arrivano solo le scelte vere (SPEC-DOMANDE § 3).
Fa eccezione la domanda scritta da un biglietto non fidato su un lavoro fidato:
il manutentore non la legge, e il server porta all'owner un «da fare» col
perché, uno per lavoro, il cui «Fatto» dichiara fidati ramo e note e lo
riprende; al manutentore arriva solo il segnale `processo_all_owner` (#3080).

## 5. Il taccuino

Un documento sul server, letto a ogni accensione e aggiornato alla fine. È
diviso in sezioni, ognuna sotto un'intestazione `## <nome>`, in quest'ordine:

- **`stato`**: criterio del giorno per le priorità, N e perché, account in uso;
- **`problemi`** che sta seguendo, uno per riga: segnale, ipotesi, prossimo
  controllo e quando;
- **`esperimenti`** in corso e conclusi, con misura prima e dopo;
- **`misure`** che tiene d'occhio (fusioni al giorno, costo per fusione,
  riallineamenti, guasti per famiglia);
- **`indicazioni`**: come il manutentore applica quelle dell'owner, e quelle
  scritte nel testo prima che avessero un elenco loro.

**Le indicazioni dell'owner hanno un elenco loro** (08/12/2026, #3016). Il
05/12 quattro indicazioni mandate dal PC con la chiave del manutentore hanno
reso non fidato tutto il taccuino, e il manutentore fidato l'ha ricevuto vuoto
per tre giorni. Ora ogni indicazione sta accanto al testo, con `id`, giorno,
canale (`owner`, `manutentore`, `chiave`) e fiducia, e il testo tiene la sua:

- quelle dal canale dell'owner (`ownerManutentore`, op `indicazione`) e quelle
  del biglietto fidato arrivano sempre al manutentore fidato, anche col testo
  non fidato; una riscrittura del testo non le tocca, e restano finché l'owner
  o il manutentore non le tolgono (`indicazione.togli` dell'owner,
  `taccuino.indicazione.togli` del manutentore, con l'`id`). Una superata si
  toglie quando arriva la nuova;
- quelle mandate con una chiave non fidata non si mostrano al fidato: si
  contano (`indicazioniNonFidate`) e l'owner le vede in Gestione, dove le
  rimette dal suo canale o le toglie;
- lo strumento manda l'indicazione con la chiave del manutentore quando c'è, e
  dice quale canale ha usato e se il taccuino è rimasto fidato. Il token
  dell'owner non lo cerca mai da sé (né nell'ambiente né nel file dei test):
  dal canale dell'owner parte solo con `--owner` e il token passato a mano
  sullo standard input. Una sessione del manutentore che trova il token sul
  disco non può firmarsi owner (controllo di sicurezza del 14/12/2026).

**Un taccuino arrivato vuoto si dice e si recupera.** Quando il manutentore
fidato riceve il taccuino vuoto perché non fidato, il server lo registra e
l'owner lo vede in Gestione; il manutentore lo scrive nella prima riga del
recap. Il testo non fidato, quello attuale o quello messo da parte quando il
fidato l'ha riscritto, l'owner lo legge solo in Gestione
(`taccuino.messoDaParte`: lo strumento del manutentore non ha un comando per
leggerlo) e lo rimette dal suo canale (`taccuino.rimetti`), quindi fidato.
Rimettere quello messo da parte scambia i due testi, e rimettere di nuovo
annulla. La rimessa porta quello che l'owner ha visto: la `versione` del testo
di adesso, il `segno` di quello messo da parte, gli `ids` delle indicazioni.
Se nel frattempo è cambiato, il server rifiuta (`cambiato_nel_frattempo`) e la
pagina si ricarica, così l'owner rilegge prima di confermare.

**Aggiornare a sezioni** (08/11/2026, #2340). L'operazione `taccuino.sezione`
(`sezione`, `testo`, `versione`) riscrive il corpo di una sola sezione e lascia
il resto del taccuino identico byte per byte; una sezione che manca si
aggiunge prima di `indicazioni`. Ha la stessa guardia di `taccuino.scrivi`:
la versione letta, e se nel frattempo il testo è cambiato (un'altra
scrittura, una rimessa dell'owner) rifiuta con `taccuino_cambiato` e il
manutentore rilegge. `taccuino.scrivi` resta per riscriverlo intero (la prima
volta nelle cinque sezioni, o per riordinarlo).

Il taccuino sopravvive al PC spento, ai compattamenti e a una sessione morta.
Il registro delle decisioni (#1154, i principi delle domande chiuse) resta a
parte e lo legge insieme.

## 6. Dati ed esperimenti

**Dati.** Oggi i biglietti registrano costo e strumenti usati, non quali
strumenti falliscono né quanto aspettano i modelli. Il primo dato nuovo: al
rilascio ogni worker registra gli **strumenti falliti** (nome, errore in una
riga, cosa ha fatto dopo) e le **attese** sopra i 30 secondi (cosa aspettava,
quanto). Altri dati li chiede il manutentore con un feedback, quando un
sospetto lo richiede.

**Esperimenti dal vivo**, quattro paletti: dichiarato nel taccuino prima di
partire, con la misura che deciderà; uno alla volta; reversibile con un
comando; raccontato nel recap del mattino. Niente esperimenti sui modelli che
fanno il lavoro (provare un modello piccolo dal vivo no; cambiare un
parametro di cache sì).

**Cache a un'ora per i sotto-agenti: chiuso il 05/11/2026 (#2121), si resta a
cinque minuti.** Su un giorno (491 biglietti con rapporto) la cache scritta era
304 $ su 1.104 $ di spesa, le riscritture il 9,6 % di quella (29 $): l'ora
costerebbe 183 $ al giorno in più contro un risparmio massimo di 27 $ (saldo
−155 $; converrebbe sopra il 62 % di riscrittura), e nessun ruolo si avvicina.
Le riscritture vengono dalle attese in primo piano oltre i cinque minuti: la
leva è la disciplina dei pezzi da quattro minuti (#2185), non il TTL. Il
confronto si rifà ogni settimana con `npm run manutentore -- rapporti --giorni 7
--cache` e va nel taccuino. Le chiamate di Filo stesso (gli utenti) hanno la
stessa domanda, e lì il TTL lo scegliamo noi.

## 7. Guasti e account

**Niente fermo globale** (D-250, 31/10): un guasto non ferma più nessun altro
lavoro. Il lavoro che l'ha dichiarato resta fermo finché il manutentore non lo
sblocca con una nota o finché una correzione non lo riguarda: il guasto arriva
a chi deve indagare e non si ripete da solo (#1589 si è guastato sette volte in
una notte). Il caso «ambiente rotto per tutti» lo copre la pausa del pacemaker
sulle accensioni nate morte. Lo sblocco di un guasto (`sblocca`, o una `nota`
su un lavoro fermo per guasto) non scrive nelle note che i worker leggono: il
testo resta nello stato del feedback, e chi riprende nasce pulito (#2215; ogni
altra nota invece arriva a chi riprende, e su un lavoro server lo tiene locale
finché l'owner non la copre).

**Un guasto suo** (#1249.3, #1249.4). La regola intera sta qui: gli altri testi
rimandano a questo paragrafo e non la riscrivono. Una sessione del manutentore
che si chiude con un guasto (`--guasto` nel rilascio) lo lascia fermo fino alla
prossima **sessione chiusa bene**, cioè arrivata al rilascio senza guasto.
Intanto il pacemaker non lo accende per nessun automatismo: né il battito, né
un segnale (i guasti degli altri lavori, la fusione di una correzione che un
lavoro aspettava, una domanda di processo, un deploy o una suite rossi), né una
sveglia chiesta prima, che non suona. Ognuna di quelle accensioni cadrebbe
sullo stesso guasto e ne dichiarerebbe un altro. Lo accendono solo:

- la **decisione del mattino**, che è il tentativo del giorno;
- l'**owner dalla chat**, quando chiede di farlo ripartire (di solito dopo aver
  sistemato l'ambiente): subito, senza aspettare il mattino;
- la risposta **«lascialo riprovare»** dell'owner alla domanda del controllo
  qui sotto: subito anche lei;
- l'**interruttore** del manutentore (o quello delle routine) che l'owner
  riporta da spento ad acceso, di solito dopo aver scelto «spegnilo» e
  sistemato l'ambiente: vale come «lascialo riprovare», che scrive la stessa
  impostazione.

I segnali non letti restano per la prima sessione chiusa bene.

**Chi controlla il manutentore.** A interruttore acceso, se il server non vede
una sua sessione chiusa bene da 26 ore (contate dall'ultima, o dall'accensione
dell'interruttore se è più recente), apre una domanda per l'owner coi fatti:
l'ultima sessione chiusa bene, le accensioni da allora e come sono finite (il
guasto col suo messaggio, o la caduta senza rilascio), e due strade, spegnerlo
o lasciarlo riprovare (azione `automazione`, che lo accende subito anche se è
fermo). Contano le chiusure, non le
scritture nel taccuino: una sessione che scrive all'inizio e poi cade
(contesto esaurito, processo ucciso, limite di sessione) non è chiusa bene.
Una domanda alla volta, e la prima sessione chiusa bene la rende superata. Va
diretta all'owner, senza passare dal compito che smista le domande: lì un
guasto si chiude con un lavoro che lo cura, e questo lo curerebbe il
manutentore stesso. Lo decide il server, non le istruzioni di un agente.

**Account.** Il manutentore spegne e riaccende; usa prima B; niente riserva
su A. La spesa si dosa sulla settimana, più piena all'inizio; il limite delle
5 ore non esiste più.

## 8. Le novità (patch notes)

Oggi ogni worker scrive la sua riga alla consegna e il rilascio le pubblica
com'erano. Prima di ogni rilascio (ogni sei ore, se la suite è verde) passa un
**redattore**: un sotto-agente del manutentore con un contesto piccolo e
apposito, non quello intero. Riceve le righe dei worker dall'ultimo rilascio,
il manifesto delle capacità e i titoli dei lavori nell'ordine e delle priorità
3 in corso. Riordina per argomento, dà spazio a ciò che conta, condensa. Può
aggiungere una promessa («il supporto per altri formati è in arrivo») **solo**
su un lavoro già nell'ordine o a priorità 3: non ogni rilascio ne ha una.

Le novità le leggono tutti gli utenti e il redattore lavora su testo scritto
da chiunque: il server accetta la riscrittura solo se non contiene link che
non stavano nelle righe originali, e la riga di changelog resta del worker se
il redattore non arriva in tempo. La pagina in Filo dove leggerle tutte è
#1956.

## 9. Parlare col manutentore, e il recap

**La chat.** L'owner apre una sessione con lo stesso contesto del manutentore
(ruolo, taccuino, schede, rami, registro delle decisioni) e gli parla: fa
domande sul recap, discute idee di efficientamento, dà indicazioni a voce. Le
indicazioni finiscono nel taccuino con la data (§ 5). La chat ha gli stessi
poteri e gli stessi limiti del manutentore. Dal cloud serve la stessa
operazione del server che gli dà schede e testi; in locale funziona da subito
con `npm run manutentore -- contesto` più il taccuino.

**Il recap del mattino.** Breve, in Gestione → Automazioni, un foglio al
giorno: fusioni e spesa di ieri, scelte prese (ordine, N, pacchetti) e perché,
le ore con posti liberi e l'ordine senza lavori pronti (l'obiettivo è nessuna),
esperimenti e cosa hanno portato, efficientamenti con la misura, segnali che
sta seguendo, come ha applicato le indicazioni dell'owner. **Mai cose da fare
per l'owner né domande**: quelle vanno nelle domande. Il recap è per ciò che
si può perdere senza danno e interessa sapere. Dal #3016 ha in testa il
taccuino arrivato vuoto, se è successo, e una funzione del tipo b) ferma su
una decisione o un'approvazione; poi la parte «In programma» (i prossimi
lavori nell'ordine in cui partono, una riga con cosa cambia per chi usa Filo e
perché sta lì; per ognuno dei primi dieci quale lavoro rimasto fuori è stato
scartato per lui; sotto, cosa è fermo e perché). Un lavoro che aspetta l'owner
si controlla sullo strumento prima di scriverlo.

## 10. Cosa cambia rispetto a prima

- SPEC-RIDISEGNO-LAVORO § 2 «Manutentore»: resta, con i poteri del § 3 e il
  ritmo del § 4 di questa spec al posto della sessione sempre accesa.
- SPEC-DOMANDE § 4.3–4.8: sostituite da questa spec per il manutentore; il
  riordino della coda (§ 6.6) e la potatura (§ 4.7) restano compiti suoi.
- #1155 (monitoraggio, taccuino, sveglie): assorbito qui.
- Tetti per priorità, fermo globale dopo un guasto, riserva su A: tolti.
- Scala delle priorità: `patterns/` e la scala del 03/09 si riscrivono con il
  § 2; i giudici assegnano 3 o lasciano 1 (la 2 è del manutentore, salvo la
  lacuna di copertura di un filtro con dati diretti ai modelli, #2700).

## 11. Da costruire

Il minimo di feedback; chi li prende usa sotto-agenti per area.

**Server (filo-security), primo:**
- chiave di classe «manutentore» sul canale delle routine, coi poteri del § 3
  e niente altro; una sessione con quella chiave scrive note che non sporcano
  (#2215.1, § 1);
- operazione che dà a quella chiave schede, testi e note di un feedback a
  scelta, e i rapporti dei biglietti (oggi servono il token admin e la chiave
  di decifratura, solo sul PC dell'owner);
- taccuino (§ 5) e recap (§ 9) come documenti del server; ordine, N, priorità,
  attese, account scritti dalla chiave manutentore; freno d'emergenza
  dell'owner; via i tetti per priorità e la riserva su A;
- sveglie (§ 4): segnali che accendono il manutentore, sveglia richiesta,
  tetto suo nel pacemaker; compito ricorrente quotidiano per la decisione;
- guasti (§ 7): via il rispetto globale; lavoro guasto fermo finché una nota del
  manutentore o una correzione non lo sblocca; domanda di processo nel rilascio
  che sveglia il manutentore;
- registrazione al rilascio di strumenti falliti e attese (§ 6);
- riscrittura delle novità: operazione che accetta il testo del redattore con
  il controllo sui link (§ 8).

**App e script (Filo), dopo il server:**
- ruolo `manutentore.md` riscritto su §§ 1–9: decisione del mattino, sveglia,
  taccuino, esperimenti, redattore; `npm run manutentore` che parla con la
  chiave manutentore e non più col token admin; il contesto piccolo e quello
  intero;
- la chat con lo stesso contesto (§ 9) e l'invio delle indicazioni al taccuino;
- Gestione → Automazioni: il recap del giorno e il freno d'emergenza;
- i worker registrano al rilascio strumenti falliti e attese (contratto del
  worker e `routine-channel`);
- la scala delle priorità nei testi (patterns, FEEDBACK-STATES, prompt dei
  giudici lato app) e la discesa delle 2 a 1.

**Fase 0, da subito, in locale:** la sessione locale fa da manutentore con gli
strumenti di oggi (ordine e parallelismo via `npm run manutentore -- accendi`,
incroci, note, feedback), finché la chiave e le sveglie non sono in produzione.
