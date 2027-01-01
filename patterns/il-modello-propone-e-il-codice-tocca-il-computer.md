# Il modello propone, e il codice decide cosa si tocca sul computer

[← Tutti i pattern](../PATTERNS.md)

**Regola.** Quando Filo toglie file o spegne programmi dal computer dell'utente, il modello giudica e scrive; cosa si può
toccare lo dice un elenco chiuso di tipi nel codice (`src/shared/saluteComputer.js`).

- Un id che non sta nella lettura, un tipo fuori elenco, una categoria sconosciuta cadono. «Non so cos'è» resta dov'è.
- I nomi di programmi e delle loro cartelle vanno al modello imbustati come dati; quelli di file, i percorsi e le cartelle
  dell'utente non ci vanno: il nome può dire chi è un cliente. Vale anche per le cartelle dentro un programma: passano
  solo i nomi tecnici («cache»), le altre si contano.
- Di un gruppo di copie ne resta sempre una, e ogni altra si riconfronta per intero prima di toglierla. La domanda dice
  quale resta. I file dentro la cartella di un programma non sono copie.
- Ciò che l'utente lascia si ricorda con una chiave della cosa, non del messaggio: cresce o cambia data e non torna.
- I numeri li mette il codice al posto dei segnaposti: una frase con una cifra del modello si scarta.
- Ogni voce si ricontrolla sul disco subito prima del gesto: il sì può avere giorni.
- Ciò che si toglie va in custodia 30 giorni, non nel cestino, che chiunque può svuotare. Si elimina subito solo ciò che
  si ricrea o si riscarica, e solo se il messaggio l'ha detto prima del sì. Che un installatore si riscarichi lo dice il
  modello: senza il suo giudizio, o se è di una versione superata, va in custodia.
- Ciò che Filo scrive nel filo arriva al modello coi messaggi dopo: lì niente nomi di file.
- Il modello non si dà il sì da solo: scritto in chat, apre la conferma col piano davanti. Il piano lo sceglie una
  funzione sola, per la domanda e per l'esecuzione, e il sì vale per quello: se intanto è cambiato si richiede.
- Il resoconto dice numeri letti prima e dopo, mai stimati.

**Perché.** Un errore qui cancella cose dell'utente, e un nome di file o di programma lo scrive chiunque.

**Quando.** Si aggiunge un tipo d'azione sul computer, o un'altra fonte a ciò che Filo ne legge. Gli script di Windows:
[il computer si comanda con script fissi](il-computer-si-comanda-con-script-fissi.md).
