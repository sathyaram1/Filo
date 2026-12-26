# La fila delle schede è una sola, anche a schermo intero

[← Tutti i pattern](../PATTERNS.md)

A schermo intero la shell sta sotto la pagina, quindi la fila scesa dal bordo alto vive in una vista sua
(`src/main/filaSchermoIntero.js`). La prima versione la ridisegnava da capo con un disegno proprio (#2097): una X
premuta mentre un'altra scheda cambiava titolo non chiudeva, sei X di fila ne chiudevano una, la rotella non scorreva,
la home e le preferenze avevano un altro nome. Erano tutte regole che la fila di sempre aveva già imparato, una
segnalazione alla volta.

## Regola

- Il disegno e i gesti delle linguette stanno in `src/renderer/fila-schede.js` (`SN_FILA_SCHEDE.crea`): nomi, icona di
  riserva, lucchetto, larghezze, margine della X, rotella, clic centrale. La shell e la vista a schermo intero lo
  chiamano con le loro azioni; lo stile è `shell.css` per tutte e due.
- Quello che cambia fra le due (trascinare, anteprime, menu) è un parametro o sta fuori dal modulo. Una terza fila, se
  nasce, passa di lì.
- Il nome di un tasto al passaggio sta in `src/renderer/nomi-tasti.js` (attesa, posto, uscita), e il menu di un punto
  lo decide `menuPer` in `src/renderer/menu-fila.js`: un tasto della finestra fuori dal suo riquadro porta
  `data-menu="finestra"`.
- Le schede si riconciliano per id: un aggiornamento tocca solo ciò che è cambiato. Ricreare un elemento sotto il
  puntatore si mangia il clic, perché premuto e rilasciato cadono su due nodi diversi.
- Lo stato per una vista lo dà `_snapshotPerFila(inviate)`, con la memoria delle icone già mandate a **quella** vista.
  Una vista che rinasce riparte da una memoria vuota, se no le icone ferme non tornano.
- Le larghezze restano ferme dopo una chiusura finché il puntatore è sulla fila, e si rifanno quando se ne va.

## Trappola

Nella vista a schermo intero il fuoco torna alla pagina a ogni clic: un `blur` lì non vuol dire che il tasto del mouse è
stato rilasciato (`rilascioAlBlur: false`).

Un segno che il main manda alla shell (`WINDOW_AT_SCREEN_EDGE`, il bordo alto dello schermo) non arriva a questa vista:
una correzione fatta sulla fila della finestra va provata anche qui, perché a schermo intero quella non si vede e le sue
prove restano verdi da sole (#2382).

Prove: `tests/fila-schermo-intero-gesti-2097.spec.mjs`; sentinella delle copie: `tests/unit/menuFila2097.test.mjs`.
