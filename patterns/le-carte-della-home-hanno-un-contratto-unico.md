# Le carte della home hanno un contratto unico

[← Tutti i pattern](../PATTERNS.md)

**Regola.** Ogni carta ha titolo, stato, un'azione principale, «Apri nel filo» e un modo di toglierla. A sinistra stanno
le cose che accadono, a destra quelle che l'utente tiene. Una carta nuova entra nel catalogo (`src/shared/carteHome.js`),
non in un `if` della pagina; la disegna `costruisci()`, da cui nasce anche il menu del tasto destro. La disposizione la
scrive il main, una mossa alla volta. Una carta di destra tolta si rimette dalla griglia; a sinistra togliere la carta
toglie la cosa (il timer, l'avviso), e se è solo un ricordo la nasconde nel «+».

**Perché.** Forme diverse danno a ogni carta azioni diverse, e qualcuna ne resta senza.

**Quando.** Si aggiunge o si cambia una carta della home.
