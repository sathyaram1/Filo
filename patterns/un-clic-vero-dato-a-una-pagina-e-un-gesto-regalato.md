# Un clic vero dato a una pagina è un gesto regalato

[← Tutti i pattern](../PATTERNS.md)

**Regola.** Il clic vero (`sendInputEvent`) lo decide il main, su un elenco di siti, dopo aver ricontrollato scheda, frame
e punto (`src/main/services/adSkip.js`).

- `executeJavaScript(…, true)` mai, su nessun sito: attiva la pagina come un clic
  (`tests/unit/gestoNonRegalato.test.mjs`).
- Il clic non interrompe chi scrive o trascina, e ha un tetto di frequenza.
- Dopo il clic di Filo i permessi legati a un gesto si negano finché non arriva un gesto dell'utente.
- Il gesto della pagina lo riferisce solo il preload del frame toccato; una finestra nuova ne consuma uno.
- Il clic dato a schermo ancora vuoto è della pagina di prima, anche se arriva dopo: vale l'istante del clic, non della
  consegna. Se si vede qualcosa lo dice una foto della scheda (`src/main/services/primoDisegno.js`), mai gli stili né
  `performance`, che la pagina può falsare.
- Chi guarda la pagina senza un gesto dell'utente chiede gli stili solo a stile già calcolato (`src/shared/aStileFatto.js`):
  prima, gli sfondi vietati dalla CSP partirebbero dal mondo di Filo. Mai per le parti che Chromium salta (un `<details>`
  chiuso). Prova: `tests/sfondo-senza-richieste.spec.mjs`.

**Perché.** Con un gesto la pagina apre finestre, va a schermo pieno e chiede permessi.

**Quando.** Filo preme qualcosa al posto dell'utente, o esegue uno script in una pagina.
