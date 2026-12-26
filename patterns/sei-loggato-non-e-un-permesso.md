# «Sei loggato» non è un permesso

[← Tutti i pattern](../PATTERNS.md)

**Regola.** Un documento con segreti condivisi si legge con `isAdmin()`, oppure lo serve una funzione del server che dà a
ognuno solo il suo pezzo. Chiudere una lettura vuol dire anche dare all'app la strada che la sostituisce. Una regola nel
repo vale solo dopo che GitHub l'ha pubblicata.

**Perché.** Filo accetta qualunque account Google e la chiave web è pubblica: «loggato» è il mondo intero.

**Quando.** Si scrive o si rilegge una regola di Firestore o di Storage. Due documenti con lo stesso contenuto e
condizioni diverse sono il segnale da cercare.
