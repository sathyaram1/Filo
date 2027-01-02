# Globale nella barra, contestuale nel tasto destro

[← Tutti i pattern](../PATTERNS.md)

**Regola.** Ciò che vale per la finestra o per la pagina intera sta nella barra laterale; il tasto destro tiene solo le
azioni dell'elemento cliccato. Un'icona sta in un posto solo e si sposta trascinandola o a parole.

- A sinistra le azioni di Filo, a destra quelle di ciò che hai davanti: una griglia di app (`src/shared/grigliaPannello.js`),
  i cui posti li calcola `src/shared/grigliaApp.js`, anche per la home.
- La barra sinistra è una colonna sola: fermi solo il «+» e il lucchetto, tutto il resto è una voce che si sposta e si
  toglie. Il «+» è l'elenco completo, app comprese: una voce nuova nasce lì, e in barra ci va se serve a tutti.
- Niente scorre: in una finestra bassa le voci che non ci stanno si nascondono e la disposizione salvata resta com'è.
- La disposizione la scrive il main (`src/main/services/layoutIcone.js`), e ogni spostamento si annulla.
- Un'azione è definita una volta (`src/shared/disposizioneIcone.js`), da barra, menu e chat.
- Barra e pannello destro si aprono col puntatore fermo sul bordo, mai di sfioro, e solo con eventi veri.
- Agiscono su ciò che l'utente vede: con la scheda coperta da un avviso le azioni di pagina sono spente.

**Perché.** Un menu che cambia a seconda del punto cliccato non è il posto di un comando che vale ovunque.

**Quando.** Si aggiunge un comando o si decide dove metterlo.
