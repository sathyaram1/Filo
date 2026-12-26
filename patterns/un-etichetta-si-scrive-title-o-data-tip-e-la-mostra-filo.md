# Un'etichetta si scrive title o data-tip e la mostra Filo

[← Tutti i pattern](../PATTERNS.md)

**Regola.** Il testo al passaggio si scrive in `title` o `data-tip`; lo disegna `SN_SUGGERIMENTO`
(`src/shared/suggerimento.js`), mai un tooltip fatto a mano. Un tasto di sola icona con `aria-label` ha già il suo;
`data-tip=""` lo spegne.

**Perché.** Un `title` mostrato dal browser è un rettangolo bianco che non è di Filo, e ogni tooltip a parte si comporta
in un modo suo.

**Quando.** Si aggiunge un'icona o un hover. Il modulo toglie il `title` al passaggio: una prova che lo legge sposta prima
il puntatore, o chiede a `SN_SUGGERIMENTO.testoPer(el)`.
