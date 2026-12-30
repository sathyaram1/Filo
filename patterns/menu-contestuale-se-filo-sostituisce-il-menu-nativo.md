# Menu contestuale: se Filo sostituisce il menu nativo, deve coprire OGNI tipo di elemento

[← Tutti i pattern](../PATTERNS.md)

**Regola.** Per ogni tipo (testo, immagine, collegamento, campo, video, audio) si parte da ciò che offriva il menu di
Chromium.

- Un elemento può essere di più tipi insieme: un'immagine dentro un collegamento ha le azioni di tutti e due.
- Si guarda anche sotto gli strati che coprono (`elementsFromPoint`) e oltre i componenti web, ma si adotta solo ciò che
  l'utente vede.
- Il contesto lo riconosce un posto solo, `detectContext`.
- Il menu che un sito disegna da sé resta raggiungibile con una voce.

**Perché.** Un tipo scoperto è un'azione che l'utente perde senza alternative.

**Quando.** Si tocca il riconoscimento dell'elemento cliccato su un sito.
