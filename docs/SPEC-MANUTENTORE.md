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
(decisione dell'owner dell'08/11) salta un controllo di sicurezza bocciato
(L4) sui lavori fidati a catena pulita, solo dal suo biglietto pulito; i
workflow di filo-security, i segreti e le regole dei rami, gli ambienti e i
prompt delle sessioni, le chiavi, i lavori a catena sporca e le sue stesse
guardie (la prova di tenuta e le regole delle sue approvazioni, elenco dei
riservati compreso, #2338.3) restano all'owner.
L5, il controllo sui file toccati prima di una fusione, non è più suo
(#3314, decisione dell'owner del 16/12/2026 su D-464): un lavoro fidato coi registri puliti (ramo dell'app e, in
un lavoro server, ramo del server) lo fonde la regola del cancello, che
registra i file protetti nel recap del mattino; i non fidati, le catene sporche
e i `.github/` di filo-security aspettano l'owner.
Una regola sola su chi decide, per le tre operazioni (L4, `passa`, bilanci e
tetto) e per i loro elenchi: il biglietto pulito del manutentore, mai
un biglietto sporco né una chiave. La nota di un controllo bocciato porta la
fiducia di chi l'ha scritta: scritta da un non fidato, al manutentore arriva il
solo fatto (numero e ramo) e su quel lavoro decide l'owner.

Modello: **Opus** a sforzo high (scelta dell'owner del 4 novembre: Fable
consuma più in fretta il limite settimanale, quello che ferma le routine, e ha
un suo tetto dentro il limite comune).

## 2. La priorità come posto

Dalla fila (SPEC-FILA, decisa dall'owner l'8 e il 9 dicembre 2026) la priorità
non è un grado di importanza: dice dove sta il feedback. 3 emergenza, davanti a
tutto (la toglie solo l'owner); 2 la fila, in ordine di ingresso, fra 150 e 200
lavori; 1 fuori dalla fila, «da giudicare» o «fermo» col motivo; 0 catalogo.
Chi parte lo decide il server, coi posti liberi e i file dei lavori in corso
(SPEC-FILA § 2); cosa entra in fila lo decide l'agente del giro di lettura col
criterio dell'owner, che sta nel suo ruolo (`routines/roles/giro-lettura.md`).
Al manutentore restano i numeri della fila e i giri da lanciare (§ 4).

Prima della migrazione (SPEC-FILA § 4) l'interruttore della fila è spento e il
server legge ancora l'ordine scritto: il manutentore non lo riscrive, lancia la
prova a secco e chiede il sì dell'owner. Una settimana dopo l'accensione senza
ritorni apre il lavoro che toglie l'ordine scritto a mano da server e
strumenti.

Finché il server legge l'ordine scritto valgono le regole di #2970. Una 3
sveglia subito il manutentore (`priorita_tre`), che la mette in cima
all'ordine dove non incrocia i lavori in corso, se serve con un'attesa;
dall'ordine parte oltre N. Fuori dall'ordine parte da sola solo dopo l'attesa
di Automazioni (`treAttesaMinuti`, 30 di partenza), con un allarme in
Gestione; fra due 3 vale l'incrocio sui file (FEEDBACK-STATES.md, la scala;
#2680). Una priorità **mai assegnata** non è uno 0 ma una dimenticanza: il
manutentore la assegna a ogni giro (`stato` → `senzaPriorita`, deposito
compreso); nella scheda è `null` con `prioritaMaiScritta`, in Gestione un
trattino, nella coda per urgenza vale 1. Il manutentore cambia anche una
priorità da 0 a 2 messa dall'owner (confermato dall'owner il 07/12/2026): la
scelta dell'owner protegge dai giudici automatici, non da lui. Una 3 resta
intoccabile.

**Tetti.** I tetti per priorità di oggi (6 lavori a priorità 3 insieme, 4 a
priorità 2) spariscono: li sostituiscono le priorità 3 che passano N e il
**parallelismo N** scritto dal manutentore per il resto. Resta un solo freno
d'emergenza dell'owner in Gestione → Automazioni: il massimo di sessioni
insieme (default 20), che il manutentore non può alzare. Restano la pausa
crescente del pacemaker sulle accensioni nate morte e il tetto sulle richieste
al minuto.

## 3. Cosa può fare, e cosa no

Può, da solo e senza passare dall'owner:

- scrivere il **parallelismo N** e lanciare i **giri di lettura** (SPEC-FILA
  § 3), che ne applica l'esito a scelte fisse; i doppioni e le unioni sulla
  fila li trova l'agente dei doppioni del giro (§ 3.6) e li applica lo stesso
  esito;
- la **migrazione** alla fila (SPEC-FILA § 4): la prova a secco, i lotti dopo
  il sì dell'owner, i giri della migrazione, l'accensione e il ritorno indietro;
- cambiare le **priorità** (0, 1, 2 sotto il tetto della fila; creare 3; mai
  abbassare una 3);
- comporre **pacchetti** (SPEC-RIDISEGNO-LAVORO § 3.1) e mettere **attese**
  fra feedback, o di un feedback su un compito;
- **dividere** prima che parta un lavoro fidato che dalla spec supera il tetto
  del pacchetto (circa 1.000 righe o 15 file): un feedback per pezzo, ognuno
  che si consegna e si prova da solo sotto il tetto, legati con le attese dove
  uno ha bisogno dell'altro, e l'originale archiviato sull'ultimo pezzo (#2792:
  #2555, tre volte il tetto, costò 271 $ contro 19 $ di media). Uno non fidato
  parte intero; uno già partito lo porta avanti il suo piano. Le stime
  sbagliano, e per questo le sessioni compattano anche a circa 400 mila token;
- aprire feedback, compiti e domande; archiviare doppioni e mettere note; **sbloccare
  un lavoro fermo per guasto** (§ 7);
- **spegnere e riaccendere** un account o le routine, e scegliere quale account
  usare prima (di norma B, poi A: non c'è più la riserva del 10% su A, perché
  a quota finita l'owner usa l'app Filo coi crediti API dell'account; le
  routine invece a quota finita si fermano, su A come su B);
- dire al server che l'owner ha **resettato** la settimana di un account
  (`reset <A|B>`, lo stesso gesto di Gestione → Crediti, #2884);
- fare **esperimenti** dal vivo entro i paletti del § 6;
- chiedere ai worker **dati nuovi** (registrazioni al rilascio), via feedback;
- cambiare la domanda di fine turno dei ruoli;
- saltare un **controllo di sicurezza bocciato** (L4) su un lavoro fidato a
  catena pulita, dal suo biglietto pulito (#2338); dopo il salto la fusione non
  chiede altro (#3314);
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

**La decisione del mattino, ogni giorno.** Legge i numeri della fila (quanti
lavori, quanti giorni, quanti feedback a 1 per motivo, i fermi sull'owner, gli
incagliati), le indicazioni dell'owner nel taccuino e la spesa della settimana
per account. Decide N e i giri di lettura da lanciare, poi scrive il recap. Le
schede non le legge più tutte: le scrive e le aggiorna l'agente che legge, a
ogni giro (SPEC-FILA § 3.5).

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
- a una **sveglia del server** al segnale, senza aspettare il battito: fusioni
  ferme, guasto dichiarato, deploy del server rosso, suite rossa su main, accensione nata
  morta, domanda di processo di un worker, richiesta dell'owner dalla chat,
  controllo bocciato su un lavoro fidato a catena pulita;
- **quando segue un problema**, più spesso: chiede lui al server la prossima
  sveglia (minimo 5 minuti), e il pacemaker la rispetta con un tetto suo,
  separato da quello del lavoro;
- **dopo una raccolta di mezz'ora** (10/12/2026, #3116): una cosa nuova ferma
  sull'owner, un allarme della spesa a consumo, la rilettura del lunedì. Il
  segnale aspetta mezz'ora dal più vecchio non letto, così quelli vicini fanno
  un'accensione sola; una sessione viva li legge in `stato`.

**Le fusioni scorrono è il primo numero** (24/12/2026, #3843). Lavori pronti e
nessuna fusione sull'app da un'ora, o sul server da tre, e il server lo sveglia
subito e ogni ora finché dura; dopo due ore apre un allarme in Gestione, che si
chiude da solo alla prima fusione. Le quattro soglie sono in `config/routines`,
`fusioniFerme` (`appMin`, `serverMin`, `allarmeMin`, `ripetiMin`, in minuti).
Da ferme il manutentore fa solo quello: prova la causa e indica un lavoro alla
volta per la **corsia di sblocco** (`corsia <N>`), solo fidato e già oltre
verifica e controllo di sicurezza. La corsia cambia il posto in fila, mai i
controlli; scade dopo un giorno, e il server la scrive nel recap.

**I fermi sull'owner sono un problema suo** (#3116). Il server conta i lavori
fermi sull'owner per tipo ed età (seconda riga dello stato, prima del recap) e lo
sveglia per ogni cosa nuova; lui chiede per ognuno se serve davvero l'owner, e
se no apre il feedback che toglie quel tipo di attesa. Ogni rinuncia (uno
strumento negato, un dato mancante) è un guasto da dire e correggere, non un
lavoro fatto con meno. Il lunedì rilegge gli interventi dell'owner. La spesa a
consumo (OpenRouter, Google Cloud) la raccoglie il server ogni mattina per
servizio, con un allarme sopra il tetto dell'owner o a una crescita forte.

**La fila fra 150 e 200 lavori** (SPEC-FILA § 3.1, numeri in
configurazione). A ogni controllo, al mattino e a ogni battito, il manutentore
conta i lavori in fila, senza rileggere i feedback; se sono pochi lancia giri di
lettura uno dopo l'altro, finché la fila torna nella fascia o non resta niente
da giudicare. Quanti giri e quando lo decide lui; quali feedback entrano e in
che ordine lo decide l'agente che legge. Con la fila corta e niente da
giudicare lancia un giro sul catalogo (§ 2.8). La spesa si regola con N. Non in
una giornata a secco.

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

**Il no del controllo automatico dei comandi** (#3331). Quello della modalità
automatica delle sessioni cloud va nei Ricevuti dell'owner, e `sblocca` non lo
tocca: i no per sicurezza li guarda lui (D-511). Fa eccezione, e ferma il lavoro come un guasto, il no col motivo in un
elenco chiuso sul server (cancellazioni che restano nel contenitore) o senza un
giudizio (servizio giù, azione non valutata). Un motivo assente o sconosciuto, o
una regola nominata accanto, vanno all'owner. Ognuno che passa di qui lascia una
riga del server nel recap; al terzo di fila sullo stesso lavoro la domanda va
dritta all'owner, senza smistamento.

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
  impostazione;
- il segnale delle **fusioni ferme** (#3843), subito e ogni ora finché durano:
  da ferme non arriva su main nemmeno la correzione del suo guasto.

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
su A. La spesa si dosa sulla settimana, più piena all'inizio; sugli account
dell'owner il limite delle 5 ore non c'è, e una sessione che non parte non si
spiega mai così. Sopra il 100% stimato un account fa un lavoro alla volta
finché la quota non si misura (#2884).

## 8. Le novità (patch notes)

Ogni worker scrive la sua riga alla consegna. Prima di ogni rilascio (ogni sei
ore, se le prove importanti sono verdi) passa il **redattore**: un compito
ricorrente, `novita`, che riordina le righe per argomento, dà spazio a ciò che
conta e condensa. Il suo strumento è `node scripts/redattore.mjs`; le istruzioni
stanno nel repo del server, e cadenza, modello e interruttore in Routine →
Compiti ricorrenti.

**Gira fuori dall'ambiente dei riservati** (#2184). Le novità arrivano a tutti
gli utenti, e chi ha letto dati privati non scrive testo pubblico: prima il
redattore era un sotto-agente del manutentore, acceso dai riservati, e il server
rifiutava ogni sua consegna. Il server lo dà solo alle altre routine, anche a
quelle che i compiti non li prendono, e la sua operazione
(`novita.consegna`) vale solo lì.

**Legge il repo e basta**: le righe dei worker del commit che la pubblicazione
costruirà (l'ultimo di main con le prove importanti verdi) e il manifesto delle
capacità. I titoli dei feedback sono dati riservati e non li riceve, quindi non
fa promesse su lavori in corso: una riga che non nasce da righe dei worker non
parte. Con una riga sola, o la versione già uscita, chiude senza scrivere.

Il server accetta la riscrittura solo se non contiene link né segnalazioni che
non stavano nelle righe originali. La pubblicazione la mette al posto delle
righe lette, e una riga fusa dopo resta accanto; dalla sua prima lettura, o
uscita la versione, non si cambia più. Se il redattore non arriva in tempo
escono le righe dei worker. La pagina in Filo dove leggerle tutte è #1956.

## 9. Parlare col manutentore, e il recap

**La chat.** L'owner apre una sessione con lo stesso contesto del manutentore
(ruolo, taccuino, schede, rami, registro delle decisioni) e gli parla: fa
domande sul recap, discute idee di efficientamento, dà indicazioni a voce. Le
indicazioni finiscono nel taccuino con la data (§ 5). La chat ha gli stessi
poteri e gli stessi limiti del manutentore. Dal cloud serve la stessa
operazione del server che gli dà schede e testi; in locale funziona da subito
con `npm run manutentore -- contesto` più il taccuino.

**Il recap del mattino.** Breve, in Gestione → Automazioni, un foglio al
giorno: la lunghezza della fila in lavori e in giorni, quanti feedback a 1 per
motivo (da giudicare, fermi), i fermi sull'owner con l'età, i lavori
incagliati, i lavori divisi con in quanti pezzi; poi fusioni e spesa di ieri, N e i giri lanciati, esperimenti e
cosa hanno portato, efficientamenti con la misura, segnali che sta seguendo,
come ha applicato le indicazioni dell'owner. **Mai cose da fare per l'owner né
domande**: quelle vanno nelle domande. Il recap è per ciò che si può perdere
senza danno e interessa sapere. Ha in testa il taccuino arrivato vuoto, se è
successo. Un lavoro che aspetta l'owner si controlla sullo strumento prima di
scriverlo.

## 10. Cosa cambia rispetto a prima

- SPEC-RIDISEGNO-LAVORO § 2 «Manutentore»: resta, con i poteri del § 3 e il
  ritmo del § 4 di questa spec al posto della sessione sempre accesa.
- SPEC-DOMANDE § 4.3–4.8: sostituite da questa spec per il manutentore; il
  riordino della coda (§ 6.6) e la potatura (§ 4.7) restano compiti suoi.
- #1155 (monitoraggio, taccuino, sveglie): assorbito qui.
- Tetti per priorità, fermo globale dopo un guasto, riserva su A: tolti.
- Scala delle priorità: `patterns/` e la scala del 03/09 si riscrivono con il
  § 2; dei giudici solo quello di design mette una 3, a un'emergenza (#3431).
- Dalla fila (#3043): escono le regole dell'ordine, il conto dei pronti contro
  il parallelismo, il censimento delle schede al mattino e il criterio di
  scelta (che passa al ruolo dell'agente che legge).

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
  taccuino, esperimenti; `npm run manutentore` che parla con la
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
