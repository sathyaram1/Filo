# Un'app che prende la colonna destra della home esce come le altre

[← Tutti i pattern](../PATTERNS.md)

**La regola.** Un'app che prende la colonna destra della home (Cerca, il Bluetooth, il Wi-Fi, la Batteria) la chiede a
`SN_DASH_COLONNA.prendi(nome, { host, chiudi, clicFuori })` e la rende con `lascia(nome)` dalla sua
chiusura (`src/pages/dashboard/dashboard-colonna.js`). Da lì vengono, uguali per tutte: Esc col fuoco
nell'app, Indietro (il tasto del mouse, Alt+freccia, la barra), l'entrata animata, una sola app alla
volta. La X la disegna l'app, con la stessa forma di quella di Cerca. Il clic fuori dalla colonna la
chiude solo se l'app lo chiede: Cerca no, perché i suoi risultati si guardano e si cliccano al centro.
La colonna è la misura di mezzo di un'app (`filo_design.txt` § TUTTO È UN'APP).

**Un'app che si rilegge da sola non si muove sotto il puntatore** (#2407). La Batteria rimisura ogni
quindici secondi: la sezione su cui sta il mouse aspetta che lo tolga (`libera` in
`dashboard-batteria.js`), così il clic, e il secondo clic di una conferma, cadono dove l'utente guardava.

**Le frecce su e giù fra le righe** sono un pezzo comune (`SN_DASH_SIS_PEZZI.frecce`): saltano le righe
nascoste e lasciano stare i campi di testo. Un'app nuova lo chiama, non lo riscrive.

## Il caso (#2396)

Il Bluetooth doveva diventare un'app «come Cerca»: stesso ingresso, stessa uscita, stessa animazione.
Cerca nascondeva il resto della colonna con una classe sua e chiudeva con un Esc suo: una seconda app
fatta accanto avrebbe avuto un'uscita in più o in meno, e due app aperte insieme.

## Indietro è una voce della cronologia della pagina

Il tasto indietro del mouse non arriva alla pagina: lo prende il main (`app-command` in
`src/main/window.js`) e torna indietro nella cronologia della scheda. Per questo l'app, quando prende
la colonna, aggiunge una voce alla cronologia della home (`history.pushState`): Indietro torna sopra
quella voce e la chiude, senza lasciare la home. Chiusa in un altro modo (Esc, X, clic fuori), l'app
toglie la sua voce, così il prossimo Indietro fa quello di sempre. Un'app che prende il posto di un'altra
sostituisce la voce invece di aggiungerne una.
