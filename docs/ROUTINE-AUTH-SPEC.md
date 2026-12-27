# Il canale autenticato delle routine

Chi lavora sui feedback legge testo scritto da sconosciuti. Per questo chiede, e il server controlla. Qui stanno le regole che dal codice non si capiscono.

## 2. I principi

1. **Chi legge testo non fidato non tiene segreti che valgono.** Un feedback può manipolarlo.
2. **Un segreto, un potere.** Così una fuga non costa tutto, e una chiave si revoca da sola.
3. **L'autorità sta sul server.** Un programma locale che dà permessi lo può lanciare anche il modello.
4. **Ognuno riceve solo il suo lavoro.**
5. **Nel dubbio ci si ferma.** Un giro saltato costa meno di uno senza controlli.
6. **Una sessione, una fiducia.** I worker di un contenitore leggono i file l'uno dell'altro: se un biglietto si sporca, si sporcano i fratelli e la sessione non ne riceve altri.

**Fidato e non fidato non si mescolano.** Chi riceve testo non fidato diventa non fidato, e lo diventa ciò che scrive. Lo decide il server prima di consegnare il testo. Web e posta tolgono la fiducia a una routine, non a una sessione sul PC dell'owner (`SPEC-DOMANDE.md` § 1.2).

## 3. Chi tiene cosa

- **Orchestratore**: una parola d'ordine, solo nel prompt. Nell'ambiente la erediterebbe ogni worker.
- **Worker**: un biglietto, che vale per un lavoro solo.
- **Server**: la chiave che decifra i feedback e le credenziali di fusione. Di parole d'ordine e biglietti conserva solo l'impronta.

Le classi di chiave stanno in `src/shared/routineChiavi.js`. Se una macchina va persa si revoca la sua: `npm run routine:chiavi -- revoca <nome>`.

## 4. Il flusso

L'orchestratore chiede un biglietto, il server sceglie il lavoro e ce lo lega. Il worker apre, consegna, rilascia.

- L'orchestratore non sa su cosa si lavora: ha la parola d'ordine, quindi il testo dei feedback non deve arrivargli.
- Il battito tiene vivo il semaforo e lo avvia `dispatch`: ciò che deve succedere sempre non si affida a un modello. Dice che la sessione è viva, non che produce, quindi c'è anche un tetto duro.
- Gli strumenti del giro sono una copia presa da main (`scripts/lib/tools-pin.mjs`): un ramo vecchio ne riporterebbe di vecchi, senza un errore.

## 5. Cosa controlla il server a ogni consegna

Il biglietto è vivo; feedback e ramo sono i suoi, non quelli scritti nel messaggio; il ruolo permette l'azione; i tetti di frequenza reggono. Chi ha corretto non giudica la propria correzione. Ogni rifiuto resta in un registro per l'owner: chi esce dal perimetro può essere manipolato.

### 5.5 Il passaggio di stato

Il server lo controlla sullo stato vero, che solo lui sa decifrare (`src/shared/feedbackTransitions.js`).

## 6. Cosa riceve ogni ruolo

L'elenco sta sul server. Due righe non si allargano:

- **Il controllo di sicurezza riceve ramo, diff, controllo precedente e origine del lavoro** (`owner`, `manutentore`, `altro`: la calcola il server, nel dubbio `altro`, #3430). Mai il testo del feedback, che potrebbe convincerlo.
- **Chi verifica non riceve il report di chi ha risolto.** Deve partire dal sintomo.

## 7. Cosa non garantisce

- Un worker manipolato può mentire sul proprio lavoro. Si limita il perimetro, non la sincerità.
- La sessione la dichiara chi chiede il biglietto. Vale solo se l'ha accesa il server, per la routine della parola d'ordine usata: altrimenti il biglietto nasce non fidato e nessun lavoro server esce. Le sessioni avviate a mano o dal calendario il server non le accende, quindi stanno in questo caso.
- **Una sessione locale decide da sola se il suo biglietto nasce pulito** (#1924.1, limite accettato dall'owner con D-263). Chiuderlo costerebbe un suo gesto a ogni biglietto.

## 8. I due testi

Il report per l'owner è cifrato, perché può raccontare un buco prima che la correzione arrivi agli utenti. La frase per chi ha segnalato è in chiaro, perché lui la chiave non ce l'ha.

### 8.5 L'owner scrive con le sue credenziali

`scripts/owner-feedback.mjs` non passa dal canale, e le routine non lo usano.

## 10. Pacemaker e guasti

- I giri li accende solo il pacemaker del server: un punto solo da spegnere.
- «Qualcuno sta lavorando» lo dicono semafori e battiti, mai un segno che una sessione morta lascerebbe in giro.
- Un guasto si dichiara nel rilascio (`release <biglietto> --guasto "motivo"`): a parole non lo legge nessuna macchina. Ferma solo il suo lavoro, finché il manutentore non lo sblocca.
- **Un contenitore ripartito da solo non è un guasto** (#4028): la veglia rilascia con `riavvio: { testo, verdi }` accanto al `fault`, e il server rimette il lavoro in coda. Il guasto vale se la memoria c'entra, o alla seconda ripartenza di fila senza un esito in mezzo.

## 11. La fusione la fa il server

Su `main` scrive solo l'identità del server. Il muro è la regola di protezione su GitHub; le guardie locali evitano di farsi respingere in silenzio.

- **Il controllo di sicurezza è obbligatorio sul lavoro non fidato, e su quello fidato che tocca una zona delicata.** Un lavoro fidato coi registri puliti che non ne tocca nessuna non lo fa: l'ha deciso l'owner (#2508 del 14/11/2026, confermato in D-481 e D-658). Se la fiducia o il diff non si leggono, il controllo si fa; il cancello rilegge fiducia e zone prima di fondere.
- **I poteri del manutentore restano sotto il controllo**: li dà il server, e tutto `functions/src/routine/` è zona delicata, come i file che decidono il salto. In Filo lo sono il suo ruolo e il comando principale; i pezzi che il comando chiama no, perché da soli non danno poteri.
- **Un controllo bocciato** lo salta l'owner. Su un lavoro chiesto da lui, coi registri puliti, lo saltano anche la regola del server, se il solo motivo è un allargamento del manutentore, e il manutentore alla terza bocciatura, da un biglietto pulito e se il lavoro non tocca le sue guardie né `.github/` (#3430). Su ogni lavoro fidato coi registri puliti la regola lo salta se il solo motivo sono dati a forma chiusa in più per il manutentore (#4388). I casi: `FEEDBACK-STATES.md` § 5.
- **Un controllo passato come lavoro dell'owner** vale alla fusione solo finché il lavoro è fidato: non cercava un attacco. Persa la fiducia, si rifà.
- **Un esito vale per lo sha esaminato**, e si fonde quello.
- **I controlli automatici (L5) girano sempre**, anche per `npm run finish`, sul diff che il server scarica da GitHub: uno consegnato potrebbe essere ripulito.
- **L5 ha poche regole, sui fatti e senza modelli** (#3433): un file protetto, o un comando npm cambiato; una dipendenza nuova o una versione cambiata; un servizio (host o IP pubblico) che su main non c'è; una chiave; un diff che non si legge per intero o troppo grande. Una regola entra solo se non si evita cambiando le parole del codice, scatta di rado sul lavoro onesto, e il suo scatto è una frase che l'owner giudica senza leggere codice. Se una lettura manca, la regola scatta e lo dice.
- **Le frasi le scrive il server**, le stesse in Gestione, nella pagina delle approvazioni, nella nota e nel recap. Il recap dato al manutentore fidato porta solo i file protetti e il numero delle altre frasi: i nomi di servizi e dipendenze li sceglie chi scrive il lavoro. Ciò che L5 non guarda (un controllo tolto, codice dinamico, un canale nuovo) è compito del controllo di sicurezza; i limiti accettati dall'owner stanno nel DESIGN del server, § 7.
- **Una prova che nomina un sito finto** usa un nome in `.test` o `example.com`, che L5 non conta.
- **L5 registra e non ferma un lavoro fidato coi registri puliti**, quello del ramo dell'app e, in un lavoro server, quello del ramo del server. La condizione sta in un posto solo (`regolaDelServer.vale`), la stessa del controllo di sicurezza, e la leggono tutte le strade che fondono, anche dal PC (#3314).
- **Un lavoro non fidato o a catena sporca fermato da L5 aspetta il sì dell'owner**, mai quello del manutentore. Il sì vale per tutto il commit a cui è stato dato; su un commit nuovo copre solo ciò che ha visto, e un blocco nuovo si chiede di nuovo.
- **Le automazioni di GitHub (`.github/`)** girano con permessi che nessun lavoro deve potersi dare. Un lavoro non fidato che le cambia aspetta il sì dell'owner; in filo-security restano sempre a lui.
- **Un lavoro fidato con una chiave dentro** torna in correzione: la fiducia non lo fa passare.
- **Un lavoro verificato si fonde appena chi lo ha in mano lo rilascia**, senza altre prove: girano su main. Con main rosso Filo non si pubblica, e il manutentore fa correggere o annullare la fusione.
- **La fila delle fusioni si legge fino a 500 lavori per attesa.** Se arriva al tetto, il giro lo scrive nel registro del server. Il tempo del giro comprende la lettura della fila: se se lo mangia lei, un lavoro si tenta lo stesso.
- **Un conflitto nei soli file che una regola del progetto unisce** (registro delle novità, elenchi condivisi) lo scioglie il server, in ogni prova di fusione e in ogni fusione. Se la regola rifiuta, il perché arriva nella nota del riallineamento. Una lettura che GitHub non dà non è un conflitto: si riprova, e un sì dell'owner resta da spendere.
- **Un file che git unisce senza conflitti ma che non si carica vale come un conflitto** (#2414): in ogni fusione del server, prima di toccare `main` o il ramo, i file di codice scritti dalla fusione passano un controllo di sola sintassi. Se uno è rotto e nei due lati non lo era, `main` resta fermo e il lavoro torna al resolver col nome del file. Un errore di logica fra file diversi non lo vede: quello lo trovano le prove su `main`.
- **Un lavoro server** porta su main prima la parte dell'app, poi la sua. Le copie generate dalle fonti di Filo le rifà la pubblicazione, che con una prova rossa non pubblica.
- **Fanno eccezione le sentinelle**, un elenco chiuso nel codice del server: guardano se L5 riconosce il codice dell'app com'è adesso, e non provano niente di ciò che si pubblica. Una sentinella rossa apre un allarme a priorità 3 e la pubblicazione esce. Se guarda una copia che il server incorpora, ferma come le altre.

## 12. Il numero di versione

Lo calcola e lo scrive il server. Non accetta né numero né contenuto da chi chiama: sarebbe un push su `main` travestito.

La minor del canale stabile (`SPEC-DOMANDE.md` § 4.2) ha un indirizzo suo, `releaseMinor`: esce solo il lunedì ora di Roma, una volta a settimana, e mai con un feedback di sicurezza a priorità 3 aperto. Una settimana saltata si registra e non si ritenta: la mostra il Log di Gestione.

## 13. La domanda di fine sessione

La sceglie l'owner (`src/shared/routineChiusura.js`). Arriva anche dopo un guasto, quando la risposta è più utile. Anche le risposte sono testo non fidato.

Con la risposta dell'orchestratore viaggia il rapporto dei suoi turni dopo l'ultimo rapporto arrivato: nessun rilascio li porta. Se il server non lo prende, la risposta riparte senza e lo si dice.

Un'accensione fermata dal controllo iniziale (routine spente, o guasto) manda il solo rapporto, col motivo: niente domanda, e niente riga fra le risposte dell'owner.

## 14. Lavori server e git

Git verso filo-security passa da `scripts/lib/git-server.mjs`, che chiede prima il sì al server: biglietto pulito e feedback fidato. In cloud autentica il proxy della sessione, quindi il no lo fa rispettare lo strumento, non la rete.

La sessione parte sopra i cloni di Filo e filo-security, e il suo comando non nomina la cartella:

```bash
export FILO_ROUTINE=1
node "$(ls -d scripts/dispatch.mjs */scripts/dispatch.mjs 2>/dev/null | head -n 1)" --preflight
```

## 15. Schede e testi dei feedback

In cloud li dà il server, in locale il token dell'owner (`scripts/lib/feedback-cloud.mjs`). Il biglietto si sporca prima che esca testo non fidato. Conta la scheda nel feedback; la cartella locale è una copia.

## Integrità del ramo

Lavorare sul ramo sbagliato è spreco; giudicarlo è un danno, perché il verdetto viene creduto (`scripts/lib/branch-integrity.mjs`).

- Se `dispatch` non riesce a mettersi sul ramo, non consegna il lavoro.
- Un nome di ramo per tentativo, mai riusato: un nome giusto non può nascondere un contenuto vecchio.
- Ogni consegna ricalcola dove sta la cartella e rifiuta se il ramo non è quello assegnato.
- Dopo un'interruzione si riparte dalla punta pubblicata. I commit scartati si spostano, non si distruggono.
- Il salvataggio automatico spedisce solo il ramo di lavoro, mai `main`.
