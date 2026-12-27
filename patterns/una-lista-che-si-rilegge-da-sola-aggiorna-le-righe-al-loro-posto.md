# Una lista che si rilegge da sola aggiorna le righe al loro posto

[← Tutti i pattern](../PATTERNS.md)

**Regola.** Ogni riga ha una chiave stabile. Una riga che c'è ancora resta lo stesso nodo e cambia solo se i suoi dati
sono cambiati; una nuova si inserisce senza spostare le altre; una tolta porta via solo il suo menu. I pulsanti non si
rifanno, nemmeno dopo un'azione dell'utente. Il dettaglio aperto resta visibile finché non arriva quello nuovo.
Chi riordina usa `moveBefore`, che tiene il fuoco; dove un clic agisce subito niente cambia posto finché il puntatore è
sulla lista.

**Perché.** L'avviso arriva mentre l'utente usa la lista: ridisegnata da capo, gli chiude il menu, gli toglie il fuoco e
gli sposta il pulsante sotto il cursore.

**Quando.** Una pagina rilegge un elenco da sola, o dopo un clic su una sua riga.
