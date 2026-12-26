# La fine di una cosa la constata chi resta, non chi se ne va

[← Tutti i pattern](../PATTERNS.md)

**Regola.** La fine di una chat, di una sessione o di un blocco la dichiara il main, che tiene una mappa da cosa a
`webContents` e ascolta la sua morte. Se la cosa passa a un'altra scheda, la vecchia che muore non la chiude. Una
chiusura può partire due volte: la seconda aspetta la prima e trova già tutto fatto. Le eccezioni, come l'intervista
che riprende, si dichiarano.

**Perché.** Il messaggio mandato in `pagehide` o `beforeunload` spesso non arriva: chiudere la scheda distrugge chi lo
spedisce, e nessuno se ne accorge.

**Quando.** Una pagina tiene in vita qualcosa che deve finire con lei.
