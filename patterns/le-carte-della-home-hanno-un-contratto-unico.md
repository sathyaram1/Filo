# Le carte della home hanno un contratto unico

[← Tutti i pattern](../PATTERNS.md)

**Regola.** Ogni carta ha titolo, stato, un'azione principale, «Apri nel filo» e un modo di toglierla. A sinistra stanno
le cose che accadono, a destra quelle che l'utente tiene. Una carta nuova entra nel catalogo (`src/shared/carteHome.js`),
non in un `if` della pagina; la disegna `costruisci()`, da cui nasce anche il menu del tasto destro. La disposizione la
scrive il main, una mossa alla volta. A sinistra togliere la carta toglie la cosa (il timer, l'avviso), e se è solo un
ricordo la nasconde nel «+».

A destra ogni cosa è un'app della griglia: le misure che può avere stanno accanto al catalogo (`MISURE`), e una misura in
più c'è solo se dice qualcosa in più. La griglia di partenza (`DI_PARTENZA`) si rifà da sola solo per chi non l'ha mai
toccata; chi l'aveva già disposta tiene posti, vuoti e carte sotto. Il «+» elenca tutte le app, non quelle tolte.
Ogni mossa dell'utente si annulla, lucchetto compreso (`annulla` in `src/main/services/carteHome.js`); quelle che la home
fa da sé no. Nella pagina una mossa nuova passa da `siAnnulla`, o Ctrl+Z non la conta. Un gesto solo è una mossa sola.
Un'app che elenca qualcosa mostra solo voci intere, e quante ne restano sotto.

La colonna è un nodo solo, `#destra`: col lucchetto chiuso sta nella pagina, aperto passa nel pannello di destra
(`src/shared/pannelloDestro.js`). Chi apre un'app lo fa da `SN_DASH_COLONNA`, che la barra la fa uscire da sé.

**Perché.** Forme diverse danno a ogni carta azioni diverse, e qualcuna ne resta senza. Una griglia che cambia sotto chi
l'ha sistemata gli toglie le app da dove le cerca.

**Quando.** Si aggiunge o si cambia una carta della home.
