# Domande, fiducia e compiti

Se testo e codice divergono, vale il codice. «Server» è `functions/src/` del repo filo-security.

Una **domanda** è una scelta che spetta all'owner. Un **biglietto** è il permesso con cui un agente parla col server per un solo compito.

## 1. Fiducia

**1.1 Due valori.** Non fidato vuol dire una cosa sola: dentro può esserci testo di un estraneo che nessuno ha guardato (#4388). Nasce non fidato solo:

- ciò che viene dagli utenti (segnalazioni, riaperture dalla bacheca, segnalazioni di Filo per loro conto), e ciò che scrive chi l'ha letto prima che l'owner lo segni fidato;
- ciò che scrive una routine cloud che ha letto web o posta.

Il resto nasce fidato, anche quando la provenienza è ignota. Chi nasce da altri è fidato solo se lo sono tutti i genitori (server, `fiducia.js`).

**1.2 Biglietti che si sporcano.** Un testo non fidato può convincere l'agente che lo legge. Da lì tutto ciò che l'agente scrive è non fidato, senza ritorno. Un biglietto sporco sporca gli altri vivi della stessa sessione cloud. In una routine sporcano anche web, posta e connettori.

Una **sessione sul PC** resta fidata dopo web, posta e connettori (l'elenco: `scripts/lib/letture-esterne.mjs`), ma da lì ciò che apre non porta `fidatoDallOwner`: un sospetto di attacco del controllo di sicurezza si ferma dall'owner. Che un testo letto lì la inganni è un rischio accettato. Il suo biglietto resta aperto anche a sessione finita, perché chi la riprende lo ritrovi sporco se lo era.

**1.3 Deleghe.** Un agente sporco passa agli altri numeri, mai testo: un riassunto porterebbe con sé l'ordine nascosto. Le unioni le fa il manutentore.

**1.4 Chi parla lo dice il canale.** Autore e fiducia vengono dalle credenziali, mai dal testo. Le azioni di consenso partono solo da un gesto dell'owner nella finestra (server, `domande/effetti.js`).

**1.5 Fusione.** Un lavoro è fidato se lo è il feedback e se ogni consegna del ramo viene da un biglietto pulito (server, `fiduciaRamo.js`).

- Il **controllo di sicurezza** passa su ogni lavoro non fidato, e su quello fidato solo se tocca una zona delicata: l'ha deciso l'owner (#2508 del 14/11/2026, confermato in D-481 e D-658), accettando che un agente pulito possa scrivere un buco per errore fuori da quelle zone. Quando serve: `FEEDBACK-STATES.md` § 3a.
- Un **lavoro non fidato** che tocca una parte delicata (L5) si ferma e aspetta il sì dell'owner.
- Un **lavoro fidato** a catena pulita non si ferma per L5, che resta registrato: la regola è nel server, in `routine/regolaDelServer.js` (#3314).
- Le **automazioni di GitHub** (`.github/`) del server vogliono il sì dell'owner anche su un lavoro fidato. Quelle dell'app lo vogliono se il lavoro non è fidato.
- Un **lavoro fidato** a catena pulita bocciato dal controllo di sicurezza lo decide la stessa regola, secondo chi l'ha chiesto. Uno dell'owner non si ferma su di lui, salvo se alla terza bocciatura tocca le guardie del manutentore o `.github/`, o il manutentore è spento (#3430). Un dato a forma chiusa in più per il manutentore non ferma nessuno di questi lavori (#4388). I casi: `FEEDBACK-STATES.md` § 5.

**1.6 Nascita.** Un feedback fidato salta i giudici, uno non fidato no. Se arriva da un processo dell'owner ma non è fidato, aspetta il sì in Ricevuti. Un lavoro server parte solo se è fidato. Il feedback che lo smistamento apre da un guasto è fidato se lo sono la domanda e il biglietto che la smista.

**1.7 Chi scrive il timbro.** Solo il server. Le regole del database lo vietano ai client.

**1.8 Radici.** Ogni testo ricorda da dove viene; quali radici tolgono la fiducia lo dice `radici.js` del server. La fiducia la dà solo l'owner da Gestione; una sessione può solo toglierla. Ciò che il gesto dell'owner copre, testo del feedback e note, non sporca chi lo legge dopo (#4424). Un comando per darla manca apposta: lo userebbe un agente ingannato. La radice di un feedback usa l'id del documento, perché il numero lo sceglie il client.

**1.9 I non fidati di prima** (#4388). La regola nuova non li fa risalire da sola. Gestione elenca nei Ricevuti quelli che oggi nascerebbero fidati, e l'owner li segna con un gesto solo, che si annulla: valgono come nati fidati, senza `fidatoDallOwner`. Quelli di provenienza ignota stanno a parte e si segnano uno alla volta.

## 2. Gestione

**2.1 Sezioni.** Sono in `src/shared/manageReview.js`.

**2.2 Ricevuti e Domande.** In Ricevuti l'owner giudica la sicurezza sul testo originale, in Domande fa scelte di prodotto. Un feedback fermo per sicurezza non si sblocca da una domanda: il suo testo può averlo scritto chi attacca. Fa eccezione un lavoro fidato a catena pulita, che per la sicurezza decide la regola del server (server, `regolaDelServer.js`): la risposta vale, un lavoro bocciato torna in correzione e uno fermo alla fusione ripassa dalla verifica.

## 3. Domande

**3.1 Forma.** Campi, limiti e azioni sono in `src/shared/domande.js`. Una domanda **blocca** se andare avanti farebbe un danno che dopo non si rimedia, o se manca un fatto che sa solo l'owner. Nel dubbio blocca. Altrimenti si prosegue con l'opzione consigliata. Un **«da fare»** è un passo che può compiere solo l'owner (quali, in fondo all'elenco chiuso). Il testo dei tasti lo genera il codice dall'azione, mai chi chiede: un'etichetta falsa farebbe approvare altro. In una scelta visiva ogni opzione porta una `bozza`, la schermata di come verrebbe: lo strumento la carica cifrata e il server accetta solo il link di un caricamento di Filo. Una riscrittura dello smistamento che le perde tutte si rifiuta.

**Il file di chi chiede** è un JSON:

```json
{ "titolo": "al più 10 parole", "priorita": "bloccante | importante | quando_puoi", "contesto": "", "problema": "finisce con cosa deve fare lui",
  "opzioni": [{ "testo": "", "pro": "", "contro": "", "azione": { "tipo": "riprendi", "feedbackId": "<payload.id>" } }],
  "consiglio": { "opzione": 0, "perche": "" }, "blocca": true, "notePerAgenti": "ciò che hai già esplorato" }
```

- Almeno due opzioni vere, ognuna con pro e contro. Niente lineette e, fuori dai `passi`, niente nomi di file, funzioni o comandi: i dettagli tecnici vanno in `notePerAgenti`.
- In una scelta visiva ogni opzione che ha un aspetto porta `"bozza": "<percorso .png>"`, anche «lasciare com'è», con la stessa finestra e lo stesso stato: `npm run test:shoot -- --out <cartella fuori dal repo> "<scenario>"`. Nel ramo resta al più la bozza consigliata; come rifare le altre va in `notePerAgenti`.
- Un «da fare» ha `"tipo": "da_fare"`, la guida in `"passi": [{ "testo": "", "link": "", "opzione": 0 }]`, il perché in `contesto`, un'opzione «Fatto» che riprende il lavoro e niente consiglio. Un link non si inventa: se non lo sai, dillo nel testo.

**`passi`** (#1972): la guida di ciò che l'owner deve fare di persona, un elenco ordinato di `{ testo, link, opzione }`. Serve ogni volta che un'opzione chiede qualcosa alla sua macchina o alle sue credenziali (GitHub, un segreto, Firebase), ed è obbligatoria in un «da fare»: quelli nati prima la portano in `problema`. `testo` è una riga e una cosa sola da fare, e può nominare il file o il pulsante che l'owner deve trovare sulla pagina. `link` è l'indirizzo intero della pagina da aprire, http o https; scritto nel testo si rifiuta, perché lì non si clicca. `opzione` è l'indice, da 0, di quella che chiede il passo; in un «da fare» senza vale 0, «Fatto». Gestione li mostra sotto «Cosa deve fare lei», dopo le opzioni, e in un «da fare» prima dei pulsanti. I tetti di righe del testo per l'owner non li contano. Una riscrittura dello smistamento che tiene un'opzione e ne perde i passi si rifiuta (`passi_persi`).

**L'elenco chiuso** (#3412, decisione dell'owner del 18/12/2026). Sta solo qui: ruoli e CLAUDE.md rimandano a questa voce, non la copiano. All'owner arriva solo una domanda che tocca:

- soldi (una spesa sua: un abbonamento, un servizio a pagamento, i crediti degli utenti);
- dati degli utenti e privacy;
- sicurezza, segreti e permessi, compresa una libreria di altri da aggiungere (D-468);
- terzi e account: siti, servizi esterni, licenze, credenziali;
- un modello o un fornitore fuori dalla politica sui modelli: un modello stretto non elencato, un fornitore nuovo;
- la direzione del prodotto: cosa fare o non fare, non come farlo;
- un fatto che sa solo l'owner;
- solo nelle domande aperte dal manutentore: una sua proposta che aggiunge un meccanismo al modo di lavorare, o il suo dissenso su una richiesta dell'owner (#4305).

«Tocca» ha il criterio di «blocca»: scegliere male lascia un danno che un altro giro non rimedia. L'ultima voce non lo chiede: basta che la domanda sia una delle due. Un riquadro che mostra dei prezzi non tocca i soldi. Una domanda che mescola le due cose tocca l'elenco: meno chiamate al modello, ma un testo cancellato che il modello vede ancora (D-427), resta dell'owner. Nel dubbio su sicurezza, soldi e dati decide l'owner, e lo stesso in ogni dubbio su una domanda non fidata; negli altri dubbi decide l'agente.

Tutto il resto lo decide l'agente col consiglio, senza chiedere: l'interfaccia; la sola ottimizzazione, un compromesso fra risorse tecniche in cui ogni opzione dà lo stesso risultato all'utente (memoria contro tempo, durata delle prove, spazio su disco, banda, numero di chiamate, quota degli agenti; D-339); le scelte tecniche; un modello dentro la politica; il processo, tranne l'ultima voce dell'elenco. Chi lavora scrive la scelta in una riga nel report; una domanda nata lo stesso la chiude lo smistamento (§ 3.5).

Un «da fare» arriva all'owner solo se chiede le sue mani: un segreto, un'impostazione di GitHub o di Firebase, una prova dal suo PC, un gesto di fiducia o di approvazione. Un passo che può fare un agente o una sessione locale, come impostare un modello predefinito, è un lavoro: lo smistamento lo passa a un feedback.

**3.2 Note per agenti.** Stanno chiuse in fondo alla domanda. Se non sono fidate, sporcano chi le riceve.

**3.4 Risposta.** Una scelta applica la sua azione. Le sole parole non applicano niente: nasce il compito «Gestisci la risposta». Se il feedback non è fermo, la decisione si accoda e lo stato non cambia. Una risposta diversa dalla provvisoria su un lavoro già fuso continua in un figlio, e il fuso resta chiuso.

**3.5 Prima dell'owner.** Ogni domanda passa dallo smistamento (`routines/roles/smistamento.md`), che ferma guasti, doppioni, cose già decise, cose fuori dall'elenco chiuso e cose del manutentore. Fa eccezione il «da fare» scritto da un biglietto fidato del manutentore: arriva subito all'owner, perché può essere il gesto che fa ripartire le routine, e lo smistamento è una routine (#3879). Prima di aprire il feedback di un guasto, se la chiave non ne trova uno, il server elenca quelli aperti da Filo nelle ultime 24 ore e i difetti più vecchi ancora aperti: lo smistamento ne sceglie uno per numero o li dichiara guardati, e due smistamenti insieme si vedono (#3737). Quello che apre nasce fidato se lo sono il suo biglietto, la domanda e il lavoro fermo; per questo a un biglietto pulito i feedback non fidati arrivano col solo numero (#3896). Un lavoro fidato che aspetta un feedback in `design` manda al manutentore il segnale `attesa_ferma`, coi numeri. All'owner resta l'elenco chiuso (§ 3.1). Se non riesce, la domanda esce com'è. Fuori dall'elenco risponde il consiglio di chi chiedeva, senza un principio: è una risposta automatica che l'owner può riaprire, e il recap del manutentore conta quante sono e quante ne riapre, il dato che dice se l'elenco è giusto. Che una domanda tocchi l'elenco lo giudica il compito, non il server: per questo può scegliere solo il consiglio, mai una mail o un gesto dell'owner. «Gestisci la risposta» non esegue mai azioni di consenso, e non abbassa, archivia o mette in attesa una priorità 3: lì chiede all'owner di scegliere l'opzione (D-293).

Chi ha letto testo di altri propone, e il server controlla sullo stato di adesso (#3798). Una domanda riscritta da un biglietto non fidato mostra sotto ogni opzione il testo originale con lo stesso indice, quando è quello che riceve chi lavora: la domanda l'aveva fatta un fidato, e l'owner non l'ha segnata fidata dopo la riscrittura. Negli altri casi chi lavora riceve la riscrittura che l'owner ha davanti, e la riga non c'è. Se le scelte non corrispondono, l'originale è aperto da solo e il server lascia la domanda fuori dal consiglio in blocco. Lo smistamento non rimette in moto un lavoro fermo per sicurezza, e chiude una priorità 3 per una sorella solo se anche lei è a 3. Una domanda nata dal giro di lettura è sempre riservata. Il giro propone l'archiviazione di un feedback fidato senza farla, non lo unisce a uno non fidato, e vale tre giorni solo sul testo che ha letto. Un doppione si chiude solo verso un originale risolto, o aperto e non fermo per sicurezza.

**3.6 Registro.** Una risposta può lasciare un principio, e prima di chiedere si guarda lì. Un principio non fidato non arriva a un biglietto pulito; uno contestato non si riusa; nessuno chiude un «da fare». Una risposta scritta da una sessione locale vale come dell'owner; su un lavoro server lui la conferma.

La revisione può assorbire in una domanda quelle che sono casi dello stesso problema, mai una che ferma un lavoro: solo la sua risposta lo riprende. Il ripensamento che le chiude tutte sta in `proposta`, e la fiducia della domanda scende a quella di chi l'ha scritto. Un'opzione, o il consiglio, decide solo il primo caso: per questo una domanda con `proposta` resta fuori dal consiglio in blocco, e le parole dell'owner passano sempre da «Gestisci la risposta».

**3.8 Lavori fermi.** Diventano domanda solo se c'è una scelta. Un guasto non arriva all'owner. Un fermo di sicurezza va in Aspettano. Casi in `src/shared/domande.js` e `FEEDBACK-STATES.md` § 5.

## 4. Compiti ricorrenti e manutentore

**4.1 Ricorrenti.** Sono in `src/shared/ricorrenti.js` e li cambia solo l'owner. Il rapporto che ognuno lascia al giro dopo conserva la sua fiducia, o un testo sporco tornerebbe pulito.

**4.2 Suite e versione stabile.** È stabile solo una versione con la suite completa verde. L'audit di sicurezza apre feedback fino a priorità 2: alla 3 li porta solo l'owner. I canali di aggiornamento sono due: Veloce riceve ogni versione, Stabile solo le minor: quella del lunedì (00:00 a Roma) e quella che apre il mese. Nessuna delle due esce se c'è un feedback di sicurezza a priorità 3 aperto.

**4.3 Manutentore.** Regole in `routines/roles/manutentore.md` e `FEEDBACK-STATES.md` § 3b. Non riceve testo non fidato, non scrive codice, non risponde al posto dell'owner e non allenta le proprie guardie.

**4.4 Sprechi.** Contesto inutile, lavoro a vuoto e cache scaduta sono indizi, non obiettivi.

**4.7 Rami.** Cosa cancellare lo decide una regola del server (`routine/potatura.js`), che prima salva nome e commit.

## 5. Ambiti

**5.1 La triade.** Nessun compito ha insieme testo non fidato, dati privati e un modo di agire all'esterno. Insieme, un inganno porta via i dati.

**5.2 Elenco chiuso.** È in `src/shared/ambiti.js`. Un ambito nuovo lo approva l'owner e il server ricontrolla la triade. Nessuno può approvare blocchi, dare fiducia, creare ambiti o toccare chiavi.

**5.3 Riservati.** I dati privati si leggono solo nell'ambiente che ha il server come unica uscita, e il segno «riservato» passa a ciò che si scrive dopo. Tre eccezioni sono accettate, da non «correggere»: il lavoro su un feedback aperto da un biglietto riservato finisce nel repo pubblico; il manutentore può fare la sua domanda di fine turno; e il manutentore legge il testo di ogni feedback fidato, chiunque l'abbia segnato riservato, anche se un dato privato può finire in una sua nota e da lì nel repo pubblico (D-386, owner, 16/12/2026). Gli restano chiusi i feedback non fidati e la casella, le domande, i rapporti e il taccuino dell'addetto.

**5.4 Segnalare.** Può farlo ogni biglietto. La segnalazione ne prende la fiducia e nasce senza priorità: vale 1 «da giudicare», e la legge il giro di lettura.

## 6. Feedback e compiti

**6.1 Una sola verità.** Lo stato sta nel feedback; il compito si ricava da lì (server, `compiti/fasi.js`). Alcuni compiti non hanno feedback, come i ricorrenti.

**6.3 Urgenza.** Tabella sul server, in `compiti/urgenza.js`. La fiducia non fa mai scavalcare una priorità più alta.

**6.4 Modello.** Modello e sforzo li sceglie il server secondo le scelte dell'owner.

**6.5 Numeri.** I compiti hanno numeri propri (`src/shared/compiti.js`).

## 7. Lavori server

L'agente riceve un permesso di scrittura di un'ora, legato a un biglietto pulito e vivo, e lo perde se si sporca. Su main scrive solo il cancello, dopo la verifica e, quando serve (§ 1.5), il controllo di sicurezza. Per `.github/` serve l'owner. Dettagli in `docs/ROUTINE-AUTH-SPEC.md` § 14.

## 8. Crediti

**8.1 Misura.** La percentuale vera la dà solo la barra di stato di Claude Code.

**8.2 Freno.** I crediti dicono quanto spendere, mai cosa viene prima. Se il dato manca non si frena (`src/shared/routineCrediti.js`).

## 9. Istruzioni dei ruoli

I testi dei ricorrenti li consegna il server, gli altri sono pubblici in `routines/roles/`. La difesa sono i permessi, non il segreto.

## 10. Mittenti

Il mittente (`src/shared/mittenti.js`) serve alle statistiche e non dà permessi. In Gestione si vede solo la sua origine, Utenti, Tu o Routine, che quel modulo calcola dalla classe e dal ruolo. Accanto sta il lavoro su cui stava chi l'ha aperto (`apertoDurante`, dal biglietto): racconta, non decide niente.

## 12. Sessioni e posti

**12.1 Sessioni.** Un worker per sessione (`SPEC-RIDISEGNO-LAVORO.md`). I posti li conta il server; abbassarli non chiude chi lavora.

**12.2 Cloni e figli.** Ogni worker ha un clone suo: più worktree sullo stesso `.git` si contendono i lock. Un compito figlio eredita la fiducia del padre.
