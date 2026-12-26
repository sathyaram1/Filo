# Un clic vero dato a una pagina è un gesto regalato

[← Tutti i pattern](../PATTERNS.md)

**Regola.** Il clic vero (`sendInputEvent`) lo decide il main, su un elenco di siti, dopo aver ricontrollato scheda, frame
e punto (`src/main/services/adSkip.js`).

- `executeJavaScript(…, true)` mai, su nessun sito: attiva la pagina come un clic
  (`tests/unit/gestoNonRegalato.test.mjs`).
- Il clic non interrompe chi scrive o trascina, e ha un tetto di frequenza.
- Dopo il clic di Filo i permessi legati a un gesto si negano finché non arriva un gesto dell'utente.
- Il gesto della pagina lo riferisce solo il preload del frame toccato; una finestra nuova ne consuma uno.

**Perché.** Con un gesto la pagina apre finestre, va a schermo pieno e chiede permessi.

**Quando.** Filo preme qualcosa al posto dell'utente, o esegue uno script in una pagina.
