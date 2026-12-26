# Un permesso si concede col verbo stretto: `read` è anche `list`

[← Tutti i pattern](../PATTERNS.md)

**Regola.** Nelle regole di Firebase si scrivono `get` e `create`, mai `read` e `write`: portano con sé elenco,
sovrascrittura e cancellazione. Accanto si scrive cosa non si concede.

- Chiuso l'elenco si chiude anche la lettura del singolo elemento: se basta l'indirizzo, l'indirizzo è la chiave, e non
  si revoca.
- Se il percorso è un segreto le regole ne pretendono la forma (un uuid, con `matches()`).
- Un link di Storage con un token scavalca le regole: è una credenziale.

**Perché.** Con `list` bastava il nome del deposito, che è pubblico, per scaricare gli screenshot di tutti.

**Quando.** Si tocca `firestore.rules` o `storage.rules`.
