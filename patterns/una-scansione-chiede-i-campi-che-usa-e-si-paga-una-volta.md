# Una scansione chiede i campi che usa, e si paga una volta

[← Tutti i pattern](../PATTERNS.md)

**Regola.** Chi legge una collezione intera dichiara i campi, conta con `runAggregationQuery` invece di scaricare, e
stampa quanti documenti ha letto.

- La prova a secco lascia una copia (`scripts/lib/scansione-secco.mjs`) che l'applicazione riusa solo se un confronto dice
  che vale ancora; nel dubbio si rilegge.
- Ciò che il database non sa filtrare si evita col conteggio: se i numerati sono quanti i totali, non c'è niente da fare.

**Perché.** Firestore si paga a documento: un pomeriggio di prove ha fatto il 40% del conto di un mese.

**Quando.** Si scrive uno script o una pagina che legge tutti i feedback o un'altra raccolta grande.
