# Lo stato che deve durare non si appunta sul messaggio

[← Tutti i pattern](../PATTERNS.md)

**Regola.** Uno stato che sopravvive a più messaggi sta sulla scheda, sulla sessione o sull'utente, mai sull'oggetto che
descrive il mittente. Prima di usarlo si ricontrolla: la cartella di lavoro ricordata può non esserci più.

**Perché.** Il mittente si ricostruisce a ogni messaggio: il primo funziona, il secondo riparte dal valore di partenza, e
non c'è nessun errore.

**Quando.** Un gestore di messaggi deve ricordare qualcosa fra una chiamata e l'altra. La prova passa dal canale vero:
chiamando l'azione dall'interno è verde anche col difetto.
