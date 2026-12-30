# La piattaforma delle app

Direzione decisa con l'owner (22/08 e 24/09/2026). Oggi esistono il deck builder e il primo gioco preinstallato; il resto diventa lavoro solo quando l'owner lo chiede.

## 1. L'idea

Filo diventa una libreria di app. Chi vuole un'app la **descrive**: il codice lo scrivono le routine, nel repo di Filo, con gli stessi controlli. Non si compra niente. Le app nascono acerbe; la promessa è che possono solo migliorare, perché ogni lamentela le migliora per tutti. Un concorrente può copiare il generatore, non questo giro di segnalazioni.

## 2. Strumenti e opere

- **Strumenti** (editor, convertitori, deck builder): una sola app per scopo. Chi chiede un doppione dà un feedback a quella che c'è. Regge perché tutto si personalizza: se i doppioni tornano a bussare, manca personalizzazione.
- **Opere** (giochi, storie): si moltiplicano. La soglia è di qualità, non di unicità.

## 3. Chi decide

- L'**utente** usa e segnala.
- Il **creatore**, col permesso dell'owner, giudica gusto e direzione della sua app. Il parere è consultivo, e bug e mancanze ovvie si sistemano senza aspettarlo. Dopo tre mesi di silenzio (proposta) le decisioni tornano al giro normale. Non guadagna e non fa prezzi.
- L'**owner** ha l'ultima parola e approva i domini.

## 5. Dati e sicurezza

- **Il creatore non riceve dati degli utenti, mai.** Per questo l'app può usare tutti quelli che servono: non escono. Il creatore vede solo conteggi grossolani e pubblici, e i feedback ripuliti da identità e contenuti personali.
- **App locale** (la regola): i dati non escono dal Filo dell'utente, quindi non si chiede nessun consenso. **App condivisa**: ogni flusso si dichiara (quale dato, a chi, in che forma) e l'utente lo conferma al primo uso. Se un modello confronta due persone, nessuna legge i dati grezzi dell'altra.
- **Domini.** Ogni app dichiara verso quali domini parla, l'owner approva la lista, la lista è pubblica. Il rischio vero è un'app che spedisce i dati. I modelli passano dai fornitori di Filo.
- **I consensi li disegna Filo**, con testo suo, mai l'app: il creatore potrebbe falsarli. Restano rari, o si clicca sì senza leggere.

## 6. Costi

Lo sviluppo lo limita il numero di creatori, l'esercizio lo pagano i crediti di chi usa l'app. Un'app di nicchia avanza piano, non si rifiuta.

## 7. Ordine

Prima i giochi dell'owner, poi due o tre creatori fidati, poi tutti se routine e giudizi reggono. Prima dei creatori serve ripulire i feedback; prima di un'app condivisa, i consensi di sistema.

## 9. I giochi dell'owner

Stanno nel repo, licenza Apache, preinstallati, giocabili offline, pubblicati coi rilasci di Filo. Il primo è Scacchissimi (`giochi/scacchissimi/`), il secondo sarà Origanum. Contro un modello servono rete e crediti; senza, quella scelta si spegne col motivo.

Per dopo: il gioco sul sito senza Filo, con accesso Google e crediti giornalieri. Il codice del gioco sta su un dominio separato da filo.red e riceve un permesso valido per un solo gioco.

## 10. I giochi degli utenti

- Il creatore scrive la **filosofia del gioco**, che i giudici usano al posto di quella di Filo. Il giudizio sugli attacchi non cambia.
- Le segnalazioni dei giocatori vanno al creatore e diventano lavoro se le fa sue.
- La sua dashboard mostra solo lo stato pubblico, e un feedback ci compare dopo i controlli di sicurezza: non deve insegnare a un attaccante cosa passa.

Le app che non sono giochi stanno in `filo.red/app/<nome>` e migliorano anche con le segnalazioni di tutti.

## 12. Partite online

Stanze, turni e classifica sono un servizio di Filo per tutti i giochi, in un database separato. Un gioco che lo usa è un'app condivisa.

## 13. Da chiedere all'owner prima di cominciare

Nomi unici in tutto Filo? Licenza dei giochi degli utenti? Giochi scaricabili quando saranno tanti? Un repo separato se quello di Filo pesa? Crediti ai creatori? Chi giudica la qualità di un'opera?
