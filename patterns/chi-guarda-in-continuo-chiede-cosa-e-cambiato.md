# Chi guarda in continuo chiede cosa è cambiato, non tutto

[← Tutti i pattern](../PATTERNS.md)

**Regola.** Una superficie che si aggiorna da sola legge tutto una volta, all'apertura. Poi chiede solo le righe
scritte dopo l'ultimo giro, su un campo (`updatedAt`) che ogni scrittura firma con l'ora del server.

- Una riconciliazione completa e rara trova le cancellazioni e chi non ha firmato.
- Il giro è uno solo, nel main, e gira solo se una pagina in vista lo chiede (`src/shared/feedbackLive.js`).
- Se un tetto scatta la pagina lo dice; «non letto» non vale «niente di nuovo».

**Perché.** Firestore fa pagare ogni documento letto: cinquecento righe al minuto si pagavano anche a database fermo.

**Quando.** Una pagina mostra dati che cambiano altrove, su un server che non può avvisarla.
