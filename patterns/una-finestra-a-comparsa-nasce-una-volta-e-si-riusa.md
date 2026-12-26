# Una finestra a comparsa nasce una volta e si riusa

[← Tutti i pattern](../PATTERNS.md)

**Regola.** Menu, fumetto e carta d'anteprima nascono una volta, nascosti, e si riusano: cambiano contenuto, posizione e
visibilità, mai il documento. Menu e fumetto nascono all'avvio, la carta quando la barra la chiede.

- Ogni apertura ha un numero: ciò che arriva da un'apertura vecchia si scarta.
- Compare quando la pagina conferma il contenuto nuovo, e si chiude prima di chiamare chi ha scelto.
- Col processo morto si butta e rinasce.
- La finestra principale si cerca con `w._filoTabs`, mai con `getAllWindows()[0]`.

**Perché.** Una finestra nuova è un processo nuovo: il menu compariva dopo un secondo.

**Quando.** Si aggiunge una finestrella sopra le schede: si registra in `src/main/finestrelle.js`.
