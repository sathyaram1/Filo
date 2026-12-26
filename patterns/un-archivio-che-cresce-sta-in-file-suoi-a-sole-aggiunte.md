# Un archivio che cresce sta in file suoi, a sole aggiunte

[← Tutti i pattern](../PATTERNS.md)

**Regola.** Ciò che cresce con l'uso si salva con `creaDeposito` (`src/main/services/depositoAggiunte.js`), una riga in
coda in un file per mese, mai in una chiave di `storage.json`.

- Nessun tetto. Cancellare riscrive i mesi toccati, così il dato sparisce davvero dal disco.
- Un archivio pesante tiene in memoria la forma corta e rilegge l'intero quando serve.
- Un dato derivato che costa, come un vettore, si salva con la voce e si calcola in sottofondo.
- L'incognito si esclude a mano: qui non c'è la lista che lo fa da sola.

**Perché.** `storage.json` si riscrive intero a ogni modifica, e coi tetti le schede sparivano senza avviso.

**Quando.** Si salva una cronologia, un registro o una raccolta senza fine.
