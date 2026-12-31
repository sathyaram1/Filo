# Le risposte alle domande della Console

Nella Play Console: la tua app, poi **Norme e programmi > Contenuti dell'app**. Un gruppo per ogni riquadro di quella pagina.
Le domande sono quelle note il 30 dicembre 2026: se una è cambiata, vale ciò che dice la tabella `garanzie.md` sul codice.

## Sicurezza dei dati

| Domanda | Risposta |
|---|---|
| L'app raccoglie o condivide dati degli utenti? | Sì |
| I dati sono cifrati mentre viaggiano? | Sì |
| Che modi ci sono per creare un account? | Nessuno: l'app non fa creare account |
| Gli utenti possono chiedere di cancellare i dati? | Sì. Indirizzo: `https://filo.red/transparency/privacy-completa.html#filo-sul-telefono` |

**Raccolto** per Google vuol dire che esce dal telefono. **Condiviso** vuol dire che va a un'altra azienda per i suoi scopi: Anthropic e
OpenRouter lavorano la domanda per conto di chi la fa, quindi la risposta è **no** per ogni riga.

| Tipo di dato | Raccolto | Obbligatorio? | Perché (casella) | Cosa è, in Filo |
|---|---|---|---|---|
| Messaggi > Altri messaggi in-app | Sì | Facoltativo | Funzionalità dell'app | Le domande, e il filo degli ultimi tre giorni che le accompagna. Con «Togli il rumore dalle notifiche»: le notifiche delle chat |
| Messaggi > Email | Sì | Facoltativo | Funzionalità dell'app | Con «Togli il rumore dalle notifiche»: ciò che la notifica di un'email fa leggere |
| Messaggi > SMS o MMS | Sì | Facoltativo | Funzionalità dell'app | Con «Togli il rumore dalle notifiche»: ciò che la notifica di un SMS fa leggere |
| Informazioni personali > Nome | Sì | Facoltativo | Funzionalità dell'app | Con «Togli il rumore dalle notifiche»: il nome di chi usa Filo, se l'ha detto, per riconoscerlo nei messaggi |
| Foto e video > Foto | Sì | Facoltativo | Funzionalità dell'app | Una foto allegata a una domanda |
| File e documenti | Sì | Facoltativo | Funzionalità dell'app | Un PDF o un testo allegato |
| Audio > Registrazioni vocali | Sì | Facoltativo | Funzionalità dell'app | La frase dettata, mandata a trascrivere |
| Contatti | Sì | Facoltativo | Funzionalità dell'app | Il nome e il numero di chi si chiama, o a cui si scrive, con Filo: restano nel filo e vanno con le domande dei tre giorni dopo. Di notte può uscire un nome. La rubrica intera no |
| Attività nell'app > Cronologia delle ricerche in-app | Sì | Facoltativo | Funzionalità dell'app, Personalizzazione | Con «Impara di notte»: le ricerche a vuoto |
| Attività nell'app > App installate | Sì | Facoltativo | Funzionalità dell'app, Personalizzazione | Con «Impara di notte»: i nomi delle app |
| Attività nell'app > Altre azioni | Sì | Facoltativo | Funzionalità dell'app, Personalizzazione | Le app aperte chiedendolo a Filo, che restano nel filo. Con «Impara di notte»: cosa si apre dopo una ricerca a vuoto |
| Navigazione sul web > Cronologia web | Sì | Facoltativo | Funzionalità dell'app | Con una domanda su una pagina aperta nel browser: il suo indirizzo, il titolo e il testo, che restano nel filo e possono tornare con le domande dei tre giorni dopo. Se si chiede a Filo di lavorare in un sito: il testo delle pagine di quel lavoro, senza password, codici e carte. L'elenco delle pagine viste no |
| Attività nell'app > Altri contenuti generati dagli utenti | Sì | Facoltativo | Funzionalità dell'app, Prevenzione delle frodi e sicurezza | La risposta segnalata, con la sua domanda e il motivo |
| Informazioni e prestazioni dell'app > Diagnostica | Sì | Obbligatorio | Prevenzione delle frodi e sicurezza | La versione di Filo e di Android; quale fornitore ha risposto, se non doveva |
| ID dispositivo o altri ID | Sì | Obbligatorio | Funzionalità dell'app, Prevenzione delle frodi e sicurezza | L'identità anonima e casuale che tiene il posto e accompagna una risposta segnalata |

A «I dati sono elaborati in modo temporaneo?» rispondi **no** per ogni riga: Anthropic tiene le richieste fino a un mese.

Tutto il resto è **no**: posizione, indirizzo email e numero di telefono di chi usa Filo (quelli degli altri sono i Contatti, qui sopra),
pagamenti, salute, video, musica, calendario. La posizione, la fotocamera e il microfono di un sito vanno solo a quel sito, dopo un sì, e a Filo
non arrivano: ciò che si dà a un sito navigando liberamente sul web, per quanto sappiamo delle regole di Google, qui non si dichiara. Se la
Console dice altro, la posizione diventa **sì**: facoltativa, funzionalità dell'app. Le notifiche escono dal telefono solo con «Togli il rumore dalle notifiche»,
che parte spento, o se chi usa Filo ne porta una in una domanda; quelle di banche, pagamenti e salute mai. Un codice QR letto esce solo se chi usa Filo lo porta in una domanda, e allora sta in «Altri messaggi in-app».
Il riquadro di casa col meteo manda al servizio del meteo la zona di una città scritta da chi usa Filo, non dove si trova: non è la posizione. La frase
con cui lo si chiede è una domanda, e sta anche lei in «Altri messaggi in-app».

## Pubblico di destinazione

| Domanda | Risposta |
|---|---|
| Fascia d'età | Solo **18 anni e oltre** |
| L'app potrebbe attirare i bambini senza volerlo? | No |

## Classificazione dei contenuti

Categoria: **Utilità, produttività, comunicazione o altro**. Email di contatto: `hello@filo.red`.

| Domanda | Risposta |
|---|---|
| Violenza, sesso, linguaggio volgare, droghe, gioco d'azzardo, paura | No a tutte |
| Gli utenti possono parlarsi o scambiarsi contenuti dentro l'app? | No |
| L'app mostra a terzi la posizione dell'utente? | Sì: un sito aperto nel browser la riceve, dopo un sì a quel sito. Se la domanda dice «ad altri utenti», No |
| Si possono comprare beni digitali? | No |
| L'app è un browser o un motore di ricerca? | Sì, è anche un browser |
| L'app contiene un'intelligenza artificiale che genera testo o immagini? | Sì, testo. Le risposte si segnalano tenendole premute |

## Il resto della pagina

| Riquadro | Risposta |
|---|---|
| Norme sulla privacy | `https://filo.red/transparency/privacy-completa.html#filo-sul-telefono` |
| Annunci | No, l'app non contiene annunci |
| ID pubblicità | No, l'app non usa l'ID pubblicità |
| App di notizie | No |
| App governativa | No |
| Funzioni finanziarie | «La mia app non offre funzioni finanziarie» |
| Salute | «La mia app non offre funzioni per la salute» |
| Accesso all'app | «Alcune funzioni sono limitate», e le istruzioni qui sotto |

Istruzioni per chi controlla l'app, da incollare (il codice al posto di `XXXX-XXXX`, vedi `GUIDA.md`):

> The app is in Italian. No login is needed. The home screen, search, timers and alarms work right away.
> Questions to the AI need a seat. To get one, paste the invite code XXXX-XXXX into the bar and tap «Entra con questo invito». The code is reserved for app review and works more than once.
> To report an AI answer: press and hold the answer, tap «Segnala», choose a reason.
> Permissions are asked only when a feature needs them, each after an in-app disclosure («Accetto» = I accept, «Non ora» = not now).
