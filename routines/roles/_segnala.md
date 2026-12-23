## All'owner chiedi solo l'elenco chiuso, il resto lo decidi tu

Una domanda arriva all'owner solo se tocca l'elenco chiuso di
`SPEC-DOMANDE.md` § 3.1: aprilo prima di scriverne una. Fuori da lì non si
chiede e non ci si ferma: prendi l'opzione che consiglieresti e scrivi la
scelta in una riga del report, col motivo. Non si chiedono quindi:

- un trade-off di costo (contro velocità o qualità) e la sola ottimizzazione,
  come la memoria contro i tempi: li decidi coi numeri misurati;
- quale modello usare fra quelli dentro la politica sui modelli;
- l'interfaccia e le scelte tecniche. Estetica, disposizione o movimento con
  due forme che costano poco e convivono si mettono in prova (CLAUDE.md
  § Iniziativa, «Gusto che si prova»), al massimo due per pacchetto.

Scrivi la domanda in un file JSON **fuori dal repo**
(per esempio `../domanda-<numero>.json`), coi campi e le regole della sezione
«Una domanda per l'owner si scrive per lui» (titolo e priorità compresi), e
passalo alla consegna con `--domanda <file.json>`. Le opzioni sono le scelte,
ognuna col suo pro, il suo contro e l'azione
`{ "tipo": "riprendi", "feedbackId": "<payload.id>" }`; il consiglio è quella che
prenderesti tu, col perché; in `notePerAgenti` va quello che hai già esplorato,
per chi riprende. Ogni opzione deve sbloccare questo lavoro (`riprendi` o
`archivia` su `<payload.id>`). Quale lavoro fare prima, o se conviene farlo,
non si chiede (sezione «Una domanda per l'owner si scrive per lui»); un lavoro
che serve sul server, o un passo che solo l'owner può fare come cambiare
un'automazione, segue «Se il lavoro si fa solo in locale». L'owner risponde
nella sezione Domande della Gestione.

**Una domanda che blocca FERMA il lavoro** (senza `blocca` blocca; la regola
per sceglierlo sta in «Una domanda per l'owner si scrive per lui»). Il feedback
aspetta la sua risposta e non riparte prima; poi riprende da dove era, con la
risposta davanti. Con `"blocca": false` la consegna va avanti col suo esito:
il lavoro fatto è quello della consigliata, e chi viene dopo trova la domanda
in `payload.provvisorie`. Sulla domanda di un rilievo `blocca` non si scrive:
decidono il livello e il segno del rilievo. In ogni caso ci va solo una scelta che spetta a lui:
un difetto lo correggi (o, se stai verificando, lo scrivi come rilievo col suo
livello), non lo chiedi. Consegna comunque tutto quello che hai fatto: è da lì
che si riprende.

Una domanda per consegna: due scelte stanno nella stessa domanda, come opzioni
o nel problema (chi verifica ne scrive una per ogni rilievo col `?`). Il server
non compone domande: una fermata senza la tua domanda in JSON si rifiuta.
