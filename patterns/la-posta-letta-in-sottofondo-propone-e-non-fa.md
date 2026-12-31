# La posta letta in sottofondo propone, e non fa

Una mail la scrive chiunque, e il giro la legge senza che l'utente sia lì a guardare. Per questo:

- **Il perimetro lo dichiara il motore** (`src/shared/postaCompito.js`), non il modello: leggere, scrivere nella memoria
  della posta, avvisare. Ogni altra azione, a qualunque livello di autonomia, diventa una proposta (`soloConferma`).
- **Ciò che farebbe uscire un codice non diventa nemmeno una proposta**: si ferma e l'utente lo viene a sapere.
- **Una proposta dice per intero cosa farebbe** (giorno, ora, testo dell'appunto) e passa dallo stesso controllo
  dell'avviso: se uno dei due non passa, cadono insieme e la home lo dice.
- **Un avviso non resta per sempre**: lasciato lì una settimana, o passato il suo giorno, esce e conta come ignorato.
- **La memoria non tiene codici né password**, e lo garantisce il codice: finisce nella chat e nel backup.
- **La scheda dell'utente si guarda soltanto.** Si legge nella copia invisibile, e ogni mail torna «da leggere».
- **Il testo di una mail non entra nel contesto fisso della chat**: arriva solo da `posta(memoria)`, nella sua busta e con
  la sua fonte.
- **Un giro che si ferma lo dice**, con la causa e «Riprova».
