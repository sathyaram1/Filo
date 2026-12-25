# Autorità delle routine: biglietti al posto della cassetta postale

Spec dell'owner, 2026-08-16. Sostituisce il trasporto delle decisioni su git
(`feedback-triage/`, la GitHub Action, l'applier locale) con un canale
autenticato verso il server, e sposta l'autorità dalle macchine che ospitano un
LLM al server.

Non è un lavoro di sicurezza teorico: nasce da tre difetti **verificati** il
15-16 agosto 2026, tutti nello stesso punto del sistema.

---

## 1. Cosa è rotto adesso

**a) La cassetta postale è pubblica.** Le decisioni sui feedback viaggiano come
file dentro il repo, che è pubblico. Le note — cioè i report scritti per l'owner
— ci passano **in chiaro**, e restano nella storia anche dopo che il file è stato
consumato. Lo stesso canale trasporterà, prima o poi, la chiusura di un fix di
sicurezza: la descrizione di cosa non funzionava, pubblicata prima che la
correzione arrivi sui computer degli utenti.

**b) La validazione dei passaggi di stato non gira.** Chi applica le decisioni
controlla che la transizione sia legale per chi la chiede. Per farlo deve leggere
lo stato attuale del feedback, che è cifrato dal 25 giugno. L'automatismo su
GitHub ha solo la credenziale per scrivere, non la chiave per leggere: non riesce
mai a sapere da dove sta partendo e, per prudenza, **applica lo stesso**. Nel
cammino automatico — l'unico che gira sempre — resta in piedi solo il controllo
di forma.

**c) I segreti stanno dove li vede chi non dovrebbe.** La chiave di lettura dei
feedback viene passata nel prompt dell'orchestratore, ma il token dell'account
robot sta nell'**ambiente**, e l'ambiente lo eredita ogni worker: con quello si
leggono le chiavi API a pagamento dell'owner. E i worker leggono tutto il giorno
testo scritto da sconosciuti.

C'è un filo comune fra (b) e la falla del feedback #476: **una scelta di
cifratura sta accecando i controlli, non gli estranei.**

---

## 2. I principi

1. **Chi legge testo non fidato non tiene segreti che valgono.** Un worker può
   essere manipolato da un feedback scritto apposta: quello che ha in mano deve
   valere il minimo indispensabile.
2. **Un segreto, un potere.** Chiavi separate per cose separate, così una fuga
   non costa tutto e si revoca una senza spegnere le altre.
3. **L'autorità sta sul server, non sulla macchina.** Qualunque programma locale
   che concede permessi può essere chiamato dall'LLM che gli sta accanto: stessa
   shell, stesso utente. Il permesso deve nascere dove l'LLM non arriva.
4. **Ognuno riceve solo il suo lavoro.** Non "gli si dice di non guardare il
   resto": il resto non gli viene proprio consegnato, e non ha la chiave per
   andarselo a prendere.
5. **In dubbio ci si ferma** (coerente con l'interruttore delle routine): se il
   server non risponde, il giro non lavora. Meglio un giro saltato che un giro
   che scrive senza controlli.
6. **Una sessione, una fiducia** (#1419). Dentro lo stesso contenitore i worker
   girano con lo stesso utente: uno può leggere i file dell'altro, compresi il
   biglietto e la parola d'ordine (§ 3). Il server tratta i biglietti della
   stessa sessione cloud come un gruppo solo:
   - quando uno si sporca, nato così o sporcato dopo, si sporcano anche i
     fratelli vivi e i loro token del server vengono revocati;
   - una sessione che ha avuto un biglietto sporco non ne riceve altri
     (`sessione_finita`): il clone del giro resta lo stesso fra un worker e
     l'altro, e chi viene dopo eseguirebbe quello che lo sporco ha lasciato;
   - una richiesta di biglietto senza sessione non aggira la regola: il
     biglietto nasce sporco.

   Prove: `functions/test/fiducia-sessione-1419.test.js` del server.

---

## 3. Chi tiene cosa

| Attore | Cosa ha | Cosa può farci |
|---|---|---|
| **Orchestratore** (sessione schedulata) | una **parola d'ordine**, solo nel prompt, mai nell'ambiente | chiedere un biglietto per il worker che sta per far partire. Nient'altro |
| **Worker** (l'istanza che lavora) | un **biglietto** monouso, opaco | ottenere il proprio lavoro, battere il cuore, consegnare, rilasciare |
| **Server** | la chiave privata dei feedback in **cassaforte** (Secret Manager) + accesso al database | scegliere il lavoro, decifrare, validare, scrivere |
| **Owner** | le sue credenziali admin, come oggi | tutto, dalla dashboard |
| **Manutentore** (#1961) | una parola d'ordine di classe `manutentore` | gli ordini del manutentore (`routineManutentore`): mai fusioni, L5, codice, risposte all'owner. Ruolo fidato (#2215.1): le sue note non sporcano i lavori; feedback, domande e compiti che apre nascono non fidati |
| **Owner da una sede non fidata** (#2011) | una parola d'ordine di classe `owner-non-fidato` | i poteri del manutentore più le domande per l'owner tranne quelle dell'addetto comunicazioni (`chiaveDomande`, il contratto di `ownerDomande`): leggere, rispondere, archiviare, riaprire. Mai fusioni, L5, chiavi, interruttori, «segna fidato», abbassare o archiviare una priorità 3, bilanci. Scrive non fidato, e la risposta porta il segno della chiave (Gestione, recap del mattino) |

Una parola d'ordine **per routine schedulata**: si revoca la singola, e nel
registro del server si vede quale ha fatto cosa. Se una macchina va persa,
l'owner revoca la sua con `npm run routine:chiavi -- revoca <nome>`
(`npm run routine:chiavi -- elenco` per i nomi, `crea` per la sostituta).

**La parola d'ordine non è fuori portata del worker.** Sta nel prompt della
sessione, quindi nel transcript su disco, leggibile dallo stesso utente che fa
girare i worker. Un worker sporco può chiedere da sé un biglietto nuovo: per
questo la fiducia si condivide per sessione (§ 2, principio 6), con il limite
detto in § 7.

**La chiave di lettura sparisce dalle macchine delle routine.** È il cambiamento
più importante di tutta la spec: oggi vive in tante copie, su computer che
leggono testo ostile; domani in una sola, in una cassaforte.

---

## 4. Il flusso

```
orchestratore ──(parola d'ordine)──▶ server          "un biglietto, per favore"
              ◀──(biglietto opaco)──                  il server sceglie il lavoro,
                                                      prende il semaforo, lega il
                                                      biglietto a: feedback, ruolo,
                                                      ramo, semaforo
      │
      └─▶ spawna il worker, passandogli SOLO il biglietto

worker ──(biglietto)──▶ server                        "qual è il mio lavoro?"
       ◀──(payload del ruolo)──                        già decifrato, solo il suo

worker ──(biglietto + battito)──▶ server              tiene vivo il semaforo
worker ──(biglietto + intento)──▶ server              "verdetto: passa" / "fatto" / …
       ◀──(accettato | rifiutato)──                    validato dal server
worker ──(biglietto)──▶ server                        rilascio a fine lavoro
```

Punti non negoziabili del flusso:

- **L'orchestratore non sa su cosa si lavorerà.** Chiede un biglietto, non un
  feedback. È ciò che tiene il testo dei feedback fuori dal suo contesto: se lo
  vedesse, sarebbe manipolabile anche lui, e la parola d'ordine ce l'ha lui.
- **Il biglietto si lega al lavoro nel momento in cui il server sceglie**, non
  quando il worker chiede. Un biglietto vale per un semaforo solo.
- **La scelta del lavoro si sposta sul server.** Oggi è il dispatcher, che è già
  codice deterministico su uno stato leggibile: è il candidato ideale a girare
  dove nessun LLM lo può influenzare.
- **La durata sta nel semaforo, non nel biglietto.** Sessioni lunghe: il battito
  tiene vivo il semaforo. Sessione morta: il semaforo scade, il biglietto muore
  con lui. Nessun numero da indovinare sulla durata dei lavori.
- **Una richiesta ripetuta non prende un secondo lavoro** (#3894). La richiesta
  di biglietto porta un id a caso, uguale in tutti i suoi tentativi: se la prima
  risposta si è persa, il server ridà il biglietto già scritto e mai aperto, solo
  a chi ripresenta lo stesso id dalla stessa sessione con la stessa parola
  d'ordine. Un biglietto che nessuno apre entro otto minuti è morto e libera
  subito il suo lavoro; l'ora di silenzio vale da quando il lavoro è aperto.
- **Il battito lo avvia lo strumento, non chi lavora** (dal 2026-08-22). Il
  comando c'era dal primo giorno e non lo lanciava nessuno, perché non stava in
  nessuna ricetta: il primo lavoro lungo davvero è morto alla consegna con
  `dead_ticket`, venti commit spinti e nessun esito registrato. Lo avvia
  `dispatch` in sottofondo quando riceve il biglietto (`lib/routine-beat.mjs`),
  come già fa col marcatore del biglietto e per lo stesso motivo: quello che
  deve succedere sempre non si chiede a chi lavora.
- **Gli strumenti del giro non vengono dal ramo che il giro lavora**
  (dal 2026-08-24, `scripts/lib/tools-pin.mjs`). Un giro apre il ramo del
  feedback su cui deve lavorare, e da quel momento ogni file del progetto è
  quello del ramo: strumenti e ricette dei ruoli compresi. Un ramo aperto giorni
  prima riporta indietro anche le correzioni già in produzione, in silenzio —
  quel codice semplicemente non fa la cosa nuova, e non c'è nessun errore da
  leggere. È costato un'ora di lavoro il giorno dopo aver pubblicato il battito
  automatico, che sul ramo del 22 non esisteva. Il preflight, che gira per primo
  e sulla versione aggiornata, COPIA strumenti e ricette fuori dal progetto; da
  lì in poi il giro esegue quella copia e i comandi nelle ricette vengono
  riscritti col percorso intero. È lo stesso principio del biglietto e del
  battito: **lo strumento che sorveglia il lavoro non può essere la stessa cosa
  che il lavoro modifica.**
  - RESIDUO NOTO: gli **hook** (`.claude/hooks/*.sh`: salvataggio automatico e
    guardia sul ramo) restano quelli del ramo, perché li invoca l'ambiente che
    ospita la sessione, non i nostri strumenti. Un ramo aperto giorni fa usa
    ancora la versione vecchia del trasporto del lavoro. Non è richiudibile con
    la copia: un rimedio scritto oggi non esisterebbe comunque sul ramo di
    allora. Si chiude solo quando quei rami si esauriscono.
  - RESIDUO NOTO: la copia va in una cartella temporanea con un nome fisso, che
    viene rifatta a ogni giro. Due giri sulla STESSA macchina si
    sovrascriverebbero; in cloud ogni giro ha il suo contenitore, quindi oggi
    non capita, e se capitasse il guasto sarebbe rumoroso (file non trovato),
    non silenzioso.
- **Il battito prova che la sessione è viva, non che produce.** Un'istanza
  bloccata in un giro a vuoto batte come una che lavora. Per quello il recupero
  degli arenati (FEEDBACK-STATES.md §6a) legge DUE segnali e non li confonde: il
  semaforo dice chi è vivo, la data dell'ultimo commit dice se il lavoro avanza
  (e la chiede il server a GitHub, non la dichiara la sessione). Chi ha il semaforo
  vivo non si sfratta — costerebbe il giro a un lavoratore onesto, che è il
  guasto che questa spec viene a togliere — e resta comunque limitato dal tetto
  duro di otto ore del semaforo stesso.

---

## 5. Cosa controlla il server, a ogni consegna

1. **Il biglietto esiste ed è vivo** (semaforo ancora suo, non rilasciato, non
   scaduto).
2. **Il feedback è il suo.** Il numero del feedback non viene dal messaggio: il
   server lo legge dal biglietto. Chiedere qualcosa su un altro feedback non è
   "rifiutato", è **impossibile da esprimere**.
3. **Il ruolo permette quell'azione.** Quali azioni tocchino a chi, e in
   quale ordine, sta nella spec del giro fuori dal repo pubblico; qui stanno
   le regole che il server applica sul BIGLIETTO. Un biglietto che ha
   consegnato una correzione (`fixed`) non registra più verdetti su quel
   lavoro, qualunque cosa succeda dopo — anche dopo la critica di un altro
   biglietto, o dopo uno stop e la rimessa in coda (una correzione la prova
   sempre un ALTRO biglietto: rifiuto `self_review`, a registro; il server
   ricorda TUTTI i biglietti che hanno corretto, non l'ultimo). Un lavoro già passato, in attesa del controllo di sicurezza,
   non ha un giro aperto: una critica lì è respinta senza scrivere niente
   (`illegal_transition`). Una seconda critica dallo stesso biglietto è
   rifiutata qualunque esito abbia avuto la prima (la critica registrata non
   si modifica più, e un giro non si paga due volte). L'identità del giro è
   il BIGLIETTO (la sua impronta), non il semaforo del feedback, che è lo
   stesso per tutti i biglietti emessi su quel feedback: un biglietto nuovo
   giudica sempre. Non chiude feedback e non ne apre (dal 2026-09-05,
   feedback #561): i feedback derivati li apre il server, come dice
   `FEEDBACK-STATES.md` §3. Sono respinti, prima di scrivere qualsiasi
   cosa: una critica vuota (nessun rilievo e nessun riassunto), un verdetto
   senza lo sha del commit provato (in ogni forma), una critica coi livelli
   scritti fuori posto (`Rilievo [2]: …` non è un rilievo), una consegna il
   cui elenco strutturato dei rilievi non combacia col testo della critica
   (l'esito si calcola dal TESTO registrato, letto dal server con lo stesso
   lettore dello strumento; l'elenco può solo confermarlo), e una critica su
   un feedback che non è in verifica (già a decidere). Un risolutore
   consegna, non si auto-approva. Lo stesso vale per il verdetto del
   controllo di sicurezza: porta lo sha del commit controllato, e senza
   quello è un «passato» che parla di un ramo invece che di un contenuto
   (vedi "un esito vale per la versione esaminata", §11).
4. **Il ramo combacia** con quello legato al biglietto.
5. **La macchina a stati** autorizza il passaggio, letto dallo stato **vero**
   (il server la chiave ce l'ha: è il controllo che oggi non gira mai).
6. **Il tetto**: quante consegne al minuto per biglietto e per routine. Una
   routine impazzita trova una porta chiusa, non un database gonfio.

Ogni rifiuto va **registrato e visibile all'owner**: un worker che prova azioni
fuori dal suo perimetro è il segnale che qualcuno l'ha manipolato, ed è
esattamente ciò che si vuole scoprire.

---

## 6. Cosa riceve ogni ruolo

L'isolamento fra i ruoli esiste già oggi nel dispatcher, ma è una **consegna**:
il worker ha la chiave e i feedback sono leggibili da chiunque, quindi ciò che
non gli viene dato se lo può prendere. Spostando la decifratura sul server
diventa un **muro**.

| Ruolo | Riceve | NON riceve |
|---|---|---|
| `new-work` | il testo del suo feedback; il ramo, se il biglietto ne ha già uno (lavoro ripartito sullo stesso biglietto, #1632) | — |
| `fixer` | il feedback e la critica di riallineamento che il server scrive a ogni fusione fermata (un conflitto, o gli unit rossi sul risultato della fusione con il loro elenco: chi riallinea li elenca nel report e non li corregge, #1204) | i rilievi di una verifica |
| `verifier` | il **sintomo** (il feedback), il ramo, la serie delle critiche passate coi livelli; **dopo** aver scritto la critica, nella verifica piena, i rilievi del sotto-agente che legge il diff con la richiesta davanti (`lettura-diff.md`, #1363: la registrazione rifiuta la critica senza la sua ricevuta); **dopo** aver registrato la critica, la risposta del server (feedback #561) | il diff, il report di chi ha risolto, la risposta del server prima della critica |
| `secaudit` | **solo ramo e diff** | qualunque campo del feedback |
| `risposta` | la **sua domanda** (conversazione e note per gli agenti, allegati dell'owner aperti), numero, stato e priorità dei feedback che nomina; il registro delle decisioni solo nell'ambiente dei riservati (SPEC-DOMANDE § 3.5) | testi di feedback, diff, rami; nessun passaggio di stato, nessuna azione di consenso |
| `smistamento` | la **sua domanda** appena nata (note per gli agenti comprese), il feedback da cui viene con conversazione e note, numero, stato e priorità dei feedback che nomina; le altre domande vive sullo stesso lavoro, il testo di quelle riservate e il registro delle decisioni solo nell'ambiente dei riservati (SPEC-DOMANDE § 3.5, #1790, #1928.2) | diff, rami; le azioni fuori da `guasto`, `ricevuti`, `automatica` e `pubblica`; nessuna azione di consenso |

Delle note di un feedback chi lo lavora riceve solo la spec di un pacchetto nato
prima di #2033 (FEEDBACK-STATES.md § 3a, #2038): i turni «SPEC DEL PACCHETTO»,
come ultimo dei `documents`, a `new-work`, `fixer` e `verifier`; mai a
`secaudit`, che del feedback non riceve niente.

**L'ambito della verifica.** Il payload del `verifier` porta `scope`, deciso dal
server:

- `pieno` (o assente): la verifica larga, col testo `verifier.md`; è quella
  della classe a cui l'owner ha dato «verifiche in catena» (di partenza
  l'irreparabile, e ogni lavoro senza classe);
- `corto`, con `perimetro: { tabella: [...], shaConsegna? }`: il mandato corto
  della classe con la parte «verifica» (di partenza la visibile e la nascosto, #2506): la
  richiesta funziona e nessun danno irreparabile, con la tabella dei criteri
  della consegna davanti; testo `verifier-corto.md`;
- `chiusura`, con `perimetro: { rilievi: [...], shaPrima? }`: il giro prima è
  stato corretto e la classe ha la parte «verifica» (`classiVerifica` in
  `config/routines`, Gestione → Automazioni). `rilievi` sono i rilievi corretti
  in quel giro, `shaPrima` il commit su cui era stata scritta la critica;
- `riallineamento`, con `perimetro: { shaVerificato?, reportRebase? }`: il
  lavoro era verificato e la base è stata rifatta su main, dopo un conflitto
  di fusione o dopo unit rossi sul risultato della fusione. Chi verifica
  rilancia gli unit: ogni rosso è un rilievo interno.

dispatch sceglie il testo del ruolo dall'ambito (`verifier-chiusura.md`,
`verifier-riallineamento.md`) e scrive il perimetro in coda al compito, come
testo. Nei due giri stretti il diff dal commit del perimetro a `HEAD` si
guarda: è l'unica eccezione alla riga qui sopra. Un ambito sconosciuto vale
`pieno`, con un avviso nel log: un valore storto non deve mai dare meno
verifica. In locale `verify-local.mjs start` fa lo stesso per la `chiusura`,
con la parte della classe irreparabile letta insieme ai bilanci: un giro
locale non ha una consegna con la classe.

Nessun biglietto di chi lavora registra un esito che sostituisce la
verifica: i ruoli `new-work` e `fixer` non hanno un intento che scriva un
passaggio. Lo «sguardo» della classe visibile (#2506) è spento finché il suo
esito non arriva da un biglietto suo, emesso dal server.

La riga che conta è `secaudit`: **il controllo di sicurezza non deve leggere
testo scritto da sconosciuti**, o il testo può convincerlo. Senza chiave sulla
macchina, quel feedback per lui è un blob illeggibile — non una regola da
rispettare.

---

## 7. Cosa NON garantisce (dichiarato, non nascosto)

- **`verifier` che non guarda il diff resta una convenzione.** Ha il progetto e
  una shell: se vuole, il diff se lo calcola. È isolamento di qualità (evita che
  si ancori allo happy-path di chi ha scritto il codice), non di sicurezza.
- **Un worker manipolato può mentire sul proprio feedback**: scrivere un report
  falso, dare un verdetto sbagliato. Non si può impedire — è il lavoro che gli
  hai affidato. Si limita il *perimetro*, non la sincerità.
- **Il ramo principale non è protetto da questa spec**: continua a esserlo dal
  cancello di fusione e dalla regola che nessun salvataggio automatico ci fa
  atterrare niente.
- **La sessione la dichiara chi chiede il biglietto** (#1419). Un worker sporco
  che ha letto la parola d'ordine può presentarsi con l'id di una sessione
  inventata, e il server non lo distingue ancora da una vera: la fiducia per
  sessione (§ 2, principio 6) ferma chi usa la propria sessione o la toglie,
  non chi la inventa. Aperto in #2044.
- **Una sessione locale decide da sola se il suo biglietto nasce pulito**
  (#1924.1, limite accettato dall'owner con D-263). La parola d'ordine di
  sessione le toglie le azioni di consenso (segnare fidato, approvare fusioni,
  archiviare), ma il biglietto locale nasce pulito se la sessione non dice di
  essere sporca, e uno nuovo si prende quando si vuole. Una sessione che ha
  letto un testo non fidato e ne segue le istruzioni prende un biglietto
  pulito: quello che apre nasce fidato, i rami che dichiara risultano fidati e
  la loro fusione salta L5. Il server non sa cosa la sessione ha letto prima di
  chiedere. Chiuderlo vuole un gesto dell'owner a ogni biglietto pulito (nasce
  non fidato, lo pulisce lui dalla Gestione): scartato perché costa ogni
  giorno, contro un attacco mirato che sappia come si riparte puliti.

---

## 8. Migrazione, in cinque pezzi consegnabili

Ognuno lascia il sistema funzionante e ha senso da solo.

1. **Silenzio sugli attacchi confermati** (feedback #476, indipendente da tutto
   il resto: si può fare subito).
2. **Il server sa parlare**: parola d'ordine, biglietti, semafori, battito,
   rilascio. Le routine continuano a usare la cassetta postale; il canale nuovo
   gira in parallelo e si confronta.
3. **La consegna passa dal canale nuovo**, con i controlli veri (§5). La cassetta
   postale resta come ripiego, ma non è più la strada principale.
4. **La chiave di lettura esce dalle macchine**: il payload arriva già decifrato
   dal server. Da qui l'isolamento di `secaudit` diventa un muro.
5. **Smantellamento**: via gli script della coda, la GitHub Action, l'applier
   locale, i file di triage. Con loro sparisce anche l'ultima strada per cui una
   pubblicazione può partire senza che nessuno l'abbia decisa.

In parallelo, indipendenti: togliere il token dell'account robot dall'ambiente
delle routine e rigenerarlo; separare i due testi (una frase in chiaro per
l'utente, il report cifrato per l'owner).

---

## 9. Decisioni prese, e perché

- **La chiave privata va sul server, non resta fuori.** Sembra il contrario della
  prudenza, ma il conto è: oggi esiste in una copia per ogni routine, su macchine
  che leggono testo ostile; domani in una sola, in una cassaforte gestita. Meno
  copie, meglio protette.
- **Le decisioni non si cifrano.** "Feedback 500, da *in verifica* a
  *verificato*, ruolo verificatore" non è contenuto, è metadato di lavorazione:
  cifrarlo accecherebbe di nuovo i controlli, che è il difetto (b) da cui siamo
  partiti. Si cifra il **contenuto** (testo dei feedback, report), non il
  **controllo**.
- **Niente valore nuovo per "bloccato"** in ciò che è visibile da fuori: sarebbe
  lo stesso segnale con un altro nome (vedi #476).
- **Server irraggiungibile = routine ferme**, come per l'interruttore master.

---

## 10. Aggiornamenti del 2026-08-19 (ridisegno piano Max, docs/SPEC-RIDISEGNO-MAX.md §5 e §12)

**Il guasto si dichiara nel rilascio, non a parole.** `release` accetta
`{ ticket, fault: "motivo" }` (dal client:
`routine-channel.mjs release <biglietto> --guasto "motivo"`). Il testo di
ritorno di un worker non lo legge nessuna macchina: un guasto raccontato lì non
esiste. Il motivo è testo di worker — dato non fidato: il server lo tronca e lo
deposita, mai lo interpreta. Da quel momento l'emissione dei biglietti risponde
`fault_declared` per un **periodo di rispetto** (1h), poi il blocco scade da
solo: il paracadute giornaliero deve sempre poter lavorare. Per il client
`fault_declared` è un **guasto** (exit 3): l'orchestratore chiude senza
rispawnare — con una causa deterministica i worker morirebbero in fila — e non
lo ritenta, perché è una risposta, non un'interruzione di rete. Dal 31/10
(docs/SPEC-MANUTENTORE.md § 7) il periodo di rispetto non c'è più: il guasto ferma
solo il lavoro che l'ha dichiarato, finché il manutentore non lo sblocca.

**Il rilascio guarda il biglietto come le consegne (#2295).** Passa dallo
stesso controllo di vita, meno la finestra di ritiro. Un biglietto già
rilasciato non scrive più niente: il rilascio ripetuto risponde ok e ridà solo
la domanda di fine turno già data. Col semaforo perso il biglietto si chiude
(`dead_ticket`) tenendo solo i numeri, cioè il consumo e i dollari del
rapporto per il costo del feedback, senza guasto, testo del rapporto né
domanda di processo; per il manutentore la sessione resta una caduta senza
rilascio. Con la parola d'ordine revocata o oltre il freno del biglietto il
rilascio è rifiutato. Un
fratello sporco nella stessa sessione sporca anche i biglietti già rilasciati,
senza toccare i loro rami.

**I giri li accende il pacemaker.** Una funzione schedulata nel progetto
filo-security, ogni 10 minuti, con i freni in quest'ordine: interruttore
(`config/routines.enabled`) acceso? nessun **battito di sistema** fresco
(qualcuno sta già lavorando)? l'account non è in pausa (un'accensione rifiutata
da claude.ai la mette, crescente; nessun tetto giornaliero, #996)? l'ultimo giro non è **nato morto**? c'è lavoro (stessa
domanda del sondaggio di prontezza, fatta dentro il server)? Solo se tutto dice
sì, una POST accende la routine su claude.ai (id in
`config/routines.routineId`, token nei Secret delle functions — mai negli
ambienti delle sessioni). Il battito di sistema lo scrivono gli ingressi del
canale (biglietto, heartbeat, consegna, rilascio) ed è l'**unica** definizione
di "qualcuno sta lavorando": nessun flag che una sessione morta lascia in giro.
L'orchestratore non riaccende mai il giro successivo: chiude e basta.

**I ruoli `idle` e `off` non esistono più.** Esistevano perché lo smistamento
girava dentro un worker già spawnato, che aveva bisogno di istruzioni anche per
"non fare niente". Oggi coda vuota e interruttore spento sono una risposta
`{ ok:true, work:false, reason:'idle'|'off' }` all'emissione del biglietto —
exit 2 per il client, **prima** che un worker venga spawnato. Nessun biglietto
può nascere con un ruolo senza lavoro.

## 11. Il merge lo fa il server (2026-08-19, docs/SPEC-RIDISEGNO-MAX.md §10)

Il §7 di questa spec dichiarava il limite: "il ramo principale non è protetto
da questa spec". Il limite era reale — i controlli (verifica, secaudit, L5)
giravano solo sul **cammino onesto**: niente impediva fisicamente a un'istanza
catturata da una prompt injection di pushare dritta su `main`, saltandoli
tutti. "Difficile" non è una difesa: **l'ultimo livello deve essere non
convincibile**, cioè un posto dove non c'è nessun LLM da persuadere e nessun
ambiente da avvelenare.

Da oggi la fusione è una consegna del canale come le altre. **Dal #1207
(decisione dell'owner del 12/10/2026) non la chiede più nessuno**: col pass
della verifica e del controllo di sicurezza registrati il server accende da sé
l'azione degli unit sulla fusione e, con l'esito letto da GitHub, fa i passi qui
sotto (sezione «Gli unit sulla fusione li lancia GitHub»). `routineMerge` resta
per gli strumenti di prima: controlla biglietto, ruolo, ramo e verdetti come
sempre, non fonde e passa la pratica all'azione (`result: 'server'`,
`esito: 'attesa_unit'`).

- **La fusione** (fino al #1207 `routineMerge` `{ ticket, branch }`, chiesta
  dal controllo di sicurezza a verdetto registrato). Il server, in ordine e fail-closed:
  1. biglietto vivo, ruolo `secaudit`, ramo = quello **del biglietto** (un
     messaggio che ne nomina un altro è respinto e registrato, non corretto);
  2. **stato vero**: PASS della verifica e PASS del controllo di sicurezza
     **registrati** da consegne validate — e registrati su *quello sha*, non
     su quel ramo (vedi "un esito vale per la versione esaminata", più sotto).
     Un verdetto raccontato nel corpo (il vecchio `FILO_L4_VERDICT`) non esiste
     come input: nessuno lo legge;
  3. la **punta vera** del ramo, risolta una volta sola: da qui in poi si parla
     di quello sha e mai più del nome (vedi "si esamina e si fonde lo stesso
     commit", più sotto);
  4. **L5 deterministico** sul diff `main...<sha>` che il server **scarica da
     GitHub** — mai su un diff consegnato dal chiamante. Qualunque trip →
     `blocked`, con l'elenco dei trip, e il blocco finisce nel registro dei
     rifiuti. Prima che il blocco diventi una richiesta per l'owner, una
     **prova di fusione** (dal 2026-09-04, #523) chiede a GitHub se quello sha
     si fonde ancora su main — su un ramo usa-e-getta `prova-fusione/<sha>`,
     cancellato subito; se non si fonde, l'esito è `conflict` (riallineamento),
     non una richiesta che verrebbe approvata e fallirebbe;
  5. fusione di **quello sha**, via API GitHub con l'identità del server.
     Conflitto → `conflict`, niente fusione.
- **La fiducia decide L5** (dal #1148, SPEC-DOMANDE.md §1.5; al posto della
  pre-approvazione per pratica del 2026-09-13). Ogni biglietto nasce pulito o
  sporco e si sporca quando il server gli consegna qualcosa di non fidato
  (`channel.fetchWork`, prima della consegna); ogni biglietto che può spingere
  sul ramo entra nel registro `routine-branches` con la sua fiducia e lo sha
  (emissione, consegne `fixed`/`status`, rilascio che ha spinto, riallineamenti
  del server). All'emissione una punta oltre l'ultimo sha registrato è un buco,
  salvo che GitHub l'abbia vista arrivare mentre il biglietto dell'ultima voce
  viveva (dalla nascita al rilascio; per un biglietto morto senza rilascio,
  alla scadenza del suo semaforo, #2021.1): allora è sua, voce `finestra` (#2021),
  che le consegne dopo contano come controllata (#2565: la spinta del salvataggio
  arrivata dopo il rilascio non riapre il buco). Una punta che GitHub **non dà**
  (limite, 5xx, rete, tempo scaduto) non è un buco (#3546): il biglietto non
  nasce, niente si scrive e il lavoro si riprova al giro dopo; un 404 è invece
  una risposta (il ramo non c'è). Un biglietto sporco che non ha spinto né
  consegnato non lascia voci non fidate, ma chi è passato sporco conta appena
  c'è un commit che nessuno ha dichiarato: su quel ramo la sanatoria rifiuta,
  qualunque data portino i commit (la data d'autore la sceglie chi li fa), una
  punta sconosciuta è buco anche se è arrivata mentre viveva un altro
  biglietto, e il rilascio di uno sporco lascia la voce se la punta su GitHub
  non è quella registrata. Non conta ciò che un biglietto ha letto dopo il
  rilascio (la domanda di fine turno). I registri che una lettura fallita
  aveva bucato prima di questa regola li ripara la coda (`letturaFallita.js`),
  solo se dopo quella lettura nessuno ha scritto e le punte di oggi, app e
  server, sono le ultime registrate da un biglietto pulito. Un registro bucato si sana se ogni commit oltre main è nato mentre viveva un
  biglietto pulito registrato, la stessa finestra, e la punta è l'ultimo sha
  registrato: su un feedback fidato la coda lo fa da sé prima di far nascere
  un biglietto (#2565), l'owner con `npm run fiducia:sana -- <ramo>`
  (`ownerFiducia` op `sana`). Il motivo del buco resta nella riga della
  sanatoria; quello che la sanatoria non copre si legge sulla scheda del
  lavoro fermo e resta all'owner («Dichiara fidato com'è»). Al passo
  4, se L5 blocca **e** il lavoro è fidato (feedback fidato, registro tutto
  fidato, nessun buco, la punta è l'ultimo sha registrato), il server **non
  apre la richiesta**: fonde lo sha esaminato con la sua identità e registra
  la fusione nella collezione delle approvazioni con `preapproved: true`,
  `skippedL5: true`, `motivo: 'fiducia'` e **l'elenco intero** di ciò che L5
  aveva segnalato. Il blocco resta nel registro dei rifiuti. L'owner rilegge a
  posteriori in Gestione → Log, «Fuse senza chiedere». Lo stesso vale
  per «Salta il controllo» e per il finish locale (registro scritto da
  `verify-local start` e `finish` col biglietto della sessione). Lavoro non
  fidato → richiesta all'owner come prima. `mergePreapproved` non si scrive
  più: lo legge solo la decisione dei rami nati prima del registro
  (`fiduciaRamo.decisioneL5Legacy`), finché l'ultimo non si chiude.
- **Il citofono `scripts/merge-gate.mjs`** presentava il biglietto e riferiva
  l'esito; dal #1207 non c'è più: il git locale, l'L5 locale, il verdetto
  passato via ambiente e infine la prova degli unit sono spariti dalla macchina
  che lavora, e lì non c'è più niente da convincere.
- **Cosa copre un'approvazione** (dal 2026-09-13). Un'approvazione copre il
  contenuto approvato più uno spostamento su main senza conflitti,
  ricontrollato. Vale per il click dell'owner in Gestione come per il segno di
  pre-approvazione messo sulla pratica. Se la fusione fallisce perché main è andato avanti, il server
  fonde main dentro il ramo del worker (stesso nome, un commit di merge in
  coda, identità del server), verifica che il commit di merge parta
  esattamente dallo sha approvato, e rifà i controlli deterministici sul diff
  nuovo. Fonde con l'approvazione già data solo se i controlli trovano gli
  stessi blocchi di prima, o meno (esito `merged` con `realigned {from, to,
  mainSha}`). Un controllo nuovo, o un file nuovo sotto un controllo già
  scattato, non è coperto: la richiesta si chiude senza fondere (`stale`, con
  `realigned` e `newRequestId`) e se ne apre una per la punta riallineata,
  con la sola differenza (`supersedes` = la richiesta chiusa). Se git non
  fonde da solo, o un passo qualunque fallisce, compresa la registrazione
  della richiesta nuova, vale l'esito di prima: richiesta consumata
  (`conflict`), giro di riallineamento della routine, motivo registrato in
  `realignReason`. Mai una fusione senza ricontrollo. Il lavoro locale non si
  riallinea: il suo ramo vive anche nella cartella dell'owner, e un commit
  messo sul remoto dal server farebbe respingere in silenzio il salvataggio
  automatico di quella cartella.
- **Il segno del clic** (#515): un'approvazione col clic vale anche per i
  riallineamenti dello stesso ciclo, limitata ai blocchi già approvati. Dal
  #1148 il segno vive nello stato del giro (`routine-state/{id}.approvatoIl`,
  solo server) e si toglie quando la pratica entra o esce dalla chiusura.

### L'identità del server: una GitHub App (2026-08-20)

Il token di fusione era un PAT di un account macchina: l'identità di *qualcuno*,
con i suoi permessi e la sua storia. Adesso è una **GitHub App** installata sul
solo repo pubblico, con i permessi minimi (contenuti in scrittura, metadati in
lettura). Non appartiene a nessuno, si revoca senza toccare persone, e il token
con cui parla **dura un'ora e se lo rigenera da sé**: l'unico segreto di lunga
vita è la chiave privata, che vive nei Secret delle functions.

- Segreti, **due soli**: `GH_APP_ID` (l'App ID numerico **oppure** il Client ID
  — per GitHub è solo la stringa nel mittente del JWT) e `GH_APP_PRIVATE_KEY`
  (il PEM intero).
- Il **numero dell'installazione** (oggi `155205894`) **non è un segreto** e non
  è un Secret: dice solo "questa App, su questo repo", e senza la chiave privata
  non apre niente. Il server se lo scopre chiedendolo a GitHub e se lo ricorda —
  è il cammino normale. Dichiararlo come segreto costringerebbe a crearne uno in
  Secret Manager solo per far passare il deploy, e a lasciare in giro un
  segnaposto che qualcuno domani scambia per una credenziale. Chi vuole
  risparmiare quella chiamata lo inchioda con `FILO_GH_INSTALLATION_ID`
  (variabile d'ambiente normale); un valore che non è un numero viene ignorato e
  si torna a scoprire — è un'ottimizzazione, non un confine.
- Permessi dell'App: **contenuti in scrittura** (per fondere) e **metadati in
  lettura**. Nient'altro.
- `GH_MERGE_TOKEN` resta come **ripiego**. La scelta fra le due identità sta in
  un punto solo (`src/routine/github.js`): App se c'è, altrimenti PAT,
  altrimenti `github_no_token` — e nessuna fusione tentata alla cieca.

### Anche il finish locale passa dal server: `ownerMerge` (2026-08-20)

Il cancello aveva tolto alla macchina delle routine il potere di scrivere su
`main`, ma restava la **porta accanto**: `npm run finish` fondeva e pubblicava
dalla sessione locale, con le credenziali dell'owner — sulla stessa macchina
dove gira un LLM che legge testo di sconosciuti. Finché quella porta c'era, il
muro non era un muro.

- **`ownerMerge` `{ branch, sha? }`** — chiamata riservata all'owner
  autenticato (stesso perimetro di `routineKeys`/`routineStateAdmin`). Il
  server: valida il nome del ramo → risolve la **punta vera** del ramo su
  GitHub (e se lo `sha` è dichiarato pretende che combaci: diverso → `stale`,
  niente fusione, i controlli locali riguardavano un altro codice) → fa girare
  **L5** sul diff di quella punta, che scarica lui (trip → `blocked`) → fonde
  quella punta con l'identità dell'App (409 → `conflict`). Esiti e guasti nello
  stesso vocabolario di `routineMerge`.
- **Cosa NON chiede**: i verdetti registrati di verifica e sicurezza. Quelli
  sono il vocabolario delle routine; il lavoro locale ha i suoi controlli
  (logica pura, spec mirati, verifica indipendente) che girano prima. **L5
  invece gira lo stesso**: è il livello che nessuno può raccontare, e vale
  anche per l'owner.
- **`npm run finish`** non fa più `checkout`, `merge`, `push origin main`:
  spedisce il ramo, chiede la fusione, traduce l'esito. Esce con zero **solo**
  se il codice è arrivato su `main`. Lavorare direttamente su `main` non ha più
  senso e viene fermato subito.

### Il sì si dà anche da browser (2026-10-04, #489)

L'unica superficie di approvazione stava dentro l'app: se il lavoro bloccato
fosse proprio quello che impedisce a Filo di partire, non ci sarebbe stato
nessun modo di approvarlo. La seconda superficie è una pagina statica,
`site/approvazioni`, pubblicata su Firebase Hosting del progetto
(`https://filo-8b9cb.web.app`) e raggiungibile da qualunque browser.

- **Stessa identità, stessi controlli**: accesso Google con l'account del
  proprietario, poi la stessa `ownerMergeApprovals` dell'app (`list`,
  `approve`, `discard`). Il server non distingue le due superfici e non
  concede niente di più: niente scorciatoie da riga di comando.
- **Le credenziali restano in memoria** (persistenza `none`): chiusa la scheda
  non resta niente su disco che un programma sul computer possa riusare, e la
  scelta dell'account si rivede a ogni accesso.
- **Non si lascia incorniciare** (`frame-ancestors 'none'`, `X-Frame-Options`,
  e la pagina stessa non si disegna dentro un riquadro): un'altra pagina non
  può far cliccare «Approva» a chi non la vede.
- **Le card sono quelle dell'app**: `scripts/build-approvazioni.mjs` copia
  modulo, icone e tema; una sentinella negli unit pretende le copie allineate e
  il predeploy rifiuta una copia vecchia.
- **Si pubblica solo ciò che è fuso**: `regole:pubblica` porta su Firebase
  regole, indici e la pagina insieme, da `main` allineato a `origin/main`; lo
  lancia regole.yml, che il server accende dopo ogni fusione che li tocca. Il terminale del finish, a ogni blocco, nomina l'indirizzo.

### Si esamina e si fonde LO STESSO commit (2026-08-21, verifica avversariale)

La prima versione del cancello scaricava il diff di `main...<ramo>` e poi
chiedeva a GitHub di fondere **il ramo per nome**. Fra le due chiamate la punta
del ramo può spostarsi — e chi lavora ha per costruzione il permesso di
spingere sul proprio ramo: bastava spingere un commit in quella finestra (e
riprovare finché non riusciva) per far atterrare su `main` codice che L5 non
aveva mai visto. Il difetto valeva su entrambi i cammini, `routineMerge` e
`ownerMerge`, e lo `sha` dichiarato non lo chiudeva: veniva confrontato prima,
ma la fusione continuava a partire dal nome.

Da oggi, su **tutti e due** i cammini:

- la punta del ramo si **risolve una volta sola**, all'inizio del giro; da lì
  in poi il nome del ramo non decide più niente;
- il confronto (l'input di L5) e la fusione lavorano su **quello sha**. Le due
  chiamate a GitHub rifiutano un nome di ramo: se ne arriva uno, è un errore
  dichiarato, non una fusione alla cieca;
- il **messaggio** del commit di fusione continua a dire il nome del ramo:
  serve a leggere la storia, non a scegliere cosa fondere;
- lo `sha` **dichiarato** dal cammino owner resta, ma è solo un controllo in
  più ("i controlli locali giravano su questo"): non combacia → `stale`. La
  sicurezza non dipende dal fatto che il chiamante lo dichiari — la punta vera
  si chiede comunque.
- il cammino delle routine registra anche **quale punta è stata fusa**,
  accanto al commit di fusione: è l'unica risposta possibile a "quale contenuto
  è atterrato su `main`".

Stesso giro, dal lato locale: il nome del ramo principale in `npm run finish`
**non si prende più dall'ambiente**. Era una guardia appesa a una variabile:
impostandola, "sei sul ramo principale" diventava falso e il passo che spedisce
il ramo spediva `main` su `origin` con le credenziali della macchina, prima
ancora di parlare col server. Adesso il valore è inchiodato, e la spedizione
rifiuta esplicitamente `main`, `master` e il ramo di default del repo.

### Un esito vale per la versione esaminata (2026-09-20, feedback #485)

Il paragrafo qui sopra ha chiuso la finestra *dentro* il cancello: si esamina e
si fonde lo stesso commit. Restava aperta la finestra **un piano più sopra**,
sui due esiti ragionati — la verifica funzionale (L3) e il controllo di
sicurezza (L4). Erano registrati sul **nome del ramo**: firmare "il documento
nella cartella X" invece di "questa esatta versione". Basta sostituire il
foglio e la firma resta lì, buona, su un contenuto che nessuno ha guardato — e
chi lavora ha per costruzione il permesso di spingere sul proprio ramo, quindi
la finestra si apre da sé.

La regola, uguale per tutti e due:

- **un esito si registra con lo sha del commit esaminato.** La critica della
  verifica lo porta dal 2026-09-13; il verdetto del controllo di sicurezza lo
  porta da adesso (`secaudit` → campo `sha`, sempre presente). Un verdetto
  senza commit non si distingue da uno dato su un contenuto qualunque, ed è
  respinto prima di scrivere qualsiasi cosa (§5.3);
- **lo sha lo timbra lo strumento, e uno dichiarato può solo CONFERMARLO.**
  È la stessa regola che il canale applica già al nome del ramo (nominarne un
  altro è un rifiuto messo a registro, non una correzione silenziosa).
  Dichiararne uno diverso dalla punta della directory ferma la consegna:
  altrimenti la difesa si spegne scrivendo un argomento in più, e l'esito
  nasce intestato a un contenuto che su quella macchina non c'è. Confermare
  vuol dire riconoscere la stessa versione, non ricopiarla lettera per
  lettera: la forma abbreviata che gli strumenti stampano dappertutto e le
  maiuscole sono lo stesso commit e passano; sotto le sette lettere no, perché
  un pezzo così corto combacia anche con commit diversi;
- **se il contenuto cambia, l'esito decade** e quel controllo va rifatto — la
  stessa cosa che già succede alle richieste di fusione in attesa. Al passo 2
  del cancello i PASS si leggono sullo **sha** risolto al passo 3, non sul nome
  del ramo: ciascuno dei due copre la punta solo se è stato dato lì. Unica
  eccezione: dopo il pass il verificatore toglie le prove dei rilievi usciti in
  feedback loro, e se fra il commit di un via libera e la punta (che deve
  discenderne) ci sono solo prove del giro tolte, quel via libera la copre
  ancora. Quando non la copre, o è registrato senza commit, il server lo
  azzera e rimette il lavoro in giro da sé: la verifica si porta dietro anche
  il controllo di sicurezza e torna al verificatore (`verifica_azzerata`, lo
  stesso motivo che riceve un verdetto L4 consegnato quando la verifica è già
  decaduta: non si registra, #716), il controllo di sicurezza azzera solo sé stesso e la pratica aspetta un nuovo
  controllo (`secaudit_stale`, #773). Il salto del controllo deciso
  dall'owner resta com'è: lì il via libera è una sua scelta, e L5 gira sulla
  punta;
- **l'esito vale per un commit, quindi si registra da un commit.** Con
  modifiche fuori dai commit il salvataggio automatico le committa *dopo* la
  registrazione, la punta si sposta e l'esito nasce già decaduto. Le tre
  consegne che valgono per un commit — la messa in revisione, la correzione e
  la critica — lo respingevano già; il verdetto L4 era l'unico rimasto fuori, e
  adesso respinge come le altre (fonte unica: `scripts/lib/dirty-tree.mjs`).

- **anche l'ULTIMO passo parla del commit.** Timbrare l'impronta sugli esiti
  non chiude niente finché la fusione si chiede per nome del ramo. Dal
  2026-09-20 `routineMerge` porta anche `sha`, come `ownerMerge` dal
  2026-08-20: diverso dalla punta, niente fusione (`stale`) e il controllo di
  sicurezza si rifà sulla punta vera (#773). Il citofono (`scripts/merge-gate.mjs`) fa prima due controlli
  che sul cammino locale c'erano da sempre e qui mancavano: non chiede la
  fusione se nella directory c'è qualcosa fuori dai commit (il salvataggio
  automatico lo committerebbe e lo spedirebbe, e il server fonderebbe la punta
  NUOVA), e non la chiede se il verdetto del controllo di sicurezza registrato
  su questa macchina parla di un altro commit. Dal #929 `ownerMerge` porta anche
  `provaUnit`: gli unit girati da chi chiede sul risultato della fusione con
  origin/main (`scripts/lib/unit-sulla-fusione.mjs`); per le routine, dal #1207,
  la prova la legge il server da GitHub. Dal #1497.3 (D-185) il PC dell'owner
  non la fa più: accende lui la stessa corsa di GitHub e ne manda l'esito
  (`scripts/lib/prova-remota.mjs`), e in locale gira solo gli unit e gli spec
  che il suo ramo cambia (`scripts/lib/unit-sul-pc.mjs`): gli altri spec delle
  aree toccate li prova la parte «spec» della stessa corsa (#1737,
  `scripts/spec-fusione-azione.mjs`). Il server fonde solo se main è ancora lo
  sha provato (`main_moved` altrimenti, e la prova si rifà, al massimo tre
  volte); rossi solo sulla fusione → riallineamento con l'elenco dei test
  (`unit_rossi`); senza prova fonde come prima e lo scrive nel log
  (`src/routine/provaUnit.js`). Se la verifica ha dato l'ok su
  un altro commit lo **dice** in una nota e chiede lo stesso: quella mossa la
  giudica il server (punto sopra). Se su questa macchina non risulta su quale
  commit sono stati dati i via libera, lo **dice** e prosegue: astenersi in
  silenzio è la classe di guasto che questa spec toglie dappertutto;
- **il decadimento si registra, e con un passo che chi legge il rifiuto può
  fare.** Fermarsi e basta lascia la notizia su una macchina sola, mentre sul
  canale i due via libera continuano a risultare buoni per quel ramo: la
  segnalazione #485 spostata di un passo. Ma chi chiede la fusione è il
  controllo di sicurezza, e il rientro in verifica il server a lui lo nega:
  dettarlo lasciava il lavoro con due via libera e nessuno che lo portasse
  avanti (cinque lavori fermi, settembre 2026, per le sole prove del giro
  tolte dopo il pass). Quindi la verifica decaduta la registra il server dentro
  `routineMerge`, e il rifiuto locale resta solo per il verdetto di sicurezza:
  detta la rilettura del pezzo nuovo (`git diff <controllato> <punta>`) e una
  nuova `--record-secaudit`, che il server accetta, poi il rilancio. I comandi del rifiuto, come quelli di ogni testo che
  uno strumento del giro stampa (suo o del server), portano agli **attrezzi del
  giro** (`absolutizeOutput`), non a `scripts/…`, che riporterebbe alla copia
  che il ramo si porta dietro;
- **la memoria del confronto la scrive OGNI strada che registra un esito.**
  Il rifiuto e le note del citofono si reggono sullo specchio locale («la
  verifica ha dato l'ok su X, il controllo di sicurezza su Y»). Finché lo scriveva solo
  `dispatch --record-*`, bastava registrare lo stesso esito dal canale
  (`deliver verdict|secaudit`) perché lo specchio restasse vuoto e la fusione
  ripartisse a foglio sostituito: la difesa si spegneva scegliendo l'ingresso.
  La porta unica è `ricordaEsitoSuCommit` (`scripts/lib/branch-integrity.mjs`),
  e una consegna `fixed` svuota i due campi, perché una correzione è contenuto
  nuovo (verifica del giro 3);
- **l'astensione si dichiara PER CIASCUNO dei due esiti.** Dirlo solo quando
  non si sa niente lasciava passare in silenzio il caso normale — verifica e
  controllo di sicurezza su macchine diverse, quindi qui una sola impronta su
  due — che è il peggiore, perché sembra controllato più degli altri;
- **l'impronta deve descrivere quello che chi fonde andrà DAVVERO a
  prendere.** Il server non fonde la directory: scarica il ramo da GitHub e
  fonde la sua PUNTA. Quindi il controllo è un'UGUAGLIANZA, la stessa che il
  cammino locale pretende da sempre («su origin il ramo è a X, qui siamo a Y:
  il server fonderebbe una versione diversa da quella controllata»), e le due
  direzioni sono danni diversi con rimedi opposti. Se in cima c'è MENO — un
  commit rimasto solo qui, perché il salvataggio automatico prova a spedire e,
  se non ci riesce, per costruzione lo scrive nei log e prosegue — i via libera
  parlano di un contenuto che non atterrerà mai e ad atterrare è quello
  vecchio: si spedisce il ramo. Se in cima c'è DI PIÙ, spedire non c'entra: là
  c'è lavoro che qui non c'è, sovrascriverlo lo butterebbe via: la directory
  si porta su quel contenuto (`git merge --ff-only`, il comando lo detta il
  rifiuto) e il rilancio dice cosa rileggere, con le regole di un ramo mosso
  sotto i piedi: il verdetto di sicurezza si registra di nuovo, la verifica la
  giudica il server. «Il contenuto esaminato è arrivato là» non è la domanda
  giusta: un commit può stare nella storia del ramo senza essere quello che
  atterra, e con il solo contenimento un ramo più avanti passava in silenzio
  (verifica del giro 4). La punta vera si chiede a origin (`ls-remote`), non al
  riferimento locale, che dice dov'ERA il ramo l'ultima volta che si è
  guardato: se origin non risponde il citofono si astiene e lo dice, con un
  tetto sul tempo perché qui si parla con la rete;
- **il ramo nominato dev'essere quello su cui sta la directory.** Il citofono
  legge tutto da lì: i file fuori dai commit, la punta, gli esiti registrati.
  Con un nome di un altro ramo quei controlli parlano di uno e la richiesta ne
  nomina un altro, e la versione dichiarata è di un ramo che non c'entra: le
  guardie si astenevano una per una (di quel ramo non risulta niente) e la
  richiesta partiva lo stesso. Adesso il nome e la directory devono combaciare,
  ed è il primo controllo di tutti.

Nel repo pubblico stanno il lato che consegna — `scripts/dispatch.mjs` e
`scripts/routine-channel.mjs`, dove lo sha si timbra da solo invece di
chiederlo a chi lavora — e questa regola. (Fino al #1207 anche il citofono,
`scripts/merge-gate.mjs`, coi controlli descritti qui sopra.) **Il
confronto al passo 2 del cancello vive nel server** (`filo-security`), che è
il posto giusto: è l'ultimo livello, quello che non si può convincere. Il
repo pubblico chiude il cammino onesto; il muro è il server, che dal #773
respinge un verdetto L4 senza sha e al cancello lo confronta con la punta
come quello della verifica.

### Gli unit sulla fusione li lancia GitHub (#1207, 12/10/2026)

Fino al #1207 gli unit sul risultato della fusione del ramo con main li faceva
girare l'agente del controllo di sicurezza (5–20 minuti, `scripts/merge-gate.mjs`)
e la prova la dichiarava lui al server. Adesso:

- **chi lavora registra il verdetto e rilascia.** Col pass il server mette la
  pratica in attesa (`feedback.attesa = 'unit_fusione'`, `routine-state.provaFusione`):
  `select` non le dà ruoli e il recupero delle fusioni non la tocca;
- **l'azione** è `.github/workflows/unit-fusione.yml` del repo pubblico, accesa
  dal server con `repository_dispatch` (basta il permesso sui contenuti che il
  cancello ha già). GitHub accende sempre la versione del workflow che sta su
  main: un ramo non la cambia per la propria corsa. Gira il codice di un ramo
  che può venire da un feedback non fidato, quindi: nessun segreto, token in
  sola lettura (`contents: read`), credenziali mai lasciate nei checkout, la
  coppia di sha solo come variabili d'ambiente validate, e nessun workflow del
  repo usa le cache di Actions (sentinella: `tests/unit/unitFusioneAzione.test.mjs`).
  Gli strumenti della prova vengono da main (`scripts/unit-fusione-azione.mjs`),
  le dipendenze dal ramo, come sulla macchina che provava prima;
- **Linux e Windows** (#2225): la coppia la provano in parallelo due lavori,
  `linux` (tutti gli unit) e `windows` (di default solo gli unit che il ramo
  cambia o che nominano un file cambiato: pochi minuti, dentro la corsa Linux;
  `client_payload.windows` = `tutti` li fa tutti, circa venti minuti di cancello
  in più, `spento` toglie la parte; il server la legge da
  `config/routines.unitWindows`, che l'owner sceglie in Gestione → Automazioni,
  e il lavoro di cui legge il registro è solo `unit`). Ognuno passa il suo esito come uscita del
  lavoro, e la riga `FILO-UNIT-FUSIONE` la scrive solo il terzo lavoro, `unit`,
  che li unisce: conflitto, poi rossi sulla fusione (quelli di Windows portano
  `[Windows]` in coda solo se la parte Linux della stessa corsa li ha provati e
  li ha verdi, #2684), poi una parte caduta (`non_provata`), poi l'esito che
  fonde. Con la parte Windows accesa un ramo che contiene già main non si
  fonde senza la corsa (verifica e sicurezza l'hanno provato solo su Linux):
  tutti e due provano il ramo stesso, con gli unit scelti per Windows. Un rosso
  `[Windows]` va corretto anche nel riallineamento: la verifica che segue gira
  su Linux e non lo vedrebbe. Al codice del ramo non arrivano i file dei comandi di Actions,
  in nessun passo: prove, installazione, binario di Electron, checkout e fusioni di prova
  (#2558; sentinella: `tests/unit/comandiDiActions.test.mjs`). È un recinto contro chi usa
  le variabili, non un muro: i file stanno in una cartella nota del runner;
- **perché non serve un muro** (#2587). Nei lavori `linux`, `windows` e `spec` il
  codice del ramo può tutto (trova i file dei comandi, ha sudo, sostituisce il
  node dei passi dopo), quindi l'uscita `campo` di quei lavori è un dato del
  ramo. Un lavoro di prova che carica i rapporti come artefatto, letto da uno
  senza codice del ramo, non cambia niente: i rapporti li scrivono comunque il
  runner degli unit e il Playwright del ramo. E il ramo non ha bisogno di
  falsificare: un verde lo ottiene anche togliendo o cambiando i suoi test, nel
  diff che verifica e controllo di sicurezza hanno già passato prima della corsa.
  Quello che conta è che una parte falsificata decida solo l'esito della propria
  coppia: non cosa si fonde, non altro. Le condizioni, ognuna con la sua
  sentinella: il lavoro `unit` non tocca il codice del ramo e riceve le parti
  solo come variabili, nessuna cache, token in sola lettura e nessun segreto
  (`tests/unit/unitFusioneAzione.test.mjs`); il server legge il registro del
  solo lavoro `unit`, rifiuta un'altra coppia, rifà da sé ogni campo (esito da
  elenco, sha, tetti sui rossi, storia) e ricalcola le novità unite invece di
  prenderle dalla corsa (`functions/test/routine-unit-azione.test.js`,
  `routine-unit-sulla-fusione.test.js` e `routine-novita-fusione-2543.test.js`
  in filo-security). Se cade una di
  queste, il muro torna a servire;
- **il server si fida solo di quello che legge da GitHub per quella coppia**
  (`src/routine/unitFusione.js`, ogni cinque minuti): una corsa di
  `repository_dispatch` su main col titolo della coppia, conclusa, e nel suo
  registro la riga `FILO-UNIT-FUSIONE` con i due sha interi e un esito che dice
  la stessa cosa della conclusione. Una corsa accesa da una spinta, o con
  un'altra coppia, non decide niente;
- **la fila** (#2953): le pratiche in attesa stanno in fila per verdetto di
  sicurezza (chi rientra dal recupero non perde il posto, #2953.1). Il giro le
  legge tutte, fino a 500 (oltre dichiara un guasto): un limite stretto le
  taglierebbe per id, e quelle con l'id alto non si fonderebbero mai (#3699,
  #3836). La
  prima prova su main; ognuna dopo prova sulla fusione di prova della
  precedente (un commit su un ramo usa-e-getta `prova-fusione/fila-…`, coi
  genitori controllati, che il giro toglie quando nessuna prova lo usa più),
  col registro delle novità unito come lo uniscono la prova e la fusione vera.
  Quando le precedenti si fondono, main arriva a quella base con lo stesso
  contenuto: stesso albero e genitori equivalenti a ogni passo, fino a un
  commit comune. Allora la fusione del ramo su main ha lo stesso risultato di
  quella provata, e la prova vale per main: nello stesso giro si fondono tutte
  quelle pronte. Main si rilegge dopo ogni fusione chiesta, anche quella di un
  lavoro server che aspetta la sua suite. Un contenuto diverso non vale, e la
  prova si rifà. Le pratiche oltre gli otto posti del giro restano segnate come
  seguite, e il recupero non le prende. Prima ogni fusione rendeva
  vecchie le prove delle altre: una fusione ogni due giri. La fila si legge
  tutta, fino a 500 lavori: al tetto il giro lo segna come guasto. Le urgenze (priorità 3) partono per prime; una arrivata con
  la catena in corsa va dietro a chi sta provando, e le passa davanti solo
  quando la prima della catena deve ripartire comunque;
- **nella catena sta solo chi può arrivare su main da solo** (#3746): chi le
  prova dietro perderebbe la prova quando esce. Un lavoro server passa prima
  dal suo cancello (riallineamento, suite, turno), e la prova dell'app si
  accende quando il server è pronto. Il turno libero va, come nella fila, alle
  priorità 3 e poi al verdetto più vecchio; se l'app è già tutta in main non se ne
  accende. Un lavoro che il cancello porterà all'owner (stessi controlli L5 e
  stessa fiducia, letti prima) prova di lato, sul main di adesso e fuori dalla
  catena. Un conflitto col solo lavoro davanti aspetta fuori dalla catena; uno
  con main esce subito. Nessuna di queste strade fonde senza il verde sul main
  di quel momento;
- **il conto della fila** (`routine-fila-fusioni/stato`, scritto a ogni giro):
  posti, da quando aspetta la più vecchia, prove avviate, verdi, in conflitto
  e rosse per ora. Oltre 20 lavori, o 6 ore di attesa, il manutentore riceve un
  segnale coi numeri, ripetuto ogni 6 ore finché dura. Gestione scrive il posto
  accanto a «Unit sulla fusione»;
- **un lavoro server al cancello**: col verde dell'app che aspetta tiene il
  posto in testa alla
  fila per al più 45 minuti (#2979): chi viene dopo prova sulla sua fusione di
  prova e aspetta, invece di superarlo (se GitHub non sa fonderlo da solo,
  aspetta senza provare). L'esito che il cancello del server userà resta
  scritto per il main su cui vale, non per la base della fila. Superato lo
  stesso al suo cancello, il lavoro rifà la prova senza contare un tentativo,
  come nella fila: un'attesa lunga la segnala il conto del cancello al
  manutentore. Il rilancio dal recupero riparte col posto del verdetto di
  sicurezza, non in fondo; ma chi ha già il verde sul main di adesso si fonde
  prima che lui accenda la sua prova, salvo un lavoro server che tiene il posto
  (#3836);
- **L5 prima della fila** (#3619, `src/routine/l5PrimaDellaFila.js`): L5
  dipende dal diff, non dagli unit, quindi il giro lo guarda appena il
  controllo di sicurezza passa. Chi si ferma va all'owner o al manutentore
  senza chiedere una corsa e senza entrare in fila: da dentro, uscendo,
  faceva ripartire tutti quelli dietro. Col sì il lavoro entra in fila col
  posto del suo verdetto e prova gli unit; il sì resta legato alle modifiche
  approvate. Chi la regola del server o la fiducia fa passare resta in fila, e
  si registra alla fusione. L'esame non sostituisce niente: la fusione riguarda
  L5 sul diff vero, e un blocco nuovo ferma come prima. Se GitHub non risponde
  si riprova al giro dopo; al terzo guasto L5 lo guarda solo la fusione, e la
  prova di lato qui sopra (#3746) serve a chi resta in fila senza l'esame;
- **gli esiti**: verde (o rosso anche su main da solo, o main già dentro il
  ramo, che non costa una corsa) → cancello e fusione sul main provato, come
  sempre; rossi solo sulla fusione o conflitto → riallineamento. Una base che
  non è più quella della fila (main mosso per un'altra strada, una precedente
  uscita) fa ripartire la prova nello stesso giro, senza contare un tentativo,
  e così main o punta mossi fra la lettura del giro e la fusione (#2940: un
  verde superato non è un guasto). Contano i tentativi solo le prove superate
  da main fuori dalla fila, come quella che trova il cancello del server: al
  terzo la riprende il recupero fra un'ora. Un blocco L5 va all'owner con la spiegazione
  composta dal server dai blocchi. Un'azione che non parte, non finisce o non
  scrive la riga si riaccende; alla terza di fila si fonde senza prova, come
  quando la prova non si poteva fare, e la riga del registro in Gestione lo conta;
- **il recupero delle fusioni mai chieste (#715)** si riduce al rilancio
  dell'azione: un'ora senza fusione, o un'attesa che nessuno muove da tre ore,
  e la prova riparte; al terzo rilancio sullo stesso verdetto la pratica va
  all'owner. Una prova mai accesa non conta (#3699): la pratica resta in
  attesa, e dopo tre rilanci così di fila lo dice un allarme in Gestione;
- **`npm run finish` non cambia**: la prova la fa il PC dell'owner, che la
  dichiara con le sue credenziali (`ownerMerge`).

### Gli automatismi locali (2026-08-21, stessa verifica avversariale)

La stessa forma — `TARGET_BRANCH="${FILO_MAIN_BRANCH:-main}"` — era rimasta nel
file accanto, l'hook di salvataggio (`.claude/hooks/auto-commit-merge.sh`), e il
diagnostico dei limiti (`.claude/hooks/cap-observe.sh`) spediva il ramo corrente
senza chiedersi quale fosse. Chiusi entrambi:

- il nome del ramo principale è **inchiodato** nei due hook (`main`, `master`,
  più il default dichiarato da origin, che si aggiunge e non sostituisce);
- una cartella che si trova sul ramo principale non viene più **committata**:
  quel lavoro non ha modo di arrivare agli utenti (si fonde un RAMO) e intanto
  sporcava la copia locale. Le modifiche restano dove sono;
- astenersi **si dice**: entrambi gli hook scrivono su stderr perché non hanno
  toccato niente, e proseguono. Un automatismo che si ferma in silenzio è la
  classe di guasto che ha già prodotto un ramo non salvato per giorni.

La guardia riguarda **la linea principale**, non "tutto ciò che non è un ramo di
lavoro": in una cartella a HEAD staccata il salvataggio locale resta (è l'unica
rete che hanno le sessioni isolate), e a non spedire ci pensa il fatto che non
esista un ramo dove far atterrare niente. Una guardia scritta larga avrebbe
smesso di salvare anche il lavoro vero — rimedio peggiore del male.

### Dove sta il muro, per esattezza

La ruleset su `main` **c'è** (verificato sul campo il 2026-08-21: un push
diretto da questa macchina viene respinto con `push declined due to repository
rule violations`), e l'unica identità ammessa è quella della GitHub App.

Il muro sta quindi **su GitHub**, non su questa macchina: le credenziali locali
capaci di fare un push esistono ancora — servono a spedire i rami di lavoro — e
non è vero, come si è scritto altrove, che da qui non ci sia più niente in grado
di scrivere. Quello che non c'è più è un push su `main` che **riesca**.

Le guardie locali (`finish-local.mjs`, i due hook, `branch-integrity.mjs`)
restano per due motivi, entrambi indipendenti dal muro: un tentativo respinto in
silenzio è un guasto invisibile, e una difesa che dipende da un solo muro cade
con quel muro.

### I livelli sul feedback (2026-09-13)

Tre consegne portano un testo in più, che il server cifra come le `notes` e
scrive in `livelli` sul documento del feedback (lo legge la dashboard, nella
fila delle forme della scheda):

- `fixed` e `verdict` accettano `segnalazione` (markdown, al più 12.000
  caratteri: oltre, `malformed` col numero) → `livelli.l3 = { esito: segnalato,
  ruolo, at, testo }`. Il ruolo lo dice il biglietto, mai il messaggio. È un
  trade-off vero che decide l'owner; il server la appende anche alle note,
  per la storia della chat. Sulla riga di comando: `--segnala <file.md>`.
- `fixed` accetta `stop: true`, solo insieme a `segnalazione`: chi corregge
  dichiara che non può andare avanti senza una decisione. Il server risponde
  `{ outcome: 'stop' }` e porta il feedback in attesa dell'owner invece che a
  un'altra verifica. Sulla riga di comando: `--record-fixed … --segnala
  <file.md> --ferma`; senza `--segnala` dispatch si ferma prima di consegnare.
  Se la risposta non porta `stop` (server non aggiornato) dispatch lo dice:
  il lavoro è tornato in coda.
- `secaudit` accetta `testo` (accettato anche il nome storico `notes`) →
  `livelli.l4 = { esito: pass|fail, at, testo }`, **sempre**, anche su pass. Un
  `pass` senza testo è respinto (`malformed`): un controllo passato senza dire
  cosa è stato guardato non si distingue da un controllo mai fatto. Un `fail`
  senza testo riceve una frase standard. Sulla riga di comando: `--nota
  <file.md>`, obbligatoria; dispatch si ferma prima di consegnare.
- `status` con `reason: l5`: il controllo di sicurezza chiude così il blocco del
  cancello (exit 10 del gate), distinto dal proprio `fail` (`reason:
  secaudit`).

Il salto di L4 è un'azione dell'owner (callable `ownerSkipSecaudit
{ feedbackId }`, dal tasto «Salta il controllo» della dashboard o della pagina
da browser, che con `{ op: 'list' }` ne legge le bocciature): il server
verifica l'identità, scrive `livelli.l4 = { esito: saltato, by: owner, at }`
conservando il testo del fail, segna nello stato del giro `secauditVerdict:
saltato` (che il cancello tratta come `pass`) e lancia subito L5 sul ramo come
per un'approvazione; l'esito torna al chiamante (`fuso`, `bloccato` con
la richiesta e il suo stato, `conflitto`, `ramo assente`). Prima di tutto questo confronta
la punta del ramo col commit verificato e con quello esaminato dall'audit,
scritti nello stato del giro (#1040.1): se la
punta è un'altra risponde `mosso`, se il giro non li ha `senza_controllo`, e in
tutti e due i casi non scrive il salto, non lancia L5 e non apre richieste: un
commit arrivato dopo i controlli non entra in main senza che nessuno l'abbia
letto. Lo stato
(`requestState`: `pending`, o `discarded`/`used` se quella versione era già
decisa e la richiesta non si riapre) lo danno anche `ownerMerge` e il cancello
(`approvalState`), e ogni strada lo racconta (#486). Un lavoro server non si fonde
da lì (#1230): la pratica torna in revisione e passa dal cancello del server,
prima l'app e poi il server (esiti in più: `attesa_server`, `server_al_pc`,
`rimandato`, `all_owner`). Se un'altra domanda aperta ferma il lavoro, il salto
resta registrato e risponde `attesa_domanda` (#3735): data quella risposta, il
lavoro ripassa dalla verifica. Se il ramo, dell'app o del server, non è più
quello dei controlli, risponde `mosso` e non scrive niente. Allo stesso modo il sì a un suo blocco L5 la chiude
solo col server su main. Le regole Firestore ammettono
`livelli` nei due rami di triage con vincolo di forma (mappa con al più
`l3`/`l4`, testo cifrato ≤ 20.000).

## 12. Anche il numero di versione lo scrive il server: `releaseBump` (2026-08-21)

Con la ruleset su `main` attiva, l'ultimo che ci scriveva senza passare dal
server era il **lavoro di pubblicazione**: ogni sei ore alzava la patch version
con `npm version patch` e faceva `git push origin HEAD:main`. Quel push adesso
verrebbe respinto — e non deve nemmeno essere tentato: quel lavoro gira su una
macchina qualunque, con un token che eredita chiunque ci passi.

Il numero **resta nel manifesto del repo** (le note di rilascio per l'utente
sono organizzate per versione: senza quel numero non lo raggiungerebbero più),
ma a scriverlo è il server.

- **`releaseBump` `{ passphrase }` → `{ ok, version, previous, sha }`** — stessa
  **parola d'ordine di scopo `build`** di `buildKeys` e `buildAlarm`, e nessun
  potere in più. Il server, in ordine e fail-closed:
  1. riconosce la parola d'ordine (scopo `build`, non il nome della chiave);
  2. **freno anti-raffica** prima di toccare GitHub: al massimo un aumento ogni
     20 minuti e 12 al giorno, con lo stato su Firestore
     (`routine-state/release`) e non in memoria — le istanze muoiono e si
     moltiplicano, e un freno che si azzera a ogni riavvio non frena. Il cron
     pubblica ogni sei ore: nessuno dei due tetti intralcia l'uso onesto;
  3. legge `package.json` e `package-lock.json` **da `main`, via API**, col
     commit da cui li ha letti;
  4. **calcola lui** il numero successivo: l'aumento della patch, o il campo
     di primo livello `prossimaVersione` del manifesto quando c'è (un salto
     come 0.3.0, dichiarato una volta dal repo). Il campo dev'essere `a.b.c` e
     più alto della versione, a confronto fra numeri; se no si rifiuta
     (`bad_next_version`) e non si scrive niente. Nessun numero che arrivi dal
     chiamante viene letto;
  5. **costruisce lui** il contenuto nuovo partendo da quello vecchio, e
     verifica due volte che cambi SOLO la versione (una riga sola diversa nel
     testo; manifesto identico una volta riletto come dati). Col campo, nello
     stesso commit sparisce anche la sua riga (un secondo commit passerebbe
     per codice nuovo da pubblicare) e il JSON resta valido. Se una delle due
     verifiche non torna, non si scrive niente;
  6. **lo stesso numero nel lockfile** (#2040), nei due campi dove npm
     tiene quello del progetto (`version` in cima e `packages[""].version`),
     qualunque numero portassero prima, e nient'altro: il testo resta nel
     formato di npm (JSON a due spazi, a capo finale). È la regola di
     `applicaVersioneAlLock` in `scripts/release-apply-version.mjs`. Senza,
     ogni `npm install` riscrive il numero nel lockfile e il rebase che viene
     dopo rifiuta la cartella. Un lockfile che non si riallinea (assente,
     illeggibile, fuori formato) non ferma l'aumento: il commit porta il solo
     manifesto e il motivo finisce nel registro del server;
  7. scrive **un solo** commit `release: vX.Y.Z [skip ci]` con i due file e
     l'identità dell'App, figlio del commit letto e senza forzare: se `main`
     si è mossa nel mezzo, GitHub lo rifiuta e non si scrive.
- **Perché non si accetta il contenuto dal chiamante**: sarebbe un push diretto
  su `main` travestito da aumento di versione — cioè il buco che §11 ha chiuso,
  riaperto da un'altra porta.
- **`scripts/release-bump.mjs`** è il citofono: chiede, stampa il numero nuovo
  su stdout e basta. Exit `0` fatto · `2` rifiutato (freno, parola d'ordine,
  manifesto) · `3` server non raggiungibile o funzione assente. Il lavoro di
  pubblicazione costruisce il commit **provato dalla suite**, non la punta di
  `main` (#641): `scripts/release-apply-version.mjs` applica quel numero in
  locale al suo manifesto e al lockfile, senza commit né push, e si ferma se
  non è più alto di quello dell'albero o se l'albero ne dichiara un altro in
  `prossimaVersione` (un lockfile che non si riallinea lo avvisa e basta). Il
  tag nasce sul commit costruito (`--target`).
- **Nella cartella di chi guida un giro** il lockfile che l'install riscrive
  torna com'è nel commit prima del rebase (`dispatch.mjs --rimetti-lockfile`,
  e il preflight da sé): un lockfile disallineato non costa un giro nemmeno
  quando il rilascio lo lascia indietro.
- Nel lavoro di pubblicazione non è rimasto **nessun** `git push`, `git commit`
  o `npm version`, e una sentinella negli unit test diventa rossa se ci tornano.

## 13. La domanda di fine sessione: `routineClosing` (2026-09-25)

A fine sessione orchestratore e worker rispondono a una domanda che l'owner
imposta; ognuno risponde per sé (l'orchestratore non legge mai i worker).

- **`routineClosing` `{ passphrase | ticket, op: 'question' | 'answer', id?, answer?, requestId? }`** — domanda e risposta (`requestId`, uno per invocazione, fa ritrovare lo stesso documento ai ritentativi); mai rifiutata per `fault_declared` né a routine spente; `answer` oltre 32768 byte → `answer_too_big` con `bytes` e `max`, mai troncata.
- **`routineClosingAdmin` (callable owner)** `{ op: 'get' | 'set' | 'clear' | 'answers' }` — slot `tutti`, `orchestrator`, `worker`, `new-work`, `fixer`, `verifier`, `secaudit`, `risposta`, `smistamento`, `compito` e `compito:<ricorrente>` (#1153, gli altri: `bad_slot` con l'elenco); vale il più preciso, poi il ripiego nel server.
- `routine-channel.mjs domanda "<parola>"` | `domanda --biglietto <b>` — stampa la domanda e il comando per rispondere; exit 0 · 2 nessuna domanda (404, rete) · 4 rifiutata.
- `routine-channel.mjs risposta "<parola>" <id>` | `risposta --biglietto <b>` — il testo da stdin (`<<'FINE'`); stessi exit.
- `routine-domanda.mjs mostra | imposta <slot> "<testo>" | togli <slot> | risposte [--n N]` — lo strumento dell'owner; stampa i testi coi caratteri di controllo resi visibili (`\x1b`), perché le risposte vengono da sessioni che leggono testo non fidato.

## 14. Lavori server: git verso filo-security su due strade (#1233, #1761)

Ogni git di rete verso filo-security passa da `routine-channel.mjs git-server`,
che prima chiede `routineGitToken` col biglietto. Il sì o il no si decide lì su
tutte e due le strade: biglietto vivo e pulito, ambito `server`, feedback
fidato, ramo del server in registro, tetto dei token, voce d'emissione al primo
token.

- **In locale** il token va a quella sola chiamata di git, nell'URL riscritto
  dall'ambiente del figlio; aiutanti, askpass e intestazioni della macchina
  per quella chiamata non valgono.
- **In cloud** (`CLAUDE_CODE_REMOTE=true` o `GH_TOKEN=proxy-injected`) git
  verso github.com passa dal proxy della sessione, che verifica una credenziale
  sua e la scambia col token vero, e serve solo i repository agganciati alla
  sessione: una credenziale nostra non è detto che arrivi a GitHub (in #1519 e
  #1153 non ci è arrivata). Il token si chiede lo stesso, per il controllo, ma
  non si usa: git parte con l'ambiente della sessione, aiutanti compresi.
  Clone, fetch, ls-remote e spinta di un ramo `worker/*` passano; il proxy
  rifiuta solo le cancellazioni di rami e tag.
- **Il clone lo fa dispatch** (#3279), con lo stesso `git-server clone`, prima
  di consegnare il ruolo, e mette il clone sul ramo del lavoro: il comando
  lanciato da un worker lo giudica il classificatore della modalità automatica,
  che su certi lavori lo nega a ogni tentativo. Se fallisce, un lavoro server
  esce come guasto `filo-security` col testo di git; il no del server al
  biglietto e un lavoro che tocca il server solo se serve arrivano al ruolo.
- **Il passo dell'owner**: la routine dei lavori server ha fra i suoi
  repository sia Filo sia `sathyaram1/filo-security` (claude.ai/code/routines,
  impostazioni avanzate). Senza, git-server dice che manca l'aggancio.
- **La cartella di partenza.** Con due repository la sessione parte dalla
  cartella sopra i cloni. Gli strumenti trovano Filo dal proprio percorso; se
  la sessione non sta dentro Filo, il preflight dice all'orchestratore di
  entrarci (`cd` col percorso intero) prima del setup e di git. Il rapporto di
  fine sessione trova il transcript dall'id della sessione. Il comando del
  compito programmato non nomina la cartella:

  ```bash
  export FILO_ROUTINE=1
  node "$(ls -d scripts/dispatch.mjs */scripts/dispatch.mjs 2>/dev/null | head -n 1)" --preflight
  ```

  Il `cd` non basta per le impostazioni: Claude Code legge quelle del
  progetto solo dalla cartella di partenza, e da sopra i cloni i ganci di Filo
  (salvataggio automatico, guardia del ramo) non partirebbero, nemmeno per i
  worker (#1967). Il preflight li porta nelle impostazioni utente insieme al
  gancio dell'orchestratore cieco, con la cartella del progetto fissata al
  checkout; ognuno tace dove il progetto della sessione ha già il suo script,
  così dentro Filo non gira due volte (`scripts/lib/ganci-del-progetto.mjs`).

- **Cosa non garantisce.** In cloud il proxy autentica qualunque git della
  sessione verso i repository agganciati, non solo quelli di git-server: il
  sì del server lo fa rispettare lo strumento, non la rete. Quello che arriva
  su main di filo-security passa comunque dal registro dei rami e dal
  cancello.

## 15. Schede e testi dei feedback per chi gestisce il lavoro: `routineFeedback` (#1785)

Il manutentore in cloud (SPEC-RIDISEGNO-LAVORO.md § 5, fase 2) legge le schede e,
per scriverle, i testi dei feedback: dal cloud non ci sono token admin né chiave
di decifratura, quindi li dà il server.

- **`routineFeedback` `{ ticket, op: 'leggi', numeri: [...] | 'aperti', schede?, testi?, allegato? }`**
  → `{ ok, voci, resto }`. Solo un biglietto con l'ambito `gestione_lavoro` o quello
  del manutentore (che il server emette senza ambiti);
  schede e testi solo se gira nell'ambiente dei riservati (SPEC-DOMANDE § 5.1:
  sono testo riservato), altrimenti si leggono solo numeri, stati e attese. Per
  ogni numero: la riga dell'indice, la scheda salvata nel feedback e, con
  `testi`, titolo, pagina, testo, conversazione, il mittente senza identità e
  gli allegati testuali in chiaro, decodificati come li legge l'app (un tipo
  testuale anche fuori da UTF-8; uno testuale solo per nome solo se è UTF-8,
  altrimenti `nonTestuale`). Un feedback segnalato come attacco o file
  sospetto ha solo la riga e `rifiutato` col motivo (la regola del lettore
  locale, provata da un gemello). Tetto: 2000 numeri, oltre `troppi_numeri`
  col conteggio; i testi a pagine da sei milioni di caratteri, il resto in
  `resto`, un allegato che non ci sta torna `rinviato` e si chiede da solo con
  `allegato`. Il biglietto si sporca prima che esca testo, o una scheda, non
  fidati; con `testi` anche per la conversazione scritta da un biglietto
  sporco, con la regola del payload e delle sessioni (#2166); la stessa regola
  vale per un allegato della conversazione chiesto da solo.
- **`routineFeedback` `{ ticket, op: 'scheda', numero, scheda, rilettura?, modello? }`**
  → `{ ok, scheda, aggiornato }`: la scheda validata con `src/shared/schede.js`,
  cifrata nel feedback (`scheda`) con la versione dello schema, la fonte e la
  fiducia di chi la scrive e del feedback; `schedaAt` in chiaro è l'ora della
  scrittura, uguale all'aggiornamento del feedback finché nessuno lo tocca.
- **`ownerSchede` (callable owner)** `{ op: 'scheda', … }`: la stessa scrittura
  dalla macchina dell'owner.
- **Il giro di lettura (#3042)**: `{ ticket, op: 'giro' }` dà i feedback da
  leggere coi soli numeri, `{ ticket, op: 'giro.consegna', esito, domande, schede }`
  salva l'esito a scelte fisse in `giriLettura`, con schede e domande cifrate
  per l'owner. Solo un biglietto con l'ambito `giro_lettura`, mai quello del
  manutentore, e solo nell'ambiente dei riservati. Il manutentore lo legge come
  numeri (`giro`) e lo applica per id (`giro.applica { giro }`): le schede si
  salvano allora, con la fiducia di chi le ha consegnate e del feedback.
  Il compito legge i testi con `leggi`, che lo sporca al primo non fidato: da
  lì ogni sua scheda, anche di un feedback fidato, al manutentore arriva coi
  soli campi a scelta fissa (prova del server `giro-lettura-3042`, «nato
  pulito»). Le due operazioni danno al manutentore il segno di chi ha letto dati privati
  (#2027.7), perché l'esito nasce da chi ha letto i testi; il perché di un esito
  non applicato, e del rifiuto dell'esito intero, gli arriva solo come codice da
  elenco (#3144: la prova di tenuta è rossa su un campo di testo libero).
- **Registro**: ogni lettura con schede o testi e ogni scheda scritta vanno in
  `routine-letture` (biglietto, ruolo e tutti i numeri usciti con testo o scheda,
  senza i rifiutati), che `routineLog` rimanda in `letture`.
- **Due strade, stessa uscita**: `npm run feedback:leggi` e `npm run
  feedback:schede` passano dal server in una routine (`isRoutineInstance`) col
  biglietto, dal token dell'owner altrimenti (`scripts/lib/feedback-cloud.mjs`).
  Il server rimanda campi in chiaro e la cornice la mette l'app su tutte e due.
- **La cartella delle schede è una copia**: quello che conta è la scheda nel
  feedback. `elenca` scrive nell'indice l'ora della scheda che ogni feedback ha
  (`nelFeedback`), ed `elenca`, `scrivi` e `rileggi` mandano, senza agente, le
  schede buone e fresche della cartella che non sono quella (#1785.2): anche quelle scritte
  prima che le schede stessero nei feedback, o lasciate da un comando
  interrotto. Prima di mandare, `scrivi` e `rileggi` rileggono i feedback come
  `elenca` e riscrivono l'indice: un indice vecchio non fa sovrascrivere una
  scheda più nuova.
