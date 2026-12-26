# Un protocollo di sistema ti consegna tutto: filtra l'host, e distingui il silenzio dal rifiuto

[← Tutti i pattern](../PATTERNS.md)

**Regola.** Il gestore di `filo://` registrato nel sistema accetta solo l'host previsto (`invito`) e lascia cadere il
resto senza aprire niente. Un invito scritto male invece si dice all'utente.

- Windows e Linux mettono l'indirizzo fra gli argomenti: si cercano tutti, mai `argv[1]`.
- Mac usa `open-url`, che può arrivare prima che l'app sia pronta: l'ascoltatore sta a livello del modulo.

**Perché.** Qualunque sito può mettere un collegamento `filo://` e far aprire a Filo una pagina interna.

**Quando.** Si aggiunge un collegamento che apre Filo da fuori.
